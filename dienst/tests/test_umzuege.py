"""`.klartext/umzuege.json` und die Reihenfolge nach einem Umzug wie die App, gemeinsame Probe
`gleich_umzuege.json` (auch tests/gleich-umzuege.test.ts)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from markdowncraft_sync.seiten.baum import reihenfolge_text, reihenfolge_umziehen
from markdowncraft_sync.seiten.links import Schritt, umzug_funktion
from markdowncraft_sync.seiten.umzuege import umzuege_anhaengen, umzuege_lesen, umzuege_text

PROBE: dict[str, Any] = json.loads((Path(__file__).parent / "gleich_umzuege.json").read_text("utf-8"))


def _schritt(d: dict[str, Any]) -> Schritt:
    return Schritt(d["alt"], d["neu"], bool(d.get("seite_mit_datei") or d.get("seiteMitDatei")))


def _als_json(liste: list[Schritt]) -> list[dict[str, Any]]:
    return [{"alt": u.alt, "neu": u.neu, **({"seiteMitDatei": True} if u.seite_mit_datei else {})} for u in liste]


@pytest.mark.parametrize("fall", PROBE["lesen"], ids=lambda f: f["text"][:30] or "leer")
def test_lesen(fall: dict[str, Any]) -> None:
    assert _als_json(umzuege_lesen(fall["text"])) == fall["erwartet"]


@pytest.mark.parametrize("fall", PROBE["anhaengen"], ids=lambda f: str(len(f["liste"])))
def test_anhaengen(fall: dict[str, Any]) -> None:
    liste = umzuege_anhaengen([_schritt(u) for u in fall["liste"]], [_schritt(u) for u in fall["neue"]], fall["hoechstens"])
    assert _als_json(liste) == fall["erwartet"]
    assert umzuege_text(liste) == fall["text"]


@pytest.mark.parametrize("fall", PROBE["reihenfolge"], ids=lambda f: ", ".join(s["alt"] for s in f["schritte"]))
def test_reihenfolge(fall: dict[str, Any]) -> None:
    neu = reihenfolge_umziehen(fall["rf"], umzug_funktion([_schritt(s) for s in fall["schritte"]]))
    assert neu == fall["erwartet"]
    assert reihenfolge_text(neu) == fall["text"]
