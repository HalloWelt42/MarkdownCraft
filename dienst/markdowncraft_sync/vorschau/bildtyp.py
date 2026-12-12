"""Bildtyp am Inhalt: welches Bild eine Datei wirklich ist, nach ihren ersten Bytes statt nach dem Kopf der Antwort.

Angenommen werden nur Rasterbilder, die jeder Browser zeigt (PNG, JPEG, GIF, WebP, AVIF, BMP). Eine SVG-Grafik erkennt
die Prüfung eigens, damit die Meldung den Grund nennen kann; angenommen wird sie nie, denn sie kann Skripte enthalten.
Dieselben Regeln gelten in der App (`src-tauri/src/netzbild.rs`); die gemeinsame Probe liegt in
`dienst/tests/gleich_netzbild.json`.
"""

from __future__ import annotations

from typing import Literal

Medientyp = Literal["image/png", "image/jpeg", "image/gif", "image/webp", "image/avif", "image/bmp"]

#: Medientypen, die angenommen werden
MEDIENTYPEN: tuple[Medientyp, ...] = ("image/png", "image/jpeg", "image/gif", "image/webp", "image/avif", "image/bmp")

_PNG = b"\x89PNG\r\n\x1a\n"
_AVIF_MARKEN = frozenset({b"avif", b"avis"})
#: Größen des Kopfs nach dem Dateikopf einer BMP-Datei (BITMAPCOREHEADER bis BITMAPV5HEADER)
_BMP_KOPFGROESSEN = frozenset({12, 40, 52, 56, 64, 108, 124})
#: So weit sucht die Prüfung nach `<svg`
_SVG_SUCHE = 1024


def _avif(daten: bytes) -> bool:
    """ISO-Behälter mit `ftyp`, dessen Hauptmarke oder eine der verträglichen Marken AVIF ist."""
    if len(daten) < 12 or daten[4:8] != b"ftyp":
        return False
    ende = min(int.from_bytes(daten[0:4], "big"), len(daten))
    marken = [daten[8:12]] + [daten[i : i + 4] for i in range(16, ende - 3, 4)]
    return any(m in _AVIF_MARKEN for m in marken)


def _bmp(daten: bytes) -> bool:
    return len(daten) >= 18 and daten[0:2] == b"BM" and int.from_bytes(daten[14:18], "little") in _BMP_KOPFGROESSEN


def ist_svg(daten: bytes) -> bool:
    """Beginnt wie ein XML-Dokument und enthält vorn ein `<svg`."""
    vorn = daten[:_SVG_SUCHE].removeprefix(b"\xef\xbb\xbf").lstrip().lower()
    return vorn.startswith(b"<") and b"<svg" in vorn


def bildtyp_von(daten: bytes) -> Medientyp | None:
    """Medientyp eines angenommenen Bildes nach seinem Inhalt; None für alles andere, auch für SVG."""
    if daten.startswith(_PNG):
        return "image/png"
    if daten.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if daten.startswith((b"GIF87a", b"GIF89a")):
        return "image/gif"
    if len(daten) >= 12 and daten[0:4] == b"RIFF" and daten[8:12] == b"WEBP":
        return "image/webp"
    if _avif(daten):
        return "image/avif"
    if _bmp(daten):
        return "image/bmp"
    return None
