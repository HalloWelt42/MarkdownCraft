"""Plan zum Umbenennen und Verschieben wie die App, gemeinsame Probe `gleich_umbau.json` (auch
tests/gleich-umbau.test.ts)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from markdowncraft_sync.fehler import MarkdownCraftFehler
from markdowncraft_sync.seiten.umbau import Umbau, dateiname_aus_titel

from umbau_stand import lage_aus, plan_als_dict

PROBE: dict[str, Any] = json.loads((Path(__file__).parent / "gleich_umbau.json").read_text("utf-8"))


def _name(f: dict[str, Any]) -> str:
    return f"{f['stand']} {f['art']} {f['kennung']} {f.get('titel', f.get('eltern'))}"


@pytest.mark.parametrize("fall", PROBE["faelle"], ids=_name)
def test_wie_die_app(fall: dict[str, Any]) -> None:
    stand = PROBE["staende"][fall["stand"]]
    u = Umbau(lage_aus(stand["dateien"], stand["regel"]))
    try:
        plan = u.umbenennen(fall["kennung"], fall["titel"]) if fall["art"] == "umbenennen" else u.verschieben(fall["kennung"], fall["eltern"])
        ist: dict[str, Any] = plan_als_dict(plan)
    except MarkdownCraftFehler as fehler:
        ist = {"fehler": fehler.art}
    assert ist == fall["erwartet"]


def test_dateiname_aus_titel_lang_und_reserviert() -> None:
    assert dateiname_aus_titel("con") == "Ohne Titel"
    assert len(dateiname_aus_titel("x" * 200)) == 120
    assert dateiname_aus_titel("😀" * 70) == "😀" * 60
