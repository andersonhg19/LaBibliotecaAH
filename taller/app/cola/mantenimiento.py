"""(0.7.2) Mantenimiento periódico del taller: que el disco y la cola no crezcan sin control.

La QA de la 0.7.2 midió en producción 3,0 GB y 226.000 archivos en `cache-voz` y 755 trabajos HECHO en la cola, sin
ninguna poda (QA-01, QA-08). Una vez al día (y unos minutos después de arrancar, para no retrasar el arranque):

- **Caché de frases de voz** (`cache-voz/<sha1>.mp3|json`): se borran las que llevan más de `dias_cache_voz` sin
  usarse. Cada reutilización les pone la hora de ahora (`capitulo._marcar_uso`), así que una frase que se sigue
  usando no se va. La caché va por texto (sha1 del texto, la voz y el motor), no por capítulo: no se puede saber de
  qué capítulo es cada frase, y la edad sin uso es la regla que no se equivoca (un capítulo ya ensamblado no vuelve
  a pedir sus frases). Si hiciera falta regenerar uno, se vuelven a sintetizar. También los `.tmp` de una escritura
  que murió a medias, con más de un día. Nunca se toca `volumen.json` (la calibración de cada voz) ni nada fuera de
  `cache-voz`.
- **Audio generado** (`audio/`): el taller NO lo borra; solo lo mide y lo deja en el log para vigilar su crecimiento
  (QA-02). (0.7.4) Lo libera biblioteca-service (`TareaAudiosLeidos`), que es quien sabe qué libros están leídos:
  el de los archivos cuyos ejemplares están todos en Leído/Abandonado tras `BIBLIOTECA_AUDIOS_LEIDOS_DIAS` sin
  moverse, y las carpetas de voz sin filas en `bah_lib_audio`. Si se vuelve a escuchar, el taller lo regenera.
- **Cola**: se purgan los trabajos HECHO de más de `dias_trabajos_hechos` (nunca PENDIENTE, EN_CURSO ni ERROR).

Cada pasada tiene un tope de tiempo y nunca lanza: un fallo se registra y se reintenta en la siguiente.
"""

from __future__ import annotations

import logging
import os
import re
import threading
import time
from collections.abc import Callable
from dataclasses import dataclass

from ..config.rutas import Rutas
from .repositorio import Repositorio

log = logging.getLogger(__name__)

UN_DIA = 24 * 3600
FRASE_EN_CACHE = re.compile(r"^[0-9a-f]{40}\.(mp3|json)$")
FRASE_A_MEDIAS = re.compile(r"^[0-9a-f]{40}\.(mp3|json)\.[0-9a-f]{8}\.tmp$")


@dataclass
class ResultadoPoda:
    borrados: int = 0
    bytes_liberados: int = 0
    conservados: int = 0
    bytes_conservados: int = 0
    completa: bool = True


def podar_cache_voz(rutas: Rutas, dias: float, ahora: float | None = None, tope_seg: float = 120.0) -> ResultadoPoda:
    """Borra las frases de `cache-voz` sin usar desde hace más de `dias` (y los temporales de más de un día)."""
    ahora = time.time() if ahora is None else ahora
    limite = ahora - dias * UN_DIA
    limite_tmp = ahora - UN_DIA
    fin = time.monotonic() + tope_seg
    r = ResultadoPoda()
    carpeta = rutas.cache_voz()
    if not carpeta.is_dir():
        return r
    try:
        with os.scandir(carpeta) as entradas:
            for e in entradas:
                if time.monotonic() > fin:
                    r.completa = False
                    break
                es_frase = FRASE_EN_CACHE.match(e.name)
                es_tmp = not es_frase and FRASE_A_MEDIAS.match(e.name)
                if not (es_frase or es_tmp):
                    continue
                try:
                    st = e.stat(follow_symlinks=False)
                    if not e.is_file(follow_symlinks=False):
                        continue
                    if st.st_mtime < (limite if es_frase else limite_tmp):
                        os.unlink(e.path)
                        r.borrados += 1
                        r.bytes_liberados += st.st_size
                    else:
                        r.conservados += 1
                        r.bytes_conservados += st.st_size
                except FileNotFoundError:
                    continue  # otro hilo la acaba de reemplazar o borrar
                except OSError:
                    log.warning("No se pudo podar %s", e.name, exc_info=True)
    except OSError:
        log.warning("No se pudo recorrer %s", carpeta, exc_info=True)
    return r


def medir_audio(rutas: Rutas) -> tuple[int, int]:
    """(archivos, bytes) del audio generado. Solo mide: nunca borra."""
    n = total = 0
    raiz = rutas.raiz / "audio"
    if not raiz.is_dir():
        return 0, 0
    for actual, _dirs, archivos in os.walk(raiz):
        for nombre in archivos:
            try:
                total += os.stat(os.path.join(actual, nombre)).st_size
                n += 1
            except OSError:
                continue
    return n, total


def _mb(b: int) -> str:
    return f"{b / 1024 / 1024:.1f} MB"


def mantener(
    rutas: Rutas,
    fabrica_repo: Callable[[], Repositorio] | None,
    dias_cache_voz: float,
    dias_trabajos_hechos: int,
    tope_seg: float = 120.0,
) -> dict[str, int]:
    """Una pasada completa. Nunca lanza. Devuelve las cifras (para el log y las pruebas)."""
    cifras: dict[str, int] = {}
    try:
        p = podar_cache_voz(rutas, dias_cache_voz, tope_seg=tope_seg)
        cifras.update(cache_borrados=p.borrados, cache_liberados=p.bytes_liberados, cache_quedan=p.conservados)
        log.info(
            "Mantenimiento: caché de voz %d frases borradas (%s liberados), quedan %d (%s)%s",
            p.borrados,
            _mb(p.bytes_liberados),
            p.conservados,
            _mb(p.bytes_conservados),
            "" if p.completa else "; se cortó por el tope de tiempo, sigue en la próxima pasada",
        )
    except Exception:
        log.exception("Mantenimiento: no se pudo podar la caché de voz")
    if fabrica_repo is not None:
        try:
            repo = fabrica_repo()
            try:
                n = repo.purgar_hechos(dias_trabajos_hechos)
            finally:
                repo.cerrar()
            cifras["trabajos_purgados"] = n
            log.info("Mantenimiento: %d trabajos HECHO de más de %d días purgados", n, dias_trabajos_hechos)
        except Exception:
            log.exception("Mantenimiento: no se pudo purgar la cola")
    try:
        n, b = medir_audio(rutas)
        cifras.update(audio_archivos=n, audio_bytes=b)
        log.info(
            "Mantenimiento: audio generado %d archivos, %s (aquí solo se mide; lo libera biblioteca-service)", n, _mb(b)
        )
    except Exception:
        log.exception("Mantenimiento: no se pudo medir el audio")
    return cifras


class Mantenimiento(threading.Thread):
    """Lanza `mantener` `retraso_seg` después de arrancar y luego cada `intervalo_seg`."""

    def __init__(
        self,
        rutas: Rutas,
        fabrica_repo: Callable[[], Repositorio] | None,
        dias_cache_voz: float,
        dias_trabajos_hechos: int,
        intervalo_seg: float,
        parar: threading.Event,
        retraso_seg: float = 600.0,
    ):
        super().__init__(name="mantenimiento", daemon=True)
        self.rutas = rutas
        self.fabrica_repo = fabrica_repo
        self.dias_cache_voz = dias_cache_voz
        self.dias_trabajos_hechos = dias_trabajos_hechos
        self.intervalo_seg = intervalo_seg
        self.retraso_seg = retraso_seg
        self.parar = parar
        self.pasadas = 0

    def run(self) -> None:
        espera = self.retraso_seg
        while not self.parar.wait(espera):
            mantener(self.rutas, self.fabrica_repo, self.dias_cache_voz, self.dias_trabajos_hechos)
            self.pasadas += 1
            espera = self.intervalo_seg


__all__ = ["Mantenimiento", "ResultadoPoda", "mantener", "medir_audio", "podar_cache_voz"]
