"""Links nach einem Umzug anpassen wie in der App, gemeinsame Probe `gleich_links.json` (auch tests/gleich-links.test.ts)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from markdowncraft_sync.seiten.links import Schritt, links_anpassen, umzug_funktion

PROBE: dict[str, Any] = json.loads((Path(__file__).parent / "gleich_links.json").read_text("utf-8"))


@pytest.mark.parametrize("fall", PROBE["faelle"], ids=lambda f: f["name"])
def test_wie_die_app(fall: dict[str, Any]) -> None:
    schritte = [Schritt(s["alt"], s["neu"], bool(s.get("seite_mit_datei"))) for s in fall["schritte"]]
    r = links_anpassen(fall["text"], fall["alt"], fall["neu"], umzug_funktion(schritte))
    assert (r.text, r.anzahl) == (fall["erwartet"], fall["anzahl"])
