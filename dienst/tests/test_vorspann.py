"""Titel, Symbol und Schlagwörter aus dem Vorspann wie die App. Die Erwartungen in `gleich_vorspann.json`
rechnet die App (tests/gleich-vorspann.test.ts), hier muss der Dienst dasselbe liefern."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from markdowncraft_sync.seiten.text import seiten_meta

PROBE: dict[str, Any] = json.loads((Path(__file__).parent / "gleich_vorspann.json").read_text("utf-8"))


@pytest.mark.parametrize("fall", PROBE["faelle"], ids=lambda f: json.dumps(f["eingabe"], ensure_ascii=False)[:60])
def test_wie_die_app(fall: dict[str, Any]) -> None:
    meta = seiten_meta(fall["eingabe"])
    assert (meta.titel, meta.symbol, meta.schlagwoerter) == (fall.get("titel"), fall.get("symbol"), fall["schlagwoerter"])


def test_genug_faelle() -> None:
    """Die Falldatei deckt tolerant gelesene Zeilen, mehrzeilige Listen und kaputte Vorspann ab."""
    eingaben = [f["eingabe"] for f in PROBE["faelle"]]
    assert len(eingaben) >= 50
    assert any("Rezept: Brot" in e for e in eingaben)
    assert any("tags: [a,\n  b]" in e for e in eingaben)
