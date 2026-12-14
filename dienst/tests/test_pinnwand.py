"""Anbindung Pinnwand: Zustand gegen eine Attrappe über httpx.MockTransport."""

from __future__ import annotations

import httpx

from markdowncraft_sync.anbindungen import Pinnwand


def _pinnwand(antwort: httpx.Response | Exception, adresse: str = "https://pinnwand.test/") -> Pinnwand:
    def beantworten(anfrage: httpx.Request) -> httpx.Response:
        assert str(anfrage.url) == "https://pinnwand.test/"
        if isinstance(antwort, Exception):
            raise antwort
        return antwort

    return Pinnwand(adresse, pruefen_s=1, transport=httpx.MockTransport(beantworten))


def test_ohne_adresse_aus() -> None:
    p = Pinnwand("", pruefen_s=1)
    info = p.info()
    assert not p.eingerichtet and not info.bereit
    assert "MARKDOWNCRAFT_PINNWAND_ADRESSE" in info.meldung


async def test_bereit_wenn_eine_pinnwand_antwortet() -> None:
    p = _pinnwand(httpx.Response(200, text="<html><head><title>Pinnwand</title></head></html>"))
    info = await p.pruefen()
    assert info.bereit and info.erreichbar
    assert info.adresse == "https://pinnwand.test"


async def test_andere_seite_ist_nicht_bereit() -> None:
    info = await _pinnwand(httpx.Response(200, text="<title>Etwas anderes</title>")).pruefen()
    assert not info.bereit and "keine Pinnwand" in info.meldung


async def test_keine_antwort() -> None:
    info = await _pinnwand(httpx.ConnectError("weg")).pruefen()
    assert not info.erreichbar and "antwortet nicht" in info.meldung
