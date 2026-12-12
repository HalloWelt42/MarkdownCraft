"""Kartenbild aus Kacheln: Ort aus einer Adresse von openstreetmap.org, wenige Kacheln, Markierung des Orts.

Kacheln liegen im üblichen Raster (Web-Mercator, 256 Pixel, `{z}/{x}/{y}`). Ein Bild von 640 mal 320 Pixeln braucht
höchstens zwölf Kacheln; sie werden nacheinander geholt, nie gleichzeitig.
"""

from __future__ import annotations

import io
import math
import re
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from urllib.parse import parse_qs, urlsplit

from PIL import Image, ImageDraw

from ..fehler import MarkdownCraftFehler

KACHEL = 256
#: Größte Kachel, die angenommen wird (Pixel je Seite); übliche Kacheln haben 256 oder 512
HOECHSTE_KACHEL = 1024
HOECHSTER_ZOOM = 19
VORGABE_ZOOM = 15
GRENZE_BREITE = 85.05112878
_KARTE = re.compile(r"map=(\d+(?:\.\d+)?)/(-?\d+(?:\.\d+)?)/(-?\d+(?:\.\d+)?)")
HINTERGRUND = (229, 227, 223)
MARKE_FARBE = (214, 48, 49, 255)
MARKE_RAND = (255, 255, 255, 255)


@dataclass(frozen=True)
class Ort:
    breite: float
    laenge: float


@dataclass(frozen=True)
class Kartenort:
    zoom: int
    mitte: Ort
    markierung: Ort | None


@dataclass(frozen=True)
class Kachel:
    z: int
    x: int
    y: int
    links: int
    """Lage im Bild in Pixeln (kann negativ sein)."""
    oben: int


def _abgelehnt(grund: str) -> MarkdownCraftFehler:
    return MarkdownCraftFehler("ungueltiger_name", f"Aus dieser Adresse lässt sich keine Karte als Bild erstellen ({grund}).", status=422)


def _zahl(wert: str | None) -> float | None:
    if wert is None:
        return None
    try:
        zahl = float(wert)
    except ValueError:
        return None
    return zahl if math.isfinite(zahl) else None


def _ort(breite: float | None, laenge: float | None) -> Ort | None:
    if breite is None or laenge is None or not -90 <= breite <= 90 or not -180 <= laenge <= 180:
        return None
    return Ort(breite, laenge)


def _zoom(wert: float) -> int:
    return max(0, min(HOECHSTER_ZOOM, round(wert)))


def zoom_fuer_spanne(laengen_spanne: float, bildbreite: int) -> int:
    """Größter Zoom, bei dem die Spanne in Längengraden noch ins Bild passt."""
    if laengen_spanne <= 0:
        return VORGABE_ZOOM
    return max(0, min(HOECHSTER_ZOOM, math.floor(math.log2(bildbreite * 360 / (KACHEL * laengen_spanne)))))


def kartenort_aus(adresse: str, bildbreite: int) -> Kartenort:
    """Liest `#map=zoom/breite/länge` samt `mlat`/`mlon` oder die Einbett-Form `/export/embed.html?bbox=..&marker=..`."""
    teile = urlsplit(adresse.strip())
    rechner = (teile.hostname or "").lower()
    if teile.scheme not in ("http", "https") or not (rechner == "openstreetmap.org" or rechner.endswith(".openstreetmap.org")):
        raise _abgelehnt("nur Adressen von openstreetmap.org zeigen eine Karte")
    frage = parse_qs(teile.query)
    erster = lambda name: (frage.get(name) or [None])[0]  # noqa: E731
    markierung = _ort(_zahl(erster("mlat")), _zahl(erster("mlon")))
    if teile.path.startswith("/export/embed.html"):
        rahmen = [_zahl(t) for t in (erster("bbox") or "").split(",")]
        marke = [_zahl(t) for t in (erster("marker") or "").split(",")]
        if len(marke) == 2:
            markierung = _ort(marke[0], marke[1]) or markierung
        if len(rahmen) == 4 and all(z is not None for z in rahmen):
            w, s, o, n = (z for z in rahmen if z is not None)
            mitte = _ort((s + n) / 2, (w + o) / 2)
            if mitte:
                return Kartenort(zoom_fuer_spanne(abs(o - w), bildbreite), mitte, markierung)
    karte = _KARTE.search(teile.fragment)
    if karte:
        mitte = _ort(_zahl(karte.group(2)), _zahl(karte.group(3)))
        if mitte:
            return Kartenort(_zoom(float(karte.group(1))), mitte, markierung)
    if markierung:
        return Kartenort(VORGABE_ZOOM, markierung, markierung)
    raise _abgelehnt("der Ort fehlt (etwa #map=15/52.52/13.40)")


def welt_pixel(ort: Ort, zoom: int) -> tuple[float, float]:
    """Lage eines Orts in Pixeln der ganzen Welt bei diesem Zoom (Web-Mercator)."""
    umfang = KACHEL * 2**zoom
    breite = math.radians(max(-GRENZE_BREITE, min(GRENZE_BREITE, ort.breite)))
    x = (ort.laenge + 180) / 360 * umfang
    y = (1 - math.log(math.tan(breite) + 1 / math.cos(breite)) / math.pi) / 2 * umfang
    return x, y


def kachelplan(ort: Kartenort, breite: int, hoehe: int) -> tuple[list[Kachel], tuple[float, float]]:
    """Kacheln für ein Bild um die Mitte und die linke obere Ecke des Bilds in Weltpixeln."""
    mx, my = welt_pixel(ort.mitte, ort.zoom)
    links, oben = mx - breite / 2, my - hoehe / 2
    anzahl = 2**ort.zoom
    kacheln: list[Kachel] = []
    for ty in range(math.floor(oben / KACHEL), math.floor((oben + hoehe - 1) / KACHEL) + 1):
        if not 0 <= ty < anzahl:
            continue
        for tx in range(math.floor(links / KACHEL), math.floor((links + breite - 1) / KACHEL) + 1):
            kacheln.append(Kachel(ort.zoom, tx % anzahl, ty, round(tx * KACHEL - links), round(ty * KACHEL - oben)))
    return kacheln, (links, oben)


def kachel_adresse(vorlage: str, k: Kachel) -> str:
    return vorlage.replace("{z}", str(k.z)).replace("{x}", str(k.x)).replace("{y}", str(k.y))


def vorlage_gueltig(vorlage: str) -> bool:
    return vorlage.startswith(("https://", "http://")) and all(t in vorlage for t in ("{z}", "{x}", "{y}"))


def _markieren(bild: Image.Image, x: float, y: float) -> None:
    """Runde Marke mit hellem Rand, vierfach gezeichnet und verkleinert, damit der Rand glatt ist."""
    faktor, radius, rand = 4, 8, 3
    groesse = (radius + rand + 2) * 2 * faktor
    ebene = Image.new("RGBA", (groesse, groesse), (0, 0, 0, 0))
    zeichnen = ImageDraw.Draw(ebene)
    mitte = groesse / 2
    aussen = (radius + rand) * faktor
    zeichnen.ellipse((mitte - aussen, mitte - aussen, mitte + aussen, mitte + aussen), fill=MARKE_RAND)
    innen = radius * faktor
    zeichnen.ellipse((mitte - innen, mitte - innen, mitte + innen, mitte + innen), fill=MARKE_FARBE)
    klein = ebene.resize((groesse // faktor, groesse // faktor), Image.Resampling.LANCZOS)
    bild.paste(klein, (round(x - klein.width / 2), round(y - klein.height / 2)), klein)


KachelHolen = Callable[[Kachel], Awaitable[bytes]]


async def zusammensetzen(ort: Kartenort, breite: int, hoehe: int, holen: KachelHolen) -> Image.Image:
    """Holt die Kacheln nacheinander, setzt sie zusammen und markiert den Ort (Markierung, sonst die Mitte)."""
    kacheln, (links, oben) = kachelplan(ort, breite, hoehe)
    bild = Image.new("RGBA", (breite, hoehe), (*HINTERGRUND, 255))
    for k in kacheln:
        daten = await holen(k)
        try:
            with Image.open(io.BytesIO(daten)) as kachel:
                if kachel.width > HOECHSTE_KACHEL or kachel.height > HOECHSTE_KACHEL:
                    raise ValueError(f"Kachel mit {kachel.width} x {kachel.height} Pixeln")
                bild.paste(kachel.convert("RGBA"), (k.links, k.oben))
        except (OSError, ValueError, SyntaxError) as f:
            raise MarkdownCraftFehler(
                "abgebrochen", "Die Kachelquelle liefert kein lesbares Bild. Das Bild der Karte bleibt, wie es war.", status=502
            ) from f
    ziel = ort.markierung or ort.mitte
    px, py = welt_pixel(ziel, ort.zoom)
    _markieren(bild, px - links, py - oben)
    return bild
