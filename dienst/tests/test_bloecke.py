"""Blöcke einer Seite wie in der App, gemeinsame Probe `gleich_bloecke.json` (auch tests/gleich-bloecke.test.ts)."""

from __future__ import annotations

import json
from dataclasses import asdict
from pathlib import Path
from typing import Any

import pytest

from markdowncraft_sync.seiten.bloecke import abdruck, auszug, block_art, bloecke

PROBE: dict[str, Any] = json.loads((Path(__file__).parent / "gleich_bloecke.json").read_text("utf-8"))


@pytest.mark.parametrize("fall", PROBE["einzeln"], ids=[f["md"][:40] for f in PROBE["einzeln"]])
def test_einzelner_block(fall: dict[str, Any]) -> None:
    art = block_art(fall["md"])
    assert art == fall["art"]
    if art:
        assert auszug(art, fall["md"]) == fall["auszug"]
        assert abdruck(fall["md"]) == fall["abdruck"]


@pytest.mark.parametrize("fall", PROBE["seiten"], ids=[str(i) for i, _ in enumerate(PROBE["seiten"])])
def test_ganze_seite(fall: dict[str, Any]) -> None:
    assert [asdict(b) for b in bloecke(fall["md"])] == fall["bloecke"]


def test_abdruck_ueberhoert_leerraum_am_rand() -> None:
    assert abdruck("```js\nx()  \n```\n\n") == abdruck("```js\r\nx()\r\n```")


def test_gleiche_bloecke_zaehlen_je_art() -> None:
    md = "$$a$$\n\n![b](b.png)\n\n$$c$$\n"
    assert [(b.art, b.nr) for b in bloecke(md)] == [("formel", 1), ("bild", 1), ("formel", 2)]
