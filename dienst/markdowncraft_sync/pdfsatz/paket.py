"""Satzpaket, wie die Oberfläche es schickt (`src/pdf/paketformat.ts`, gleich in `src-tauri/src/pdf_satz.rs`):

    "KTSP" | Länge des Kopfes (u32, little-endian) | Kopf als JSON | Bytes der Dateien | Bytes der Schriften

Der Kopf nennt die Normen, die Dateien mit Pfad und Länge und die Längen der Schriften. Pfade sind absolut im
Satz-Dateisystem (`/main.typ`, `/bilder/1.svg`); was aus diesem herausführen würde, wird abgelehnt, ebenso ein Pfad,
der zugleich Datei und Ordner wäre. Jeder Fehler im Paket ist ein `PaketFehler`, nie ein Absturz des Dienstes.
"""

from __future__ import annotations

import json
import struct
from dataclasses import dataclass, field

KENNUNG = b"KTSP"
FASSUNG = 1
HAUPTDATEI = "/main.typ"
#: Normen, die der Satz in einem Lauf schreibt
NORMEN = ("ua-1", "a-2a")


class PaketFehler(ValueError):
    """Das Paket ist nicht lesbar; der Satz läuft gar nicht erst."""


@dataclass
class Paket:
    normen: list[str]
    dateien: list[tuple[str, bytes]] = field(default_factory=list)
    schriften: list[bytes] = field(default_factory=list)


def pfad_pruefen(pfad: str) -> str:
    """Ein Pfad im Satz-Dateisystem: absolut, ohne `..`, ohne leere Teile; Rückgabe ohne führenden Schrägstrich."""
    if not pfad.startswith("/") or "\\" in pfad or "\0" in pfad:
        raise PaketFehler(f"Pfad {pfad!r} ist nicht erlaubt")
    teile = pfad[1:].split("/")
    if not teile or any(t in ("", ".", "..") for t in teile):
        raise PaketFehler(f"Pfad {pfad!r} ist nicht erlaubt")
    return "/".join(teile)


def _liste(kopf: dict[str, object], schluessel: str) -> list[object]:
    wert = kopf.get(schluessel, [])
    if not isinstance(wert, list):
        raise PaketFehler(f"{schluessel} ist keine Liste")
    return wert


def _ohne_ueberschneidung(pfade: list[str]) -> None:
    """Kein Pfad darf zugleich Datei und Ordner sein (`/a` und `/a/b`); sonst ließe sich das Paket nicht ablegen."""
    dateien = set(pfade)
    for pfad in pfade:
        teile = pfad.split("/")
        for ende in range(2, len(teile)):
            if "/".join(teile[:ende]) in dateien:
                raise PaketFehler(f"Pfad {pfad!r} liegt unter einer Datei")


def paket_lesen(daten: bytes) -> Paket:
    if not daten.startswith(KENNUNG) or len(daten) < 8:
        raise PaketFehler("Kennung fehlt")
    (laenge,) = struct.unpack_from("<I", daten, 4)
    if 8 + laenge > len(daten):
        raise PaketFehler("Kopf unvollständig")
    try:
        kopf = json.loads(daten[8 : 8 + laenge].decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError, RecursionError) as f:
        raise PaketFehler(f"Kopf unlesbar: {type(f).__name__}") from f
    if not isinstance(kopf, dict) or kopf.get("fassung") != FASSUNG:
        raise PaketFehler(f"Fassung {kopf.get('fassung') if isinstance(kopf, dict) else None!r} unbekannt")
    normen = _liste(kopf, "normen")
    if any(n not in NORMEN for n in normen):
        raise PaketFehler(f"Normen {normen!r} unbekannt")
    zeiger = 8 + laenge

    def nehmen(n: object) -> bytes:
        nonlocal zeiger
        if not isinstance(n, int) or isinstance(n, bool) or n < 0 or zeiger + n > len(daten):
            raise PaketFehler("Daten unvollständig")
        stueck = daten[zeiger : zeiger + n]
        zeiger += n
        return stueck

    paket = Paket(normen=[str(n) for n in normen])
    for datei in _liste(kopf, "dateien"):
        if not isinstance(datei, dict) or not isinstance(datei.get("pfad"), str):
            raise PaketFehler("Datei ohne Pfad")
        pfad = datei["pfad"]
        pfad_pruefen(pfad)
        paket.dateien.append((pfad, nehmen(datei.get("laenge"))))
    for laenge_schrift in _liste(kopf, "schriften"):
        paket.schriften.append(nehmen(laenge_schrift))
    if not any(p == HAUPTDATEI for p, _ in paket.dateien):
        raise PaketFehler("Hauptdatei fehlt")
    _ohne_ueberschneidung([p for p, _ in paket.dateien])
    return paket
