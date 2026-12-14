"""Anbindung Texterkennung (Stufe E): Zustand über die KiZentrale und Lesen einer Seite gegen eine Attrappe
über httpx.MockTransport."""

from __future__ import annotations

import json
from collections.abc import AsyncIterator
from dataclasses import dataclass, field
from pathlib import Path

import httpx
import pytest
from conftest import einstellungen_fuer

from markdowncraft_sync.anbindungen import anbindungen_aus
from markdowncraft_sync.api import erzeuge_app
from markdowncraft_sync.einstellungen import Einstellungen

SCHLUESSEL = "ls-schluessel-markdowncraft"
ADRESSE = "https://kizentrale.test"
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
WEG = "/api/v1/anbindungen/texterkennung/erkennen"

ERKANNT = {
    "breite": 1240,
    "hoehe": 1754,
    "texte": [
        {"text": "Bauanleitung", "rahmen": {"x": 0.1, "y": 0.05, "b": 0.4, "h": 0.03}, "sicherheit": 1.0, "alternativen": ["Bauanleitunq"]},
        {"text": "Das Gefalle", "rahmen": {"x": 0.1, "y": 0.1, "b": 0.5, "h": 0.02}, "sicherheit": 0.5, "alternativen": ["Das Gefälle"], "neu": 1},
    ],
    "gesichter": [],
    "codes": [],
    "ms": 640.0,
}


@dataclass
class KiZentraleAttrappe:
    weg: bool = False
    erlaubt: bool = True
    ohne_dienst: bool = False
    antwort: httpx.Response | None = None
    anfragen: list[httpx.Request] = field(default_factory=list)

    async def __call__(self, anfrage: httpx.Request) -> httpx.Response:
        self.anfragen.append(anfrage)
        if self.weg:
            raise httpx.ConnectError("keine Verbindung", request=anfrage)
        if anfrage.headers.get("authorization") != f"Bearer {SCHLUESSEL}":
            return httpx.Response(401, json={"error": {"code": "unbekannter_schluessel", "message": "Schlüssel fehlt."}})
        pfad = anfrage.url.path
        if pfad == "/v1/dienste":
            dienste = [] if self.ohne_dienst else [{"kennung": "bild-erkennen", "zustand": "aus", "rechner": ["Mac 128 GB"], "aufruf_erlaubt": self.erlaubt}]
            return httpx.Response(200, json={"data": [{"kennung": "handschrift-erkennen", "aufruf_erlaubt": True}, *dienste]})
        if pfad == "/v1/dienste/bild-erkennen/erkennen":
            return self.antwort if self.antwort is not None else httpx.Response(200, json=ERKANNT)
        return httpx.Response(404, json={"error": {"code": "nicht_gefunden", "message": "Not Found"}})


@dataclass
class Aufbau:
    client: httpx.AsyncClient
    attrappe: KiZentraleAttrappe


@pytest.fixture
async def aufbau(tmp_path: Path) -> AsyncIterator[Aufbau]:
    attrappe = KiZentraleAttrappe()
    e = einstellungen_fuer(tmp_path, kizentrale_adresse=ADRESSE, kizentrale_schluessel=SCHLUESSEL, texterkennung_hoechstens_mb=0.001)
    app = erzeuge_app(e, fabrik=lambda _: [], anbindungs_fabrik=lambda e: anbindungen_aus(e, httpx.MockTransport(attrappe)))
    async with app.router.lifespan_context(app):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app), base_url="http://markdowncraft.test") as client:
            yield Aufbau(client, attrappe)


async def _zustand(client: httpx.AsyncClient) -> dict[str, object]:
    r = await client.post("/api/v1/anbindungen/texterkennung/pruefen")
    assert r.status_code == 200, r.text
    return r.json()


async def test_bereit_wenn_die_kizentrale_den_dienst_erlaubt(aufbau: Aufbau) -> None:
    z = await _zustand(aufbau.client)
    assert z["bereit"] is True and "Mac 128 GB" in str(z["meldung"])


async def test_nicht_bereit_ohne_erlaubnis_oder_dienst(aufbau: Aufbau) -> None:
    aufbau.attrappe.erlaubt = False
    z = await _zustand(aufbau.client)
    assert z["bereit"] is False and "bild_erkennen" in str(z["meldung"])
    aufbau.attrappe.erlaubt, aufbau.attrappe.ohne_dienst = True, True
    z = await _zustand(aufbau.client)
    assert z["bereit"] is False and "kennt den Dienst bild-erkennen nicht" in str(z["meldung"])


async def test_liest_eine_seite_ueber_die_kizentrale(aufbau: Aufbau) -> None:
    r = await aufbau.client.post(WEG, content=PNG, headers={"Content-Type": "image/png"}, params={"sprachen": "de-DE"})
    assert r.status_code == 200, r.text
    daten = r.json()
    assert daten["breite"] == 1240 and [z["text"] for z in daten["zeilen"]] == ["Bauanleitung", "Das Gefalle"]
    assert daten["zeilen"][1]["alternativen"] == ["Das Gefälle"] and "neu" not in daten["zeilen"][1]
    gesendet = aufbau.attrappe.anfragen[-1]
    assert gesendet.url.path == "/v1/dienste/bild-erkennen/erkennen"
    rumpf = gesendet.content
    assert b'name="bild"' in rumpf and PNG in rumpf
    auftrag = json.loads(rumpf.split(b'name="auftrag"\r\n\r\n')[1].split(b"\r\n")[0])
    assert auftrag == {"sprachen": ["de-DE"], "texte": True, "gesichter": False, "codes": False, "genau": True}


async def test_weist_anderes_als_bilder_ab_ohne_die_kizentrale(aufbau: Aufbau) -> None:
    vorher = len(aufbau.attrappe.anfragen)
    r = await aufbau.client.post(WEG, content=b"%PDF-1.7 kein Bild", headers={"Content-Type": "image/png"})
    assert r.status_code == 422 and "kein Bild" in r.json()["meldung"]
    r = await aufbau.client.post(WEG, content=PNG, params={"sprachen": "deutsch"})
    assert r.status_code == 422
    assert len(aufbau.attrappe.anfragen) == vorher


async def test_zu_grosses_bild_wird_ungelesen_abgewiesen(aufbau: Aufbau) -> None:
    r = await aufbau.client.post(WEG, content=PNG + b"\x00" * 4096, headers={"Content-Type": "image/png"})
    assert r.status_code == 413 and "Qualität und Größe" in r.json()["meldung"]


async def test_ablehnungen_kommen_als_eigene_saetze(aufbau: Aufbau) -> None:
    aufbau.attrappe.antwort = httpx.Response(422, json={"error": {"code": "bild_fehler", "message": "intern: /pfad/am/mac"}})
    r = await aufbau.client.post(WEG, content=PNG)
    assert r.status_code == 422 and r.json()["meldung"] == "Die Texterkennung kann dieses Bild nicht lesen. Die Seite bleibt, wie sie ist."
    aufbau.attrappe.antwort = httpx.Response(503, json={"error": {"code": "rechner_schlaeft", "message": "Mac schläft"}})
    r = await aufbau.client.post(WEG, content=PNG)
    assert r.status_code == 503 and "schläft" in r.json()["meldung"]
    aufbau.attrappe.antwort = httpx.Response(200, json={"breite": 1, "texte": "kaputt"})
    r = await aufbau.client.post(WEG, content=PNG)
    assert r.status_code == 502


async def test_ohne_verbindung_sagt_es_das(aufbau: Aufbau) -> None:
    aufbau.attrappe.weg = True
    r = await aufbau.client.post(WEG, content=PNG)
    assert r.status_code == 503 and "nicht erreichbar (keine Verbindung)" in r.json()["meldung"]


def test_sprachen_der_einstellungen_werden_geprueft(tmp_path: Path) -> None:
    assert Einstellungen(_env_file=None, texterkennung_sprachen="de-DE, en-US").texterkennung_sprachen
    with pytest.raises(ValueError):
        Einstellungen(_env_file=None, texterkennung_sprachen="Deutsch")
