"""Begriffe eines Bereichs aus `.klartext/begriffe.md` (FORMAT.md, Abschnitt Begriffe), gelesen wie in der App
(src/kern/begriffe/tabelle.ts): die erste Tabelle mit Kopf und Trennzeile, Spalten über ihre Namen im Kopf (Reihenfolge
egal, sonst nach Lage), `\\|` als Zeichen in einer Zelle, Zeilen ohne Begriff entfallen."""

from __future__ import annotations

import re
from dataclasses import dataclass, field

_SPALTEN = {"begriff": "name", "name": "name", "ziel": "ziel", "varianten": "varianten", "variante": "varianten", "beschreibung": "beschreibung"}
_TRENNER = re.compile(r"^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$")


@dataclass
class Begriff:
    name: str
    ziel: str = ""
    """Pfad einer Seite ohne Endung (mit `#Anker`), eine Adresse oder `-> Begriff` (Weiterleitung)."""
    varianten: list[str] = field(default_factory=list)
    beschreibung: str = ""


def zellen_lesen(zeile: str) -> list[str]:
    rest = zeile.strip()
    if rest.startswith("|"):
        rest = rest[1:]
    if rest.endswith("|") and not rest.endswith("\\|"):
        rest = rest[:-1]
    zellen: list[str] = []
    aktuell = ""
    i = 0
    while i < len(rest):
        z = rest[i]
        if z == "\\" and rest[i + 1 : i + 2] == "|":
            aktuell += "|"
            i += 2
            continue
        if z == "|":
            zellen.append(aktuell.strip())
            aktuell = ""
        else:
            aktuell += z
        i += 1
    zellen.append(aktuell.strip())
    return zellen


def _ist_tabellen_zeile(zeile: str) -> bool:
    return "|" in zeile and zeile.strip() != ""


def begriffe_lesen(text: str | None) -> list[Begriff]:
    """Alle Begriffe in der Reihenfolge der Datei; ohne Datei oder Tabelle keine."""
    zeilen = (text or "").replace("\r\n", "\n").split("\n")
    for i in range(len(zeilen) - 1):
        if not _ist_tabellen_zeile(zeilen[i]) or not (_TRENNER.match(zeilen[i + 1]) and "-" in zeilen[i + 1]):
            continue
        namen = zellen_lesen(zeilen[i])
        spalten: dict[str, int] = {}
        for k, n in enumerate(namen):
            s = _SPALTEN.get(re.sub(r"[^a-zäöüß]", "", n.lower()))
            if s and s not in spalten:
                spalten[s] = k
        if "name" not in spalten:
            spalten = {s: k for k, s in enumerate(("name", "ziel", "varianten", "beschreibung")) if k < len(namen)}
        begriffe: list[Begriff] = []
        bis = i + 2
        while bis < len(zeilen) and _ist_tabellen_zeile(zeilen[bis]):
            zellen = zellen_lesen(zeilen[bis])

            def zelle(s: str, zellen: list[str] = zellen) -> str:
                k = spalten.get(s)
                return zellen[k] if k is not None and k < len(zellen) else ""

            if name := zelle("name"):
                varianten = [v.strip() for v in zelle("varianten").split(",") if v.strip()]
                begriffe.append(Begriff(name=name, ziel=zelle("ziel"), varianten=varianten, beschreibung=zelle("beschreibung")))
            bis += 1
        return begriffe
    return []
