"""Anbindung Tonnotizen: Liste, Text, Ton, Aufnehmen und Verwalten gegen eine Attrappe der Vertonung."""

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

SCHLUESSEL = "kw-app-schluessel-markdowncraft"
WEG = "/api/v1/anbindungen/tonnotizen"
A = "11111111-0000-4000-8000-000000000001"
T = "22222222-0000-4000-8000-000000000001"
NUR_TEXT = "33333333-0000-4000-8000-000000000001"
TON = b"RIFF" + bytes(range(96))


def _notiz(kennung: str, name: str, **mehr: object) -> dict[str, object]:
    return {"id": kennung, "name": name, "ordner": "", "art": "ton", "groesse": 100, "dauer_s": 84.0, "geaendert_am": "2026-12-25T08:00:00Z",
            "aufgenommen_am": "2026-10-30T10:28:00Z",
            "transkript_id": None, "anfang": "", "verwendet": [], "auftrag": None, "fundstellen": 0, **mehr}


@dataclass
class Vertonung:
    weg: bool = False
    text_geht: bool = True
    status: int | None = None
    rufe: list[tuple[str, str]] = field(default_factory=list)
    angekommen: bytes = b""
    kopf: str = ""
    notizen: dict[str, dict[str, object]] = field(default_factory=lambda: {
        A: _notiz(A, "Einkauf", transkript_id=T, anfang="Milch und Brot."),
        NUR_TEXT: _notiz(NUR_TEXT, "Nur Text", art="text", transkript_id=NUR_TEXT),
    })

    async def __call__(self, anfrage: httpx.Request) -> httpx.Response:
        if self.weg:
            raise httpx.ConnectError("keine Verbindung", request=anfrage)
        if anfrage.headers.get("authorization") != f"Bearer {SCHLUESSEL}":
            return httpx.Response(401, json={"detail": "Unbekannter Schlüssel"})
        pfad, methode = anfrage.url.path.removeprefix("/api/v1"), anfrage.method
        self.rufe.append((methode, pfad))
        if self.status:
            return httpx.Response(self.status, json={"detail": "geheim /daten/x"})
        if (methode, pfad) == ("GET", "/notizen"):
            suche = anfrage.url.params.get("suche", "")
            treffer = [n for n in self.notizen.values() if suche in str(n["name"])]
            return httpx.Response(200, json={"gesamt": len(treffer), "alle": len(self.notizen), "ohne_text": 0, "ordner": [{"ordner": "Ideen", "anzahl": 1}], "eintraege": treffer})
        if (methode, pfad) == ("POST", "/aufnahmen"):
            self.angekommen, self.kopf = await anfrage.aread(), anfrage.headers["content-type"]
            neu = "44444444-0000-4000-8000-000000000001"
            self.notizen[neu] = _notiz(neu, anfrage.url.params["name"].rpartition(".")[0], groesse=len(self.angekommen), ordner=anfrage.url.params["ordner"])
            return httpx.Response(201, json={"id": neu, "name": anfrage.url.params["name"]})
        if (methode, pfad) == ("POST", "/transkribieren"):
            if not self.text_geht:
                return httpx.Response(503, json={"detail": "Hördienst aus"})
            self.notizen[json.loads(anfrage.content)["quelle_id"]]["auftrag"] = {"id": T, "zustand": "wartet", "fortschritt": None, "schritt": None, "phase": None}
            return httpx.Response(201, json={"id": T})
        if pfad == f"/transkripte/{T}" and methode == "GET":
            return httpx.Response(200, json={"id": T, "transkript": {
                "sprecher": [{"kennung": "S1", "name": "Eva"}],
                "segmente": [{"start": 0.0, "ende": 2.5, "sprecher": "S1", "text": "Milch und Brot.", "woerter": []}, {"start": 2.5, "ende": 4, "sprecher": None, "text": "Fertig."}]}})
        if pfad == f"/inhalt/aufnahmen/{A}/ton":
            if anfrage.headers.get("range") == "bytes=4-7":
                return httpx.Response(206, content=TON[4:8], headers={"content-type": "audio/wav", "content-range": f"bytes 4-7/{len(TON)}", "accept-ranges": "bytes"})
            return httpx.Response(200, content=TON, headers={"content-type": "audio/wav", "accept-ranges": "bytes", "x-intern": "geheim"})
        if pfad == f"/inhalt/aufnahmen/{A}/wellenform":
            return httpx.Response(200, json=[0, 50, 100])
        if pfad.startswith("/aufnahmen/") and pfad.endswith("/fortsetzen"):
            self.angekommen = await anfrage.aread()
            return httpx.Response(201, json={"id": T})
        if methode == "DELETE" and pfad.split("/")[1] in ("aufnahmen", "transkripte"):
            self.notizen.pop(pfad.split("/")[2])
            return httpx.Response(204)
        if pfad == "/notizen/ordner":
            return httpx.Response(201, json={"ordner": "Ideen"}) if methode == "POST" else httpx.Response(409, json={"detail": "nicht leer"})
        if pfad.endswith("/verwendung"):
            return httpx.Response(200, json=[{"app": "MarkdownCraft", **s} for s in json.loads(anfrage.content)["seiten"]])
        n = self.notizen.get(pfad.removeprefix("/notizen/"))
        if n is None:
            return httpx.Response(404, json={"detail": "weg"})
        if methode == "PATCH":
            n.update(json.loads(anfrage.content))
        return httpx.Response(200, json=n)


Aufbau = tuple[httpx.AsyncClient, Vertonung]


@pytest.fixture
async def aufbau(tmp_path: Path) -> AsyncIterator[Aufbau]:
    vertonung = Vertonung()
    e = einstellungen_fuer(tmp_path, vertonung_adresse="https://stimme.test", cloud_schluessel=SCHLUESSEL, tonnotizen_hoechstens_mb=0.001)
    app = erzeuge_app(e, fabrik=lambda _: [], anbindungs_fabrik=lambda e: anbindungen_aus(e, httpx.MockTransport(vertonung)))
    async with app.router.lifespan_context(app):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app), base_url="http://markdowncraft.test") as client:
            yield client, vertonung


async def test_eigene_karte_mit_zustand(aufbau: Aufbau) -> None:
    client, vertonung = aufbau
    z = (await client.post(f"{WEG}/pruefen")).json()
    assert z["bereit"] is True and "2 Notizen" in z["meldung"]
    vertonung.weg = True
    z = (await client.post(f"{WEG}/pruefen")).json()
    assert z["bereit"] is False and "nachgereicht" in z["meldung"]


async def test_liste_und_text(aufbau: Aufbau) -> None:
    client, _ = aufbau
    liste = (await client.get(f"{WEG}/liste", params={"suche": "Einkauf"})).json()
    assert (liste["gesamt"], liste["alle"], liste["ordner"]) == (1, 2, [{"ordner": "Ideen", "anzahl": 1}])
    voll = (await client.get(f"{WEG}/notiz/{A}")).json()
    assert voll["notiz"]["dauer_s"] == 84.0 and voll["notiz"]["aufgenommen_am"] == "2026-10-30T10:28:00Z"
    assert voll["abschnitte"] == [{"start": 0.0, "ende": 2.5, "text": "Milch und Brot.", "sprecher": "Eva"}, {"start": 2.5, "ende": 4.0, "text": "Fertig.", "sprecher": None}]


async def test_ton_mit_bereich(aufbau: Aufbau) -> None:
    client, _ = aufbau
    ganz = await client.get(f"{WEG}/notiz/{A}/ton")
    assert ganz.content == TON and ganz.headers["accept-ranges"] == "bytes" and "x-intern" not in ganz.headers
    teil = await client.get(f"{WEG}/notiz/{A}/ton", headers={"Range": "bytes=4-7"})
    assert (teil.status_code, teil.content) == (206, TON[4:8]) and teil.headers["content-range"].startswith("bytes 4-7/")
    assert (await client.get(f"{WEG}/notiz/{A}/wellenform")).json() == [0, 50, 100]
    assert (await client.get(f"{WEG}/notiz/{T}/ton")).status_code == 404


async def test_aufnehmen_bestellt_den_text(aufbau: Aufbau) -> None:
    client, vertonung = aufbau
    a = await client.post(f"{WEG}/aufnehmen", params={"name": "Idee.webm", "ordner": "Ideen"}, content=TON, headers={"content-type": "audio/webm"})
    assert a.status_code == 201
    assert (vertonung.angekommen, vertonung.kopf) == (TON, "audio/webm")
    assert a.json()["notiz"]["ordner"] == "Ideen" and a.json()["notiz"]["auftrag"]["zustand"] == "wartet" and a.json()["hinweis"] == ""


async def test_aufnahme_bleibt_ohne_text(aufbau: Aufbau) -> None:
    client, vertonung = aufbau
    vertonung.text_geht = False
    a = await client.post(f"{WEG}/aufnehmen", params={"name": "Idee.webm"}, content=TON, headers={"content-type": "audio/webm"})
    assert a.status_code == 201 and "Text fehlt" in a.json()["hinweis"]


async def test_wiederholtes_nachreichen_legt_nichts_doppelt_an(aufbau: Aufbau) -> None:
    client, vertonung = aufbau
    wahl = {"name": "Idee.webm", "wiederholt": "true"}
    erste = await client.post(f"{WEG}/aufnehmen", params=wahl, content=TON, headers={"content-type": "audio/webm"})
    zweite = await client.post(f"{WEG}/aufnehmen", params=wahl, content=TON, headers={"content-type": "audio/webm"})
    assert erste.json()["notiz"]["id"] == zweite.json()["notiz"]["id"]
    assert vertonung.rufe.count(("POST", "/aufnahmen")) == 1


async def test_zu_grosse_aufnahme(aufbau: Aufbau) -> None:
    client, vertonung = aufbau
    a = await client.post(f"{WEG}/aufnehmen", params={"name": "Idee.webm"}, content=b"x" * 2000, headers={"content-type": "audio/webm"})
    assert a.status_code == 413 and "bleibt auf dem Gerät" in a.json()["meldung"]

    async def ohne_laenge() -> AsyncIterator[bytes]:
        yield b"x" * 2000

    a = await client.post(f"{WEG}/aufnehmen", params={"name": "Idee.webm"}, content=ohne_laenge(), headers={"content-type": "audio/webm"})
    assert a.status_code == 413
    assert len(vertonung.notizen) == 2


async def test_verwalten(aufbau: Aufbau) -> None:
    client, vertonung = aufbau
    neu = (await client.patch(f"{WEG}/notiz/{A}", json={"name": "Markt", "ordner": "Ideen"})).json()
    assert (neu["name"], neu["ordner"]) == ("Markt", "Ideen")
    assert (await client.post(f"{WEG}/notiz/{A}/weiter", params={"name": "mehr.webm"}, content=TON)).status_code == 201
    v = await client.put(f"{WEG}/notiz/{A}/verwendung", json={"seiten": [{"kennung": "x", "titel": "Seite", "adresse": "https://markdowncraft.test/x"}]})
    assert v.json()[0]["titel"] == "Seite"
    assert (await client.post(f"{WEG}/ordner", json={"ordner": "Ideen"})).status_code == 201
    voll = await client.delete(f"{WEG}/ordner", params={"ordner": "Ideen"})
    assert voll.status_code == 409 and "nichts gelöscht" in voll.json()["meldung"]
    assert (await client.delete(f"{WEG}/notiz/{A}")).status_code == 204
    assert (await client.delete(f"{WEG}/notiz/{NUR_TEXT}")).status_code == 204
    assert ("DELETE", f"/aufnahmen/{A}") in vertonung.rufe and ("DELETE", f"/transkripte/{NUR_TEXT}") in vertonung.rufe


async def test_meldungen_der_vertonung_bleiben_beim_dienst(aufbau: Aufbau) -> None:
    client, vertonung = aufbau
    vertonung.status = 500
    a = await client.get(f"{WEG}/liste")
    assert a.status_code == 503 and "geheim" not in a.text
    vertonung.status, vertonung.weg = None, True
    a = await client.get(f"{WEG}/notiz/{A}/ton")
    assert a.status_code == 503 and "nicht erreichbar" in a.json()["meldung"]
