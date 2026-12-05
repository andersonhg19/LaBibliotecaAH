"""(Auditoría 2026-12) Barrido de restos al arrancar el taller.

Una caída a mitad de trabajo (corte de luz, OOM, reinicio del contenedor) deja temporales que nadie limpia:
`normalizados/<id>.tmp` y `normalizados/<id>.viejo` de una conversión (hasta cientos de MB), `*.tmp.m4a` de un
codificador y `tmp/subida-*.part` de una subida del backend. La limpieza del backend solo borra carpetas con nombre
UUID exacto, así que esos restos se quedaban para siempre.

Solo se borran nombres que encajan EXACTAMENTE con esos patrones de temporal. Nunca originales, normalizados válidos,
audio terminado, portadas ni la caché de voz. Al arrancar no corre ningún trabajo (un solo taller por base de datos),
así que los temporales del taller son de un proceso muerto; las subidas son del backend, que puede estar subiendo
ahora: solo se borran las que llevan más de `edad_subidas_seg` sin tocarse.
"""

from __future__ import annotations

import logging
import re
import shutil
import time
from pathlib import Path

from ..config.rutas import Rutas

log = logging.getLogger(__name__)

_UUID = r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"
NORMALIZADO_A_MEDIAS = re.compile(rf"^{_UUID}\.(tmp|viejo)$")
AUDIO_A_MEDIAS = re.compile(r"^cap-\d{3}((-2x)?\.[0-9a-f]{8}\.tmp\.m4a|\.tiempos\.json\.[0-9a-f]{8}\.tmp)$")
SUBIDA_A_MEDIAS = re.compile(r"^subida-[\w-]+\.part$")
UN_DIA = 24 * 3600


def barrer_restos(rutas: Rutas, edad_subidas_seg: float = UN_DIA, ahora: float | None = None) -> int:
    """Borra los temporales abandonados y devuelve cuántos. Nunca lanza: un fallo se registra y se sigue."""
    ahora = time.time() if ahora is None else ahora
    borrados = 0
    normalizados = rutas.raiz / "normalizados"
    for p in _hijos(normalizados):
        if p.is_dir() and NORMALIZADO_A_MEDIAS.match(p.name):
            borrados += _borrar(p)
    for libro in _hijos(rutas.raiz / "audio"):
        for voz in _hijos(libro):
            for p in _hijos(voz):
                if p.is_file() and AUDIO_A_MEDIAS.match(p.name):
                    borrados += _borrar(p)
    for p in _hijos(rutas.raiz / "tmp"):
        if p.is_file() and SUBIDA_A_MEDIAS.match(p.name) and _edad(p, ahora) > edad_subidas_seg:
            borrados += _borrar(p)
    if borrados:
        log.warning("Arranque: %d temporales abandonados borrados", borrados)
    return borrados


def _hijos(carpeta: Path) -> list[Path]:
    try:
        return list(carpeta.iterdir()) if carpeta.is_dir() else []
    except OSError:
        log.warning("No se pudo listar %s", carpeta, exc_info=True)
        return []


def _edad(p: Path, ahora: float) -> float:
    try:
        return ahora - p.stat().st_mtime
    except OSError:
        return 0.0


def _borrar(p: Path) -> int:
    try:
        if p.is_dir():
            shutil.rmtree(p)
        else:
            p.unlink()
        log.info("Temporal abandonado borrado: %s", p.name)
        return 1
    except OSError:
        log.warning("No se pudo borrar el temporal %s", p, exc_info=True)
        return 0
