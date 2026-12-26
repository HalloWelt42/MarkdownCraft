"""MCP-Werkzeuge für KI-Programme unter `/api/v1/mcp`, nach dem Vorbild des Appkerns (`appkern.mcp`).

Gleiche Vorgänge, Rechte und Bereichsgrenzen wie die HTTP-Wege (`dienst.Programmzugriff`). Der Weg des Appkerns reicht
einem Werkzeug nur die Eingabe; den geprüften Schlüssel der Anfrage liest das Werkzeug darum aus
`SCHLUESSEL_DER_ANFRAGE`, gesetzt von der Pflicht des Wegs. Ergebnisse und Fehler kommen als JSON-Text: Ein Fehler
nennt `fehler` (die Art), `meldung` und, wo es hilft, die `fassung`, die jetzt gilt.
"""

from __future__ import annotations

import base64
import binascii
import json
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any

from appkern.mcp import Werkzeug
from appkern.mcp import router as mcp_router
from fastapi import APIRouter, Depends
from fastapi.params import Depends as DependsArt
from pydantic import BaseModel, Field

from .. import __version__
from ..fehler import MarkdownCraftFehler
from ..zugang.pruefung import SCHLUESSEL_DER_ANFRAGE, schluessel_pflicht
from ..zugang.schluessel import Schluessel
from .dienst import Programmzugriff
from .kommentare import BlockWahl

HINWEIS = (
    "MarkdownCraft ist eine Sammlung von Markdown-Seiten in Bereichen. Beginne mit `bereiche`, mit einem Bereich liefert es "
    "den Seitenbaum samt Pfaden. Finde Seiten mit `seiten_suchen` und lies sie mit `seite_lesen`. Zum Ändern schick an "
    "`seite_schreiben` den ganzen neuen Text und die `fassung` aus dem Lesen. Hat die Seite inzwischen eine neue "
    "Version, lies sie neu und schreib dann. Neue Seiten legst du mit `seite_anlegen` an (Pfad mit .md, Unterseiten im "
    "Ordner der Seite). `begriffe` nennt die Fachbegriffe eines Bereichs. Anmerkungen gehören nicht in den Text: "
    "`kommentare_lesen` zeigt die Fäden einer Seite, `kommentar_anlegen` setzt einen Kommentar an eine Textstelle "
    "(Zitat), an einen ganzen Block aus `bloecke` von `seite_lesen` oder an die ganze Seite, dazu "
    "`kommentar_antworten`, `kommentar_bearbeiten` und `kommentar_erledigen`. Links auf Abschnitte "
    "nimmst du aus `abschnitte` von `seite_lesen`. Bilder, Töne und Zeichnungen legst du mit `anhang_ablegen` in den "
    "Anhangordner neben der Seite, `in_papierkorb` räumt Seiten und Anhänge weg. Umbenennen und Verschieben geht "
    "mit `seite_umbenennen` und `seite_verschieben`, nicht durch Anlegen und Wegräumen: Nur so ziehen Links, Anhänge, "
    "Kommentare und Begriffe mit. Schau mit `vorschau` erst nach, was sich ändert. Was der Schlüssel darf, legt der "
    "Besitzer fest."
)


@dataclass(frozen=True)
class _Geruest:
    """Was der MCP-Weg des Appkerns von einer App braucht."""

    pflicht: DependsArt
    name: str = "MarkdownCraft"
    kennung: str = "markdowncraft"
    fassung: str = __version__


class BereicheEingabe(BaseModel):
    bereich: str | None = Field(None, description="Kennung eines Bereichs; dann kommt sein Seitenbaum zurück")


class SuchenEingabe(BaseModel):
    anfrage: str = Field(min_length=1, max_length=500, description="Suchwörter")
    bereich: str | None = Field(None, description="Nur in diesem Bereich suchen; ohne: in allen erlaubten")
    anzahl: int = Field(10, ge=1, le=50, description="Höchstens so viele Treffer")


class LesenEingabe(BaseModel):
    bereich: str = Field(description="Kennung des Bereichs")
    pfad: str = Field(description="Pfad der Seite, etwa Projekte/Plan.md")


class SchreibenEingabe(LesenEingabe):
    text: str = Field(description="Der ganze neue Text der Seite (Markdown)")
    fassung: str = Field(min_length=1, description="Version aus seite_lesen")


class AnlegenEingabe(LesenEingabe):
    text: str = Field(description="Text der neuen Seite (Markdown)")


class KommentarNeuEingabe(LesenEingabe):
    zitat: str | None = Field(
        None, min_length=1, max_length=2000, description="Die Textstelle, wie sie lesbar in der Seite steht (ohne Markdown-Zeichen)"
    )
    block: BlockWahl | None = Field(
        None, description="Statt `zitat`: ein ganzer Block wie Diagramm oder Formel, Art und Nummer aus `bloecke` von `seite_lesen`"
    )
    seite: bool = Field(False, description="Statt `zitat`: der Kommentar gilt der ganzen Seite")
    text: str = Field(min_length=1, max_length=20000, description="Text des Kommentars (reiner Text, Adressen und [[Seite#Abschnitt]] werden Links)")
    vorkommen: int = Field(1, ge=1, le=1000, description="Steht das Zitat mehrmals in der Seite: das wievielte (ab 1)")


class KommentarAntwortEingabe(LesenEingabe):
    zu: str = Field(min_length=1, description="Kennung eines Kommentars des Fadens (k-...)")
    text: str = Field(min_length=1, max_length=20000, description="Text der Antwort")


class KommentarBearbeitenEingabe(LesenEingabe):
    kommentar: str = Field(min_length=1, description="Kennung des eigenen Kommentars (k-...)")
    text: str = Field(min_length=1, max_length=20000, description="Neuer Text")


class KommentarErledigenEingabe(LesenEingabe):
    kommentar: str = Field(min_length=1, description="Kennung des ersten Kommentars des Fadens (k-...)")
    erledigt: bool = Field(True, description="false öffnet den Faden wieder")


class AnhangEingabe(BaseModel):
    bereich: str
    pfad: str = Field(description="Pfad im Anhangordner neben der Seite, etwa Triarch/assets/Karte.png")
    daten_base64: str = Field(description="Inhalt der Datei, Base64")
    fassung: str | None = Field(None, description="Version aus dem Lesen (Feld fassung); ohne sie wird nur angelegt")


class PapierkorbEingabe(BaseModel):
    bereich: str
    pfad: str = Field(description="Seite oder Anhang")
    fassung: str = Field(description="Version aus dem Lesen (Feld fassung)")


class UmbenennenEingabe(BaseModel):
    bereich: str
    pfad: str = Field(description="Seite wie im Seitenbaum (datei, bei einer Seite ohne Text ihr ordner)")
    titel: str = Field(description="Neuer Titel")
    vorschau: bool = Field(default=False, description="Nur die Folgen nennen, nichts ändern")


class VerschiebenEingabe(BaseModel):
    bereich: str
    pfad: str = Field(description="Seite wie im Seitenbaum (datei, bei einer Seite ohne Text ihr ordner)")
    unter: str = Field(default="", description="Seite, unter die sie kommt; leer: oberste Ebene")
    vorschau: bool = Field(default=False, description="Nur die Folgen nennen, nichts ändern")


class BegriffeEingabe(BaseModel):
    bereich: str = Field(description="Kennung des Bereichs")
    pfad: str | None = Field(default=None, description="Pfad einer Seite: nur die Begriffe, die dort gelten, innerste Mappe zuerst")


def _json(daten: Any) -> str:
    return json.dumps(daten, ensure_ascii=False)


def _als_text(ergebnis: BaseModel | list[BaseModel]) -> str:
    if isinstance(ergebnis, list):
        return _json([e.model_dump(exclude_none=True) for e in ergebnis])
    return ergebnis.model_dump_json(exclude_none=True)


def _schluessel() -> Schluessel:
    s = SCHLUESSEL_DER_ANFRAGE.get()
    if s is None:  # nur denkbar, wenn der Weg ohne seine Pflicht liefe
        raise MarkdownCraftFehler("keine_berechtigung", "Ohne Schlüssel geht hier nichts.", status=401)
    return s


def _werkzeug(name: str, beschreibung: str, eingabe: type[BaseModel], arbeit: Callable[[Any, Schluessel], Awaitable[Any]]) -> Werkzeug:
    async def ausfuehren(e: BaseModel) -> str:
        try:
            return _als_text(await arbeit(e, _schluessel()))
        except MarkdownCraftFehler as fehler:
            return _json({"fehler": fehler.art, "meldung": fehler.meldung, **({"pfad": fehler.pfad} if fehler.pfad else {}), **fehler.angaben})

    return Werkzeug(name=name, beschreibung=beschreibung, eingabe=eingabe, arbeit=ausfuehren)


def werkzeuge(z: Programmzugriff) -> list[Werkzeug]:
    async def bereiche(e: BereicheEingabe, s: Schluessel) -> Any:
        return await (z.seitenbaum(s, e.bereich) if e.bereich else z.bereiche(s))

    async def suchen(e: SuchenEingabe, s: Schluessel) -> Any:
        return await z.suchen(s, e.anfrage, e.bereich, e.anzahl)

    async def lesen(e: LesenEingabe, s: Schluessel) -> Any:
        return await z.seite_lesen(s, e.bereich, e.pfad)

    async def schreiben(e: SchreibenEingabe, s: Schluessel) -> Any:
        return await z.seite_schreiben(s, e.bereich, e.pfad, e.text, e.fassung)

    async def anlegen(e: AnlegenEingabe, s: Schluessel) -> Any:
        return await z.seite_anlegen(s, e.bereich, e.pfad, e.text)

    async def begriffe(e: BegriffeEingabe, s: Schluessel) -> Any:
        return await z.begriffe(s, e.bereich, e.pfad)

    async def kommentare_lesen(e: LesenEingabe, s: Schluessel) -> Any:
        return await z.kommentare(s, e.bereich, e.pfad)

    async def kommentar_anlegen(e: KommentarNeuEingabe, s: Schluessel) -> Any:
        return await z.kommentar_anlegen(s, e.bereich, e.pfad, e.zitat, e.text, e.vorkommen, e.block, e.seite)

    async def kommentar_antworten(e: KommentarAntwortEingabe, s: Schluessel) -> Any:
        return await z.kommentar_antworten(s, e.bereich, e.pfad, e.zu, e.text)

    async def kommentar_bearbeiten(e: KommentarBearbeitenEingabe, s: Schluessel) -> Any:
        return await z.kommentar_bearbeiten(s, e.bereich, e.pfad, e.kommentar, e.text)

    async def kommentar_erledigen(e: KommentarErledigenEingabe, s: Schluessel) -> Any:
        return await z.kommentar_erledigen(s, e.bereich, e.pfad, e.kommentar, e.erledigt)

    async def anhang_ablegen(e: AnhangEingabe, s: Schluessel) -> Any:
        try:
            daten = base64.b64decode(e.daten_base64, validate=True)
        except (binascii.Error, ValueError):
            raise MarkdownCraftFehler("ungueltiger_name", "daten_base64 ist kein gültiges Base64. Es hat sich nichts geändert.", e.pfad) from None
        return await z.anhang_ablegen(s, e.bereich, e.pfad, daten, e.fassung)

    async def papierkorb(e: PapierkorbEingabe, s: Schluessel) -> Any:
        return await z.in_papierkorb(s, e.bereich, e.pfad, e.fassung)

    async def umbenennen(e: UmbenennenEingabe, s: Schluessel) -> Any:
        return await z.seite_umbenennen(s, e.bereich, e.pfad, e.titel, e.vorschau)

    async def verschieben(e: VerschiebenEingabe, s: Schluessel) -> Any:
        return await z.seite_verschieben(s, e.bereich, e.pfad, e.unter or None, e.vorschau)

    return [
        _werkzeug(
            "bereiche",
            "Listet die Bereiche, für die der Schlüssel gilt (Kennung, Name). Mit `bereich` kommt der Seitenbaum dieses "
            "Bereichs: Titel, Pfad (`datei`) und Unterseiten.",
            BereicheEingabe,
            bereiche,
        ),
        _werkzeug(
            "seiten_suchen",
            "Volltextsuche wie in MarkdownCraft, über Titel, Überschriften, Text und Schlagwörter, auch mit Wortanfang und "
            "kleinen Tippfehlern. Liefert Bereich, Pfad, Titel und einen Ausschnitt je Treffer.",
            SuchenEingabe,
            suchen,
        ),
        _werkzeug(
            "seite_lesen",
            "Liest eine Seite als Markdown, mit Titel, `fassung` (für seite_schreiben), `adresse` der Seite in der App "
            "und `abschnitte` (Titel, Ebene, Anker und Adresse jeder Überschrift, für Links in Kommentaren und Karten). "
            "`begriff_links` nennt je Wiki-Link über einen Begriff den Begriff und seine Mappe, wie sie auf dieser Seite gelten.",
            LesenEingabe,
            lesen,
        ),
        _werkzeug(
            "seite_schreiben",
            "Ersetzt den Text einer vorhandenen Seite, nur mit der `fassung` aus seite_lesen. Hat die Seite inzwischen "
            "eine neue Version, wird nichts geschrieben und die Antwort nennt sie.",
            SchreibenEingabe,
            schreiben,
        ),
        _werkzeug(
            "seite_anlegen",
            "Legt eine neue Seite an (Pfad endet auf .md). Gibt es dort schon eine Seite, bleibt sie unverändert.",
            AnlegenEingabe,
            anlegen,
        ),
        _werkzeug(
            "anhang_ablegen",
            "Legt ein Bild, einen Ton, ein Video, ein PDF oder eine Zeichnung (.excalidraw.svg, .drawio.svg) in einen "
            "Anhangordner neben einer Seite (etwa Triarch/assets/). Ohne `fassung` legt es nur neu an, mit `fassung` "
            "ersetzt es genau diese Version. Recht Anhänge.",
            AnhangEingabe,
            anhang_ablegen,
        ),
        _werkzeug(
            "in_papierkorb",
            "Legt eine Seite (Recht Schreiben) oder einen Anhang (Recht Anhänge) in den Papierkorb, nur in der gelesenen "
            "`fassung`. Eine Seite mit Unterseiten bleibt liegen. Aus dem Papierkorb holt man sie in der App zurück.",
            PapierkorbEingabe,
            papierkorb,
        ),
        _werkzeug(
            "seite_umbenennen",
            "Benennt eine Seite um wie in der App: Datei, Unterseiten und Anhänge ziehen mit, Links mit Pfad auf allen "
            "Seiten werden angepasst, Kommentare ziehen mit, ein Titel im Vorspann wird gesetzt. Wiki-Links auf den alten "
            "Titel führt eine Weiterleitung in den Begriffen weiter, die alte Adresse der Seite führt weiter. Mit "
            "`vorschau` kommen nur die Folgen (Dateien, Links, Begriffe), nichts ändert sich. Recht Schreiben.",
            UmbenennenEingabe,
            umbenennen,
        ),
        _werkzeug(
            "seite_verschieben",
            "Verschiebt eine Seite samt Unterseiten unter eine andere Seite (`unter`, leer: oberste Ebene), wie in der App: "
            "Anhänge, die nur sie nutzt, ziehen mit, Links mit Pfad werden angepasst, Kommentare ziehen mit, die alte "
            "Adresse führt weiter. `begriff_wechsel` nennt Wiki-Links, die danach über einen anderen Begriff gehen, weil "
            "dort andere Mappen gelten. Mit `vorschau` kommen nur die Folgen. Recht Schreiben.",
            VerschiebenEingabe,
            verschieben,
        ),
        _werkzeug(
            "begriffe",
            "Die Fachbegriffe eines Bereichs mit Ziel, Varianten, Beschreibung und Mappe (leer: ganzer Bereich). "
            "Mit `pfad` nur die Begriffe, die auf dieser Seite gelten, in der Reihenfolge der Suche.",
            BegriffeEingabe,
            begriffe,
        ),
        _werkzeug(
            "kommentare_lesen",
            "Die Kommentarfäden einer Seite: Zitat der Stelle oder der Block (`block`) oder die ganze Seite (`seite`), "
            "Autor, Zeit, Text, erledigt und Antworten, je mit Kennung.",
            LesenEingabe,
            kommentare_lesen,
        ),
        _werkzeug(
            "kommentar_anlegen",
            "Setzt einen Kommentar an eine Textstelle der Seite. `zitat` ist die Stelle so, wie sie lesbar dasteht "
            "(ohne **, Links nur mit ihrem Text). Steht sie mehrmals da, wähl sie mit `vorkommen`. Für einen ganzen "
            "Block wie Diagramm, Formel oder Bild gib statt `zitat` den `block` mit Art und Nummer aus `bloecke` von "
            "`seite_lesen` an, für die ganze Seite `seite`. Autor ist der Name des Schlüssels. Liefert die Kennung des "
            "Kommentars.",
            KommentarNeuEingabe,
            kommentar_anlegen,
        ),
        _werkzeug(
            "kommentar_antworten",
            "Antwortet in einem Faden (Kennung eines seiner Kommentare in `zu`).",
            KommentarAntwortEingabe,
            kommentar_antworten,
        ),
        _werkzeug(
            "kommentar_bearbeiten",
            "Ändert den Text eines Kommentars, den dieser Schlüssel geschrieben hat.",
            KommentarBearbeitenEingabe,
            kommentar_bearbeiten,
        ),
        _werkzeug(
            "kommentar_erledigen",
            "Setzt einen Faden auf erledigt (Kennung seines ersten Kommentars) oder mit `erledigt: false` wieder offen.",
            KommentarErledigenEingabe,
            kommentar_erledigen,
        ),
    ]


def mcp_wege(z: Programmzugriff) -> APIRouter:
    return mcp_router(
        _Geruest(pflicht=Depends(schluessel_pflicht)),
        werkzeuge(z),
        hinweis=HINWEIS,
        zusammenfassung="MCP-Werkzeuge für KI-Programme (nur mit Schlüssel)",
    )
