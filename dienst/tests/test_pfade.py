"""Strenge Pfadprüfung und Auflösung im Ordner."""

from __future__ import annotations

from pathlib import Path

import pytest

from markdowncraft_sync.fehler import MarkdownCraftFehler
from markdowncraft_sync.pfade import aufloesen, inhaltstyp, pruefe_name, pruefe_pfad


@pytest.mark.parametrize(
    "pfad",
    ["notiz.md", "Ordner/Unterordner/Seite.md", "Bilder/ä ö ü ß.png", ".klartext/einstellungen.json", "a b/c"],
)
def test_erlaubte_pfade(pfad: str) -> None:
    assert pruefe_pfad(pfad) == pfad


@pytest.mark.parametrize(
    "pfad",
    ["", "/etc/passwd", "../außen.md", "a/../../b", "a/./b", "a//b", "a/", "a\\b", "a\x00b", "zeile\numbruch",
     "tab\tname", "ende\x7f", "..", ".", " /a", "x" * 2000],
)
def test_abgewiesene_pfade(pfad: str) -> None:
    with pytest.raises(MarkdownCraftFehler) as fehler:
        pruefe_pfad(pfad)
    assert fehler.value.art == "ungueltiger_name"
    assert fehler.value.status == 400


def test_leer_nur_wo_erlaubt() -> None:
    assert pruefe_pfad("", leer_erlaubt=True) == ""


@pytest.mark.parametrize("name", ["a/b", ".verborgen", "", "  "])
def test_bereichsnamen_abgewiesen(name: str) -> None:
    with pytest.raises(MarkdownCraftFehler):
        pruefe_name(name)


def test_bereichsname_bereinigt() -> None:
    assert pruefe_name("  Meine   Notizen ") == "Meine Notizen"


def test_verknuepfung_nach_aussen_abgewiesen(tmp_path: Path) -> None:
    wurzel = tmp_path / "bereich"
    wurzel.mkdir()
    (tmp_path / "geheim").mkdir()
    (wurzel / "ausgang").symlink_to(tmp_path / "geheim")
    with pytest.raises(MarkdownCraftFehler):
        aufloesen(wurzel, "ausgang/datei.md")
    assert aufloesen(wurzel, "a/b.md") == wurzel.resolve() / "a" / "b.md"


def test_inhaltstyp() -> None:
    assert inhaltstyp("a/b.md") == "text/markdown; charset=utf-8"
    assert inhaltstyp("bild.PNG") == "image/png"
    assert inhaltstyp("ohne") is None
