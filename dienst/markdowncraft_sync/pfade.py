"""Strenge Prüfung relativer POSIX-Pfade und ihre Auflösung in einem Ordner.

Erlaubt sind nur bereinigte Pfade ohne führenden Schrägstrich, ohne leere Teile, ohne "." und "..",
ohne Rückstrich und ohne Steuerzeichen.
"""

from __future__ import annotations

import mimetypes
import os
from collections.abc import Iterable
from datetime import UTC, datetime
from pathlib import Path

from .fehler import MarkdownCraftFehler

KLARTEXT_ORDNER = ".klartext"
PAPIERKORB_ORDNER = f"{KLARTEXT_ORDNER}/papierkorb"
HOECHSTE_PFADLAENGE = 1024
TEXT_TYPEN = {".md": "text/markdown", ".markdown": "text/markdown", ".txt": "text/plain"}


def _ungueltig(pfad: str, grund: str) -> MarkdownCraftFehler:
    return MarkdownCraftFehler("ungueltiger_name", f"Den Pfad '{pfad}' kannst du nicht verwenden ({grund}). Es hat sich nichts geändert.", pfad)


def pruefe_pfad(pfad: str, leer_erlaubt: bool = False) -> str:
    """Gibt den Pfad unverändert zurück, wenn er erlaubt ist; sonst MarkdownCraftFehler(ungueltiger_name)."""
    if pfad == "":
        if leer_erlaubt:
            return pfad
        raise _ungueltig(pfad, "der Pfad ist leer")
    if len(pfad) > HOECHSTE_PFADLAENGE:
        raise _ungueltig(pfad[:80], "der Pfad ist zu lang")
    if "\\" in pfad or any(ord(z) < 32 or ord(z) == 127 for z in pfad):
        raise _ungueltig(pfad, "Rückstriche und Steuerzeichen sind nicht erlaubt")
    if pfad.startswith("/"):
        raise _ungueltig(pfad, "absolute Pfade sind nicht erlaubt")
    for teil in pfad.split("/"):
        if teil.strip() in ("", ".", ".."):
            raise _ungueltig(pfad, "leere Teile, '.' und '..' sind nicht erlaubt")
    return pfad


def pruefe_name(name: str) -> str:
    """Name eines Bereichs: genau ein Pfadteil, nicht verborgen."""
    name = " ".join(name.split())
    pruefe_pfad(name)
    if "/" in name or name.startswith("."):
        raise _ungueltig(name, "ein Name ist ein einzelner Teil und beginnt nicht mit einem Punkt")
    return name


def freier_name(wunsch: str, vergeben: Iterable[str]) -> str:
    """`wunsch` oder, wenn vergeben, `wunsch 2`, `wunsch 3` ...; ohne Unterschied von Groß und Klein (wie die Oberfläche)."""
    belegt = {v.lower() for v in vergeben}
    if wunsch.lower() not in belegt:
        return wunsch
    nummer = 2
    while f"{wunsch} {nummer}".lower() in belegt:
        nummer += 1
    return f"{wunsch} {nummer}"


def liegt_in(pfad: str, ordner: str) -> bool:
    return ordner == "" or pfad == ordner or pfad.startswith(f"{ordner}/")


def papierkorb_stempel(zeit: datetime | None = None) -> str:
    """Wie im Browser: ISO-Zeit in UTC, Doppelpunkte und Punkte als Bindestrich."""
    zeit = zeit or datetime.now(UTC)
    return zeit.strftime("%Y-%m-%dT%H-%M-%S-") + f"{zeit.microsecond // 1000:03d}Z"


def verdraengt_name(pfad: str, stempel: str) -> str:
    """Name des verdrängten Stands einer Datei neben ihr: `Notiz (verdrängt <stempel>).md`."""
    basis = name(pfad)
    punkt = basis.find(".", 1)
    stamm, endung = (basis[:punkt], basis[punkt:]) if punkt > 0 else (basis, "")
    return verbinden(eltern(pfad), f"{stamm} (verdrängt {stempel}){endung}")


def eltern(pfad: str) -> str:
    return pfad.rpartition("/")[0]


def name(pfad: str) -> str:
    return pfad.rpartition("/")[2]


def verbinden(*teile: str) -> str:
    return "/".join(t.strip("/") for t in teile if t)


def aufloesen(wurzel: Path, pfad: str) -> Path:
    """Systempfad zu einem geprüften Pfad. Weist symbolische Verknüpfungen ab, die aus der Wurzel herausführen."""
    pruefe_pfad(pfad, leer_erlaubt=True)
    wurzel_echt = wurzel.resolve()
    ziel = wurzel_echt.joinpath(*pfad.split("/")) if pfad else wurzel_echt
    echt = Path(os.path.realpath(ziel))
    if echt != wurzel_echt and wurzel_echt not in echt.parents:
        raise _ungueltig(pfad, "er führt aus dem Bereich hinaus")
    return ziel


# Endungen, die ein Browser ohne Skript anzeigt (wie `sicherAnzeigbar` in src/kern/extern.ts).
SICHER_ANZEIGBAR = frozenset({
    ".png", ".jpg", ".jpeg", ".gif", ".webp", ".avif", ".bmp", ".ico", ".apng", ".pdf",
    ".mp4", ".m4v", ".webm", ".ogv", ".mov",
    ".mp3", ".wav", ".ogg", ".oga", ".m4a", ".aac", ".flac", ".opus", ".weba",
    ".txt", ".md", ".markdown",
})

# Für alles andere (HTML, SVG, XML, Unbekanntes): Ein Aufruf als Seite läuft abgeschottet, ohne Skript.
ABGESCHOTTET = "sandbox; default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'"


def sicher_anzeigbar(pfad: str) -> bool:
    basis = name(pfad)
    return "." in basis and basis[basis.rfind(".") :].lower() in SICHER_ANZEIGBAR


def inhaltstyp(pfad: str) -> str | None:
    """Medientyp nach der Endung; Texte mit Zeichensatz."""
    basis = name(pfad)
    endung = basis[basis.rfind(".") :].lower() if "." in basis else ""
    if endung in TEXT_TYPEN:
        return f"{TEXT_TYPEN[endung]}; charset=utf-8"
    return mimetypes.guess_type(basis)[0]
