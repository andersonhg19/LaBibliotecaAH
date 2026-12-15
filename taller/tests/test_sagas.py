"""(0.7.0) La saga del OPF: EPUB3 belongs-to-collection (con group-position) o calibre:series (con series_index)."""

from __future__ import annotations

from lxml import etree

from app.conversion.desde_epub import _metadatos, _numero_saga
from app.dominio.modelo import Libro

OPF = (
    '<package xmlns="http://www.idpf.org/2007/opf" xmlns:dc="http://purl.org/dc/elements/1.1/" version="3.0">'
    "<metadata><dc:title>La casa del faro</dc:title>{extra}</metadata></package>"
)


def metadatos(extra: str) -> dict:
    libro = Libro()
    _metadatos(etree.fromstring(OPF.format(extra=extra).encode()), libro)
    return libro.metadatos


def test_belongs_to_collection_con_su_numero():
    md = metadatos(
        '<meta property="belongs-to-collection" id="c1">  Saga   del faro </meta>'
        '<meta refines="#c1" property="collection-type">series</meta>'
        '<meta refines="#c1" property="group-position">3</meta>'
    )
    assert md["saga"] == "Saga del faro" and md["numeroSaga"] == "3"


def test_una_coleccion_que_no_es_serie_no_es_saga():
    md = metadatos(
        '<meta property="belongs-to-collection" id="c1">Clásicos de bolsillo</meta>'
        '<meta refines="#c1" property="collection-type">set</meta>'
    )
    assert "saga" not in md


def test_calibre_series_con_indice_decimal():
    md = metadatos(
        '<meta name="calibre:series" content="Saga del faro"/><meta name="calibre:series_index" content="1.50"/>'
    )
    assert md["saga"] == "Saga del faro" and md["numeroSaga"] == "1.5"


def test_calibre_series_sin_indice_y_sin_saga():
    assert metadatos('<meta name="calibre:series" content="Saga del faro"/>')["numeroSaga"] is None
    assert "saga" not in metadatos("")


def test_numero_de_saga():
    assert _numero_saga("2.0") == "2" and _numero_saga("1,5") == "1.5" and _numero_saga(" 12 ") == "12"
    assert _numero_saga("-1") is None and _numero_saga("12345") is None and _numero_saga("dos") is None
    assert _numero_saga(None) is None
