"""Ein Satz in einem eigenen Prozess: `python -m markdowncraft_sync.pdfsatz.lauf <ordner>`.

Der Ordner enthält `auftrag.json` (Normen, Speichergrenze, Paketordner), `satz/` (die Dateien des Pakets, `main.typ`
als Hauptdatei), `schriften/` und den leeren Paketordner. Der Satz sieht nur diese Schriften und diese Dateien, keine
Schriften des Systems, keine Pakete von der Platte (nur den leeren Paketordner) und kein Netz (die Umgebung aus
`auftrag.umgebung` leitet jeden Abruf an einen Vermittler, den es nicht gibt). Ergebnis: `ergebnis.pdf` oder
`fehler.json` (Liste von `{pfad, meldung}`).

Die Speichergrenze gilt für den Adressraum des Prozesses (`RLIMIT_AS`). Linux, also der Pi, hält sie ein: Wer sie
überschreitet, endet ohne Ergebnis, und der Dienst meldet den Abbruch. macOS kennt sie nicht; dort bleibt die
Zeitgrenze.

Eigener Prozess, weil der Satz rechnet und Speicher braucht: Die Ereignisschleife des Dienstes bleibt frei, eine
Zeitgrenze oder ein Abbruch beendet ihn sofort, und der Speicher geht danach ganz an das System zurück.
"""

from __future__ import annotations

import json
import os
import re
import resource
import sys
from pathlib import Path

#: Kopf einer Meldung und die Stelle darunter (`┌─ formeln/1.typ:1:3`)
_FEHLER = re.compile(r"^error:\s*(?P<meldung>.+)$")
_STELLE = re.compile(r"^\s*┌─\s*(?P<pfad>.+?):\d+:\d+\s*$")


def meldungen_aus(diagnose: str, ersatz: str) -> list[dict[str, str]]:
    """Fehler aus der Diagnose des Satzes, je mit der Datei relativ zum Satzordner (`/formeln/1.typ`)."""
    meldungen: list[dict[str, str]] = []
    for zeile in diagnose.splitlines():
        if treffer := _FEHLER.match(zeile):
            meldungen.append({"pfad": "", "meldung": treffer["meldung"].strip()})
        elif (treffer := _STELLE.match(zeile)) and meldungen and not meldungen[-1]["pfad"]:
            pfad = treffer["pfad"].strip().replace("\\", "/")
            meldungen[-1]["pfad"] = pfad if pfad.startswith("/") else f"/{pfad}"
    return meldungen or [{"pfad": "", "meldung": ersatz}]


def ohne_ordner(text: str, satz: Path) -> str:
    """Entfernt den Ordner des Satzes auf dem Server aus einer Meldung (`/tmp/markdowncraft-pdf-x/satz/a.png` wird `/a.png`)."""
    for ordner in {str(satz.resolve()), str(satz)}:
        text = text.replace(ordner, "")
    return text


def speicher_begrenzen(grenze: int | None) -> bool:
    """Begrenzt den Adressraum dieses Prozesses; False, wenn das System die Grenze nicht kennt (macOS)."""
    if not grenze:
        return False
    try:
        resource.setrlimit(resource.RLIMIT_AS, (grenze, grenze))
    except (ValueError, OSError):
        return False
    return True


def setzen(ordner: Path) -> None:
    auftrag = json.loads((ordner / "auftrag.json").read_text("utf-8"))
    speicher_begrenzen(auftrag.get("speicher"))
    import typst

    pakete = str(ordner / auftrag["pakete"])
    satz = ordner / "satz"
    # Pfade in Meldungen relativ zum Satzordner.
    os.chdir(satz)
    try:
        pdf = typst.compile(
            "main.typ",
            root=".",
            font_paths=[str(ordner / "schriften")],
            ignore_system_fonts=True,
            package_path=pakete,
            package_cache_path=pakete,
            sys_inputs={},
            pdf_standards=list(auftrag["normen"]),
            pdf_tags=True,
            format="pdf",
        )
    except typst.TypstError as f:
        # Meldungen nennen Pfade im Satz-Dateisystem, nie den Ordner des Auftrags auf dem Server.
        fehler = [{**m, "meldung": ohne_ordner(m["meldung"], satz)} for m in meldungen_aus(f.diagnostic or "", f.message or str(f))]
        (ordner / "fehler.json").write_text(json.dumps(fehler, ensure_ascii=False), "utf-8")
        return
    (ordner / "ergebnis.pdf").write_bytes(pdf)


if __name__ == "__main__":
    setzen(Path(sys.argv[1]))
