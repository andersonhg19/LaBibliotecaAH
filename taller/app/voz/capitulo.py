"""Generación del audio de un capítulo (plan-maestro §6.2, contratos.md §6 y §6 bis).

1. Lee `frases/cap-NNN.json`.
2. Sintetiza el texto `voz` de cada frase (concurrencia limitada por el motor, en orden: las primeras frases piden
   el servicio antes), con caché en `cache-voz/{sha1(voz + vozId + versionMotor)}.mp3` (+ `.json` con las palabras).
3. MIENTRAS se sintetiza, ensambla en orden: decodifica cada frase a PCM y concatena con pausas (0.4.0: 400 ms al
   empezar, 350 ms entre frases, 700 ms al final de párrafo, 1 s antes y después de un título; los silencios dentro
   de una frase, ≤ 400 ms). Los tiempos t0/t1 salen de las muestras reales → exactos.
4. Síntesis progresiva (v1.5, contratos §6 bis): en cuanto están las primeras frases se escribe una PARTE
   reproducible (`cap-NNN.parte-000.m4a`, 3 frases) y el manifiesto `cap-NNN.partes.json`; luego partes más
   largas. Así la web empieza a sonar a los pocos segundos en vez de esperar al capítulo entero.
5. Al final codifica desde el PCM, en una pasada, `cap-NNN.m4a` (AAC-LC mono 48 kbps, faststart) y `cap-NNN-2x.m4a`
   (atempo=2.0), ambos a −18 LUFS / −1,5 dBTP (`volumen.py`), y escribe `cap-NNN.tiempos.json` con la envolvente
   para la onda. Los tiempos de las partes coinciden con los del capítulo entero.
(0.4.0) Antes de sintetizar, cada frase pasa por la capa de lectura (`lectura.py`: números, abreviaturas, URL,
emojis, otros idiomas → voz multilingüe). Una frase que el servicio no sabe leer queda en silencio en vez de tumbar
el capítulo; un MP3 truncado nunca entra en la caché (y uno truncado de antes se descarta al leerlo).
Un capítulo sin nada que leer en voz (solo separadores, QA DA-11) da un audio de 1 s de silencio (sin partes).
Si el libro se retira mientras se genera (`seguir()` devuelve False), se borra lo escrito (QA DA-28).
"""

from __future__ import annotations

import array
import asyncio
import contextlib
import hashlib
import itertools
import json
import logging
import os
import sys
import tempfile
import threading
import time
import uuid
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, BinaryIO

from ..config.rutas import Rutas
from ..dominio.mensajes import Msj
from ..dominio.modelo import ErrorDefinitivo, ErrorReintentable, TrabajoCancelado
from ..dominio.voces import genero_de
from . import audio, volumen
from .alineacion import alinear_palabras
from .lectura import Lectura, idioma_de_libro, preparar_lectura, sin_letras_no_latinas, voz_multilingue
from .motor import FraseSinAudio, MotorDeVoz, Sintesis, audio_truncado

log = logging.getLogger(__name__)

# Pausas tras cada frase. Son las ÚNICAS: el silencio que trae cada audio de edge-tts (~0,1 s delante y ~0,9 s
# detrás) se recorta al ensamblar (`recortar_silencio`); sin ese recorte una pausa entre frases sumaba ~1,2 s y
# entre párrafos ~1,7 s, y la lectura sonaba a trompicones (medido en producción el 2026-11-12).
# (0.4.0, V-04/M-4) Jerarquía de pausas: frase < párrafo < título, más un respiro al empezar el capítulo y antes de
# un título que no lo abre. Dentro de una frase, ningún silencio pasa de 0,40 s (los «¿…? —dijo» de edge dejaban
# 0,86 s, más que entre párrafos).
PAUSA_FRASE = 0.35
PAUSA_PARRAFO = 0.70
PAUSA_TITULO = 1.00
PAUSA_ANTES_TITULO = 1.00
SILENCIO_INICIO = 0.40
SILENCIO_INTERNO_MAX = 0.40
# (B8) lo que se deja de un silencio interno largo: algo menos del máximo (margen para la ventana de 10 ms con que se
# busca el silencio y para quien lo mida con otro umbral)
SILENCIO_INTERNO_DEJAR = 0.36
# huecos entre los tiempos de dos palabras por encima de esto se miran por energía: edge mete la cola del silencio
# dentro de las palabras («¿Vienes?» acaba 0,1–0,2 s después de que deje de sonar), así que un hueco de tiempos de
# 0,40 s puede ser un silencio audible de 0,6 s (validación 0.4.0, B8)
UMBRAL_COMPACTAR = 0.10
CHASQUIDO_MAX = 2  # ventanas de 10 ms con algo de sonido que se toleran dentro de un silencio (un clic, un respiro)
# Versión del audio que se escribe en tiempos.json: 2 = pausas, volumen (−18 LUFS), 2x desde el PCM, envolvente
VERSION_AUDIO = 2
ENVOLVENTE_HZ = 10
# Si más de esta fracción de frases (y al menos MIN_MUDAS) se queda sin audio, no es el texto: es el servicio
FRACCION_MUDAS = 0.2
MIN_MUDAS = 3
# Recorte: margen que se deja alrededor de la voz para no comerse ataques ni colas suaves (s, f, respiraciones).
MARGEN_ANTES = 0.03
MARGEN_DESPUES = 0.08
UMBRAL_SILENCIO = 200  # |muestra| s16 por debajo de esto (~ -44 dBFS) es silencio
VENTANA_SILENCIO = 240  # 10 ms a 24 kHz
SILENCIO_SIN_TEXTO = 1.0  # duración del audio de un capítulo sin texto hablable

# Frases con voz de cada parte: la primera, corta para sonar enseguida; la segunda da margen mientras se
# sintetiza el resto; después partes largas (menos cambios de archivo en el reproductor).
TAMANOS_PARTE = (3, 12)
TAMANO_PARTE_RESTO = 60
VERSION_PARTES = 1
# Una frase de la primera parte que tarda más que esto se pide otra vez (por fuera de la cola) y gana la primera
# respuesta: el servicio de voz a veces se queda segundos en una sola petición y eso es lo que más se nota.
RESPALDO_SEG = 2.0
# Mientras un capítulo pedido (urgente) prepara su primera parte, las precargas no empiezan frases nuevas: el
# servicio de voz responde más despacio cuantas más peticiones hay a la vez, y esos segundos son los que se oyen.
# Tope de espera por si algo se queda colgado.
CEDER_MAX_SEG = 15.0
_arranques = [0]
_cerrojo_arranques = threading.Lock()


class ArranqueUrgente:
    """Marca (para todos los hilos) que un capítulo pedido está preparando su primera parte."""

    def __init__(self) -> None:
        self.activo = False

    def __enter__(self) -> ArranqueUrgente:
        with _cerrojo_arranques:
            _arranques[0] += 1
        self.activo = True
        return self

    def terminar(self) -> None:
        if self.activo:
            self.activo = False
            with _cerrojo_arranques:
                _arranques[0] -= 1

    def __exit__(self, *_exc: object) -> None:
        self.terminar()


def hay_arranque_urgente() -> bool:
    return _arranques[0] > 0


async def ceder_paso() -> None:
    """Una precarga espera (hasta CEDER_MAX_SEG) a que los capítulos pedidos tengan su primera parte."""
    fin = time.monotonic() + CEDER_MAX_SEG
    while hay_arranque_urgente() and time.monotonic() < fin:
        await asyncio.sleep(0.05)


@dataclass
class FraseSintetizada:
    ruta_mp3: Path
    palabras: list[tuple[str, float, float]]
    # (0.4.0) texto que se mandó al motor y su mapa al texto de voz (para llevar el resaltado al visual)
    lectura: Lectura | None = None


def _marcar_uso(*rutas_cache: Path) -> None:
    """(0.7.2, QA-01) Al reutilizar una frase de la caché se le pone la hora de ahora: la poda borra lo que lleva
    `dias_cache_voz` sin usarse, y así una frase que se sigue usando no se va (en el volumen montado de Docker
    Desktop la hora de acceso no es fiable; la de modificación sí)."""
    for r in rutas_cache:
        with contextlib.suppress(OSError):
            os.utime(r)


def clave_cache(texto_voz: str, voz_id: str, version_motor: str) -> str:
    return hashlib.sha1(f"{texto_voz}\x1f{voz_id}\x1f{version_motor}".encode()).hexdigest()


def _hay_voz(muestras: array.array[int], i: int) -> bool:
    ventana = muestras[i : i + VENTANA_SILENCIO]
    return bool(ventana) and max(abs(x) for x in ventana) > UMBRAL_SILENCIO


def recortar_silencio(datos: bytes, palabras: list[tuple[str, float, float]]) -> tuple[bytes, float]:
    """Quita el silencio de delante y de detrás del PCM de una frase. Devuelve (pcm, segundos quitados delante).

    El borde se busca por energía (ventanas de 10 ms) y nunca corta dentro de una palabra según los tiempos de
    edge-tts. Si no hay nada que suene por encima del umbral, se devuelve tal cual.
    """
    n = len(datos) // audio.BYTES_POR_MUESTRA
    if n == 0:
        return datos, 0.0
    muestras = array.array("h")
    muestras.frombytes(datos[: n * audio.BYTES_POR_MUESTRA])
    if sys.byteorder != "little":
        muestras.byteswap()
    inicio = 0
    while inicio < n and not _hay_voz(muestras, inicio):
        inicio += VENTANA_SILENCIO
    if inicio >= n:
        return datos, 0.0
    fin = n
    while fin > inicio and not _hay_voz(muestras, max(inicio, fin - VENTANA_SILENCIO)):
        fin -= VENTANA_SILENCIO
    f = audio.FRECUENCIA
    a = max(0, inicio - round(MARGEN_ANTES * f))
    b = min(n, fin + round(MARGEN_DESPUES * f))
    if palabras:  # nunca dentro de una palabra
        a = min(a, max(0, round(min(p[1] for p in palabras) * f)))
        b = max(b, min(n, round(max(p[2] for p in palabras) * f) + round(0.02 * f)))
    bps = audio.BYTES_POR_MUESTRA
    return datos[a * bps : b * bps], a / f


def pausa_tras(frase: dict) -> float:
    if frase.get("esTitulo"):
        return PAUSA_TITULO
    if frase.get("finParrafo"):
        return PAUSA_PARRAFO
    return PAUSA_FRASE


def _silenciosa(muestras: array.array[int], i: int) -> bool:
    ventana = muestras[i : i + VENTANA_SILENCIO]
    return not ventana or max(map(abs, ventana)) <= UMBRAL_SILENCIO


def _silencio_en_hueco(muestras: array.array[int], a: int, b: int, tope_a: int, tope_b: int) -> tuple[int, int] | None:
    """Tramo silencioso (en muestras) que contiene el hueco [a, b) entre dos palabras, buscado por energía: parte de
    la ventana silenciosa más cercana al centro del hueco y crece hacia los dos lados (entrando en las colas de las
    palabras, nunca más allá de `tope_a`/`tope_b`) tolerando chasquidos de hasta CHASQUIDO_MAX ventanas."""
    w = VENTANA_SILENCIO
    centro = (a + b) // 2
    inicio = None
    for d in range(0, max(b - a, w) // 2 + w, w):
        for i in (centro - d, centro + d):
            if tope_a <= i and i + w <= tope_b and _silenciosa(muestras, i):
                inicio = i
                break
        if inicio is not None:
            break
    if inicio is None:
        return None
    izq, malas, i = inicio, 0, inicio - w
    while i >= tope_a and malas <= CHASQUIDO_MAX:
        if _silenciosa(muestras, i):
            izq, malas = i, 0
        else:
            malas += 1
        i -= w
    der, malas, i = inicio + w, 0, inicio + w
    while i + w <= tope_b and malas <= CHASQUIDO_MAX:
        if _silenciosa(muestras, i):
            der, malas = i + w, 0
        else:
            malas += 1
        i += w
    return izq, der


def compactar_internos(
    datos: bytes, palabras: list[tuple[str, float, float]]
) -> tuple[bytes, list[tuple[str, float, float]]]:
    """Recorta a SILENCIO_INTERNO_DEJAR los silencios entre dos palabras de una misma frase que pasan de
    SILENCIO_INTERNO_MAX (V-04/B8: edge deja 0,6–0,86 s tras «?» o «!» en «—¿Vienes? —preguntó ella—»). El silencio se
    mide por energía, también dentro de las colas de las palabras. Solo quita muestras que de verdad son silencio y
    desplaza los tiempos de las palabras, así siguen siendo exactos y en orden."""
    if len(palabras) < 2:
        return datos, palabras
    f, bps = audio.FRECUENCIA, audio.BYTES_POR_MUESTRA
    n = len(datos) // bps
    muestras = array.array("h")
    muestras.frombytes(datos[: n * bps])
    if sys.byteorder != "little":
        muestras.byteswap()
    cortes: list[tuple[int, int]] = []
    maximo, dejar = round(SILENCIO_INTERNO_MAX * f), round(SILENCIO_INTERNO_DEJAR * f / 2)
    for prev, sig in itertools.pairwise(palabras):
        if sig[1] - prev[2] <= UMBRAL_COMPACTAR:
            continue
        # nunca más allá de la mitad de cada palabra (ni del corte anterior)
        tope_a = max(round((prev[1] + prev[2]) / 2 * f), cortes[-1][1] if cortes else 0)
        tope_b = min(round((sig[1] + sig[2]) / 2 * f), n)
        tramo = _silencio_en_hueco(muestras, round(prev[2] * f), round(sig[1] * f), tope_a, tope_b)
        if tramo is None or tramo[1] - tramo[0] <= maximo:
            continue  # hay algo (respiración, sonido) o ya es corto: no se toca
        cortes.append((tramo[0] + dejar, tramo[1] - dejar))
    if not cortes:
        return datos, palabras
    salida = bytearray()
    cursor = 0
    for ini, fin in cortes:
        salida += datos[cursor * bps : ini * bps]
        cursor = fin
    salida += datos[cursor * bps : n * bps]

    def quitado_antes(t: float) -> float:
        s = round(t * f)
        return sum(max(0, min(fin, s) - ini) for ini, fin in cortes) / f

    nuevas = [(texto, a - quitado_antes(a), b - quitado_antes(b)) for texto, a, b in palabras]
    return bytes(salida), nuevas


def tamano_parte(n: int) -> int:
    """Frases con voz de la parte n (0, 1, 2…)."""
    return TAMANOS_PARTE[n] if n < len(TAMANOS_PARTE) else TAMANO_PARTE_RESTO


def nombre_parte(capitulo: int, n: int) -> str:
    return f"cap-{capitulo:03d}.parte-{n:03d}.m4a"


def _escribir_atomico(ruta: Path, texto: str) -> None:
    tmp = ruta.with_name(f"{ruta.name}.{uuid.uuid4().hex[:8]}.tmp")
    tmp.write_text(texto, encoding="utf-8")
    os.replace(tmp, ruta)


async def _con_respaldo(motor: MotorDeVoz, texto: str, voz_motor: str) -> Sintesis:
    """Sintetiza; si tarda más de RESPALDO_SEG y el motor lo permite, lanza un duplicado y gana el primero bueno."""
    sin_cola = getattr(motor, "sintetizar_sin_cola", None)
    if sin_cola is None:
        return await motor.sintetizar(texto, voz_motor)
    # Las frases del arranque no hacen cola en el semáforo: si no, las de detrás (que ya esperan turno) se les
    # adelantan y la primera parte tarda segundos de más.
    primera = asyncio.ensure_future(sin_cola(texto, voz_motor))
    hechas, _ = await asyncio.wait({primera}, timeout=RESPALDO_SEG)
    if hechas:
        return primera.result()
    log.info("Una frase del arranque tarda más de %.1fs: se pide un duplicado", RESPALDO_SEG)
    pendientes = {primera, asyncio.ensure_future(sin_cola(texto, voz_motor))}
    error: BaseException | None = None
    try:
        while pendientes:
            hechas, pendientes = await asyncio.wait(pendientes, return_when=asyncio.FIRST_COMPLETED)
            for t in hechas:
                e = t.exception()
                if e is None:
                    r: Sintesis = t.result()
                    return r
                error = e
        assert error is not None
        raise error
    finally:
        for t in pendientes:
            t.cancel()


async def _sintetizar_con_cache(
    motor: MotorDeVoz,
    voz_motor: str,
    voz_id: str,
    texto: str,
    dir_cache: Path,
    respaldo: bool = False,
    ceder: bool = False,
) -> FraseSintetizada:
    clave = clave_cache(texto, voz_id, motor.version)
    mp3 = dir_cache / f"{clave}.mp3"
    meta = dir_cache / f"{clave}.json"
    if mp3.exists() and meta.exists() and mp3.stat().st_size > 0:
        try:
            palabras = [tuple(p) for p in json.loads(meta.read_text(encoding="utf-8"))["palabras"]]
            if not audio_truncado(mp3.stat().st_size, palabras):
                _marcar_uso(mp3, meta)
                return FraseSintetizada(mp3, palabras)
            # (V-01) un MP3 cortado que se guardó antes de 0.4.0: se descarta y se pide otra vez
            log.warning("Caché de voz truncada, se regenera: %s", clave)
        except Exception:
            log.warning("Caché de voz corrupta, se regenera: %s", clave)
    if ceder:
        await ceder_paso()
    s = await (_con_respaldo(motor, texto, voz_motor) if respaldo else motor.sintetizar(texto, voz_motor))
    dir_cache.mkdir(parents=True, exist_ok=True)
    sufijo = uuid.uuid4().hex[:8]
    tmp_mp3 = mp3.with_name(mp3.name + f".{sufijo}.tmp")
    tmp_meta = meta.with_name(meta.name + f".{sufijo}.tmp")
    tmp_mp3.write_bytes(s.audio)
    tmp_meta.write_text(
        json.dumps(
            {"texto": texto, "vozId": voz_id, "motor": motor.version, "palabras": s.palabras}, ensure_ascii=False
        ),
        encoding="utf-8",
    )
    os.replace(tmp_mp3, mp3)
    os.replace(tmp_meta, meta)
    return FraseSintetizada(mp3, s.palabras)


async def _sintetizar_frase(
    motor: MotorDeVoz,
    voz_motor: str,
    voz_id: str,
    lectura: Lectura,
    dir_cache: Path,
    respaldo: bool = False,
    ceder: bool = False,
) -> FraseSintetizada | None:
    """(0.4.0) Sintetiza una frase ya preparada. Una frase en otro idioma o alfabeto va primero con la voz multilingüe
    de edge; si esa no da audio, con la voz elegida (sin las letras que no sabe leer). Si ninguna da audio útil, la
    frase queda muda (None) y el capítulo sigue (V-02): una frase en silencio es mejor que un capítulo muerto."""
    intentos: list[tuple[str, str, Lectura]] = []
    motor_id = voz_id.partition(".")[0]
    if lectura.idioma is not None and motor_id == "edge":
        nombre = voz_multilingue(lectura.idioma, genero_de(voz_id))
        intentos.append((nombre, f"edge.{nombre}", lectura))
    propia = sin_letras_no_latinas(lectura) if lectura.idioma == "otro" else lectura
    if propia.hablable:
        intentos.append((voz_motor, voz_id, propia))
    for nombre, vid, lec in intentos:
        try:
            r = await _sintetizar_con_cache(motor, nombre, vid, lec.texto, dir_cache, respaldo, ceder)
        except FraseSinAudio as e:
            log.warning("Frase sin audio con la voz %s (%s): %r", vid, e.detalle, lec.texto[:80])
            continue
        r.lectura = lec
        return r
    return None


@dataclass
class Parte:
    """Una parte reproducible: PCM de sus frases SIN la pausa final (el cambio de archivo hace de pausa)."""

    n: int
    t0: float
    t1: float = 0.0
    pcm: bytearray = field(default_factory=bytearray)
    con_voz: int = 0


class Ensamblador:
    """Concatena en orden el PCM de las frases con sus pausas, calcula los tiempos exactos y va cerrando partes.

    Se alimenta frase a frase (`agregar`). Cuando una parte llega a su tamaño (o es la última frase con audio),
    la devuelve cerrada para que quien llama la codifique. (0.4.0) La pausa entre dos frases se escribe al llegar la
    siguiente con voz (así una última frase que se queda muda no deja una pausa colgando) y vale la mayor de las
    frases que hay entre medias; el capítulo empieza con SILENCIO_INICIO.
    """

    def __init__(self, frases: list[dict[str, Any]], pcm: BinaryIO, con_audio: set[str], partes: bool = False):
        self.frases = frases
        self.pcm = pcm
        self.muestras = 0
        self.salida: list[dict[str, Any]] = []
        self.ultima_con_audio = max((k for k, f in enumerate(frases) if f["id"] in con_audio), default=-1)
        self.con_partes = partes and self.ultima_con_audio >= 0
        self.parte: Parte | None = Parte(0, 0.0) if self.con_partes else None
        self.n_partes = 0
        self.con_voz_escritas = 0
        self.pausa_pendiente = 0.0

    def _escribir(self, datos: bytes, en_parte: bool) -> None:
        self.pcm.write(datos)
        self.muestras += len(datos) // audio.BYTES_POR_MUESTRA
        if en_parte and self.parte is not None:
            self.parte.pcm.extend(datos)

    def _cerrar_parte(self) -> Parte | None:
        cerrada = self.parte
        if cerrada is None or cerrada.con_voz == 0:
            return None
        cerrada.t1 = self.muestras / audio.FRECUENCIA
        self.n_partes += 1
        self.parte = None
        return cerrada

    def agregar(self, k: int, s: FraseSintetizada | None, datos: bytes | None) -> Parte | None:
        """Añade la frase k (con su audio ya decodificado, o None si no tiene). Devuelve una parte cerrada o None."""
        f = self.frases[k]
        if s is None or datos is None:  # frase sin contenido hablable (separadores, solo una nota al pie…)
            t = round(self.muestras / audio.FRECUENCIA, 3)
            self.salida.append({"id": f["id"], "t0": t, "t1": t, "palabras": []})
            if self.con_voz_escritas:
                self.pausa_pendiente = max(self.pausa_pendiente, pausa_tras(f))
            if k == self.ultima_con_audio:  # se esperaba voz y salió muda: la parte en curso se cierra ya
                return self._cerrar_parte()
            return None
        if len(datos) % 2:
            datos = datos[:-1]
        if self.con_voz_escritas == 0:
            self._escribir(audio.silencio(SILENCIO_INICIO), True)
        else:
            pausa = max(self.pausa_pendiente, PAUSA_ANTES_TITULO if f.get("esTitulo") else 0.0)
            self._escribir(audio.silencio(pausa), self.parte is not None)
            if self.parte is None and self.con_partes:
                self.parte = Parte(self.n_partes, self.muestras / audio.FRECUENCIA)
        datos, palabras_motor = compactar_internos(datos, s.palabras)
        datos, quitado = recortar_silencio(datos, palabras_motor)
        t0 = self.muestras / audio.FRECUENCIA
        self._escribir(datos, True)
        self.con_voz_escritas += 1
        self.pausa_pendiente = pausa_tras(f)
        t1 = self.muestras / audio.FRECUENCIA
        lec = s.lectura
        palabras = alinear_palabras(
            f["texto"],
            f["voz"],
            palabras_motor,
            desplazamiento=t0 - quitado,
            texto_motor=lec.texto if lec else None,
            mapa_motor=lec.mapa if lec else None,
        )
        # las palabras nunca se salen de la frase
        palabras = [[a, b, min(max(x, t0), t1), min(max(y, t0), t1)] for a, b, x, y in palabras]
        self.salida.append({"id": f["id"], "t0": round(t0, 3), "t1": round(t1, 3), "palabras": palabras})
        if self.parte is not None:
            self.parte.con_voz += 1
            if self.parte.con_voz >= tamano_parte(self.parte.n) or k == self.ultima_con_audio:
                return self._cerrar_parte()
        return None

    def cerrar_ultima(self) -> Parte | None:
        """Al acabar: la parte que quedara abierta (la última frase con voz salió muda)."""
        return self._cerrar_parte()

    def terminar(self, capitulo: int, voz_id: str) -> dict[str, Any]:
        if self.muestras == 0:  # nada que leer: silencio corto en vez de un audio vacío que ffmpeg rechaza
            self._escribir(audio.silencio(SILENCIO_SIN_TEXTO), False)
        return {
            "capitulo": capitulo,
            "vozId": voz_id,
            "duracion": round(self.muestras / audio.FRECUENCIA, 3),
            "frases": self.salida,
        }


def ensamblar(
    frases: list[dict[str, Any]],
    sintetizadas: dict[str, FraseSintetizada],
    ruta_pcm: Path,
    decodificar: Callable[[Path], bytes] = audio.decodificar_a_pcm,
    capitulo: int = 0,
    voz_id: str = "",
) -> dict[str, Any]:
    """Concatena el PCM de las frases con pausas y calcula los tiempos exactos. Devuelve el dict de tiempos."""
    with open(ruta_pcm, "wb") as pcm:
        e = Ensamblador(frases, pcm, set(sintetizadas))
        for k, f in enumerate(frases):
            s = sintetizadas.get(f["id"])
            e.agregar(k, s, decodificar(s.ruta_mp3) if s else None)
        return e.terminar(capitulo, voz_id)


class Manifiesto:
    """`cap-NNN.partes.json`: las partes ya escritas y los tiempos de sus frases (contratos §6 bis)."""

    def __init__(self, dir_audio: Path, capitulo: int, voz_id: str, frases: list[dict[str, Any]]):
        self.dir = dir_audio
        self.capitulo = capitulo
        self.voz_id = voz_id
        self.ruta = dir_audio / f"cap-{capitulo:03d}.partes.json"
        self.partes: list[dict[str, Any]] = []
        self.caracteres = [len((f.get("voz") or "").strip()) for f in frases]
        self.total_caracteres = max(1, sum(self.caracteres))

    def estimar(self, segundos: float, frases_hechas: int) -> float:
        """Duración estimada del capítulo con lo que se lleva (proporcional a los caracteres de voz)."""
        hechos = sum(self.caracteres[:frases_hechas])
        if hechos <= 0:
            return round(segundos, 1)
        return round(max(segundos, segundos * self.total_caracteres / hechos), 1)

    def escribir(
        self, frases_salida: list[dict[str, Any]], completo: bool = False, duracion: float | None = None
    ) -> None:
        ultima = self.partes[-1]["t1"] if self.partes else 0.0
        datos = {
            "versionFormato": VERSION_PARTES,
            "capitulo": self.capitulo,
            "vozId": self.voz_id,
            "completo": completo,
            "duracionEstimada": duracion if duracion is not None else self.estimar(ultima, len(frases_salida)),
            "partes": self.partes,
            "frases": frases_salida,
        }
        _escribir_atomico(self.ruta, json.dumps(datos, ensure_ascii=False))


def _idioma_libro(rutas: Rutas, archivo_id: str) -> str | None:
    """Idioma del libro (estructura.json) si no es español y la voz multilingüe lo lee: entonces TODO el libro va con
    esa voz (V-NUEVO-2); si es español (o no se sabe), se buscan frases sueltas en otro idioma. Nunca lanza."""
    try:
        datos = json.loads((rutas.normalizados(archivo_id) / "estructura.json").read_text(encoding="utf-8"))
        idioma = datos.get("idioma")
        return idioma_de_libro(str(idioma)) if idioma else None
    except (OSError, ValueError, AttributeError):
        return None


async def generar_capitulo(
    rutas: Rutas,
    archivo_id: str,
    voz_id: str,
    capitulo: int,
    motor: MotorDeVoz,
    voz_motor: str,
    latido: Callable[[], None] | None = None,
    seguir: Callable[[], bool] | None = None,
    partes: bool = True,
    concurrencia: int | None = None,
    urgente: bool = False,
    pronunciacion: list[tuple[str, str]] | None = None,
) -> float:
    ruta_frases = rutas.frases(archivo_id, capitulo)
    if not ruta_frases.exists():
        raise ErrorDefinitivo(Msj.CAPITULO_INEXISTENTE, capitulo=capitulo)
    datos = json.loads(ruta_frases.read_text(encoding="utf-8"))
    frases = datos["frases"]
    # Un capítulo sin ninguna frase (una página de imagen, una portadilla «Sección 4») no es un error: da el mismo
    # segundo de silencio que uno con solo separadores (DA-11) y el reproductor pasa solo al siguiente. Antes era
    # un ERROR definitivo que paraba la escucha en el iPhone (2026-11-12).

    dir_cache = rutas.cache_voz()
    ultimo_latido = [time.monotonic()]
    fijar = getattr(motor, "fijar_concurrencia", None)
    if concurrencia and fijar is not None:
        fijar(concurrencia)
    idioma = _idioma_libro(rutas, archivo_id)
    reglas = pronunciacion or []

    # (0.4.0) texto que de verdad se lee (C8): números, abreviaturas, URL, emojis, otros idiomas…
    lecturas: dict[str, Lectura] = {}
    for f in frases:
        voz = (f.get("voz") or "").strip()
        if voz and voz not in lecturas:
            lecturas[voz] = preparar_lectura(voz, idioma, reglas)

    # frases con el mismo texto de voz se sintetizan una sola vez
    tareas_por_texto: dict[str, asyncio.Task] = {}
    mudas: list[str] = []

    async def una(f: dict) -> FraseSintetizada | None:
        tarea = tareas_por_texto[f["voz"]]
        r: FraseSintetizada | None = await tarea
        if seguir is not None and not seguir():
            raise TrabajoCancelado(Msj.ARCHIVO_RETIRADO)
        if latido and time.monotonic() - ultimo_latido[0] > 60:
            ultimo_latido[0] = time.monotonic()
            try:
                await asyncio.to_thread(latido)
            except Exception as e:
                log.warning("Latido fallido: %s", e)
        if r is None:
            mudas.append(f["id"])
            if len(mudas) > max(MIN_MUDAS, FRACCION_MUDAS * len(con_voz)):
                # tantas frases sin audio no son cosa del texto: el servicio no responde bien; se reintenta luego
                raise ErrorReintentable(Msj.SERVICIO_VOZ_CAIDO, detalle=f"{len(mudas)} frases sin audio")
        return r

    con_voz = [f for f in frases if (f.get("voz") or "").strip() and lecturas[f["voz"].strip()].hablable]
    # Se crean en orden: el semáforo del motor es FIFO, así las primeras frases se piden antes.
    for k, f in enumerate(con_voz):
        if f["voz"] not in tareas_por_texto:
            respaldo = partes and k < TAMANOS_PARTE[0]  # solo el arranque: lo que se oye primero
            tareas_por_texto[f["voz"]] = asyncio.ensure_future(
                _sintetizar_frase(
                    motor, voz_motor, voz_id, lecturas[f["voz"].strip()], dir_cache, respaldo, ceder=not urgente
                )
            )
    inicio = time.monotonic()
    arranque = ArranqueUrgente()
    try:
        if urgente and partes and con_voz:
            arranque.__enter__()
        duracion = await _sintetizar_y_ensamblar(
            rutas,
            archivo_id,
            voz_id,
            capitulo,
            frases,
            {f["id"] for f in con_voz},
            una,
            inicio,
            seguir,
            partes,
            arranque.terminar,
            clave_volumen(voz_id, idioma),
        )
        if mudas:
            log.warning("Capítulo %d (%s): %d frase(s) quedaron en silencio: %s", capitulo, voz_id, len(mudas), mudas)
        return duracion
    except TrabajoCancelado:
        borrar_audio_capitulo(rutas, archivo_id, voz_id, capitulo)
        raise
    finally:
        arranque.terminar()
        for t in tareas_por_texto.values():  # un fallo a mitad no deja síntesis huérfanas corriendo
            if not t.done():
                t.cancel()
        await asyncio.gather(*tareas_por_texto.values(), return_exceptions=True)


def clave_volumen(voz_id: str, idioma: str | None) -> str:
    """(R2-2) Con qué voz se calibra el volumen: un libro en otro idioma lo lee ENTERO la voz multilingüe de edge, que
    suena distinto (−20 LUFS con la ganancia de Jorge): se calibra aparte y no ensucia la de la voz elegida."""
    if not idioma:
        return voz_id
    return f"edge.{voz_multilingue(idioma, genero_de(voz_id))}"


async def _sintetizar_y_ensamblar(
    rutas: Rutas,
    archivo_id: str,
    voz_id: str,
    capitulo: int,
    frases: list[dict[str, Any]],
    con_voz: set[str],
    una: Callable[[dict], Awaitable[FraseSintetizada | None]],
    inicio: float,
    seguir: Callable[[], bool] | None,
    con_partes: bool,
    al_sonar: Callable[[], None] = lambda: None,
    voz_volumen: str | None = None,
) -> float:
    dir_audio = rutas.audio(archivo_id, voz_id)
    dir_audio.mkdir(parents=True, exist_ok=True)
    base = f"cap-{capitulo:03d}"
    manifiesto = Manifiesto(dir_audio, capitulo, voz_id, frases)
    primera_parte: float | None = None
    voz_volumen = voz_volumen or voz_id
    ganancia = volumen.ganancia(rutas.cache_voz(), voz_volumen)
    with tempfile.TemporaryDirectory(prefix="bah-voz-") as tmp:
        ruta_pcm = Path(tmp) / "capitulo.raw"
        with open(ruta_pcm, "wb") as pcm:
            e = Ensamblador(frases, pcm, con_voz, partes=con_partes)
            for k, f in enumerate(frases):
                s = await una(f) if f["id"] in con_voz else None
                datos = await asyncio.to_thread(audio.decodificar_a_pcm, s.ruta_mp3) if s else None
                cerradas = [e.agregar(k, s, datos)]
                if k == len(frases) - 1:
                    cerradas.append(e.cerrar_ultima())
                for cerrada in cerradas:
                    if cerrada is None:
                        continue
                    await _escribir_parte(cerrada, Path(tmp), dir_audio, capitulo, manifiesto, e.salida, ganancia)
                    if primera_parte is None:
                        al_sonar()  # ya suena: las precargas pueden seguir
                        primera_parte = time.monotonic() - inicio
                        log.info("Capítulo %d (%s): primera parte lista en %.1fs", capitulo, voz_id, primera_parte)
            tiempos = e.terminar(capitulo, voz_id)
        log.info(
            "Capítulo %d (%s): %d frases sintetizadas y ensambladas en %.1fs (%d partes)",
            capitulo,
            voz_id,
            len(con_voz),
            time.monotonic() - inicio,
            len(manifiesto.partes),
        )
        duracion = float(tiempos["duracion"])
        # (0.4.0) volumen −18 LUFS (V-05) y la 2x desde el PCM (V-14), en una pasada; envolvente para la onda (C7)
        ganancia = await asyncio.to_thread(
            volumen.ajustar, ruta_pcm, duracion, rutas.cache_voz(), voz_volumen, ganancia
        )
        tiempos["versionAudio"] = VERSION_AUDIO
        tiempos["envolvente"] = {
            "hz": ENVOLVENTE_HZ,
            "v": await asyncio.to_thread(audio.envolvente, ruta_pcm, ENVOLVENTE_HZ),
        }
        # (auditoría 2026-12) 1x, 2x y tiempos se preparan con nombre temporal y se publican seguidos: al
        # regenerar un capítulo que ya sonaba, antes se servía durante segundos el audio nuevo con los tiempos
        # viejos (el resaltado iba desfasado). Si algo falla, los temporales se borran.
        marca = uuid.uuid4().hex[:8]
        nuevo_1x = dir_audio / f"{base}.{marca}.tmp.m4a"
        nuevo_2x = dir_audio / f"{base}-2x.{marca}.tmp.m4a"
        nuevos_tiempos = dir_audio / f"{base}.tiempos.json.{marca}.tmp"
        try:
            await asyncio.to_thread(audio.codificar_1x_y_2x, ruta_pcm, nuevo_1x, nuevo_2x, ganancia, duracion)
            nuevos_tiempos.write_text(json.dumps(tiempos, ensure_ascii=False), encoding="utf-8")
            os.replace(nuevo_1x, dir_audio / f"{base}.m4a")
            os.replace(nuevo_2x, dir_audio / f"{base}-2x.m4a")
            os.replace(nuevos_tiempos, dir_audio / f"{base}.tiempos.json")
        finally:
            for resto in (nuevo_1x, nuevo_2x, nuevos_tiempos):
                resto.unlink(missing_ok=True)
    if manifiesto.partes:
        manifiesto.escribir(tiempos["frases"], completo=True, duracion=duracion)
    if seguir is not None and not seguir():
        raise TrabajoCancelado(Msj.ARCHIVO_RETIRADO)
    return duracion


async def _escribir_parte(
    parte: Parte,
    tmp: Path,
    dir_audio: Path,
    capitulo: int,
    manifiesto: Manifiesto,
    frases_salida: list[dict[str, Any]],
    ganancia: float | None = None,
) -> None:
    """Codifica una parte y la anuncia en el manifiesto. Un fallo aquí no tumba el capítulo (solo se pierde la
    escucha anticipada: el capítulo entero sigue generándose)."""
    nombre = nombre_parte(capitulo, parte.n)
    try:
        raw = tmp / f"parte-{parte.n:03d}.raw"
        raw.write_bytes(bytes(parte.pcm))
        await asyncio.to_thread(audio.codificar_m4a, raw, dir_audio / nombre, ganancia)
        raw.unlink(missing_ok=True)
        manifiesto.partes.append({"n": parte.n, "archivo": nombre, "t0": round(parte.t0, 3), "t1": round(parte.t1, 3)})
        manifiesto.escribir(list(frases_salida))
    except Exception:
        log.warning("No se pudo escribir la parte %s (el capítulo sigue)", nombre, exc_info=True)
    finally:
        parte.pcm = bytearray()


def borrar_audio_capitulo(rutas: Rutas, archivo_id: str, voz_id: str, capitulo: int) -> None:
    """Borra el audio de un capítulo (1x, 2x, tiempos, partes y temporales) y las carpetas que queden vacías."""
    dir_audio = rutas.audio(archivo_id, voz_id)
    if not dir_audio.is_dir():
        return
    for f in dir_audio.glob(f"cap-{capitulo:03d}[.-]*"):
        try:
            f.unlink()
        except OSError:
            log.warning("No se pudo borrar %s", f, exc_info=True)
    for d in (dir_audio, dir_audio.parent):
        try:
            d.rmdir()  # solo si está vacía
        except OSError:
            break


def limpiar_partes_viejas(rutas: Rutas, minutos: float = 30, ahora: float | None = None) -> int:
    """Borra las partes (y su manifiesto) de los capítulos cuyo manifiesto no se toca desde hace `minutos`: ya
    están enteros (o su generación murió y se rehará). Nunca lanza. Devuelve cuántos capítulos limpió."""
    raiz = rutas.raiz / "audio"
    limite = (time.time() if ahora is None else ahora) - minutos * 60
    n = 0
    try:
        manifiestos = list(raiz.glob("*/*/cap-*.partes.json"))
    except OSError:
        return 0
    for m in manifiestos:
        try:
            if m.stat().st_mtime > limite:
                continue
            base = m.name[: -len(".partes.json")]
            for p in m.parent.glob(f"{base}.parte-*.m4a"):
                p.unlink(missing_ok=True)
            m.unlink(missing_ok=True)
            n += 1
        except FileNotFoundError:
            # (0.7.2, QA-03) otro hilo de voz (voz y voz-urgente) limpió este capítulo entre el glob y el stat: es
            # justo el estado que se buscaba, no un fallo.
            continue
        except OSError:
            log.warning("No se pudieron limpiar las partes de %s", m, exc_info=True)
    if n:
        log.info("Partes de %d capítulo(s) ya enteros borradas", n)
    return n
