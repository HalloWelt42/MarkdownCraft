"""Stand der Seiten je Bereich für andere Programme: Suchindex, Titel, Symbole und Reihenfolge, nachgeführt
über die Fassungen im Baum. Beim ersten Zugriff liest der Katalog alle Seiten mit Text, danach nur, was sich seitdem
geändert hat (wie die App, src/kern/arbeitsbereich.svelte.ts `texteAbgleichen`): Handschrift kommt nur mit Titel in die
Suche, Seiten eines Hefts gar nicht, Dateien über 5 MB nur mit Titel. Das Symbol einer Handschrift-Notiz steht in ihrem
Kopf, das eines Hefts in `heft.json` (wie `symboleAbgleichen` der App). Die Seiten liegen nur im
Arbeitsspeicher des Dienstes."""

from __future__ import annotations

import asyncio
import logging

from ..bereiche import Bereich
from ..fehler import MarkdownCraftFehler
from ..speicher import Eintrag
from .baum import Knoten, Reihenfolge, baue_baum, reihenfolge_lesen
from .pfade import REIHENFOLGE_DATEI, ist_handschrift, ist_seiten_datei, ist_verborgen
from .suche import SuchIndex, Treffer
from .symbol import KOPF_BYTES, heft_seiten_regel, ist_symbol_quelle, symbol_aus_datei
from .text import SeitenAnalyse

log = logging.getLogger(__name__)

INDEX_HOECHSTENS_BYTES = 5 * 1024 * 1024
"""Größere Seiten kommen nur mit Titel in die Suche (wie in der App)."""
GLEICHZEITIG_LESEN = 8


def _text(daten: bytes) -> str:
    return daten.decode("utf-8", errors="replace")


class Seitenkatalog:
    """Seiten eines Bereichs; `abgleichen` holt den Baum und liest nur Geänderte neu."""

    def __init__(self, bereich: Bereich, anhang_regel: str) -> None:
        self.bereich = bereich
        self._anhang_regel = anhang_regel
        self.index = SuchIndex()
        self._fassungen: dict[str, str | None] = {}
        self._symbole: dict[str, tuple[str, str | None]] = {}
        """Pfad einer Notiz oder von `heft.json` -> (Fassung, aus der gelesen, Symbol oder None)."""
        self._reihenfolge: tuple[str | None, Reihenfolge] = (None, {})
        self._sperre = asyncio.Lock()

    async def abgleichen(self) -> list[Eintrag]:
        async with self._sperre:
            eintraege = await self.bereich.baum()
            seiten = [e for e in eintraege if e.art == "datei" and ist_seiten_datei(e.name) and not ist_verborgen(e.pfad)]
            im_heft = heft_seiten_regel(eintraege)
            vorhanden = {s.pfad for s in seiten if not im_heft(s.pfad)}
            for pfad in self.index.seiten():
                if pfad not in vorhanden:
                    self.index.entfernen(pfad)
                    self._fassungen.pop(pfad, None)
            zu_lesen = [s for s in seiten if s.pfad in vorhanden and (s.pfad not in self.index or self._fassungen.get(s.pfad) != s.fassung)]
            grenze = asyncio.Semaphore(GLEICHZEITIG_LESEN)
            await asyncio.gather(*(self._einlesen(s, grenze) for s in zu_lesen))
            quellen = [
                e for e in eintraege
                if e.art == "datei" and ist_symbol_quelle(e.name) and not ist_verborgen(e.pfad) and not im_heft(e.pfad)
            ]
            await self._symbole_abgleichen(quellen, grenze)
            await self._reihenfolge_abgleichen()
            return eintraege

    async def _einlesen(self, s: Eintrag, grenze: asyncio.Semaphore) -> None:
        if s.groesse > INDEX_HOECHSTENS_BYTES or ist_handschrift(s.pfad):
            self.index.setzen(s.pfad, "")
            self._fassungen[s.pfad] = s.fassung
            return
        async with grenze:
            try:
                gelesen = await self.bereich.lesen(s.pfad)
            except MarkdownCraftFehler as fehler:
                if fehler.art == "nicht_gefunden":
                    return  # zwischen Baum und Lesen verschwunden: der nächste Abgleich sieht es
                raise
        self.index.setzen(s.pfad, _text(gelesen.daten))
        self._fassungen[s.pfad] = gelesen.fassung

    async def _symbole_abgleichen(self, quellen: list[Eintrag], grenze: asyncio.Semaphore) -> None:
        """Je Notiz nur der Anfang mit dem Kopf, je Heft `heft.json`, beides nur bei neuer Fassung."""
        da = {q.pfad for q in quellen}
        for pfad in [p for p in self._symbole if p not in da]:
            del self._symbole[pfad]
        zu_lesen = [q for q in quellen if q.pfad not in self._symbole or self._symbole[q.pfad][0] != q.fassung]
        await asyncio.gather(*(self._symbol_lesen(q, grenze) for q in zu_lesen))

    async def _symbol_lesen(self, q: Eintrag, grenze: asyncio.Semaphore) -> None:
        async with grenze:
            try:
                if ist_handschrift(q.name):
                    gelesen = await self.bereich.lesen_stueck(q.pfad, KOPF_BYTES)
                else:
                    gelesen = await self.bereich.lesen(q.pfad)
            except MarkdownCraftFehler:
                return  # Ohne Lesen bleibt das Symbol aus, bis die Datei wieder zu lesen ist (wie in der App).
        self._symbole[q.pfad] = (gelesen.fassung, symbol_aus_datei(q.pfad, _text(gelesen.daten)))

    def meta(self, pfad: str) -> SeitenAnalyse | None:
        """Angaben für den Baum: das Symbol aus Kopf oder `heft.json`, sonst Titel, Symbol und Schlagwörter des Texts."""
        gelesen = self._symbole.get(pfad)
        if gelesen is not None:
            return SeitenAnalyse(symbol=gelesen[1])
        return self.index.analyse(pfad)

    async def _reihenfolge_abgleichen(self) -> None:
        """`.klartext/` steht nicht im Baum: Die Fassung der Datei sagt, ob sie neu zu lesen ist."""
        fassung = await self.bereich.fassung_von(REIHENFOLGE_DATEI)
        if fassung == self._reihenfolge[0]:
            return
        text = None
        if fassung is not None:
            try:
                text = _text((await self.bereich.lesen(REIHENFOLGE_DATEI)).daten)
            except MarkdownCraftFehler:
                text = None
        self._reihenfolge = (fassung, reihenfolge_lesen(text))

    async def baum(self) -> list[Knoten]:
        return (await self.stand())[1]

    async def stand(self) -> tuple[list[Eintrag], list[Knoten]]:
        """Einträge und Seitenbaum aus demselben Abgleich (für den Umbau über den Programmweg)."""
        eintraege = await self.abgleichen()
        return eintraege, baue_baum(eintraege, self._reihenfolge[1], self.meta, self._anhang_regel)

    async def suchen(self, anfrage: str, grenze: int) -> list[Treffer]:
        """Rechnet in einem eigenen Faden: Eine lange Anfrage über viele Seiten braucht Sekunden (unscharf über alle
        Wörter), in der Ereignisschleife stünde so lange der ganze Dienst. Die Sperre hält den Abgleich solange fern."""
        await self.abgleichen()
        async with self._sperre:
            return await asyncio.to_thread(self.index.suchen, anfrage, grenze)


class Kataloge:
    """Ein Katalog je Bereich, angelegt beim ersten Zugriff; ein neu aufgenommener Bereich bekommt einen neuen."""

    def __init__(self, anhang_regel: str) -> None:
        self._anhang_regel = anhang_regel
        self._je_bereich: dict[str, Seitenkatalog] = {}

    def von(self, bereich: Bereich) -> Seitenkatalog:
        katalog = self._je_bereich.get(bereich.id)
        if katalog is None or katalog.bereich is not bereich:
            katalog = Seitenkatalog(bereich, self._anhang_regel)
            self._je_bereich[bereich.id] = katalog
        return katalog
