"""Begriffe je Mappe wie in der App, gemeinsame Probe `gleich_mappen.json` (auch tests/gleich-mappen.test.ts)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from markdowncraft_sync.seiten.begriffe import begriff_finden, begriff_links, begriffe_fuer, begriffe_lesen, mappen_kette

PROBE: dict[str, Any] = json.loads((Path(__file__).parent / "gleich_mappen.json").read_text("utf-8"))
BEGRIFFE = begriffe_lesen(PROBE["datei"])


@pytest.mark.parametrize("fall", PROBE["ketten"], ids=lambda f: str(f["von"]))
def test_kette(fall: dict[str, Any]) -> None:
    assert mappen_kette(fall["von"]) == fall["kette"]


def test_datei_mit_mappe() -> None:
    assert [{"name": b.name, "mappe": b.mappe} for b in BEGRIFFE] == PROBE["begriffe"]
    assert BEGRIFFE[1].varianten == ["Stoff", "Materien"]


@pytest.mark.parametrize("fall", PROBE["finden"], ids=lambda f: f"{f['von']}:{f['name']}")
def test_finden(fall: dict[str, Any]) -> None:
    b = begriff_finden(BEGRIFFE, fall["name"], mappen_kette(fall["von"]))
    assert (None if b is None else {"name": b.name, "mappe": b.mappe}) == fall["begriff"]


@pytest.mark.parametrize("seite", PROBE["seiten"], ids=lambda s: s["pfad"])
def test_links_einer_seite(seite: dict[str, Any]) -> None:
    links = begriff_links(seite["text"], seite["pfad"], BEGRIFFE)
    assert [{"ziel": x.ziel, "begriff": x.begriff, "mappe": x.mappe} for x in links] == seite["links"]


def test_begriffe_einer_seite_in_der_reihenfolge_der_suche() -> None:
    reihe = begriffe_fuer(BEGRIFFE, "Astrax/Flotten/Schiffe.md")
    assert [(b.name, b.mappe) for b in reihe] == [
        ("Materie", "Astrax/Flotten"), ("Materie", "Astrax"), ("Größe", "astrax"), ("Materie", ""), ("Stoff", ""),
    ]
