"""Anbindung CodeSandbox: Zustand, Sprachen und Ausführen gegen eine Attrappe über httpx.MockTransport."""

from __future__ import annotations

import json
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from pathlib import Path

import httpx
import pytest
from conftest import einstellungen_fuer

from markdowncraft_sync.anbindungen import CodeSandbox, anbindungen_aus
from markdowncraft_sync.api import erzeuge_app
from markdowncraft_sync.einstellungen import Einstellungen

SCHLUESSEL = "kw-schluessel-markdowncraft"
ADRESSE = "https://codesandbox.test"


@dataclass
class CodeSandboxAttrappe:
    """Antwortet wie die CodeSandbox: /api/v1/app, /api/v1/sandbox/sprachen und /api/v1/sandbox/ausfuehren."""

    weg: bool = False
    langsam: bool = False
    kennung: str = "codesandbox"
    einrichtung_noetig: bool = False
    freigegeben: bool = True
    besetzt: bool = False
    sandbox_weg: bool = False
    anfragen: list[httpx.Request] = field(default_factory=list)

    def __call__(self, anfrage: httpx.Request) -> httpx.Response:
        self.anfragen.append(anfrage)
        if self.weg:
            raise httpx.ConnectError("keine Verbindung", request=anfrage)
        pfad = anfrage.url.path
        if pfad == "/api/v1/app":
            return httpx.Response(
                200, json={"name": "CodeSandbox", "kennung": self.kennung, "fassung": "2.4.0", "einrichtung_noetig": self.einrichtung_noetig}
            )
        if anfrage.headers.get("authorization") != f"Bearer {SCHLUESSEL}":
            return httpx.Response(401, json={"detail": "Nicht angemeldet"})
        if not self.freigegeben:
            return httpx.Response(403, json={"detail": "Diese App darf die Sandbox nicht nutzen (Einstellung Sandbox für Apps)"})
        if pfad == "/api/v1/sandbox/sprachen":
            return httpx.Response(
                200,
                json=[
                    {"sprache": "python", "fassungen": [], "aufzeichnen": True},
                    {"sprache": "javascript", "fassungen": [], "aufzeichnen": True},
                    {"sprache": "php", "fassungen": ["8.5", "8.4"], "aufzeichnen": True},
                    {"sprache": "brainfuck", "fassungen": [], "aufzeichnen": False},
                ],
            )
        if pfad == "/api/v1/sandbox/ausfuehren":
            if self.langsam:
                raise httpx.ReadTimeout("zu langsam", request=anfrage)
            if self.besetzt:
                return httpx.Response(429, json={"detail": "Es läuft schon ein Lauf dieser App"})
            if self.sandbox_weg:
                return httpx.Response(503, json={"detail": "Docker antwortet nicht"})
            daten = json.loads(anfrage.content)
            if daten["sprache"] == "php" and daten["fassung"] not in ("", "8.5", "8.4"):
                return httpx.Response(422, json={"detail": f"PHP {daten['fassung']} gibt es in der Sandbox nicht"})
            if "fehler" in daten["code"]:
                return httpx.Response(
                    200,
                    json={"art": daten["sprache"], "ausgabe": "", "fehler": "NameError: name 'x' is not defined", "fehlerzeile": 2, "laufzeit_ms": 12.5},
                )
            return httpx.Response(
                200, json={"art": daten["sprache"], "ausgabe": "Hallo\n", "hinweise": "Warnung", "laufzeit_ms": 31.0}
            )
        return httpx.Response(404, json={"detail": "Not Found"})


@dataclass
class Aufbau:
    client: httpx.AsyncClient
    attrappe: CodeSandboxAttrappe


@asynccontextmanager
async def _aufbau(tmp_path: Path, **einstellungen: object) -> AsyncIterator[Aufbau]:
    attrappe = CodeSandboxAttrappe()
    transport = httpx.MockTransport(attrappe)
    werte: dict[str, object] = {"codesandbox_adresse": ADRESSE + "/", "cloud_schluessel": SCHLUESSEL}
    werte.update(einstellungen)
    e = einstellungen_fuer(tmp_path, **werte)
    app = erzeuge_app(e, fabrik=lambda _: [], anbindungs_fabrik=lambda e: anbindungen_aus(e, transport))
    async with app.router.lifespan_context(app):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app), base_url="http://markdowncraft.test") as client:
            yield Aufbau(client, attrappe)


@pytest.fixture
async def aufbau(tmp_path: Path) -> AsyncIterator[Aufbau]:
    async with _aufbau(tmp_path) as a:
        yield a


async def _codesandbox(a: Aufbau) -> dict[str, object]:
    liste = (await a.client.get("/api/v1/anbindungen")).json()
    assert [x["id"] for x in liste] == [
        "codesandbox", "linkvorschau", "karte", "netzbild", "pdfsatz", "handschrift", "texterkennung", "uebersetzen", "bildnamen", "vorlesen", "tonnotizen", "schulferien", "pinnwand", "buecherfreunde", "videoarchiv", "cloud-dateien", "bildarchiv"
    ]
    return liste[0]


async def test_einstellungen_aus_der_umgebung(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("MARKDOWNCRAFT_CODESANDBOX_ADRESSE", " https://codesandbox.example.org/ ")
    e = Einstellungen(_env_file=None)  # type: ignore[call-arg]
    assert e.codesandbox_adresse == "https://codesandbox.example.org"
    assert e.codesandbox_zeitgrenze_s == 30


async def test_bereit(aufbau: Aufbau) -> None:
    info = (await _codesandbox(aufbau))
    assert info["eingerichtet"] and info["erreichbar"] and info["bereit"]
    assert info["adresse"] == ADRESSE
    assert info["letzte_pruefung"]
    assert "python, javascript, php" in str(info["meldung"])
    # Prüfung über /api/v1/app (nicht /health), Sprachen mit dem Schlüssel
    assert [r.url.path for r in aufbau.attrappe.anfragen] == ["/api/v1/app", "/api/v1/sandbox/sprachen"]
    assert aufbau.attrappe.anfragen[0].url.host == "codesandbox.test"
    sprachen = (await aufbau.client.get("/api/v1/anbindungen/codesandbox/sprachen")).json()
    assert sprachen == [
        {"sprache": "python", "fassungen": []},
        {"sprache": "javascript", "fassungen": []},
        {"sprache": "php", "fassungen": ["8.5", "8.4"]},
    ]


async def test_nicht_eingerichtet(tmp_path: Path) -> None:
    async with _aufbau(tmp_path, codesandbox_adresse="") as a:
        info = (await _codesandbox(a))
        assert info["eingerichtet"] is False and info["erreichbar"] is False and info["bereit"] is False
        assert info["letzte_pruefung"] is None
        assert "MARKDOWNCRAFT_CODESANDBOX_ADRESSE" in str(info["meldung"])
        assert a.attrappe.anfragen == []
        lauf = await a.client.post("/api/v1/anbindungen/codesandbox/ausfuehren", json={"code": "print(1)", "sprache": "python"})
        assert lauf.status_code == 404 and lauf.json()["art"] == "nicht_gefunden"
        assert (await a.client.get("/api/v1/anbindungen/codesandbox/sprachen")).status_code == 404


async def test_ohne_schluessel_nicht_eingerichtet(tmp_path: Path) -> None:
    async with _aufbau(tmp_path, cloud_schluessel="") as a:
        info = (await _codesandbox(a))
        assert info["eingerichtet"] is False
        assert "MARKDOWNCRAFT_CLOUD_SCHLUESSEL" in str(info["meldung"])


async def test_nicht_erreichbar(aufbau: Aufbau) -> None:
    aufbau.attrappe.weg = True
    info = (await _codesandbox(aufbau))
    assert info["eingerichtet"] and not info["erreichbar"] and not info["bereit"]
    assert "antwortet nicht" in str(info["meldung"])
    lauf = await aufbau.client.post("/api/v1/anbindungen/codesandbox/ausfuehren", json={"code": "print(1)", "sprache": "python"})
    assert lauf.status_code == 503
    assert "nicht erreichbar" in lauf.json()["meldung"]
    assert (await aufbau.client.get("/api/v1/anbindungen/codesandbox/sprachen")).status_code == 503


async def test_fremder_dienst_unter_der_adresse(aufbau: Aufbau) -> None:
    aufbau.attrappe.kennung = "cloud"
    info = (await _codesandbox(aufbau))
    assert not info["erreichbar"]
    assert "keine CodeSandbox" in str(info["meldung"])


async def test_codesandbox_noch_nicht_eingerichtet(aufbau: Aufbau) -> None:
    aufbau.attrappe.einrichtung_noetig = True
    info = (await _codesandbox(aufbau))
    assert info["erreichbar"] and not info["bereit"]


async def test_nicht_freigegeben(aufbau: Aufbau) -> None:
    aufbau.attrappe.freigegeben = False
    info = (await _codesandbox(aufbau))
    assert info["erreichbar"] and not info["bereit"]
    assert "unter Sandbox für Apps frei" in str(info["meldung"])
    sprachen = await aufbau.client.get("/api/v1/anbindungen/codesandbox/sprachen")
    assert sprachen.status_code == 403
    lauf = await aufbau.client.post("/api/v1/anbindungen/codesandbox/ausfuehren", json={"code": "print(1)", "sprache": "python"})
    assert lauf.status_code == 403
    assert lauf.json()["art"] == "keine_berechtigung"
    assert "Gib MarkdownCraft in der CodeSandbox unter Sandbox für Apps frei" in lauf.json()["meldung"]


async def test_schluessel_abgelehnt(tmp_path: Path) -> None:
    async with _aufbau(tmp_path, cloud_schluessel="falsch-falsch") as a:
        info = (await _codesandbox(a))
        assert info["erreichbar"] and not info["bereit"]
        assert "Schlüssel" in str(info["meldung"])


async def test_ausfuehren(aufbau: Aufbau) -> None:
    lauf = await aufbau.client.post(
        "/api/v1/anbindungen/codesandbox/ausfuehren", json={"code": "print('Hallo')", "sprache": "python"}
    )
    assert lauf.status_code == 200, lauf.text
    assert lauf.json() == {
        "ausgabe": "Hallo\n",
        "hinweise": "Warnung",
        "fehler": None,
        "fehlerzeile": None,
        "gekuerzt": False,
        "zeitueberschreitung": False,
        "laufzeit_ms": 31.0,
    }
    gesendet = aufbau.attrappe.anfragen[-1]
    assert gesendet.url.path == "/api/v1/sandbox/ausfuehren"
    assert gesendet.headers["authorization"] == f"Bearer {SCHLUESSEL}"
    fehler = (
        await aufbau.client.post(
            "/api/v1/anbindungen/codesandbox/ausfuehren", json={"code": "print(1)\nfehler(x)", "sprache": "python"}
        )
    ).json()
    assert fehler["fehler"].startswith("NameError") and fehler["fehlerzeile"] == 2


async def test_besetzt(aufbau: Aufbau) -> None:
    aufbau.attrappe.besetzt = True
    lauf = await aufbau.client.post("/api/v1/anbindungen/codesandbox/ausfuehren", json={"code": "1", "sprache": "javascript"})
    assert lauf.status_code == 429
    assert "läuft schon" in lauf.json()["meldung"]


async def test_zeitgrenze(aufbau: Aufbau) -> None:
    aufbau.attrappe.langsam = True
    lauf = await aufbau.client.post("/api/v1/anbindungen/codesandbox/ausfuehren", json={"code": "1", "sprache": "php"})
    assert lauf.status_code == 504
    assert "30 s" in lauf.json()["meldung"]


async def test_sandbox_und_eingabe_abgelehnt(aufbau: Aufbau) -> None:
    aufbau.attrappe.sandbox_weg = True
    assert (await aufbau.client.post("/api/v1/anbindungen/codesandbox/ausfuehren", json={"code": "1", "sprache": "php"})).status_code == 503
    aufbau.attrappe.sandbox_weg = False
    falsch = await aufbau.client.post("/api/v1/anbindungen/codesandbox/ausfuehren", json={"code": "1", "sprache": "php", "fassung": "4.0"})
    assert falsch.status_code == 422 and "PHP 4.0" in falsch.json()["meldung"]
    leer = await aufbau.client.post("/api/v1/anbindungen/codesandbox/ausfuehren", json={"code": "", "sprache": "ruby"})
    assert leer.status_code == 422 and leer.json()["art"] == "unbekannt"
    lang = await aufbau.client.post("/api/v1/anbindungen/codesandbox/ausfuehren", json={"code": "x" * 20_001, "sprache": "python"})
    assert lang.status_code == 422 and "zu lang (20.001 Zeichen" in lang.json()["meldung"]
    assert "höchstens 20.000" in lang.json()["meldung"]


async def test_pruefen_auf_wunsch(tmp_path: Path) -> None:
    async with _aufbau(tmp_path, zustand_merken_s=600) as a:
        assert (await _codesandbox(a))["bereit"]
        a.attrappe.weg = True
        assert (await _codesandbox(a))["bereit"], "innerhalb von zustand_merken_s gilt die letzte Prüfung"
        frisch = (await a.client.post("/api/v1/anbindungen/codesandbox/pruefen")).json()
        assert not frisch["erreichbar"]
        assert (await a.client.post("/api/v1/anbindungen/unbekannt/pruefen")).status_code == 404


async def test_schliessen_ohne_verbindung() -> None:
    c = CodeSandbox(ADRESSE, SCHLUESSEL, zeitgrenze_s=1, pruefen_s=1, merken_s=0)
    await c.schliessen()
    assert c.info().meldung == "Noch nicht geprüft."
