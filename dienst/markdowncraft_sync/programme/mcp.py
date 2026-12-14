"""MCP-Werkzeuge für KI-Programme unter `/api/v1/mcp`, nach dem Vorbild des Appkerns (`appkern.mcp`).

Gleiche Vorgänge, Rechte und Bereichsgrenzen wie die HTTP-Wege (`dienst.Programmzugriff`). Der Weg des Appkerns reicht
einem Werkzeug nur die Eingabe; den geprüften Schlüssel der Anfrage liest das Werkzeug darum aus
`SCHLUESSEL_DER_ANFRAGE`, gesetzt von der Pflicht des Wegs. Ergebnisse und Fehler kommen als JSON-Text: Ein Fehler
nennt `fehler` (die Art), `meldung` und, wo es hilft, die `fassung`, die jetzt gilt.
"""

from __future__ import annotations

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

HINWEIS = (
    "MarkdownCraft ist eine Sammlung von Markdown-Seiten in Bereichen. Beginne mit `bereiche`, mit einem Bereich liefert es "
    "den Seitenbaum samt Pfaden. Finde Seiten mit `seiten_suchen` und lies sie mit `seite_lesen`. Zum Ändern schick an "
    "`seite_schreiben` den ganzen neuen Text und die `fassung` aus dem Lesen. Hat die Seite inzwischen eine neue "
    "Version, lies sie neu und schreib dann. Neue Seiten legst du mit `seite_anlegen` an (Pfad mit .md, Unterseiten im "
    "Ordner der Seite). `begriffe` nennt die Fachbegriffe eines Bereichs. Anmerkungen gehören nicht in den Text: "
    "`kommentare_lesen` zeigt die Fäden einer Seite, `kommentar_anlegen` setzt einen Kommentar an eine Textstelle "
    "(Zitat), dazu `kommentar_antworten`, `kommentar_bearbeiten` und `kommentar_erledigen`. Was der Schlüssel darf, "
    "legt der Besitzer fest."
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
    zitat: str = Field(min_length=1, max_length=2000, description="Die Textstelle, wie sie lesbar in der Seite steht (ohne Markdown-Zeichen)")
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


class BegriffeEingabe(BaseModel):
    bereich: str = Field(description="Kennung des Bereichs")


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
        return await z.begriffe(s, e.bereich)

    async def kommentare_lesen(e: LesenEingabe, s: Schluessel) -> Any:
        return await z.kommentare(s, e.bereich, e.pfad)

    async def kommentar_anlegen(e: KommentarNeuEingabe, s: Schluessel) -> Any:
        return await z.kommentar_anlegen(s, e.bereich, e.pfad, e.zitat, e.text, e.vorkommen)

    async def kommentar_antworten(e: KommentarAntwortEingabe, s: Schluessel) -> Any:
        return await z.kommentar_antworten(s, e.bereich, e.pfad, e.zu, e.text)

    async def kommentar_bearbeiten(e: KommentarBearbeitenEingabe, s: Schluessel) -> Any:
        return await z.kommentar_bearbeiten(s, e.bereich, e.pfad, e.kommentar, e.text)

    async def kommentar_erledigen(e: KommentarErledigenEingabe, s: Schluessel) -> Any:
        return await z.kommentar_erledigen(s, e.bereich, e.pfad, e.kommentar, e.erledigt)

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
            "Liest eine Seite als Markdown, mit Titel und `fassung` (für seite_schreiben).",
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
            "begriffe",
            "Die Fachbegriffe eines Bereichs mit Ziel, Varianten und Beschreibung.",
            BegriffeEingabe,
            begriffe,
        ),
        _werkzeug(
            "kommentare_lesen",
            "Die Kommentarfäden einer Seite: Zitat der Stelle, Autor, Zeit, Text, erledigt und Antworten, je mit Kennung.",
            LesenEingabe,
            kommentare_lesen,
        ),
        _werkzeug(
            "kommentar_anlegen",
            "Setzt einen Kommentar an eine Textstelle der Seite. `zitat` ist die Stelle so, wie sie lesbar dasteht "
            "(ohne **, Links nur mit ihrem Text). Steht sie mehrmals da, wähl sie mit `vorkommen`. Autor ist der Name "
            "des Schlüssels. Liefert die Kennung des Kommentars.",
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
