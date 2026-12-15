"""(0.7.2) Mantenimiento: poda de la caché de voz, purga de la cola, medida del audio y limpieza concurrente."""

import asyncio
import os
import threading
import time

from app.cola import repositorio as R
from app.cola.mantenimiento import Mantenimiento, mantener, medir_audio, podar_cache_voz
from app.config.rutas import Rutas
from app.voz import capitulo as C

SHA = "a" * 40
OTRA = "b" * 40
DIA = 24 * 3600


def _escribir(p, contenido=b"x" * 100, edad_dias=0.0):
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_bytes(contenido)
    t = time.time() - edad_dias * DIA
    os.utime(p, (t, t))
    return p


def test_la_poda_borra_frases_sin_usar_y_conserva_las_recientes(tmp_path):
    rutas = Rutas(tmp_path)
    cache = rutas.cache_voz()
    viejas = [_escribir(cache / f"{SHA}.mp3", edad_dias=61), _escribir(cache / f"{SHA}.json", edad_dias=61)]
    nuevas = [_escribir(cache / f"{OTRA}.mp3", edad_dias=10), _escribir(cache / f"{OTRA}.json", edad_dias=10)]
    r = podar_cache_voz(rutas, dias=60)
    assert r.borrados == 2 and r.bytes_liberados == 200 and r.conservados == 2 and r.completa
    assert not any(p.exists() for p in viejas)
    assert all(p.exists() for p in nuevas)


def test_la_poda_nunca_toca_la_calibracion_ni_nombres_ajenos_ni_otras_carpetas(tmp_path):
    rutas = Rutas(tmp_path)
    cache = rutas.cache_voz()
    intocables = [
        _escribir(cache / "volumen.json", edad_dias=400),
        _escribir(cache / "notas.txt", edad_dias=400),
        _escribir(cache / f"{SHA}.m4a", edad_dias=400),
        _escribir(tmp_path / "audio" / "arch" / "voz" / "cap-000.m4a", edad_dias=400),
        _escribir(tmp_path / "originales" / "libro.epub", edad_dias=400),
    ]
    (cache / "subcarpeta").mkdir()
    r = podar_cache_voz(rutas, dias=60)
    assert r.borrados == 0
    assert all(p.exists() for p in intocables)


def test_los_temporales_a_medias_se_van_al_dia_aunque_la_caché_dure_más(tmp_path):
    rutas = Rutas(tmp_path)
    cache = rutas.cache_voz()
    viejo = _escribir(cache / f"{SHA}.mp3.1a2b3c4d.tmp", edad_dias=2)
    reciente = _escribir(cache / f"{OTRA}.json.1a2b3c4d.tmp", edad_dias=0.1)
    podar_cache_voz(rutas, dias=60)
    assert not viejo.exists() and reciente.exists()


def test_la_poda_se_corta_con_el_tope_de_tiempo_y_lo_dice(tmp_path):
    rutas = Rutas(tmp_path)
    for i in range(5):
        _escribir(rutas.cache_voz() / f"{i:040x}.mp3", edad_dias=90)
    r = podar_cache_voz(rutas, dias=60, tope_seg=-1)
    assert not r.completa and r.borrados == 0


def test_sin_carpeta_de_caché_no_falla(tmp_path):
    r = podar_cache_voz(Rutas(tmp_path), dias=60)
    assert r.borrados == 0 and r.completa


def test_reutilizar_una_frase_de_la_caché_la_marca_como_usada(tmp_path):
    texto, voz, version = "Hola.", "edge.prueba", "v1"
    clave = C.clave_cache(texto, voz, version)
    mp3 = _escribir(tmp_path / f"{clave}.mp3", b"\xff" * 4000, edad_dias=59)
    meta = tmp_path / f"{clave}.json"
    meta.write_text('{"palabras": [["Hola", 0.0, 0.4]]}', encoding="utf-8")
    t = time.time() - 59 * DIA
    os.utime(meta, (t, t))

    class Motor:
        version = "v1"

        async def sintetizar(self, *_a):  # pragma: no cover - no debe llamarse
            raise AssertionError("debía salir de la caché")

    s = asyncio.run(C._sintetizar_con_cache(Motor(), "x", voz, texto, tmp_path))
    assert s.ruta_mp3 == mp3
    assert time.time() - mp3.stat().st_mtime < 60 and time.time() - meta.stat().st_mtime < 60
    r = podar_cache_voz(Rutas(tmp_path.parent), dias=60)  # otra carpeta: solo comprueba que no explota
    assert r.borrados == 0


def test_medir_audio_suma_sin_borrar(tmp_path):
    rutas = Rutas(tmp_path)
    a = _escribir(tmp_path / "audio" / "a1" / "edge.v" / "cap-000.m4a", b"1" * 300, edad_dias=500)
    _escribir(tmp_path / "audio" / "a1" / "edge.v" / "cap-001.m4a", b"1" * 200)
    assert medir_audio(rutas) == (2, 500)
    assert a.exists()
    assert medir_audio(Rutas(tmp_path / "vacia")) == (0, 0)


class RepoPurga:
    def __init__(self, falla=False):
        self.llamadas: list[int] = []
        self.cerrado = 0
        self.falla = falla

    def purgar_hechos(self, dias):
        if self.falla:
            raise RuntimeError("sin base de datos")
        self.llamadas.append(dias)
        return 7

    def cerrar(self):
        self.cerrado += 1


def test_una_pasada_poda_purga_y_mide(tmp_path):
    rutas = Rutas(tmp_path)
    _escribir(rutas.cache_voz() / f"{SHA}.mp3", edad_dias=70)
    _escribir(tmp_path / "audio" / "a" / "v" / "cap-000.m4a", b"1" * 10)
    repo = RepoPurga()
    cifras = mantener(rutas, lambda: repo, dias_cache_voz=60, dias_trabajos_hechos=90)
    assert cifras["cache_borrados"] == 1 and cifras["trabajos_purgados"] == 7
    assert cifras["audio_archivos"] == 1 and cifras["audio_bytes"] == 10
    assert repo.llamadas == [90] and repo.cerrado == 1


def test_una_pasada_nunca_lanza_aunque_falle_la_base_de_datos(tmp_path):
    repo = RepoPurga(falla=True)
    cifras = mantener(Rutas(tmp_path), lambda: repo, dias_cache_voz=60, dias_trabajos_hechos=90)
    assert "trabajos_purgados" not in cifras and repo.cerrado == 1


def test_el_hilo_espera_el_retraso_y_luego_repite(tmp_path):
    parar = threading.Event()
    repo = RepoPurga()
    h = Mantenimiento(Rutas(tmp_path), lambda: repo, 60, 90, intervalo_seg=0.05, parar=parar, retraso_seg=0.05)
    h.start()
    time.sleep(0.4)
    parar.set()
    h.join(timeout=2)
    assert h.pasadas >= 2 and not h.is_alive()


def test_la_purga_de_la_cola_solo_borra_hechos_viejos():
    sql = R.SQL_PURGAR_HECHOS
    assert sql.startswith("DELETE FROM bah_lib_trabajo WHERE estado='HECHO'")
    for estado in ("PENDIENTE", "EN_CURSO", "ERROR"):
        assert estado not in sql
    assert "make_interval(days => %(dias)s)" in sql


def test_limpiar_partes_ignora_lo_que_otro_hilo_ya_borro_sin_avisar(tmp_path, monkeypatch, caplog):
    rutas = Rutas(tmp_path)
    dir_audio = tmp_path / "audio" / "a1" / "edge.v"
    m = _escribir(dir_audio / "cap-000.partes.json", b"{}", edad_dias=1)
    _escribir(dir_audio / "cap-000.parte-000.m4a", edad_dias=1)
    original = type(m).stat

    def stat_que_desaparece(self, *a, **k):
        if self.name.endswith(".partes.json"):
            raise FileNotFoundError(self)
        return original(self, *a, **k)

    monkeypatch.setattr(type(m), "stat", stat_que_desaparece)
    with caplog.at_level("WARNING"):
        assert C.limpiar_partes_viejas(rutas) == 0
    assert not [r for r in caplog.records if r.levelname == "WARNING"]
