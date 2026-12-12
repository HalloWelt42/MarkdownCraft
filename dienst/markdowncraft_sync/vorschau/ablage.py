"""Ablage der Vorschauen im Bereich (FORMAT.md): `.klartext/vorschau/<schlüssel>.json` und das Bild daneben.

Der Schlüssel ist der Anfang der SHA-256-Prüfsumme von Art und Adresse (`seite\\n<adresse>`), so wie der Editor ihn
bildet (`src/kern/vorschau.ts`). Der Editor liest nur diese Dateien; geholt wird allein hier im Dienst.

Die Vorschau eines Links hat immer den Schlüssel der Art `seite`, egal wer sie geholt hat: die Linkvorschau aus der
Seite selbst (`art: "seite"`) oder eine Anbindung an einen eigenen Dienst (`art: "dienst"`, Dienstkarte).
"""

from __future__ import annotations

import hashlib
import json
from datetime import date, datetime
from typing import TYPE_CHECKING, Literal

from pydantic import BaseModel

from ..fehler import MarkdownCraftFehler
from ..pfade import KLARTEXT_ORDNER

if TYPE_CHECKING:
    from ..bereiche import Bereich

ORDNER = f"{KLARTEXT_ORDNER}/vorschau"
SCHLUESSEL_LAENGE = 32
FASSUNG = 1

VorschauArt = Literal["seite", "karte"]
"""Art des Schlüssels: Vorschau eines Links (Seite oder Dienstkarte) oder Kartenbild."""


def schluessel(art: VorschauArt, adresse: str) -> str:
    return hashlib.sha256(f"{art}\n{adresse.strip()}".encode()).hexdigest()[:SCHLUESSEL_LAENGE]


def json_pfad(s: str) -> str:
    return f"{ORDNER}/{s}.json"


def bild_name(s: str) -> str:
    return f"{s}.webp"


class Seitenvorschau(BaseModel):
    """Inhalt von `<schlüssel>.json` für einen Link."""

    fassung: int = FASSUNG
    art: Literal["seite"] = "seite"
    adresse: str
    endadresse: str
    titel: str
    beschreibung: str
    seitenname: str
    wirt: str
    bild: str | None
    """Dateiname des Bilds neben der JSON-Datei."""
    bild_breite: int | None = None
    bild_hoehe: int | None = None
    geholt: datetime


class KartenOrt(BaseModel):
    breite: float
    laenge: float


class Kartenbild(BaseModel):
    """Inhalt von `<schlüssel>.json` für eine Karte."""

    fassung: int = FASSUNG
    art: Literal["karte"] = "karte"
    adresse: str
    zoom: int
    breite: float
    laenge: float
    markierung: KartenOrt | None
    bild: str
    bild_breite: int
    bild_hoehe: int
    quelle: str
    """Rechner der Kachelquelle."""
    vermerk: str
    """Pflichtvermerk der Kachelquelle."""
    geholt: datetime


class KartenAngaben(BaseModel):
    """Kurze Angaben einer Dienstkarte als Werte; die Geräte zeigen, was gesetzt ist, und schreiben es selbst aus."""

    dauer_s: int | None = None
    """Länge eines Videos in Sekunden."""
    kanal: str | None = None
    breite: int | None = None
    """Maße eines Bilds in Pixeln."""
    hoehe: int | None = None
    format: str | None = None
    """Kurzname der Dateiart in Großbuchstaben, etwa PDF oder JPEG."""
    groesse: int | None = None
    """Größe in Bytes."""
    datum: date | None = None
    ordner: str | None = None
    """Ordner im Dienst, etwa Dokumente/2026 (nur in der Suche)."""
    inhaltstyp: str | None = None
    """Medientyp, nach dem die Geräte ein Symbol wählen, wenn das Bild fehlt."""


class Dienstvorschau(BaseModel):
    """Inhalt von `<schlüssel>.json` für einen Link auf einen Eintrag eines eigenen Dienstes (Dienstkarte)."""

    fassung: int = FASSUNG
    art: Literal["dienst"] = "dienst"
    anbindung: str
    """Kennung der Anbindung, etwa videoarchiv."""
    dienst: str
    """Name des Dienstes zur Anzeige, etwa Videoarchiv."""
    adresse: str
    titel: str
    angaben: KartenAngaben
    bild: str | None
    """Dateiname des Bilds neben der JSON-Datei."""
    bild_breite: int | None = None
    bild_hoehe: int | None = None
    geholt: datetime


async def abgelegt(bereich: Bereich, art: VorschauArt, adresse: str) -> dict[str, object] | None:
    """Die abgelegte Beschreibung einer Adresse als JSON-Objekt; None, wenn keine da ist oder sie sich nicht lesen lässt."""
    try:
        gelesen = await bereich.lesen(json_pfad(schluessel(art, adresse)))
    except MarkdownCraftFehler as f:
        if f.art == "nicht_gefunden":
            return None
        raise
    try:
        roh = json.loads(gelesen.daten)
    except ValueError:
        return None
    return roh if isinstance(roh, dict) else None


async def ablegen(
    bereich: Bereich, art: VorschauArt, daten: Seitenvorschau | Kartenbild | Dienstvorschau, bild: bytes | None, geraet: str | None
) -> None:
    """Erst das Bild, dann die Beschreibung: liegt die JSON-Datei vor, ist ihr Bild schon da."""
    s = schluessel(art, daten.adresse)
    if bild is not None and daten.bild:
        await bereich.schreibe_datei(f"{ORDNER}/{daten.bild}", bild, geraet)
    text = daten.model_dump_json(indent=2) + "\n"
    await bereich.schreibe_datei(json_pfad(s), text.encode("utf-8"), geraet)
