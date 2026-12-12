"""Meldungen des Sync-Dienstes in normalem Deutsch, mit denselben Regeln wie tests/texte-sprache.test.ts.

Geprüft werden alle Zeichenketten im Code des Dienstes, die MarkdownCraft anzeigen kann. Außen vor bleiben Docstrings,
Kommentare und Beschreibungen von Feldern (`Field(description=...)`), die nur Entwickler lesen.
"""

from __future__ import annotations

import ast
import re
from pathlib import Path

import pytest

QUELLE = Path(__file__).resolve().parent.parent / "markdowncraft_sync"

#: Wendungen, die nicht zurückkommen sollen; Name der Regel und Muster.
REGELN: dict[str, re.Pattern[str]] = {
    "Semikolon": re.compile(r";"),
    "bitte": re.compile(r"\bbitte\b", re.I),
    "erneut statt noch einmal": re.compile(r"\berneut\b", re.I),
    "noch mal statt noch einmal": re.compile(r"\bnoch mal\b", re.I),
    "nicht (mehr)": re.compile(r"nicht \(mehr\)"),
    "fehlgeschlagen oder nicht möglich": re.compile(r"fehlgeschlagen|nicht möglich", re.I),
    "Passiv ohne Täter beim Abbrechen": re.compile(r"deshalb wurde abgebrochen|und wurde beendet"),
    "Etikett mit Doppelpunkt vor einem Satz": re.compile(r"^(Aus|Nicht nutzbar|Satz abgebrochen|Bereit): "),
}

#: Deutscher Text, keine Kennung und kein englischer Fehler eines anderen Programms.
DEUTSCH = re.compile(r"[äöüßÄÖÜ]|\b(der|die|das|ist|nicht|kein|keine|du|dein)\b")


def _doku(baum: ast.AST) -> set[int]:
    """Kennungen der Knoten, die nur Entwickler lesen: Docstrings und Beschreibungen von Feldern."""
    raus: set[int] = set()
    for knoten in ast.walk(baum):
        if isinstance(knoten, ast.Expr) and isinstance(knoten.value, ast.Constant):
            raus.add(id(knoten.value))
        if isinstance(knoten, ast.keyword) and knoten.arg == "description":
            raus.update(id(k) for k in ast.walk(knoten.value))
    return raus


def _meldungen() -> list[tuple[str, int, str]]:
    funde: list[tuple[str, int, str]] = []
    for datei in sorted(QUELLE.rglob("*.py")):
        baum = ast.parse(datei.read_text("utf-8"))
        doku = _doku(baum)
        for knoten in ast.walk(baum):
            if isinstance(knoten, ast.Constant) and isinstance(knoten.value, str) and id(knoten) not in doku:
                if DEUTSCH.search(knoten.value):
                    funde.append((str(datei.relative_to(QUELLE)), knoten.lineno, knoten.value))
    return funde


MELDUNGEN = _meldungen()


def test_findet_die_meldungen() -> None:
    assert len(MELDUNGEN) > 80


@pytest.mark.parametrize("regel", list(REGELN))
def test_keine_bekannte_wendung(regel: str) -> None:
    muster = REGELN[regel]
    treffer = [f"{datei}:{zeile}: {text}" for datei, zeile, text in MELDUNGEN if muster.search(text)]
    assert treffer == []
