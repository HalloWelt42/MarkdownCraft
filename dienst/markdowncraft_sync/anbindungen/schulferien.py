"""Anbindung Schulferien: Der Notizkalender trägt die Schulferien eines Bundeslands ein. Der Dienst fragt dafür
den freien Dienst OpenHolidays (openholidaysapi.org, ohne Konto und ohne Schlüssel) und gibt nur Name, Beginn und Ende
jeder Ferienzeit weiter. Übermittelt werden nur das Bundesland und der Zeitraum, nie Inhalte des Kalenders.

Weg: `GET /api/v1/anbindungen/schulferien/zeiten?land=BY&von=2026-08-01&bis=2027-07-31`; die Antwort ist
`{"zeiten": [{"name": "Herbstferien", "von": "2026-11-02", "bis": "2026-11-06"}, ...]}`, nach Beginn sortiert.
Der Abruf ist derselbe wie bei der Linkvorschau (`vorschau/abruf.py`): nur https, Zeit- und Größengrenze.
"""

from __future__ import annotations

import json
import re
from datetime import date
from urllib.parse import urlencode

from fastapi import APIRouter, Query
from pydantic import BaseModel

from ..fehler import MarkdownCraftFehler
from ..vorschau.abruf import Abruf
from .basis import Anbindung, AnbindungInfo

#: Bundesländer nach ISO 3166-2 ohne "DE-"
LAENDER = frozenset({"BW", "BY", "BE", "BB", "HB", "HH", "HE", "MV", "NI", "NW", "RP", "SL", "SN", "ST", "SH", "TH"})
WER = "Der Dienst für Schulferien"
#: längster Zeitraum einer Anfrage (ein Schuljahr mit etwas Rand)
HOECHSTENS_TAGE = 400
HOECHSTENS_BYTES = 512 * 1024
TAG = re.compile(r"^\d{4}-\d{2}-\d{2}$")


class Ferienzeit(BaseModel):
    name: str
    von: str
    bis: str


class Ferienzeiten(BaseModel):
    zeiten: list[Ferienzeit]


def _tag(roh: str, was: str) -> date:
    if not TAG.match(roh):
        raise MarkdownCraftFehler("abgebrochen", f"{was} bitte als Datum wie 2026-08-01. Es wurde nichts geholt.", status=422)
    try:
        return date.fromisoformat(roh)
    except ValueError as f:
        raise MarkdownCraftFehler("abgebrochen", f"{was} ist kein Tag im Kalender. Es wurde nichts geholt.", status=422) from f


def zeiten_aus(roh: bytes) -> list[Ferienzeit]:
    """Ferienzeiten aus der Antwort von OpenHolidays; Unlesbares fällt weg, der Name ist der deutsche (sonst der erste)."""
    try:
        liste = json.loads(roh)
    except ValueError as f:
        raise MarkdownCraftFehler("abgebrochen", f"{WER} hat keine lesbare Antwort geschickt. Es wurde nichts geholt.", status=502) from f
    if not isinstance(liste, list):
        raise MarkdownCraftFehler("abgebrochen", f"{WER} hat keine Liste von Ferien geschickt. Es wurde nichts geholt.", status=502)
    aus: list[Ferienzeit] = []
    for eintrag in liste:
        if not isinstance(eintrag, dict):
            continue
        von, bis, namen = eintrag.get("startDate"), eintrag.get("endDate"), eintrag.get("name")
        if not (isinstance(von, str) and isinstance(bis, str) and TAG.match(von) and TAG.match(bis) and von <= bis):
            continue
        texte = [n for n in namen if isinstance(n, dict) and isinstance(n.get("text"), str)] if isinstance(namen, list) else []
        deutsch = next((n["text"] for n in texte if n.get("language") == "DE"), None)
        name = (deutsch or (texte[0]["text"] if texte else "")).strip()[:80]
        if name:
            aus.append(Ferienzeit(name=name, von=von, bis=bis))
    return sorted(aus, key=lambda z: (z.von, z.bis, z.name))


class Schulferien(Anbindung):
    kennung = "schulferien"
    name = "Schulferien"
    extern = True

    def __init__(self, adresse: str, abruf: Abruf) -> None:
        super().__init__()
        self._adresse = adresse.rstrip("/")
        self._abruf = abruf

    @property
    def adresse(self) -> str:
        return self._adresse

    @property
    def eingerichtet(self) -> bool:
        return bool(self._adresse)

    def _nicht_eingerichtet(self) -> str:
        return (
            "Aus. Setz im Sync-Dienst MARKDOWNCRAFT_SCHULFERIEN_ADRESSE=https://openholidaysapi.org, dann trägt der "
            "Notizkalender auf Wunsch die Schulferien deines Bundeslands ein."
        )

    async def _pruefen(self) -> AnbindungInfo:
        # Geprüft wird ohne Abruf: Der Dienst liegt außerhalb des Heimnetzes und wird nur auf Wunsch gefragt.
        return self._stand(
            True,
            True,
            "Bereit. Der Notizkalender holt auf Wunsch die Schulferien eines Bundeslands. Dabei gehen nur das Bundesland "
            "und der Zeitraum an OpenHolidays, außerhalb des Heimnetzes.",
        )

    async def zeiten(self, land: str, von: str, bis: str) -> list[Ferienzeit]:
        if not self.eingerichtet:
            raise MarkdownCraftFehler("nicht_gefunden", self._nicht_eingerichtet(), status=404)
        if land not in LAENDER:
            raise MarkdownCraftFehler("abgebrochen", "Schulferien gibt es nur für ein Bundesland. Es wurde nichts geholt.", status=422)
        anfang, ende = _tag(von, "Der Beginn"), _tag(bis, "Das Ende")
        if ende < anfang or (ende - anfang).days > HOECHSTENS_TAGE:
            raise MarkdownCraftFehler("abgebrochen", "Der Zeitraum ist zu lang oder verkehrt herum. Es wurde nichts geholt.", status=422)
        abfrage = urlencode(
            {"countryIsoCode": "DE", "subdivisionCode": f"DE-{land}", "languageIsoCode": "DE", "validFrom": von, "validTo": bis}
        )
        roh = await self._abruf.holen(
            f"{self._adresse}/SchoolHolidays?{abfrage}", hoechstens=HOECHSTENS_BYTES, annehmen="application/json", wer=WER
        )
        if roh.gekuerzt:
            raise MarkdownCraftFehler("abgebrochen", f"{WER} hat zu viel geschickt. Es wurde nichts geholt.", status=502)
        return zeiten_aus(roh.daten)

    def wege(self) -> APIRouter:
        r = APIRouter(tags=["anbindungen"])
        anbindung = self

        @r.get("/zeiten", response_model=Ferienzeiten)
        async def zeiten(
            land: str = Query(min_length=2, max_length=2), von: str = Query(max_length=10), bis: str = Query(max_length=10)
        ) -> Ferienzeiten:
            """Schulferien eines Bundeslands im Zeitraum; der Dienst merkt sich nichts."""
            return Ferienzeiten(zeiten=await anbindung.zeiten(land, von, bis))

        return r
