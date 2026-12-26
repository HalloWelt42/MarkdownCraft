"""Anbindung BücherFreunde: Buchseiten mit dem Stift ausfüllen, markierte Textstellen einfügen. Die Blätter selbst liefert der Speicher (`buecherfreunde_speicher.py`); hier stehen der Zustand, das Bild der
Buchseite, das unter der Tinte liegt, und die Suche in den Markierungen."""

from __future__ import annotations

from fastapi import APIRouter, Header, Query, Response

from ..buecherfreunde import NAME, BuecherFreundeZugang, Textstelle
from ..fehler import MarkdownCraftFehler
from .basis import Anbindung, AnbindungInfo

UNVERAENDERLICH = "private, max-age=31536000, immutable"


class BuecherFreunde(Anbindung):
    kennung = "buecherfreunde"
    name = NAME

    def __init__(self, zugang: BuecherFreundeZugang) -> None:
        super().__init__()
        self._zugang = zugang

    @property
    def adresse(self) -> str:
        return self._zugang.adresse

    @property
    def eingerichtet(self) -> bool:
        return self._zugang.eingerichtet

    def _nicht_eingerichtet(self) -> str:
        if self.adresse:
            return "Der App-Schlüssel der Cloud fehlt (MARKDOWNCRAFT_CLOUD_SCHLUESSEL). Ohne ihn kommen keine Buchseiten."
        return "Aus. Setz im Sync-Dienst MARKDOWNCRAFT_BUECHERFREUNDE_ADRESSE, dann füllst du Buchseiten mit dem Stift aus."

    async def schliessen(self) -> None:
        await self._zugang.schliessen()

    async def _pruefen(self) -> AnbindungInfo:
        try:
            anzahl = len(await self._zugang.blaetter())
        except MarkdownCraftFehler as f:
            return self._stand(f.art == "keine_berechtigung", False, f.meldung)
        return self._stand(True, True, f"Bereit. {anzahl} {'Buchseite' if anzahl == 1 else 'Buchseiten'} zum Ausfüllen.")

    def wege(self) -> APIRouter:
        r = APIRouter()

        @r.get("/seite/{buch}/{seite}")
        async def seite(buch: int, seite: int, breite: int = Query(1600, ge=1, le=10_000), if_none_match: str = Header("")) -> Response:
            """Bild der Buchseite; es ändert sich nie, das Gerät darf es behalten."""
            if not self.eingerichtet:
                raise MarkdownCraftFehler("nicht_gefunden", self._nicht_eingerichtet())
            bild = await self._zugang.seite(buch, seite, breite, if_none_match)
            if bild is None:
                raise MarkdownCraftFehler("nicht_gefunden", f"Diese Buchseite gibt es in {NAME} nicht mehr.")
            koepfe = {"ETag": bild.marke, "Cache-Control": UNVERAENDERLICH, "X-Content-Type-Options": "nosniff"}
            if not bild.daten:
                return Response(status_code=304, headers=koepfe)
            return Response(bild.daten, media_type=bild.typ, headers=koepfe)

        @r.get("/textstellen")
        async def textstellen(q: str = Query("", max_length=200), anzahl: int = Query(50, ge=1, le=200)) -> list[Textstelle]:
            """Markierungen aus Büchern zum Einfügen in eine Seite."""
            if not self.eingerichtet:
                raise MarkdownCraftFehler("nicht_gefunden", self._nicht_eingerichtet())
            return await self._zugang.textstellen(q, anzahl)

        return r
