"""Kommentare über den Zugang für Programme und MCP (lesen, anlegen mit Zitat, antworten, bearbeiten,
erledigen), mit dem Recht `kommentieren`, in der Zeilenform der App und ohne fremde Zeilen anzufassen."""

from __future__ import annotations

import json
from collections.abc import Iterator
from pathlib import Path

import httpx
import pytest
from test_programme import _bereich, _schluessel, _server

from markdowncraft_sync.kommentare import zeilen_lesen
from markdowncraft_sync.programme.kommentare import Stand, anker_bilden, angabe_setzen, faeden, lesetext

SEITE = "---\ntitle: Regeln\n---\n# Kampf\n\nEin **Angriff** kostet zwei Punkte.\n\n- Verteidigung kostet einen Punkt.\n"
DATEI = ".klartext/kommentare/Regeln.md.json"


@pytest.fixture
def dienst(tmp_path: Path) -> Iterator[httpx.Client]:
    with _server(tmp_path) as client:
        yield client


def _datei(d: httpx.Client, bid: str) -> str:
    antwort = d.get(f"/bereiche/{bid}/datei", params={"pfad": DATEI})
    assert antwort.status_code == 200, antwort.text
    return antwort.text


def _aufbau(d: httpx.Client, rechte: list[str] | None = None) -> tuple[str, dict[str, str]]:
    bid = _bereich(d, "nas", "Spiel", {"Regeln.md": SEITE})
    return bid, _schluessel(d, rechte or ["lesen", "kommentieren"], name="Helfer GameCraft")


# ---- Reine Logik ----


def test_lesetext_ohne_markdown_zeichen_und_leere_zeilen() -> None:
    assert lesetext("Regeln.md", SEITE) == "Kampf\nEin Angriff kostet zwei Punkte.\nVerteidigung kostet einen Punkt."


def test_anker_mit_umgebung_stelle_und_vorkommen() -> None:
    anker = anker_bilden("Regeln.md", SEITE, "kostet", 2)
    text = lesetext("Regeln.md", SEITE)
    assert anker["zitat"] == "kostet" and anker["stelle"] == text.index("kostet", text.index("kostet") + 1)
    assert text[anker["stelle"] - len(anker["vorher"]) : anker["stelle"]] == anker["vorher"]
    assert len(anker["vorher"]) <= 32 and len(anker["nachher"]) <= 32


def test_neue_angaben_kommen_in_der_reihenfolge_der_app() -> None:
    wert = {"anker": {}, "autor": "iPad", "erstellt": "x", "eigen": 1, "text": "a"}
    assert list(angabe_setzen(wert, "erledigt", {})) == ["anker", "autor", "erstellt", "eigen", "erledigt", "text"]
    assert list(angabe_setzen(wert, "geaendert", "y")) == ["anker", "autor", "erstellt", "eigen", "geaendert", "text"]


def test_antwort_ohne_ersten_kommentar_ist_ein_eigener_faden() -> None:
    stand = Stand.aus('{"fassung": 1\n,"k-2": {"zu": "k-weg", "autor": "Mac", "erstellt": "b", "text": "Antwort"}\n}\n', "Regeln.md")
    assert [f.id for f in faeden(stand)] == ["k-2"]


# ---- Über HTTP ----


def test_anlegen_antworten_bearbeiten_erledigen(dienst: httpx.Client) -> None:
    bid, kopf = _aufbau(dienst)
    weg = f"/programme/bereiche/{bid}/kommentare"
    neu = dienst.post(weg, params={"pfad": "Regeln.md"}, json={"zitat": "Angriff", "text": "Siehe TRI-4"}, headers=kopf)
    assert neu.status_code == 201, neu.text
    erster = neu.json()["id"]
    assert erster.startswith("k-")
    antwort = dienst.post(f"{weg}/{erster}/antworten", params={"pfad": "Regeln.md"}, json={"text": "Danke"}, headers=kopf)
    assert antwort.status_code == 201
    assert dienst.patch(f"{weg}/{erster}", params={"pfad": "Regeln.md"}, json={"text": "Siehe TRI-5"}, headers=kopf).status_code == 200
    assert dienst.put(f"{weg}/{erster}/erledigt", params={"pfad": "Regeln.md"}, json={"erledigt": True}, headers=kopf).status_code == 200

    faden = dienst.get(weg, params={"pfad": "Regeln.md"}, headers=kopf).json()["faeden"]
    assert len(faden) == 1
    f = faden[0]
    assert f["zitat"] == "Angriff" and f["text"] == "Siehe TRI-5" and f["autor"] == "Helfer GameCraft"
    assert f["geaendert"] and f["erledigt"]["von"] == "Helfer GameCraft"
    assert [a["text"] for a in f["antworten"]] == ["Danke"]

    # Datei in Zeilenform, wie die App sie liest
    text = _datei(dienst, bid)
    gelesen = zeilen_lesen(text)
    assert gelesen is not None and gelesen.kopf == {"fassung": 1} and len(gelesen.kommentare) == 2
    wert = dict((k, w) for k, w, _ in gelesen.kommentare)[erster]
    assert list(wert) == ["anker", "autor", "erstellt", "geaendert", "erledigt", "text"]
    assert wert["anker"]["vorher"] == "Kampf\nEin " and wert["anker"]["nachher"].startswith(" kostet zwei")

    # Wieder öffnen nimmt erledigt heraus
    assert dienst.put(f"{weg}/{erster}/erledigt", params={"pfad": "Regeln.md"}, json={"erledigt": False}, headers=kopf).status_code == 200
    assert "erledigt" not in dienst.get(weg, params={"pfad": "Regeln.md"}, headers=kopf).json()["faeden"][0]


def test_fremde_zeilen_bleiben_wortlich(dienst: httpx.Client) -> None:
    bid, kopf = _aufbau(dienst)
    vorher = '{"fassung": 1, "eigen": true\n,"k-ipad": {"anker": {"zitat": "Punkte", "vorher": "x", "nachher": "", "stelle": 30}, "autor": "iPad", "erstellt": "2026-12-04T10:00:00.000Z", "text": "Vom Gerät", "farbe": "rot"}\n}\n'
    assert dienst.put(f"/bereiche/{bid}/text", params={"pfad": DATEI}, json={"text": vorher}).status_code == 200
    weg = f"/programme/bereiche/{bid}/kommentare"
    assert dienst.post(f"{weg}/k-ipad/antworten", params={"pfad": "Regeln.md"}, json={"text": "Ja"}, headers=kopf).status_code == 201
    zeilen = _datei(dienst, bid).split("\n")
    assert zeilen[:2] == vorher.split("\n")[:2]
    assert zeilen[-2] == "}" and '"zu": "k-ipad"' in zeilen[2]


def test_rechte_und_eigene_kommentare(dienst: httpx.Client) -> None:
    bid, kopf = _aufbau(dienst, ["lesen"])
    weg = f"/programme/bereiche/{bid}/kommentare"
    ohne = dienst.post(weg, params={"pfad": "Regeln.md"}, json={"zitat": "Angriff", "text": "x"}, headers=kopf)
    assert ohne.status_code == 403 and "Kommentieren" in ohne.json()["meldung"]
    assert dienst.get(weg, params={"pfad": "Regeln.md"}, headers=kopf).json()["faeden"] == []

    geraet = '{"fassung": 1\n,"k-ipad": {"anker": {"zitat": "Punkte"}, "autor": "iPad", "erstellt": "a", "text": "Vom Gerät"}\n}\n'
    assert dienst.put(f"/bereiche/{bid}/text", params={"pfad": DATEI}, json={"text": geraet}).status_code == 200
    mit = _schluessel(dienst, ["lesen", "kommentieren"], [bid], name="Helfer")
    fremd = dienst.patch(f"{weg}/k-ipad", params={"pfad": "Regeln.md"}, json={"text": "geändert"}, headers=mit)
    assert fremd.status_code == 403
    assert _datei(dienst, bid) == geraet


def test_zitat_muss_in_der_seite_stehen_und_pfad_ist_eine_seite(dienst: httpx.Client) -> None:
    bid, kopf = _aufbau(dienst)
    weg = f"/programme/bereiche/{bid}/kommentare"
    fehlt = dienst.post(weg, params={"pfad": "Regeln.md"}, json={"zitat": "Drache", "text": "x"}, headers=kopf)
    assert fehlt.status_code == 404 and fehlt.json()["art"] == "nicht_gefunden"
    punkt = dienst.get(weg, params={"pfad": ".klartext/begriffe.md"}, headers=kopf)
    assert punkt.status_code == 403
    keine = dienst.get(weg, params={"pfad": "Gibt/es/nicht.md"}, headers=kopf)
    assert keine.status_code == 404


def test_mcp_kommentar_anlegen_und_lesen(dienst: httpx.Client) -> None:
    bid, kopf = _aufbau(dienst)

    def werkzeug(name: str, argumente: dict[str, object]) -> dict[str, object]:
        antwort = dienst.post(
            "/mcp", headers=kopf, json={"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": name, "arguments": argumente}}
        )
        assert antwort.status_code == 200, antwort.text
        return json.loads(antwort.json()["result"]["content"][0]["text"])

    neu = werkzeug("kommentar_anlegen", {"bereich": bid, "pfad": "Regeln.md", "zitat": "Verteidigung", "text": "Warum einen?"})
    assert str(neu["id"]).startswith("k-")
    gelesen = werkzeug("kommentare_lesen", {"bereich": bid, "pfad": "Regeln.md"})
    assert [f["zitat"] for f in gelesen["faeden"]] == ["Verteidigung"]  # type: ignore[index]
    fehler = werkzeug("kommentar_bearbeiten", {"bereich": bid, "pfad": "Regeln.md", "kommentar": "k-gibt-es-nicht", "text": "x"})
    assert fehler["fehler"] == "nicht_gefunden"


# ---- Blöcke und ganze Seite ----

BLOCKSEITE = "# Ablauf\n\nText.\n\n```mermaid\nflowchart LR\n  A --> B\n```\n\n$$a^2$$\n\n```mermaid\nflowchart TD\n  X --> Y\n```\n"


def test_seite_lesen_nennt_bloecke_und_kommentar_haengt_am_block(dienst: httpx.Client) -> None:
    bid = _bereich(dienst, "nas", "Spiel", {"Ablauf.md": BLOCKSEITE})
    kopf = _schluessel(dienst, ["lesen", "kommentieren"], name="Helfer GameCraft")
    seite = dienst.get(f"/programme/bereiche/{bid}/seite", params={"pfad": "Ablauf.md"}, headers=kopf).json()
    assert [(b["art"], b["nr"]) for b in seite["bloecke"]] == [("diagramm", 1), ("formel", 1), ("diagramm", 2)]
    assert seite["bloecke"][2]["auszug"] == "flowchart TD X --> Y"

    weg = f"/programme/bereiche/{bid}/kommentare"
    neu = dienst.post(weg, params={"pfad": "Ablauf.md"}, json={"block": {"art": "diagramm", "nr": 2}, "text": "Pfeil fehlt"}, headers=kopf)
    assert neu.status_code == 201, neu.text
    zur_seite = dienst.post(weg, params={"pfad": "Ablauf.md"}, json={"seite": True, "text": "Gliederung?"}, headers=kopf)
    assert zur_seite.status_code == 201, zur_seite.text

    faeden_ = dienst.get(weg, params={"pfad": "Ablauf.md"}, headers=kopf).json()["faeden"]
    assert faeden_[0]["block"] == {"art": "diagramm", "nr": 2, "auszug": "flowchart TD X --> Y"} and "zitat" not in faeden_[0]
    assert faeden_[1]["seite"] is True and "block" not in faeden_[1]

    gelesen = zeilen_lesen(_datei_von(dienst, bid, ".klartext/kommentare/Ablauf.md.json"))
    assert gelesen is not None
    werte = [w for _, w, _ in gelesen.kommentare]
    assert werte[0]["anker"]["block"]["art"] == "diagramm" and len(werte[0]["anker"]["block"]["abdruck"]) == 8
    assert werte[1]["anker"] == {"seite": True}


def test_block_muss_es_geben_und_genau_eine_stelle(dienst: httpx.Client) -> None:
    bid = _bereich(dienst, "nas", "Spiel", {"Ablauf.md": BLOCKSEITE})
    kopf = _schluessel(dienst, ["lesen", "kommentieren"], name="Helfer")
    weg = f"/programme/bereiche/{bid}/kommentare"
    fehlt = dienst.post(weg, params={"pfad": "Ablauf.md"}, json={"block": {"art": "diagramm", "nr": 3}, "text": "x"}, headers=kopf)
    assert fehlt.status_code == 404 and "2 Blöcke der Art diagramm" in fehlt.json()["meldung"]
    beides = dienst.post(weg, params={"pfad": "Ablauf.md"}, json={"zitat": "Text", "seite": True, "text": "x"}, headers=kopf)
    assert beides.status_code == 400 and "genau eins" in beides.json()["meldung"]
    nichts = dienst.post(weg, params={"pfad": "Ablauf.md"}, json={"text": "x"}, headers=kopf)
    assert nichts.status_code == 400


def _datei_von(d: httpx.Client, bid: str, pfad: str) -> str:
    antwort = d.get(f"/bereiche/{bid}/datei", params={"pfad": pfad})
    assert antwort.status_code == 200, antwort.text
    return antwort.text
