"""Auditoría 2026-12: barrido de temporales al arrancar y codificadores que no dejan restos."""

import os
import uuid

import pytest

from app.cola import restos
from app.config.rutas import Rutas
from app.voz import audio


def test_barrer_restos_solo_borra_temporales_exactos(tmp_path):
    rutas = Rutas(tmp_path)
    libro = str(uuid.uuid4())
    norm = tmp_path / "normalizados"
    (norm / libro).mkdir(parents=True)
    (norm / libro / "libro.epub").write_text("bueno")
    (norm / f"{libro}.tmp" / "frases").mkdir(parents=True)
    (norm / f"{libro}.viejo").mkdir()
    (norm / "no-es-uuid.tmp").mkdir()  # no encaja: se queda
    voz = tmp_path / "audio" / libro / "edge.es-ES-AlvaroNeural"
    voz.mkdir(parents=True)
    for nombre in ("cap-001.m4a", "cap-001-2x.m4a", "cap-001.tiempos.json"):
        (voz / nombre).write_text("audio bueno")
    (voz / "cap-001.1a2b3c4d.tmp.m4a").write_text("a medias")
    (voz / "cap-002-2x.deadbeef.tmp.m4a").write_text("a medias")
    (voz / "cap-003.tiempos.json.0badf00d.tmp").write_text("a medias")
    tmp = tmp_path / "tmp"
    tmp.mkdir()
    vieja = tmp / "subida-123.part"
    reciente = tmp / "subida-456.part"
    vieja.write_text("x")
    reciente.write_text("y")
    ahora = 1_000_000_000.0
    os.utime(vieja, (ahora - 2 * restos.UN_DIA, ahora - 2 * restos.UN_DIA))
    os.utime(reciente, (ahora - 60, ahora - 60))
    originales = tmp_path / "originales" / libro
    originales.mkdir(parents=True)
    (originales / "original.epub.tmp").write_text("un original nunca se toca")

    assert restos.barrer_restos(rutas, ahora=ahora) == 6

    assert (norm / libro / "libro.epub").read_text() == "bueno"
    assert not (norm / f"{libro}.tmp").exists() and not (norm / f"{libro}.viejo").exists()
    assert (norm / "no-es-uuid.tmp").is_dir()
    assert sorted(p.name for p in voz.iterdir()) == ["cap-001-2x.m4a", "cap-001.m4a", "cap-001.tiempos.json"]
    assert not vieja.exists() and reciente.exists()
    assert (originales / "original.epub.tmp").exists()
    assert restos.barrer_restos(rutas, ahora=ahora) == 0


def test_barrer_restos_sin_carpetas_no_falla(tmp_path):
    assert restos.barrer_restos(Rutas(tmp_path / "no-existe")) == 0


def test_codificador_que_falla_no_deja_temporales(tmp_path, monkeypatch):
    pcm = tmp_path / "voz.pcm"
    pcm.write_bytes(b"\0" * 4800)
    salida = tmp_path / "cap-001.m4a"

    def falla(args, entrada=None, tiempo=600):
        destino = args[-1]
        with open(destino, "wb") as f:
            f.write(b"a medias")
        raise audio.ErrorAudio(audio.Msj.ERROR_AUDIO, detalle="ffmpeg murió")

    monkeypatch.setattr(audio, "_ejecutar", falla)
    with pytest.raises(audio.ErrorAudio):
        audio.codificar_m4a(pcm, salida)
    assert sorted(p.name for p in tmp_path.iterdir()) == ["voz.pcm"]


def test_reconversion_a_medio_publicar_no_cuenta_como_libro_retirado(tmp_path):
    from app.cola.trabajador import normalizado_presente

    rutas = Rutas(tmp_path)
    libro = str(uuid.uuid4())
    assert not normalizado_presente(rutas, libro)  # nunca convertido o retirado
    (tmp_path / "normalizados" / f"{libro}.viejo").mkdir(parents=True)
    assert normalizado_presente(rutas, libro)  # entre los dos os.replace de una reconversión
    (tmp_path / "normalizados" / f"{libro}.viejo").rename(tmp_path / "normalizados" / libro)
    assert normalizado_presente(rutas, libro)
