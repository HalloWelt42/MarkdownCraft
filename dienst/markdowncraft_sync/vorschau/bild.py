"""Bilder der Vorschauen: fremde Bilder nur als verkleinerte Kopie, immer als WebP neu geschrieben.

Neu schreiben heißt: nur die Pixel kommen mit, keine Metadaten, keine Skripte (SVG wird nicht angenommen).
"""

from __future__ import annotations

import io
import logging

from PIL import Image, ImageOps, UnidentifiedImageError

log = logging.getLogger(__name__)

#: Bildformate, die als Vorschaubild angenommen werden
FORMATE = frozenset({"PNG", "JPEG", "GIF", "WEBP", "BMP"})
#: Mehr Pixel nimmt die Verkleinerung nicht an (Schutz vor Bildbomben); geprüft vor dem Entpacken der Pixel
HOECHSTE_PIXEL = 40_000_000
QUALITAET = 82

Image.MAX_IMAGE_PIXELS = HOECHSTE_PIXEL


def als_webp(bild: Image.Image, qualitaet: int = QUALITAET) -> bytes:
    ausgabe = io.BytesIO()
    bild.save(ausgabe, "WEBP", quality=qualitaet, method=4)
    return ausgabe.getvalue()


def verkleinern(daten: bytes, breite: int) -> tuple[bytes, int, int] | None:
    """Verkleinert auf höchstens `breite` Pixel Breite (und doppelt so viel Höhe); None, wenn es kein Bild ist."""
    try:
        with Image.open(io.BytesIO(daten)) as roh:
            if roh.format not in FORMATE:
                return None
            # Pillow warnt bis zur doppelten Grenze nur; hier gilt die Grenze selbst, bevor ein Pixel entpackt ist.
            if roh.width * roh.height > HOECHSTE_PIXEL:
                log.info("Vorschaubild zu groß: %d x %d Pixel", roh.width, roh.height)
                return None
            roh.seek(0)
            # JPEG lässt sich schon beim Entpacken verkleinern: weniger Speicher für große Fotos.
            roh.draft("RGB", (breite, breite * 2))
            bild = ImageOps.exif_transpose(roh)
            mit_alpha = bild.mode in ("RGBA", "LA", "PA") or (bild.mode == "P" and "transparency" in bild.info)
            bild = bild.convert("RGBA" if mit_alpha else "RGB")
            bild.thumbnail((breite, breite * 2), Image.Resampling.LANCZOS)
            return als_webp(bild), bild.width, bild.height
    except (OSError, ValueError, SyntaxError, UnidentifiedImageError, Image.DecompressionBombError) as f:
        log.info("Vorschaubild nicht lesbar: %s", f)
        return None
