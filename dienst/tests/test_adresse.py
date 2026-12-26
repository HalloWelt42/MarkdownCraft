"""Seitenadressen wie in der App, gemeinsame Probe `gleich_adresse.json` (auch tests/gleich-adresse.test.ts)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from markdowncraft_sync.seiten.adresse import seiten_adresse

PROBE: dict[str, Any] = json.loads((Path(__file__).parent / "gleich_adresse.json").read_text("utf-8"))


@pytest.mark.parametrize("fall", PROBE["faelle"], ids=[f["adresse"] for f in PROBE["faelle"]])
def test_wie_die_app(fall: dict[str, str]) -> None:
    assert seiten_adresse(fall["bereich"], fall["datei"], fall.get("anker")) == fall["adresse"]


def test_mit_basis() -> None:
    assert seiten_adresse("nas:x", "A.md", "b", "https://markdowncraft.example.org/") == "https://markdowncraft.example.org/nas/nas:x/A#b"
