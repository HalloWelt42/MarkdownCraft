"""Titel im Vorspann setzen wie die App, gemeinsame Probe `gleich_titel.json` (auch tests/gleich-titel.test.ts)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from markdowncraft_sync.seiten.titel import titel_setzen

PROBE: dict[str, Any] = json.loads((Path(__file__).parent / "gleich_titel.json").read_text("utf-8"))


@pytest.mark.parametrize("fall", PROBE["faelle"], ids=lambda f: f["name"])
def test_wie_die_app(fall: dict[str, Any]) -> None:
    neu = titel_setzen(fall["text"], fall["titel"])
    if fall["dienst_lehnt_ab"]:
        assert neu is None
        assert fall["erwartet"] != fall["text"], "abgelehnt wird nur, wo die App etwas ändert"
    else:
        assert neu == fall["erwartet"]


def test_abgelehnt_nur_bei_geduldeten_zeilen() -> None:
    abgelehnt = [f["name"] for f in PROBE["faelle"] if f["dienst_lehnt_ab"]]
    assert abgelehnt == ["geduldete Zeile im Titel", "geduldete Zeile anderswo"]
