"""Umbenennen und Verschieben über den Zugang für Programme und MCP, wie in der App: Dateien, Unterseiten
und Anhänge ziehen um, Links mit Pfad, Titel im Vorspann, Reihenfolge, Begriffe und Kommentare ziehen nach, alte
Adressen stehen in `.klartext/umzuege.json`. Mit `vorschau` bleibt alles, wie es ist."""

from __future__ import annotations

import json
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import httpx
import pytest
from test_programme import _bereich, _schluessel, _server

from markdowncraft_sync.seiten.umzuege import UMZUEGE_DATEI

SPIEL = {
    "Astrax.md": "---\ntitle: Astrax\n---\n# Astrax\n\nSiehe [Routen](Astrax/Handelsrouten.md) und [[Handelsrouten]].\n",
    "Astrax/Handelsrouten.md": "# Routen\n\n![Karte](assets/karte.png)\n\nZurück zu [Astrax](../Astrax.md), siehe [[Hafen]].\n",
    "Astrax/assets/karte.png": "PNG",
    "Nebelreich.md": "# Nebelreich\n\nHandel über [[Astrax/Handelsrouten]].\n",
    "Nebelreich/Hafen.md": "# Hafen\n",
    ".klartext/reihenfolge.json": json.dumps({"": ["Nebelreich.md", "Astrax.md"], "Astrax": ["Handelsrouten.md"]}),
    ".klartext/begriffe.md": "| Begriff | Ziel | Varianten | Beschreibung | Mappe |\n|---|---|---|---|---|\n"
    "| Hafen | Nebelreich/Hafen | | | Astrax |\n",
}


@pytest.fixture
def dienst(tmp_path: Path) -> Iterator[httpx.Client]:
    with _server(tmp_path) as client:
        yield client


def _datei(d: httpx.Client, bid: str, pfad: str) -> str | None:
    antwort = d.get(f"/bereiche/{bid}/datei", params={"pfad": pfad})
    if antwort.status_code == 404:
        return None
    assert antwort.status_code == 200, antwort.text
    return antwort.text


def _dateien(d: httpx.Client, bid: str) -> list[str]:
    return sorted(e["pfad"] for e in d.get(f"/bereiche/{bid}/baum").json() if e["art"] == "datei")


def _aufbau(d: httpx.Client, rechte: list[str] | None = None) -> tuple[str, dict[str, str]]:
    bid = _bereich(d, "nas", "Spiel", SPIEL)
    return bid, _schluessel(d, rechte or ["lesen", "schreiben"], name="Helfer GameCraft")


def _post(d: httpx.Client, bid: str, was: str, kopf: dict[str, str], **rumpf: Any) -> httpx.Response:
    return d.post(f"/programme/bereiche/{bid}/{was}", json=rumpf, headers=kopf)


def test_vorschau_aendert_nichts_und_nennt_die_folgen(dienst: httpx.Client) -> None:
    bid, kopf = _aufbau(dienst)
    vorher = _dateien(dienst, bid)
    antwort = _post(dienst, bid, "verschieben", kopf, pfad="Astrax/Handelsrouten.md", unter="Nebelreich.md", vorschau=True)
    assert antwort.status_code == 200, antwort.text
    e = antwort.json()
    assert e["vorschau"] is True and e["ziel"] == "Nebelreich/Handelsrouten.md"
    assert {(x["alt"], x["neu"]) for x in e["dateien"]} == {
        ("Astrax/Handelsrouten.md", "Nebelreich/Handelsrouten.md"),
        ("Astrax/assets/karte.png", "Nebelreich/assets/karte.png"),
    }
    assert {x["pfad"]: x["anzahl"] for x in e["links"]} == {"Astrax.md": 1}  # ../Astrax.md und assets/ gelten auch am neuen Ort
    # [[Hafen]] ging in der Mappe Astrax über den Begriff, unter Nebelreich gilt er nicht mehr
    assert e["begriff_wechsel"] == [
        {"pfad": "Nebelreich/Handelsrouten.md", "ziel": "Hafen", "anzahl": 1, "vorher": {"begriff": "Hafen", "mappe": "Astrax"}, "nachher": None}
    ]
    assert e["geschrieben"] == []
    assert _dateien(dienst, bid) == vorher
    assert _datei(dienst, bid, UMZUEGE_DATEI) is None


def test_verschieben_zieht_alles_nach(dienst: httpx.Client) -> None:
    bid, kopf = _aufbau(dienst)
    antwort = _post(dienst, bid, "verschieben", kopf, pfad="Astrax/Handelsrouten.md", unter="Nebelreich.md")
    assert antwort.status_code == 200, antwort.text
    assert antwort.json()["ziel"] == "Nebelreich/Handelsrouten.md"
    dateien = _dateien(dienst, bid)
    assert "Nebelreich/Handelsrouten.md" in dateien and "Nebelreich/assets/karte.png" in dateien
    assert not any(p.startswith("Astrax/") for p in dateien)
    assert "Siehe [Routen](Astrax/../Nebelreich/Handelsrouten.md)" not in (_datei(dienst, bid, "Astrax.md") or "")
    assert "[Routen](Nebelreich/Handelsrouten.md)" in (_datei(dienst, bid, "Astrax.md") or "")
    seite = _datei(dienst, bid, "Nebelreich/Handelsrouten.md") or ""
    assert "![Karte](assets/karte.png)" in seite and "[Astrax](../Astrax.md)" in seite
    # Der leere Unterseiten-Ordner von Astrax ist weg, die Reihenfolge folgt
    baum = dienst.get(f"/programme/bereiche/{bid}/seiten", headers=kopf).json()
    astrax = next(k for k in baum if k["titel"] == "Astrax")
    assert astrax.get("kinder", []) == []
    rf = json.loads(_datei(dienst, bid, ".klartext/reihenfolge.json") or "{}")
    assert "Astrax" not in rf
    umzuege = json.loads(_datei(dienst, bid, UMZUEGE_DATEI) or "{}")["umzuege"]
    assert {"alt": "Astrax/Handelsrouten.md", "neu": "Nebelreich/Handelsrouten.md"} in umzuege


def test_umbenennen_setzt_titel_und_legt_eine_weiterleitung_an(dienst: httpx.Client) -> None:
    bid, kopf = _aufbau(dienst)
    vorschau = _post(dienst, bid, "umbenennen", kopf, pfad="Astrax/Handelsrouten.md", titel="Fernhandel", vorschau=True).json()
    # [[Handelsrouten]] in Astrax.md und [[Astrax/Handelsrouten]] in Nebelreich.md zeigen auf den Titel
    assert vorschau["titel_links"] == 2 and vorschau["ziel"] == "Astrax/Fernhandel.md"
    antwort = _post(dienst, bid, "umbenennen", kopf, pfad="Astrax.md", titel="Spiele")
    assert antwort.status_code == 200, antwort.text
    e = antwort.json()
    assert e["ziel"] == "Spiele.md" and e["titel_im_vorspann"] is True
    assert (_datei(dienst, bid, "Spiele.md") or "").startswith("---\ntitle: Spiele\n---\n")
    assert "Spiele/Handelsrouten.md" in _dateien(dienst, bid)
    assert "[Routen](Spiele/Handelsrouten.md)" in (_datei(dienst, bid, "Spiele.md") or "")
    # Wiki-Links lösen über Titel auf und bleiben wie in der App, wie sie sind
    assert "[[Astrax/Handelsrouten]]" in (_datei(dienst, bid, "Nebelreich.md") or "")
    begriffe = _datei(dienst, bid, ".klartext/begriffe.md") or ""
    assert "| Hafen | Nebelreich/Hafen | | | Spiele |" in begriffe  # Mappe zieht mit
    # Auf den Titel "Astrax" zeigt kein Wiki-Link: keine Weiterleitung
    assert "Astrax |" not in begriffe
    umbenannt = _post(dienst, bid, "umbenennen", kopf, pfad="Spiele/Handelsrouten.md", titel="Fernhandel")
    assert umbenannt.status_code == 200, umbenannt.text
    begriffe = _datei(dienst, bid, ".klartext/begriffe.md") or ""
    # Zwei Wiki-Links zeigten auf den Titel: Eine Weiterleitung führt sie zur umbenannten Seite
    assert "| Handelsrouten | Spiele/Fernhandel | | Früherer Titel, nach Umbenennen | |" in begriffe
    assert "[Routen](Spiele/Fernhandel.md) und [[Handelsrouten]]" in (_datei(dienst, bid, "Spiele.md") or "")
    umzuege = json.loads(_datei(dienst, bid, UMZUEGE_DATEI) or "{}")["umzuege"]
    assert [u["alt"] for u in umzuege] == ["Astrax.md", "Astrax", "Spiele/Handelsrouten.md"]


def test_rechte_und_fehler(dienst: httpx.Client) -> None:
    bid, lesen = _aufbau(dienst, ["lesen"])
    assert _post(dienst, bid, "umbenennen", lesen, pfad="Astrax.md", titel="X").status_code == 403
    kopf = _schluessel(dienst, ["lesen", "schreiben"], name="Schreiber")
    weg = _post(dienst, bid, "verschieben", kopf, pfad="Gibt/Es/Nicht.md", unter="")
    assert weg.status_code == 404 and "Es hat sich nichts geändert." in weg.json()["meldung"]
    belegt = _post(dienst, bid, "umbenennen", kopf, pfad="Astrax.md", titel="Nebelreich")
    assert belegt.status_code == 409 and belegt.json()["art"] == "existiert_schon"
    verborgen = _post(dienst, bid, "verschieben", kopf, pfad=".klartext/begriffe.md", unter="")
    assert verborgen.status_code == 403
    in_sich = _post(dienst, bid, "verschieben", kopf, pfad="Astrax.md", unter="Astrax/Handelsrouten.md")
    assert in_sich.status_code in (400, 409) and "Es hat sich nichts geändert." in in_sich.json()["meldung"]
    assert _datei(dienst, bid, UMZUEGE_DATEI) is None


def test_titel_in_ungewohnter_form_wird_nicht_umbenannt(dienst: httpx.Client) -> None:
    bid = _bereich(dienst, "nas", "Spiel", {"Plan.md": "---\ntitle: >-\n  Plan\n---\nText\n"})
    kopf = _schluessel(dienst, ["lesen", "schreiben"])
    antwort = _post(dienst, bid, "umbenennen", kopf, pfad="Plan.md", titel="Entwurf")
    assert antwort.status_code == 409 and "seite_schreiben" in antwort.json()["meldung"]
    assert _dateien(dienst, bid) == ["Plan.md"]


def test_kommentare_ziehen_mit(dienst: httpx.Client) -> None:
    bid, kopf = _aufbau(dienst, ["lesen", "schreiben", "kommentieren"])
    neu = dienst.post(f"/programme/bereiche/{bid}/kommentare", params={"pfad": "Nebelreich.md"}, json={"seite": True, "text": "Prüfen"}, headers=kopf)
    assert neu.status_code == 201, neu.text
    assert _post(dienst, bid, "umbenennen", kopf, pfad="Nebelreich.md", titel="Nebel").status_code == 200
    faeden = dienst.get(f"/programme/bereiche/{bid}/kommentare", params={"pfad": "Nebel.md"}, headers=kopf).json()
    assert [f["text"] for f in faeden["faeden"]] == ["Prüfen"]
    assert "Nebel/Hafen.md" in _dateien(dienst, bid)


def test_mcp_werkzeuge(dienst: httpx.Client) -> None:
    bid, kopf = _aufbau(dienst)
    liste = dienst.post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"}, headers=kopf).json()
    namen = {w["name"] for w in liste["result"]["tools"]}
    assert {"seite_umbenennen", "seite_verschieben"} <= namen
    aufruf = {
        "jsonrpc": "2.0",
        "id": 2,
        "method": "tools/call",
        "params": {"name": "seite_verschieben", "arguments": {"bereich": bid, "pfad": "Nebelreich/Hafen.md", "unter": "", "vorschau": True}},
    }
    antwort = dienst.post("/mcp", json=aufruf, headers=kopf).json()
    ergebnis = json.loads(antwort["result"]["content"][0]["text"])
    assert ergebnis["ziel"] == "Hafen.md" and ergebnis["vorschau"] is True
