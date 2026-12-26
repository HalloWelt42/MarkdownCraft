"""Begriffsdatei schreiben und Begriffe nach einem Umzug wie die App, gemeinsame Probe
`gleich_begriffe_datei.json` (auch tests/gleich-begriffe-datei.test.ts)."""

from __future__ import annotations

import json
from dataclasses import asdict
from pathlib import Path
from typing import Any

import pytest

from markdowncraft_sync.seiten.begriffe import Begriff, BegriffeDatei, begriffe_nach_umzug, neue_mappe, neues_begriff_ziel
from markdowncraft_sync.seiten.links import Schritt, umzug_funktion

PROBE: dict[str, Any] = json.loads((Path(__file__).parent / "gleich_begriffe_datei.json").read_text("utf-8"))


def _umzug(schritte: list[dict[str, Any]]):  # noqa: ANN202
    return umzug_funktion([Schritt(s["alt"], s["neu"], bool(s.get("seite_mit_datei"))) for s in schritte])


def _begriff(d: dict[str, Any]) -> Begriff:
    return Begriff(name=d.get("name", ""), ziel=d.get("ziel", ""), varianten=list(d.get("varianten", [])), beschreibung=d.get("beschreibung", ""), mappe=d.get("mappe", ""))


@pytest.mark.parametrize("fall", PROBE["datei"], ids=lambda f: f["name"])
def test_datei_wie_die_app(fall: dict[str, Any]) -> None:
    d = BegriffeDatei(fall["text"])
    for op in fall["ops"]:
        if op["art"] == "anlegen":
            d.anlegen(_begriff(op["b"]))
        elif op["art"] == "ersetzen":
            d.ersetzen(_begriff(op["k"]), _begriff(op["b"]))
        else:
            d.entfernen(_begriff(op["k"]))
    assert d.text() == fall["erwartet"]
    assert [asdict(b) for b in d.liste()] == fall["liste"]


@pytest.mark.parametrize("fall", PROBE["ziele"], ids=lambda f: f["ziel"])
def test_ziel_wie_die_app(fall: dict[str, Any]) -> None:
    assert neues_begriff_ziel(fall["ziel"], _umzug(fall["schritte"])) == fall["erwartet"]


@pytest.mark.parametrize("fall", PROBE["mappen"], ids=lambda f: f["mappe"] or "Bereich")
def test_mappe_wie_die_app(fall: dict[str, Any]) -> None:
    assert neue_mappe(fall["mappe"], _umzug(fall["schritte"])) == fall["erwartet"]


DATEI = "| Begriff | Ziel | Varianten | Beschreibung | Mappe |\n|---|---|---|---|---|\n| Materie | Astrax/Wirtschaft | | | Astrax |\n| Routen | Handel | | Früherer Titel, nach Umbenennen | |\n"


def test_nach_umzug_ziele_mappen_und_weiterleitung() -> None:
    umzug = umzug_funktion([Schritt("Astrax", "Spiele/Astrax")])
    neu = begriffe_nach_umzug(DATEI, umzug, ("Alte Seite", "Spiele/Astrax/Neue Seite.md"), lambda _ziel: None)
    assert neu is not None
    namen = {b.name: b for b in BegriffeDatei(neu).liste()}
    assert (namen["Materie"].ziel, namen["Materie"].mappe) == ("Spiele/Astrax/Wirtschaft", "Spiele/Astrax")
    assert namen["Alte Seite"].ziel == "Spiele/Astrax/Neue Seite"
    assert namen["Routen"].ziel == "Handel"


def test_nach_umzug_ueberholte_weiterleitung_entfaellt() -> None:
    umzug = umzug_funktion([Schritt("Andere.md", "X/Andere.md")])
    neu = begriffe_nach_umzug(DATEI, umzug, None, lambda ziel: "Routen" if ziel == "Handel" else None)
    assert neu is not None and "Routen" not in neu and "Materie" in neu


def test_nach_umzug_ohne_aenderung() -> None:
    assert begriffe_nach_umzug(DATEI, umzug_funktion([Schritt("Andere.md", "X/Andere.md")]), None, lambda _z: None) is None
