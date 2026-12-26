"""Speicher BücherFreunde: ein Bereich "Buchseiten" mit den ausgefüllten Seiten, je Buch ein Ordner.

Die Blätter gehören BücherFreunde: Dort entstehen sie, dort haben sie ihren Namen. MarkdownCraft liest und schreibt sie wie
jede Handschrift-Notiz; Ausgang ohne Netz, Zusammenführen und Ereignisse gelten damit ohne Sonderweg. Neue Dateien,
Ordner und andere Namen gibt es hier nicht. Was MarkdownCraft selbst zu einem Bereich ablegt (`.klartext/`: Kommentare,
Reihenfolge, verdrängte Stände), kennt BücherFreunde nicht; es liegt beim Dienst unter `<daten_ordner>/buecherfreunde`."""

from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator
from datetime import datetime
from pathlib import Path
from typing import Literal, NoReturn

from .buecherfreunde import NAME, Blatt, BuecherFreundeZugang
from .fehler import MarkdownCraftFehler
from .ordner_speicher import OrdnerSpeicher
from .pfade import KLARTEXT_ORDNER, eltern, liegt_in, name
from .speicher import (
    AenderungVonAussen,
    BereichFolgen,
    BereichImPapierkorb,
    BereichInfo,
    Eintrag,
    Gelesen,
    Speicher,
    SpeicherInfo,
    StandVeraltet,
)

BEREICH = "5b0c7a52-6f1e-4d5b-9a35-b0c5e17e0609"
"""Feste Kennung des einen Bereichs; BücherFreunde nennt sie in seinen Adressen (MARKDOWNCRAFT_BEREICH)."""


def _ms(zeit: str) -> int:
    return int(datetime.fromisoformat(zeit.replace("Z", "+00:00")).timestamp() * 1000)


class BuecherFreundeSpeicher(Speicher):
    kennung = "buecherfreunde"
    name = NAME

    def __init__(self, zugang: BuecherFreundeZugang, beiwerk: Path, *, bereich_name: str, abfrage_s: float) -> None:
        self._zugang = zugang
        self._bereich_name = bereich_name
        self._abfrage_s = abfrage_s
        self._blaetter: dict[str, Blatt] = {}
        self._beiwerk_wurzel = beiwerk
        self._beiwerk = OrdnerSpeicher("beiwerk", NAME, beiwerk, abfrage_s, muss_eingehaengt_sein=False)
        self._beiwerk_id = ""

    async def schliessen(self) -> None:
        await self._zugang.schliessen()

    async def zustand(self) -> SpeicherInfo:
        try:
            await self._zugang.blaetter()
        except MarkdownCraftFehler as f:
            return SpeicherInfo(id=self.kennung, name=self.name, erreichbar=False, meldung=f.meldung, fremd=True)
        return SpeicherInfo(id=self.kennung, name=self.name, erreichbar=True, meldung="Bereit.", fremd=True)

    # ---- Bereiche: genau einer, er gehört BücherFreunde ----

    def _nicht_hier(self, was: str) -> NoReturn:
        raise MarkdownCraftFehler("keine_berechtigung", f"{was} Es hat sich nichts geändert.")

    async def bereiche(self) -> list[BereichInfo]:
        return [BereichInfo(id=BEREICH, name=self._bereich_name)]

    async def bereich_anlegen(self, name: str) -> BereichInfo:
        self._nicht_hier(f"In {NAME} gibt es nur den Bereich {self._bereich_name}.")

    async def bereich_umbenennen(self, bereich: str, name: str) -> BereichInfo:
        self._nicht_hier(f"Der Bereich {self._bereich_name} behält seinen Namen.")

    async def bereich_da(self, bereich: str) -> bool:
        return bereich == BEREICH

    async def bereich_folgen(self, bereich: str) -> BereichFolgen:
        self._nicht_hier(f"Der Bereich {self._bereich_name} gehört zu {NAME} und bleibt.")

    async def bereich_in_papierkorb(self, bereich: str) -> BereichImPapierkorb:
        self._nicht_hier(f"Der Bereich {self._bereich_name} gehört zu {NAME} und bleibt.")

    async def bereiche_im_papierkorb(self) -> list[BereichImPapierkorb]:
        return []

    async def bereich_wiederherstellen(self, bereich: str) -> BereichInfo:
        raise MarkdownCraftFehler("nicht_gefunden")

    # ---- Beiwerk unter .klartext/ ----

    async def _bei(self) -> tuple[OrdnerSpeicher, str]:
        if not self._beiwerk_id:
            await asyncio.to_thread(self._beiwerk_wurzel.mkdir, parents=True, exist_ok=True)
            vorhanden = await self._beiwerk.bereiche()
            self._beiwerk_id = (vorhanden[0] if vorhanden else await self._beiwerk.bereich_anlegen("Buchseiten")).id
        return self._beiwerk, self._beiwerk_id

    # ---- Inhalte ----

    async def _laden(self) -> dict[str, Blatt]:
        self._blaetter = {b.pfad: b for b in await self._zugang.blaetter()}
        return self._blaetter

    async def _blatt(self, pfad: str) -> Blatt | None:
        """Das Blatt unter dem Pfad; ein unbekanntes kann drüben eben erst entstanden sein."""
        return self._blaetter.get(pfad) or (await self._laden()).get(pfad)

    async def baum(self, bereich: str) -> list[Eintrag]:
        aus: list[Eintrag] = []
        ordner: dict[str, int] = {}
        for b in (await self._laden()).values():
            zeit = _ms(b.geaendert_am)
            if o := eltern(b.pfad):
                ordner[o] = max(zeit, ordner.get(o, 0))
            aus.append(Eintrag(pfad=b.pfad, name=name(b.pfad), art="datei", groesse=b.groesse, geaendert=zeit, fassung=b.fassung))
        return [Eintrag(pfad=o, name=name(o), art="ordner", groesse=0, geaendert=z) for o, z in ordner.items()] + aus

    async def art(self, bereich: str, pfad: str) -> Literal["datei", "ordner"] | None:
        if liegt_in(pfad, KLARTEXT_ORDNER):
            bei, nr = await self._bei()
            return await bei.art(nr, pfad)
        if await self._blatt(pfad):
            return "datei"
        return "ordner" if any(liegt_in(p, pfad) for p in self._blaetter) else None

    async def fassung(self, bereich: str, pfad: str) -> str | None:
        if liegt_in(pfad, KLARTEXT_ORDNER):
            bei, nr = await self._bei()
            return await bei.fassung(nr, pfad)
        blatt = await self._blatt(pfad)
        return blatt.fassung if blatt else None

    async def lesen(self, bereich: str, pfad: str) -> Gelesen | None:
        if liegt_in(pfad, KLARTEXT_ORDNER):
            bei, nr = await self._bei()
            return await bei.lesen(nr, pfad)
        blatt = await self._blatt(pfad)
        gelesen = await self._zugang.lesen(blatt.id, pfad) if blatt else None
        if blatt is None or gelesen is None:
            self._blaetter.pop(pfad, None)
            return None
        self._blaetter[pfad] = blatt.model_copy(update={"fassung": gelesen[1], "groesse": len(gelesen[0])})
        return Gelesen(daten=gelesen[0], fassung=gelesen[1])

    async def schreiben(self, bereich: str, pfad: str, daten: bytes, erwartet: str | None) -> str:
        if liegt_in(pfad, KLARTEXT_ORDNER):
            bei, nr = await self._bei()
            return await bei.schreiben(nr, pfad, daten, erwartet)
        blatt = await self._blatt(pfad)
        if erwartet is None:
            if blatt is not None:
                raise StandVeraltet(pfad)
            blatt = await self._aus_dem_papierkorb(pfad)
            erwartet = blatt.fassung
        elif blatt is None:
            raise StandVeraltet(pfad)
        try:
            fassung = await self._zugang.schreiben(blatt.id, pfad, daten, erwartet)
        except StandVeraltet:
            await self._laden()
            raise
        self._blaetter[pfad] = blatt.model_copy(update={"fassung": fassung, "groesse": len(daten)})
        return fassung

    async def _aus_dem_papierkorb(self, pfad: str) -> Blatt:
        """Ein Gerät schreibt noch auf ein Blatt, das inzwischen weggelegt ist: Es kommt zurück. Neue gibt es hier nicht."""
        blatt = next((b for b in await self._zugang.blaetter(geloescht=True) if b.pfad == pfad), None)
        if blatt is None or not await self._zugang.zurueckholen(blatt.id, pfad):
            self._nicht_hier(f"Neue Blätter beginnst du in {NAME} auf der Buchseite.")
        return blatt

    async def ordner_anlegen(self, bereich: str, pfad: str) -> None:
        if liegt_in(pfad, KLARTEXT_ORDNER):
            bei, nr = await self._bei()
            return await bei.ordner_anlegen(nr, pfad)
        self._nicht_hier("Ordner entstehen hier von selbst, je Buch einer.")

    async def verschieben(self, bereich: str, von: str, nach: str) -> None:
        if liegt_in(von, KLARTEXT_ORDNER) and liegt_in(nach, KLARTEXT_ORDNER):
            bei, nr = await self._bei()
            return await bei.verschieben(nr, von, nach)
        self._nicht_hier("Buchseiten heißen nach ihrem Buch und ihrer Seite.")

    async def kopieren(self, bereich: str, von: str, nach: str) -> None:
        if liegt_in(von, KLARTEXT_ORDNER) and liegt_in(nach, KLARTEXT_ORDNER):
            bei, nr = await self._bei()
            return await bei.kopieren(nr, von, nach)
        self._nicht_hier(f"Einen neuen Durchgang beginnst du in {NAME} auf der Buchseite.")

    async def papierkorb(self, bereich: str, pfad: str) -> None:
        if liegt_in(pfad, KLARTEXT_ORDNER):
            bei, nr = await self._bei()
            return await bei.papierkorb(nr, pfad)
        betroffen = [b for p, b in (await self._laden()).items() if liegt_in(p, pfad)]
        if not betroffen:
            raise MarkdownCraftFehler("nicht_gefunden", f"'{pfad}' gibt es nicht mehr. Es hat sich nichts geändert.", pfad)
        for b in betroffen:
            await self._zugang.weglegen(b.id, b.pfad)
            self._blaetter.pop(b.pfad, None)

    async def verdraengt_ablegen(self, bereich: str, pfad: str, daten: bytes) -> str:
        bei, nr = await self._bei()
        return await bei.verdraengt_ablegen(nr, pfad, daten)

    # ---- Änderungen von außen ----

    async def aenderungen_folgen(self, bereich: str) -> AsyncIterator[object]:
        await self._laden()
        while True:
            await asyncio.sleep(self._abfrage_s)
            yield {b.pfad: b for b in await self._zugang.blaetter()}

    async def abgleichen(self, bereich: str, anstoss: object) -> list[AenderungVonAussen]:
        """Der Anstoß sagt nur, dass gefragt wurde; verglichen wird unter der Sperre mit einer frischen Liste, damit eigene
        Schreibvorgänge dazwischen nicht als fremd gelten."""
        alt = self._blaetter
        if anstoss == alt:
            return []
        neu = await self._laden()
        aus = [AenderungVonAussen(art="entfernt", pfad=p) for p in alt if p not in neu]
        aus += [AenderungVonAussen(art="neu", pfad=p) for p in neu if p not in alt]
        return aus + [AenderungVonAussen(art="geaendert", pfad=p) for p, b in neu.items() if p in alt and alt[p].fassung != b.fassung]
