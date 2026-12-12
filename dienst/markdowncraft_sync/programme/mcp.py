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
    "Ordner der Seite). `begriffe` nennt die Fachbegriffe eines Bereichs. Was der Schlüssel darf, legt der Besitzer fest."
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
    ]


def mcp_wege(z: Programmzugriff) -> APIRouter:
    return mcp_router(
        _Geruest(pflicht=Depends(schluessel_pflicht)),
        werkzeuge(z),
        hinweis=HINWEIS,
        zusammenfassung="MCP-Werkzeuge für KI-Programme (nur mit Schlüssel)",
    )
