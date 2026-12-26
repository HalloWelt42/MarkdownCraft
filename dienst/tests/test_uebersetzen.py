"""Anbindung Übersetzen: Modelle und Übersetzen über die KiZentrale gegen eine Attrappe (httpx.MockTransport).
Geprüft wird auch, dass die Sprachen des Dienstes und der App dieselben sind."""

from __future__ import annotations

import json
import re
from collections.abc import AsyncIterator, Callable
from dataclasses import dataclass, field
from pathlib import Path

import httpx
import pytest
from conftest import einstellungen_fuer

from markdowncraft_sync.anbindungen import anbindungen_aus
from markdowncraft_sync.anbindungen.uebersetzen import SPRACHEN, antwort_lesen
from markdowncraft_sync.api import erzeuge_app

SCHLUESSEL = "ls-schluessel-markdowncraft"
ADRESSE = "https://kizentrale.test"
WEG = "/api/v1/anbindungen/uebersetzen"

STECKBRIEFE = [
    {"id": "qwen/qwen3-next-80b", "name": "Qwen3 Next 80B", "geladen": True, "aufruf_erlaubt": True,
     "steckbrief": {"faehigkeiten": ["text", "uebersetzen"], "eignung": ["lange_texte"], "zone": "heim", "kontext": 262144}},
    {"id": "qwen/qwen4-35b-a3b", "name": "Qwen 4 35B A3B", "geladen": False, "aufruf_erlaubt": True,
     "steckbrief": {"faehigkeiten": ["text", "uebersetzen"], "eignung": ["schnell"], "zone": "heim"}},
    {"id": "fremd/gross", "name": "Fremdes Modell", "geladen": True, "aufruf_erlaubt": True,
     "steckbrief": {"faehigkeiten": ["text", "uebersetzen"], "zone": "extern"}},
    {"id": "text-embedding", "name": "Einbettung", "aufruf_erlaubt": True, "steckbrief": {"faehigkeiten": ["einbettung"], "zone": "heim"}},
]


def _uebersetzt(stuecke: list[str]) -> list[str]:
    """Die Attrappe "übersetzt" Wort für Wort aus einem kleinen Wörterbuch und lässt Platzhalter stehen."""
    woerter = {"Hallo": "Hello", "Welt": "world", "Siehe": "See", "und": "and", "die": "the", "Formel": "formula"}
    return [" ".join(woerter.get(w, w) for w in s.split(" ")) for s in stuecke]


@dataclass
class Attrappe:
    erlaubt: bool = True
    weg: bool = False
    status: int = 200
    code: str = ""
    #: Abwandlung der Antwort je Aufruf (Index des Aufrufs, Stücke) -> Inhalt der Nachricht
    antwort: Callable[[int, list[str]], str] | None = None
    auftraege: list[dict[str, object]] = field(default_factory=list)
    anfragen: list[httpx.Request] = field(default_factory=list)

    async def __call__(self, anfrage: httpx.Request) -> httpx.Response:
        self.anfragen.append(anfrage)
        if self.weg:
            raise httpx.ConnectError("keine Verbindung", request=anfrage)
        if anfrage.headers.get("authorization") != f"Bearer {SCHLUESSEL}":
            return httpx.Response(401, json={"error": {"code": "unbekannter_schluessel", "message": "Schlüssel fehlt."}})
        pfad = anfrage.url.path
        if pfad == "/v1/steckbriefe":
            assert anfrage.url.params.get("faehigkeit") == "uebersetzen"
            return httpx.Response(200, json={"object": "list", "data": [{**s, "aufruf_erlaubt": self.erlaubt} for s in STECKBRIEFE]})
        if pfad == "/v1/chat/completions":
            if self.status != 200:
                return httpx.Response(self.status, json={"error": {"code": self.code, "message": "Meldung der KiZentrale mit /pfad/geheim"}})
            rumpf = json.loads(anfrage.content)
            self.auftraege.append(rumpf)
            stuecke = json.loads(rumpf["messages"][1]["content"])["stuecke"]
            inhalt = self.antwort(len(self.auftraege) - 1, stuecke) if self.antwort else json.dumps({"stuecke": _uebersetzt(stuecke), "sprache": "de"})
            return httpx.Response(200, json={"model": rumpf["model"], "choices": [{"message": {"role": "assistant", "content": inhalt}}]})
        return httpx.Response(404, json={"error": {"code": "nicht_gefunden", "message": "Not Found"}})


@pytest.fixture
async def aufbau(tmp_path: Path) -> AsyncIterator[tuple[httpx.AsyncClient, Attrappe]]:
    attrappe = Attrappe()
    e = einstellungen_fuer(tmp_path, kizentrale_adresse=ADRESSE, kizentrale_schluessel=SCHLUESSEL)
    app = erzeuge_app(e, fabrik=lambda _: [], anbindungs_fabrik=lambda e: anbindungen_aus(e, httpx.MockTransport(attrappe)))
    async with app.router.lifespan_context(app):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app), base_url="http://markdowncraft.test") as client:
            yield client, attrappe


def _auftrag(**mehr: object) -> dict[str, object]:
    return {"stuecke": ["Hallo Welt", "Siehe ⟦1⟧ und die Formel ⟦2⟧."], "nach": "en", "modell": "qwen/qwen3-next-80b", **mehr}


async def test_bereit_mit_erlaubten_modellen(aufbau: tuple[httpx.AsyncClient, Attrappe]) -> None:
    client, _ = aufbau
    r = await client.post(f"{WEG}/pruefen")
    assert r.status_code == 200 and r.json()["bereit"] is True
    assert "2 Modelle" in r.json()["meldung"]


async def test_ohne_erlaubnis_nicht_bereit(aufbau: tuple[httpx.AsyncClient, Attrappe]) -> None:
    client, attrappe = aufbau
    attrappe.erlaubt = False
    z = (await client.post(f"{WEG}/pruefen")).json()
    assert z["erreichbar"] is True and z["bereit"] is False
    assert "Fähigkeiten text und uebersetzen" in z["meldung"]


async def test_modelle_nur_zum_uebersetzen_und_nie_extern(aufbau: tuple[httpx.AsyncClient, Attrappe]) -> None:
    client, _ = aufbau
    r = await client.get(f"{WEG}/modelle")
    assert r.status_code == 200
    assert [(m["id"], m["geladen"], m["eignung"]) for m in r.json()] == [
        ("qwen/qwen3-next-80b", True, ["lange_texte"]),
        ("qwen/qwen4-35b-a3b", False, ["schnell"]),
    ]


async def test_uebersetzt_und_laesst_platzhalter_stehen(aufbau: tuple[httpx.AsyncClient, Attrappe]) -> None:
    client, attrappe = aufbau
    r = await client.post(f"{WEG}/uebersetzen", json=_auftrag(ersatz="qwen/qwen4-35b-a3b", von="de"))
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["stuecke"] == ["Hello world", "See ⟦1⟧ and the formula ⟦2⟧."]
    assert d["unveraendert"] == [] and d["modell"] == "qwen/qwen3-next-80b" and d["von"] == "de"
    auftrag = attrappe.auftraege[0]
    assert auftrag["alternativen"] == ["qwen/qwen4-35b-a3b"]
    anweisung = auftrag["messages"][0]["content"]  # type: ignore[index]
    assert "aus dem Deutschen ins Englische" in anweisung and "⟦1⟧" in anweisung
    assert attrappe.anfragen[-1].headers["x-kizentrale-titel"]


async def test_verlorener_platzhalter_einzeln_neu_sonst_unveraendert(aufbau: tuple[httpx.AsyncClient, Attrappe]) -> None:
    client, attrappe = aufbau

    def antwort(aufruf: int, stuecke: list[str]) -> str:
        # Im Namensverzeichnis verliert das Modell den Platzhalter, einzeln beim ersten Stück nicht, beim zweiten wieder doch
        if aufruf == 0:
            return json.dumps({"stuecke": ["Hello world", "See and the formula."]})
        return json.dumps({"stuecke": [re.sub(r"⟦\d+⟧", "", s) for s in _uebersetzt(stuecke)]})

    attrappe.antwort = antwort
    d = (await client.post(f"{WEG}/uebersetzen", json=_auftrag())).json()
    assert d["stuecke"] == ["Hello world", "Siehe ⟦1⟧ und die Formel ⟦2⟧."]
    assert d["unveraendert"] == [1]
    assert len(attrappe.auftraege) == 2


async def test_gedanken_und_beiwerk_um_das_json(aufbau: tuple[httpx.AsyncClient, Attrappe]) -> None:
    client, attrappe = aufbau
    attrappe.antwort = lambda _, s: "<think>erst überlegen {x}</think>\nHier: " + json.dumps({"stuecke": _uebersetzt(s)}) + " Ende."
    d = (await client.post(f"{WEG}/uebersetzen", json=_auftrag())).json()
    assert d["stuecke"][0] == "Hello world" and d["unveraendert"] == []


async def test_falsche_zahl_der_stuecke_fragt_einzeln(aufbau: tuple[httpx.AsyncClient, Attrappe]) -> None:
    client, attrappe = aufbau
    attrappe.antwort = lambda aufruf, s: json.dumps({"stuecke": ["nur eins"]}) if aufruf == 0 else json.dumps({"stuecke": _uebersetzt(s)})
    d = (await client.post(f"{WEG}/uebersetzen", json=_auftrag())).json()
    assert d["stuecke"] == ["Hello world", "See ⟦1⟧ and the formula ⟦2⟧."]
    assert len(attrappe.auftraege) == 3


@pytest.mark.parametrize(
    ("status", "code", "erwartet", "satz"),
    [
        (403, "faehigkeit_nicht_erlaubt", 403, "Fähigkeiten text und uebersetzen"),
        (404, "modell_unbekannt", 422, "kennt das gewählte Modell nicht mehr"),
        (503, "rechner_schlaeft", 503, "schläft"),
    ],
)
async def test_ablehnung_mit_eigenem_satz(
    aufbau: tuple[httpx.AsyncClient, Attrappe], status: int, code: str, erwartet: int, satz: str
) -> None:
    client, attrappe = aufbau
    attrappe.status, attrappe.code = status, code
    r = await client.post(f"{WEG}/uebersetzen", json=_auftrag())
    assert r.status_code == erwartet
    meldung = r.json()["meldung"]
    assert satz in meldung and "/pfad/geheim" not in meldung and "Der Text bleibt, wie er ist." in meldung


async def test_grenzen_und_sprachen(aufbau: tuple[httpx.AsyncClient, Attrappe]) -> None:
    client, _ = aufbau
    assert (await client.post(f"{WEG}/uebersetzen", json=_auftrag(nach="xx"))).status_code == 422
    assert (await client.post(f"{WEG}/uebersetzen", json=_auftrag(stuecke=["a" * 6001]))).status_code == 422
    assert (await client.post(f"{WEG}/uebersetzen", json=_auftrag(stuecke=[]))).status_code == 422


async def test_kizentrale_weg(aufbau: tuple[httpx.AsyncClient, Attrappe]) -> None:
    client, attrappe = aufbau
    attrappe.weg = True
    r = await client.post(f"{WEG}/uebersetzen", json=_auftrag())
    assert r.status_code == 503 and "nicht erreichbar" in r.json()["meldung"]


def test_antwort_lesen() -> None:
    assert antwort_lesen('{"stuecke": ["a", "b"], "sprache": "DE"}') == (["a", "b"], "de")
    assert antwort_lesen('{"stuecke": ["a"], "sprache": "klingonisch"}') == (["a"], None)
    assert antwort_lesen("kein json") == (None, None)
    assert antwort_lesen('{"stuecke": [1]}') == (None, None)
    assert antwort_lesen('{"andere": []}') == (None, None)


def test_sprachen_wie_in_der_app() -> None:
    """Dieselben Sprachen in Dienst und App (src/sprache/sprachen.ts, Liste SPRACHEN)."""
    quelle = (Path(__file__).parents[2] / "src" / "sprache" / "sprachen.ts").read_text("utf-8")
    liste = re.search(r"export const SPRACHEN = \[(.*?)\] as const", quelle, re.S)
    assert liste is not None
    assert re.findall(r"'([a-z]{2})'", liste.group(1)) == list(SPRACHEN)
