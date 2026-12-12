"""Ereignisse eines Bereichs: fortlaufende Fassung je Schreibvorgang, Protokoll zum Nachliefern, Server-Sent Events."""

from __future__ import annotations

import asyncio
import contextlib
import json
import logging
import time
from collections import deque
from collections.abc import AsyncIterator, Iterator
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ValidationError

log = logging.getLogger(__name__)

EreignisArt = Literal["neu", "geaendert", "entfernt", "verschoben", "neu_laden"]


class Ereignis(BaseModel):
    fassung: int
    art: EreignisArt
    pfad: str
    nach: str | None = None
    geraet: str | None = None
    von_aussen: bool = False
    """Die Änderung kam nicht über den Dienst (Oberfläche der Cloud, andere App, Dateien auf dem NAS)."""
    zeit: int
    """Millisekunden seit 1970."""


class Abschluss(BaseModel):
    """Endmarke an die Abonnenten: den Bereich gibt es hier nicht mehr (Papierkorb oder von außen gelöscht)."""

    name: str
    geraet: str | None = None
    von_aussen: bool = False


BEREICH_ENTFERNT = "bereich_entfernt"
"""Name des Ereignisses im Strom, nach dem er endet."""


def jetzt_ms() -> int:
    return int(time.time() * 1000)


class Ereignisprotokoll:
    """Hält die letzten Ereignisse im Speicher und in einer JSON-Lines-Datei; verteilt neue an alle Abonnenten."""

    def __init__(self, datei: Path, behalten: int) -> None:
        self._datei = datei
        self._behalten = behalten
        self._letzte: deque[Ereignis] = deque(maxlen=behalten)
        self._abonnenten: set[asyncio.Queue[Ereignis | Abschluss]] = set()
        self._abschluss: Abschluss | None = None
        self._fassung = 0
        self._zeilen_in_datei = 0
        self._laden()

    @property
    def fassung(self) -> int:
        return self._fassung

    def melden(
        self, art: EreignisArt, pfad: str, geraet: str | None, nach: str | None = None, von_aussen: bool = False
    ) -> Ereignis:
        self._fassung += 1
        ereignis = Ereignis(
            fassung=self._fassung, art=art, pfad=pfad, nach=nach, geraet=geraet, von_aussen=von_aussen, zeit=jetzt_ms()
        )
        self._letzte.append(ereignis)
        self._anhaengen(ereignis)
        for warteschlange in self._abonnenten:
            warteschlange.put_nowait(ereignis)
        return ereignis

    def abschliessen(self, name: str, geraet: str | None, von_aussen: bool) -> None:
        """Beendet alle Ströme mit `bereich_entfernt`. In die Datei kommt nichts: Nach dem Wiederherstellen beginnt ein
        neues Protokoll aus derselben Datei, ohne ein altes "entfernt" abzuspielen, und `seit` bleibt lückenlos."""
        self._abschluss = Abschluss(name=name, geraet=geraet, von_aussen=von_aussen)
        for warteschlange in self._abonnenten:
            warteschlange.put_nowait(self._abschluss)

    def behaltene(self) -> list[Ereignis]:
        """Alle Ereignisse, die das Protokoll noch hält, älteste zuerst."""
        return list(self._letzte)

    def seit(self, fassung: int) -> list[Ereignis] | None:
        """Alles nach `fassung`; None, wenn das Protokoll so weit nicht zurückreicht (Gerät muss neu laden)."""
        if fassung > self._fassung:
            return None
        if fassung == self._fassung:
            return []
        aelteste = self._letzte[0].fassung if self._letzte else self._fassung + 1
        if fassung + 1 < aelteste:
            return None
        return [e for e in self._letzte if e.fassung > fassung]

    @contextlib.contextmanager
    def abonnieren(self) -> Iterator[asyncio.Queue[Ereignis | Abschluss]]:
        warteschlange: asyncio.Queue[Ereignis | Abschluss] = asyncio.Queue()
        if self._abschluss is not None:
            warteschlange.put_nowait(self._abschluss)  # kam die Anfrage gerade noch vor dem Löschen an
        self._abonnenten.add(warteschlange)
        try:
            yield warteschlange
        finally:
            self._abonnenten.discard(warteschlange)

    # ---- Datei ----

    def _laden(self) -> None:
        if not self._datei.exists():
            return
        for nummer, zeile in enumerate(self._datei.read_text("utf-8").splitlines(), start=1):
            if not zeile.strip():
                continue
            try:
                ereignis = Ereignis.model_validate_json(zeile)
            except ValidationError:
                log.warning("Ereignisprotokoll %s: Zeile %d ist unlesbar und wird übersprungen.", self._datei, nummer)
                continue
            self._letzte.append(ereignis)
            self._fassung = max(self._fassung, ereignis.fassung)
            self._zeilen_in_datei += 1

    def _anhaengen(self, ereignis: Ereignis) -> None:
        self._datei.parent.mkdir(parents=True, exist_ok=True)
        if self._zeilen_in_datei >= 2 * self._behalten:
            self._verdichten()
        with self._datei.open("a", encoding="utf-8") as datei:
            datei.write(ereignis.model_dump_json() + "\n")
        self._zeilen_in_datei += 1

    def _verdichten(self) -> None:
        """Schreibt nur die behaltenen Ereignisse neu, damit die Datei nicht endlos wächst."""
        neu = self._datei.with_suffix(".neu")
        behalten = list(self._letzte)[:-1]  # das gerade gemeldete Ereignis hängt _anhaengen selbst an
        neu.write_text("".join(e.model_dump_json() + "\n" for e in behalten), "utf-8")
        neu.replace(self._datei)
        self._zeilen_in_datei = len(behalten)


def _sse(daten: BaseModel | dict[str, object], ereignis: str | None = None, kennung: int | None = None) -> str:
    zeilen = []
    if kennung is not None:
        zeilen.append(f"id: {kennung}")
    if ereignis:
        zeilen.append(f"event: {ereignis}")
    inhalt = daten.model_dump_json(exclude_none=True) if isinstance(daten, BaseModel) else json.dumps(daten, separators=(",", ":"))
    zeilen.append(f"data: {inhalt}")
    return "\n".join(zeilen) + "\n\n"


async def sse_strom(protokoll: Ereignisprotokoll, seit: int | None, herzschlag_s: float) -> AsyncIterator[str]:
    """Server-Sent Events: zuerst Verpasstes ab `seit`, dann jedes neue Ereignis, dazwischen Herzschläge.

    Änderungen sind Nachrichten ohne Ereignisnamen (`onmessage`) mit `id` = Fassung, damit der Browser beim
    Wiederverbinden `Last-Event-ID` schickt. Reicht das Protokoll nicht zurück, kommt einmal `art: neu_laden`.
    Liegt der Bereich danach im Papierkorb oder ist er von außen gelöscht, kommt `event: bereich_entfernt` mit
    `{name, geraet, von_aussen}` und der Strom endet.
    """
    with protokoll.abonnieren() as warteschlange:
        geliefert = protokoll.fassung if seit is None else seit
        if seit is not None:
            verpasst = protokoll.seit(seit)
            if verpasst is None:
                hinweis = Ereignis(fassung=protokoll.fassung, art="neu_laden", pfad="", zeit=jetzt_ms())
                yield _sse(hinweis, kennung=hinweis.fassung)
                geliefert = protokoll.fassung
            else:
                for ereignis in verpasst:
                    yield _sse(ereignis, kennung=ereignis.fassung)
                    geliefert = ereignis.fassung
        yield _sse({"fassung": protokoll.fassung}, ereignis="herzschlag")
        while True:
            try:
                ereignis = await asyncio.wait_for(warteschlange.get(), herzschlag_s)
            except TimeoutError:
                yield _sse({"fassung": protokoll.fassung}, ereignis="herzschlag")
                continue
            if isinstance(ereignis, Abschluss):
                yield _sse(ereignis.model_dump(), ereignis=BEREICH_ENTFERNT)
                return
            if ereignis.fassung <= geliefert:
                continue
            geliefert = ereignis.fassung
            yield _sse(ereignis, kennung=ereignis.fassung)
