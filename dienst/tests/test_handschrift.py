"""Anbindung Handschrift (Eingabefelder): Zustand über die KiZentrale und Erkennen gegen eine Attrappe
über httpx.MockTransport."""

from __future__ import annotations

import asyncio
import json
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import unquote

import httpx
import pytest
from conftest import einstellungen_fuer

from markdowncraft_sync.anbindungen import anbindungen_aus
from markdowncraft_sync.api import erzeuge_app
from markdowncraft_sync.einstellungen import Einstellungen

SCHLUESSEL = "ls-schluessel-markdowncraft"
ADRESSE = "https://kizentrale.test"
STRICHE = [
    {"id": "s1", "punkte": [[10, 20, 0.0, 0.5, 1.2, 0.9], [30, 22, 0.01, 0.6, 1.2, 0.9]]},
    {"id": "s2", "punkte": [[60, 20, 0.0], [80, 25, 0.02]]},
]


def _erkannt(erkenner: str) -> dict[str, object]:
    rahmen = {"x": 10, "y": 20, "breite": 70, "hoehe": 10}
    return {
        "text": "Hallo Welt",
        "zeilen": [{
            "text": "Hallo Welt",
            "rahmen": rahmen,
            "striche": ["s1", "s2"],
            "woerter": [
                {"text": "Hallo", "rahmen": rahmen, "striche": ["s1"], "zuverlaessigkeit": 1.0,
                 "lesarten": {"system": "Hallo", "bildmodell": "Hallo"}},
                {"text": "Welt", "rahmen": rahmen, "striche": ["s2"], "zuverlaessigkeit": 0.5 if erkenner == "beide" else None,
                 "lesarten": {"system": "Welt", "bildmodell": "Welf" if erkenner == "beide" else None}, "neu": "egal"},
            ],
            "lesarten": {"system": "Hallo Welt"},
            "woerter_zugeordnet": True,
        }],
        "formeln": [],
        "erkenner": ["system (Fassung 9)"] + (["bildmodell (qwen/qwen3.8-27b)"] if erkenner == "beide" else []),
        "vorrang": "system",
        "hinweise": [],
        "ms": 120,
    }


FELD = {"art": "zeichen", "id": "feld", "striche": ["s1", "s2"], "zeichenvorrat": "ziffern", "hoechstens": 8,
        "feld": {"x": 0, "y": 0, "breite": 320, "hoehe": 176}}


def _mit_zeichen(daten: dict[str, object]) -> dict[str, object]:
    """Antwort mit Eingabefeldern: jedes Feld liest "7", unsicher (Kandidat "1")."""
    erkannt = _erkannt(str(daten["erkenner"]))
    bereiche = daten.get("bereiche", [])
    assert isinstance(bereiche, list)
    erkannt["zeichen"] = [{
        "id": b["id"],
        "text": "7",
        "kandidaten": [{"text": "7", "zuverlaessigkeit": 0.6}, {"text": "1", "zuverlaessigkeit": 0.4}],
        "rahmen": {"x": 10, "y": 20, "breite": 70, "hoehe": 10},
        "striche": b["striche"],
        "lesarten": {"system": "7", "bildmodell": "1"},
        "neu": "egal",
    } for b in bereiche]
    return erkannt


@dataclass
class KiZentraleAttrappe:
    """Antwortet wie die KiZentrale: /v1/dienste und /v1/dienste/handschrift-erkennen/erkennen."""

    weg: bool = False
    erlaubt: bool = True
    ohne_dienst: bool = False
    bildmodell_langsam: bool = False
    dienst_fehler: int | None = None
    #: feste Antwort auf Erkennen (für Fehlerfälle)
    antwort: httpx.Response | None = None
    #: so lange wartet die Antwort auf Erkennen
    verzoegerung_s: float = 0.0
    anfragen: list[httpx.Request] = field(default_factory=list)

    async def __call__(self, anfrage: httpx.Request) -> httpx.Response:
        self.anfragen.append(anfrage)
        if self.weg:
            raise httpx.ConnectError("keine Verbindung", request=anfrage)
        if anfrage.headers.get("authorization") != f"Bearer {SCHLUESSEL}":
            return httpx.Response(401, json={"error": {"code": "unbekannter_schluessel", "message": "Schlüssel fehlt oder ist unbekannt."}})
        pfad = anfrage.url.path
        if pfad == "/v1/dienste":
            dienste = [] if self.ohne_dienst else [{"kennung": "handschrift-erkennen", "zustand": "aus", "rechner": ["MacBook 32 GB"],
                                                     "aufruf_erlaubt": self.erlaubt}]
            return httpx.Response(200, json={"data": [{"kennung": "anderes", "aufruf_erlaubt": True}, *dienste]})
        if pfad == "/v1/dienste/handschrift-erkennen/erkennen":
            daten = json.loads(anfrage.content)
            if self.verzoegerung_s:
                await asyncio.sleep(self.verzoegerung_s)
            if self.antwort is not None:
                return self.antwort
            if self.dienst_fehler:
                return httpx.Response(self.dienst_fehler, json={"error": {"code": "kein_erkenner", "message": "Kein Erkenner konnte lesen"}})
            if daten["erkenner"] != "system" and self.bildmodell_langsam:
                raise httpx.ReadTimeout("zu langsam", request=anfrage)
            return httpx.Response(200, json=_mit_zeichen(daten) if "bereiche" in daten else _erkannt(daten["erkenner"]))
        return httpx.Response(404, json={"error": {"code": "nicht_gefunden", "message": "Not Found"}})


@dataclass
class Aufbau:
    client: httpx.AsyncClient
    attrappe: KiZentraleAttrappe


@asynccontextmanager
async def _aufbau(tmp_path: Path, **einstellungen: object) -> AsyncIterator[Aufbau]:
    attrappe = KiZentraleAttrappe()
    transport = httpx.MockTransport(attrappe)
    werte: dict[str, object] = {"kizentrale_adresse": ADRESSE + "/", "kizentrale_schluessel": SCHLUESSEL}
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


async def _zustand(a: Aufbau) -> dict[str, object]:
    return {x["id"]: x for x in (await a.client.get("/api/v1/anbindungen")).json()}["handschrift"]


async def _erkennen(a: Aufbau, **weiter: object) -> httpx.Response:
    return await a.client.post("/api/v1/anbindungen/handschrift/erkennen", json={"striche": STRICHE, **weiter})


async def test_einstellungen_aus_der_umgebung(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("MARKDOWNCRAFT_KIZENTRALE_ADRESSE", " https://kizentrale.example.org/ ")
    monkeypatch.setenv("MARKDOWNCRAFT_HANDSCHRIFT_VORRANG", "system")
    e = Einstellungen(_env_file=None)  # type: ignore[call-arg]
    assert e.kizentrale_adresse == "https://kizentrale.example.org"
    assert e.handschrift_vorrang == "system"
    assert e.handschrift_zeitgrenze_s + e.handschrift_nachlesen_s < 60
    monkeypatch.setenv("MARKDOWNCRAFT_HANDSCHRIFT_VORRANG", "beide")
    with pytest.raises(ValueError):
        Einstellungen(_env_file=None)  # type: ignore[call-arg]


async def test_bereit(aufbau: Aufbau) -> None:
    info = await _zustand(aufbau)
    assert info["eingerichtet"] and info["erreichbar"] and info["bereit"]
    assert info["adresse"] == ADRESSE
    assert "MacBook 32 GB" in str(info["meldung"])
    assert aufbau.attrappe.anfragen[0].url.path == "/v1/dienste"


async def test_nicht_eingerichtet(tmp_path: Path) -> None:
    async with _aufbau(tmp_path, kizentrale_adresse="") as a:
        info = await _zustand(a)
        assert not info["eingerichtet"] and not info["bereit"]
        assert "MARKDOWNCRAFT_KIZENTRALE_ADRESSE" in str(info["meldung"])
        antwort = await _erkennen(a)
        assert antwort.status_code == 404
        assert a.attrappe.anfragen == []
    async with _aufbau(tmp_path, kizentrale_schluessel="") as a:
        assert "MARKDOWNCRAFT_KIZENTRALE_SCHLUESSEL" in str((await _zustand(a))["meldung"])


async def test_falscher_schluessel_und_ohne_freigabe(tmp_path: Path) -> None:
    async with _aufbau(tmp_path, kizentrale_schluessel="falsch") as a:
        info = await _zustand(a)
        assert info["erreichbar"] and not info["bereit"]
        assert "Schlüssel" in str(info["meldung"])
        assert (await _erkennen(a)).status_code == 403
    async with _aufbau(tmp_path) as a:
        a.attrappe.erlaubt = False
        info = await _zustand(a)
        assert not info["bereit"] and "handschrift_erkennen" in str(info["meldung"])
        a.attrappe.erlaubt = True
        a.attrappe.ohne_dienst = True
        assert "kennt den Dienst" in str((await a.client.post("/api/v1/anbindungen/handschrift/pruefen")).json()["meldung"])


async def test_nicht_erreichbar(aufbau: Aufbau) -> None:
    aufbau.attrappe.weg = True
    info = await _zustand(aufbau)
    assert not info["erreichbar"] and not info["bereit"]
    antwort = await _erkennen(aufbau)
    assert antwort.status_code == 503
    assert "bleibt im Feld" in antwort.json()["meldung"]


async def test_erkennen_reicht_durch(tmp_path: Path) -> None:
    async with _aufbau(tmp_path, handschrift_vorrang="system", handschrift_bildmodell="qwen/qwen3.8-27b") as a:
        antwort = await _erkennen(a, erkenner="beide", sprachen=["de"])
        assert antwort.status_code == 200, antwort.text
        erkannt = antwort.json()
        assert erkannt["text"] == "Hallo Welt"
        welt = erkannt["zeilen"][0]["woerter"][1]
        assert welt["zuverlaessigkeit"] == 0.5 and welt["lesarten"] == {"system": "Welt", "bildmodell": "Welf"}
        assert "neu" not in welt
        anfrage = a.attrappe.anfragen[-1]
        assert anfrage.url.path == "/v1/dienste/handschrift-erkennen/erkennen"
        assert unquote(anfrage.headers["x-kizentrale-titel"]) == "MarkdownCraft: Handschrift in Text umsetzen"
        koerper = json.loads(anfrage.content)
        assert koerper["erkenner"] == "beide" and koerper["vorrang"] == "system" and koerper["bildmodell"] == "qwen/qwen3.8-27b"
        assert koerper["sprachen"] == ["de"] and koerper["striche"] == STRICHE


async def test_vorgaben_des_dienstes_ohne_angabe(aufbau: Aufbau) -> None:
    assert (await _erkennen(aufbau, erkenner="system")).status_code == 200
    koerper = json.loads(aufbau.attrappe.anfragen[-1].content)
    assert "vorrang" not in koerper and "bildmodell" not in koerper and koerper["erkenner"] == "system"


async def test_bildmodell_zu_langsam_liest_nach(aufbau: Aufbau) -> None:
    aufbau.attrappe.bildmodell_langsam = True
    antwort = await _erkennen(aufbau, erkenner="beide")
    assert antwort.status_code == 200
    erkannt = antwort.json()
    assert erkannt["text"] == "Hallo Welt"
    assert any("nur die Erkennung des Systems" in h for h in erkannt["hinweise"])
    assert [json.loads(r.content)["erkenner"] for r in aufbau.attrappe.anfragen if r.method == "POST"] == ["beide", "system"]


async def test_fehler_des_dienstes(aufbau: Aufbau) -> None:
    aufbau.attrappe.dienst_fehler = 503
    antwort = await _erkennen(aufbau)
    assert antwort.status_code == 503 and "kein Erkenner" in antwort.json()["meldung"]
    aufbau.attrappe.dienst_fehler = 422
    assert (await _erkennen(aufbau)).status_code == 422


async def test_meldungen_ohne_interna(aufbau: Aufbau, caplog: pytest.LogCaptureFixture) -> None:
    """Meldungen der KiZentrale können Rechner, Adressen und Pfade nennen: Sie gehen ins Protokoll, nie zum Gerät."""
    intern = "nicht erreichbar: ConnectError [Errno 61] Connect call failed ('198.51.100.3', 8601) /srv/x/modelle"
    aufbau.attrappe.antwort = httpx.Response(503, json={"error": {"code": "dienst_nicht_erreichbar", "message": intern}})
    antwort = await _erkennen(aufbau)
    assert antwort.status_code == 503
    meldung = antwort.json()["meldung"]
    assert "nicht erreichbar" in meldung and "198.51.100.3" not in meldung and "/srv" not in meldung
    assert "198.51.100.3" in caplog.text
    aufbau.attrappe.antwort = httpx.Response(500, text=f"Traceback ... {intern}")
    meldung = (await _erkennen(aufbau)).json()["meldung"]
    assert "198.51.100.3" not in meldung and "Traceback" not in meldung
    aufbau.attrappe.antwort = httpx.Response(400, json={"error": {"code": "eingabe", "message": f"Feld x: {intern}"}})
    antwort = await _erkennen(aufbau)
    assert antwort.status_code == 422 and "198.51.100.3" not in antwort.json()["meldung"]
    assert SCHLUESSEL not in caplog.text


async def test_antwort_wird_geprueft(aufbau: Aufbau) -> None:
    """Was nicht nach `Erkannt` aussieht (auch NaN, das Pythons JSON annimmt), geht nicht zum Gerät."""
    aufbau.attrappe.antwort = httpx.Response(200, json={"text": "x"})
    antwort = await _erkennen(aufbau)
    assert antwort.status_code == 502 and "lässt sich nicht lesen" in antwort.json()["meldung"]
    roh = json.dumps(_erkannt("system")).replace('"x": 10', '"x": NaN')
    aufbau.attrappe.antwort = httpx.Response(200, content=roh.encode(), headers={"content-type": "application/json"})
    assert (await _erkennen(aufbau)).status_code == 502


async def test_groesse_begrenzt(tmp_path: Path) -> None:
    """Der Rumpf wird nur bis zur Grenze gelesen; darüber 413, und die KiZentrale sieht nichts."""
    async with _aufbau(tmp_path, handschrift_hoechstens_mb=0.001) as a:
        punkte = [[i, i, i / 1000, 0.5, 1.0, 1.0] for i in range(200)]
        antwort = await _erkennen(a, striche=[{"id": "s1", "punkte": punkte}])
        assert antwort.status_code == 413 and antwort.json()["art"] == "zu_gross" and "MB" in antwort.json()["meldung"]
        assert not any(r.method == "POST" for r in a.attrappe.anfragen)
        assert (await _erkennen(a)).status_code == 200


async def test_frist_gilt_fuer_den_ganzen_auftrag(tmp_path: Path) -> None:
    """Ein Dienst, der tröpfelnd antwortet, hält den Auftrag nicht über die Frist (httpx misst nur je Lesen)."""
    async with _aufbau(tmp_path, handschrift_zeitgrenze_s=0.2, handschrift_nachlesen_s=0.2) as a:
        a.attrappe.verzoegerung_s = 1.0
        antwort = await _erkennen(a, erkenner="system")
        assert antwort.status_code == 503 and "nicht geantwortet" in antwort.json()["meldung"]


async def test_auftrag_wird_geprueft(aufbau: Aufbau) -> None:
    assert (await aufbau.client.post("/api/v1/anbindungen/handschrift/erkennen", json={"striche": []})).status_code == 422
    falsch = [{"id": "s1", "punkte": [[1, 2]]}]
    assert (await aufbau.client.post("/api/v1/anbindungen/handschrift/erkennen", json={"striche": falsch})).status_code == 422
    assert (await _erkennen(aufbau, erkenner="alle")).status_code == 422
    assert aufbau.attrappe.anfragen == [] or all(r.method == "GET" for r in aufbau.attrappe.anfragen)


async def test_eingabefeld_reicht_durch(aufbau: Aufbau) -> None:
    """Ein Feld der Formel-Werkstatt: Bereich geht so zur KiZentrale, `zeichen` kommt geprüft zurück."""
    antwort = await _erkennen(aufbau, bereiche=[FELD], erkenner="beide")
    assert antwort.status_code == 200, antwort.text
    [feld] = antwort.json()["zeichen"]
    assert feld["id"] == "feld" and feld["text"] == "7" and "neu" not in feld
    assert feld["kandidaten"] == [{"text": "7", "zuverlaessigkeit": 0.6}, {"text": "1", "zuverlaessigkeit": 0.4}]
    koerper = json.loads(aufbau.attrappe.anfragen[-1].content)
    assert koerper["bereiche"] == [FELD]
    knapp = {"art": "zeichen", "id": "z", "striche": ["s1"], "zeichenvorrat": "formelzeichen"}
    assert (await _erkennen(aufbau, bereiche=[knapp])).status_code == 200
    assert json.loads(aufbau.attrappe.anfragen[-1].content)["bereiche"] == [knapp]
    ohne = await _erkennen(aufbau)
    assert ohne.json()["zeichen"] == [] and "bereiche" not in json.loads(aufbau.attrappe.anfragen[-1].content)


@pytest.mark.parametrize("bereiche", [
    [FELD, FELD],
    [{**FELD, "striche": ["s9"]}],
    [{**FELD, "striche": ["s1"]}, {**FELD, "id": "zwei", "striche": ["s1", "s2"]}],
    [{**FELD, "striche": []}],
    [{**FELD, "zeichenvorrat": "alles"}],
    [{**FELD, "zeichenvorrat": ["+", "-"]}],
    [{**FELD, "hoechstens": 0}],
    [{**FELD, "feld": {"x": 0, "y": 0, "breite": 320, "hoehe": 0}}],
    [{**FELD, "art": "formel"}],
    [{**FELD, "id": "x" * 65}],
    [{**FELD, "farbe": "rot"}],
])
async def test_eingabefelder_werden_geprueft(aufbau: Aufbau, bereiche: list[dict[str, object]]) -> None:
    """Was die KiZentrale mit 422 ablehnen würde, prüft schon MarkdownCraft; sie sieht davon nichts."""
    antwort = await _erkennen(aufbau, bereiche=bereiche)
    assert antwort.status_code == 422, antwort.text
    assert not any(r.method == "POST" for r in aufbau.attrappe.anfragen)


async def test_hoechstens_64_eingabefelder(aufbau: Aufbau) -> None:
    striche = [{"id": f"s{i}", "punkte": [[i, 0, 0.0]]} for i in range(65)]
    bereiche = [{**FELD, "id": f"f{i}", "striche": [f"s{i}"]} for i in range(65)]
    assert (await _erkennen(aufbau, striche=striche, bereiche=bereiche)).status_code == 422
    assert (await _erkennen(aufbau, striche=striche, bereiche=bereiche[:64])).status_code == 200


async def test_antwort_der_eingabefelder_wird_geprueft(aufbau: Aufbau) -> None:
    """Fehlt ein Feld, kommt ein fremdes oder eines doppelt, landet nichts im falschen Feld: 502 mit dem Satz der Felder."""
    gut = _mit_zeichen({"erkenner": "beide", "bereiche": [FELD]})
    zeichen = gut["zeichen"]
    assert isinstance(zeichen, list)
    for falsch in ([], [{**zeichen[0], "id": "fremd"}], [zeichen[0], zeichen[0]],
                   [{**zeichen[0], "kandidaten": [{"text": "7", "zuverlaessigkeit": 1.5}]}]):
        aufbau.attrappe.antwort = httpx.Response(200, json={**gut, "zeichen": falsch})
        antwort = await _erkennen(aufbau, bereiche=[FELD])
        assert antwort.status_code == 502, falsch
        assert antwort.json()["meldung"] == "Die Antwort der Handschrift-Erkennung lässt sich nicht lesen. Die Striche bleiben im Feld."
    aufbau.attrappe.antwort = httpx.Response(200, json=gut)
    assert (await _erkennen(aufbau, bereiche=[FELD])).status_code == 200


async def test_saetze_je_art_des_auftrags(aufbau: Aufbau) -> None:
    """Das Schreibfeld sendet nach einem Fehler von selbst noch einmal, ein Eingabefeld nicht; die Sätze sagen das."""
    aufbau.attrappe.dienst_fehler = 503
    feld = (await _erkennen(aufbau, bereiche=[FELD])).json()["meldung"]
    text = (await _erkennen(aufbau)).json()["meldung"]
    assert feld == "Diese Striche konnte kein Erkenner lesen. Die Striche bleiben im Feld. Versuch es gleich noch einmal."
    assert text.endswith("wird noch einmal umgewandelt.")
    aufbau.attrappe.dienst_fehler = None
    aufbau.attrappe.weg = True
    antwort = await _erkennen(aufbau, bereiche=[FELD])
    assert antwort.status_code == 503 and "umgewandelt" not in antwort.json()["meldung"]
    assert antwort.json()["meldung"].endswith("Die Striche bleiben im Feld. Versuch es gleich noch einmal.")


async def test_eingabefeld_zu_langsam(tmp_path: Path) -> None:
    async with _aufbau(tmp_path, handschrift_zeitgrenze_s=0.2, handschrift_nachlesen_s=0.2) as a:
        a.attrappe.verzoegerung_s = 1.0
        antwort = await _erkennen(a, erkenner="system", bereiche=[FELD])
        assert antwort.status_code == 503
        assert antwort.json()["meldung"] == "Die Handschrift-Erkennung hat nach 0.2 s nicht geantwortet. Die Striche bleiben im Feld. Versuch es gleich noch einmal."
