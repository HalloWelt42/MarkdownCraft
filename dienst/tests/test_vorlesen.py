"""Anbindung Vorlesen: Stimmen, Strom und Probe über die Vertonung gegen eine Attrappe (httpx.MockTransport)."""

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
ADRESSE = "https://stimme.test"
WEG = "/api/v1/anbindungen/vorlesen"
WAV = b"RIFF\x24\x00\x00\x00WAVEfmt "


def _zeilen(text: str) -> bytes:
    saetze = [s.strip() + "." for s in text.split(".") if s.strip()]
    zeilen, pos = [], 0
    for nr, s in enumerate(saetze):
        von = text.index(s[:-1], pos)
        zeilen.append({"art": "satz", "nr": nr, "text": s, "gesprochen": s, "von_zeichen": von, "bis_zeichen": von + len(s), "dauer_ms": 900, "ton": "UklGRg=="})
        pos = von + len(s)
    zeilen.append({"art": "ende", "saetze": len(saetze), "dauer_ms": 900 * len(saetze)})
    return b"".join(json.dumps(z).encode() + b"\n" for z in zeilen)


@dataclass
class Vertonung:
    privat_erlaubt: bool = False
    katalog_haengt: bool = False
    status: int = 200
    weg: bool = False
    rumpfe: list[dict[str, object]] = field(default_factory=list)

    async def __call__(self, anfrage: httpx.Request) -> httpx.Response:
        if self.weg:
            raise httpx.ConnectError("keine Verbindung", request=anfrage)
        if anfrage.headers.get("authorization") != f"Bearer {SCHLUESSEL}":
            return httpx.Response(401, json={"detail": "Unbekannter Schlüssel"})
        pfad = anfrage.url.path
        if pfad == "/api/v1/stimmen":
            bereich = anfrage.url.params.get("bereich")
            if bereich == "katalog" and self.katalog_haengt:
                raise httpx.ReadTimeout("keine Antwort in der Zeit", request=anfrage)
            if bereich == "katalog":
                return httpx.Response(200, json=[{"id": "katalog:Ryan", "name": "Ryan", "bereich": "katalog"}, {"id": "katalog:Serena", "name": "Serena", "bereich": "katalog"}])
            if bereich == "fremd":
                return httpx.Response(200, json=[])
            if bereich == "privat":
                if not self.privat_erlaubt:
                    return httpx.Response(403, json={"detail": "Private Stimmen sind dieser App nicht erlaubt"})
                return httpx.Response(200, json=[{"id": "3f2c0d8e-0000-4000-8000-000000000001", "name": "Erzähler", "bereich": "privat"}])
        if pfad == "/api/v1/sprechen/strom":
            rumpf = json.loads(anfrage.content)
            self.rumpfe.append(rumpf)
            if self.status != 200:
                return httpx.Response(self.status, json={"detail": "Stimme unbekannt in /daten/x"})
            return httpx.Response(200, content=_zeilen(str(rumpf["text"])), headers={"content-type": "application/x-ndjson"})
        if pfad == "/api/v1/sprechen":
            self.rumpfe.append(json.loads(anfrage.content))
            return httpx.Response(200, content=WAV, headers={"content-type": "audio/wav"})
        return httpx.Response(404)


@pytest.fixture
async def aufbau(tmp_path: Path) -> AsyncIterator[tuple[httpx.AsyncClient, Vertonung]]:
    vertonung = Vertonung()
    e = einstellungen_fuer(tmp_path, vertonung_adresse=ADRESSE, cloud_schluessel=SCHLUESSEL)
    app = erzeuge_app(e, fabrik=lambda _: [], anbindungs_fabrik=lambda e: anbindungen_aus(e, httpx.MockTransport(vertonung)))
    async with app.router.lifespan_context(app):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app), base_url="http://markdowncraft.test") as client:
            yield client, vertonung


async def test_bereit(aufbau: tuple[httpx.AsyncClient, Vertonung]) -> None:
    client, _ = aufbau
    z = (await client.post(f"{WEG}/pruefen")).json()
    assert z["bereit"] is True and "erreichbar" in z["meldung"]
    await client.get(f"{WEG}/stimmen")
    z = (await client.post(f"{WEG}/pruefen")).json()
    assert z["bereit"] is True and "2 Stimmen" in z["meldung"]


async def test_beschaeftigtes_modell_ist_bereit(aufbau: tuple[httpx.AsyncClient, Vertonung]) -> None:
    """Wartet der Katalog hinter anderen Aufträgen des Sprachmodells, ist die Vertonung trotzdem bereit."""
    client, vertonung = aufbau
    vertonung.katalog_haengt = True
    z = (await client.post(f"{WEG}/pruefen")).json()
    assert z["bereit"] is True and "antwortet nicht" not in z["meldung"]
    vertonung.weg = True
    z = (await client.post(f"{WEG}/pruefen")).json()
    assert z["bereit"] is False and "antwortet nicht" in z["meldung"]


async def test_stimmen_katalog_und_nur_freigegebene_private(aufbau: tuple[httpx.AsyncClient, Vertonung]) -> None:
    client, vertonung = aufbau
    assert [s["id"] for s in (await client.get(f"{WEG}/stimmen")).json()] == ["katalog:Ryan", "katalog:Serena"]
    vertonung.privat_erlaubt = True
    stimmen = (await client.get(f"{WEG}/stimmen")).json()
    assert [(s["name"], s["bereich"]) for s in stimmen] == [("Ryan", "katalog"), ("Serena", "katalog"), ("Erzähler", "privat")]


async def test_stimmen_ohne_katalog_kommen_die_eigenen(aufbau: tuple[httpx.AsyncClient, Vertonung]) -> None:
    """Hängt der Katalog, kommen die eigenen Stimmen trotzdem; ein Fehler nur, wenn gar keine kommt."""
    client, vertonung = aufbau
    vertonung.privat_erlaubt = True
    vertonung.katalog_haengt = True
    r = await client.get(f"{WEG}/stimmen")
    assert r.status_code == 200 and [s["name"] for s in r.json()] == ["Erzähler"]
    vertonung.privat_erlaubt = False
    assert (await client.get(f"{WEG}/stimmen")).status_code == 503


async def test_strom_reicht_saetze_durch(aufbau: tuple[httpx.AsyncClient, Vertonung]) -> None:
    client, vertonung = aufbau
    text = "Am ersten Tag fahren wir. Die Fahrt dauert acht Stunden."
    r = await client.post(f"{WEG}/strom", json={"text": text, "stimme": "katalog:Serena", "tempo": 1.2})
    assert r.status_code == 200 and r.headers["content-type"].startswith("application/x-ndjson")
    zeilen = [json.loads(z) for z in r.text.splitlines()]
    assert [z["art"] for z in zeilen] == ["satz", "satz", "ende"]
    assert text[zeilen[1]["von_zeichen"] : zeilen[1]["bis_zeichen"]] == "Die Fahrt dauert acht Stunden."
    assert vertonung.rumpfe[0] == {"text": text, "tempo": 1.2, "ausschreiben": True, "stimme": {"art": "katalog", "name": "Serena"}}


async def test_private_stimme_als_klon(aufbau: tuple[httpx.AsyncClient, Vertonung]) -> None:
    client, vertonung = aufbau
    await client.post(f"{WEG}/strom", json={"text": "Ein Satz.", "stimme": "3f2c0d8e-0000-4000-8000-000000000001"})
    assert vertonung.rumpfe[0]["stimme"] == {"art": "klon", "knoten_id": "3f2c0d8e-0000-4000-8000-000000000001"}


async def test_ablehnung_vor_dem_strom(aufbau: tuple[httpx.AsyncClient, Vertonung]) -> None:
    client, vertonung = aufbau
    vertonung.status = 422
    r = await client.post(f"{WEG}/strom", json={"text": "Ein Satz.", "stimme": "katalog:Niemand"})
    assert r.status_code == 422 and "kennt diese Stimme nicht" in r.json()["meldung"] and "/daten" not in r.json()["meldung"]


async def test_probe_und_grenzen(aufbau: tuple[httpx.AsyncClient, Vertonung]) -> None:
    client, _ = aufbau
    r = await client.post(f"{WEG}/probe", json={"text": "So klinge ich.", "stimme": "katalog:Ryan"})
    assert r.status_code == 200 and r.content == WAV and r.headers["content-type"] == "audio/wav"
    assert (await client.post(f"{WEG}/probe", json={"text": "x" * 301})).status_code == 422
    assert (await client.post(f"{WEG}/strom", json={"text": "x" * 8001})).status_code == 422
    assert (await client.post(f"{WEG}/strom", json={"text": "x", "tempo": 3})).status_code == 422


async def test_vertonung_weg(aufbau: tuple[httpx.AsyncClient, Vertonung]) -> None:
    client, vertonung = aufbau
    vertonung.weg = True
    z = (await client.post(f"{WEG}/pruefen")).json()
    assert z["erreichbar"] is False and "antwortet nicht" in z["meldung"]
    assert (await client.post(f"{WEG}/strom", json={"text": "Ein Satz."})).status_code == 503


async def test_fehler_im_strom_mit_eigenem_satz(tmp_path: Path) -> None:
    async def attrappe(anfrage: httpx.Request) -> httpx.Response:
        if anfrage.url.path == "/api/v1/sprechen/strom":
            zeilen = _zeilen("Ein Satz.").split(b"\n")[0] + b'\n{"art": "fehler", "meldung": "Traceback in /opt/app"}\n'
            return httpx.Response(200, content=zeilen)
        return httpx.Response(200, json=[])

    e = einstellungen_fuer(tmp_path, vertonung_adresse=ADRESSE, cloud_schluessel=SCHLUESSEL)
    app = erzeuge_app(e, fabrik=lambda _: [], anbindungs_fabrik=lambda e: anbindungen_aus(e, httpx.MockTransport(attrappe)))
    async with app.router.lifespan_context(app):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app), base_url="http://markdowncraft.test") as client:
            r = await client.post(f"{WEG}/strom", json={"text": "Ein Satz."})
    zeilen = [json.loads(z) for z in r.text.splitlines()]
    assert [z["art"] for z in zeilen] == ["satz", "fehler"]
    assert "/opt" not in zeilen[1]["meldung"] and "brach ab" in zeilen[1]["meldung"]
