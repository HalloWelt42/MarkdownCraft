"""Sendungen der Geräte: welche Schreibvorgänge eines Textes der Dienst schon geschrieben hat.

Jedes Senden eines Textes trägt eine Kennung, die das Gerät vergibt und vor dem Senden bei sich ablegt. Bekommt es keine
Antwort (neu geladen mitten im Speichern, Zeitlimit, Verbindung abgerissen), weiß es nicht, ob der Dienst geschrieben
hat. Es schickt dann genau dasselbe noch einmal, mit derselben Kennung, bevor es Neueres sendet. Kennt der Dienst die
Kennung, schreibt er nichts mehr und antwortet mit dem Stand, der jetzt gilt; sonst schreibt er jetzt. Kommt die erste
Anfrage erst nach der Wiederholung an, gilt dasselbe. So arbeitet der Dienst keine Änderung zweimal ein, gleich in
welcher Reihenfolge die beiden ankommen. Ohne dieses Buch sah ein spätes Senden auf alter Basis die eigene, schon
geschriebene Änderung als fremde und fügte Eingefügtes ein zweites Mal ein.

Eine Kennung gilt für den Pfad, an den die Sendung ging (wie gesendet, vor dem Folgen eines Umzugs). Kommt sie an einem
anderen Pfad, hat das Gerät den Eintrag inzwischen bei sich umgezogen (eine neue Seite, deren Anlegen ohne Antwort
blieb, wurde umbenannt); dort ist nichts geschrieben, und was dort steht, ist eine andere Datei.

Das Buch liegt je Bereich als JSON-Lines-Datei neben dem Ereignisprotokoll und vergisst eine Kennung nach einer
einstellbaren Frist (`MARKDOWNCRAFT_SENDUNGEN_BEHALTEN_TAGE`).
"""

from __future__ import annotations

import logging
from collections.abc import Callable
from pathlib import Path

from pydantic import BaseModel, ValidationError

from .ereignisse import jetzt_ms

log = logging.getLogger(__name__)

_VERDICHTEN_AB = 100
"""So viele vergessene Zeilen dürfen in der Datei stehen, bevor sie neu geschrieben wird."""


class _Vermerk(BaseModel):
    kennung: str
    pfad: str
    """Pfad, an den die Sendung ging, wie das Gerät ihn sandte."""
    zeit: int
    """Millisekunden seit 1970."""


class Sendungsbuch:
    """Kennungen geschriebener Sendungen eines Bereichs, im Speicher und in einer JSON-Lines-Datei."""

    def __init__(self, datei: Path, behalten_s: float, uhr: Callable[[], int] = jetzt_ms) -> None:
        self._datei = datei
        self._behalten_ms = int(behalten_s * 1000)
        self._uhr = uhr
        self._bekannt: dict[str, tuple[str, int]] = {}
        """Pfad und Zeit je Kennung, in der Reihenfolge des Vermerkens (die ältesten vorn). Tupel statt Modelle: Ein
        Bereich, in dem viel geschrieben wird, sammelt in der Frist Zehntausende."""
        self._zeilen_in_datei = 0
        self._laden()

    def kennt(self, kennung: str, pfad: str) -> bool:
        """Ist diese Sendung an diesem Pfad schon geschrieben?"""
        self._vergessen()
        vermerk = self._bekannt.get(kennung)
        return vermerk is not None and vermerk[0] == pfad

    def vermerken(self, kennung: str, pfad: str) -> None:
        """Die Sendung ist an `pfad` geschrieben (oder ihr Text stand schon so da); ein Vermerk an einem anderen Pfad gilt
        danach nicht mehr.

        Lässt sich die Datei nicht schreiben, bleibt der Vermerk im Arbeitsspeicher (bis zum Neustart) und der Fehler im
        Protokoll: Geschrieben ist geschrieben, eine Fehlerantwort hieße für das Gerät, es sei nichts geschehen.
        """
        if self.kennt(kennung, pfad):
            return
        vermerk = _Vermerk(kennung=kennung, pfad=pfad, zeit=self._uhr())
        self._bekannt.pop(kennung, None)
        self._bekannt[kennung] = (pfad, vermerk.zeit)
        self._vergessen()
        try:
            self._anhaengen(vermerk)
        except OSError:
            log.exception("Sendungsbuch %s: Sendung %s nur im Arbeitsspeicher vermerkt.", self._datei, kennung)

    def _vergessen(self) -> None:
        grenze = self._uhr() - self._behalten_ms
        while self._bekannt:
            kennung, (_, zeit) = next(iter(self._bekannt.items()))
            if zeit > grenze:
                return
            del self._bekannt[kennung]

    # ---- Datei ----

    def _laden(self) -> None:
        """Liest, was sich lesen lässt. Ein beschädigtes Buch (Zeile beim Stromausfall abgerissen, falsche Bytes, keine
        Datei an der Stelle) kostet nur das Wiedererkennen dieser Sendungen, dann führt der Dienst wie früher zusammen; es
        hält weder den Bereich noch den Start des Dienstes an. Fehlte etwas, wird das Buch gleich sauber neu geschrieben,
        damit der nächste Vermerk nicht an einer abgerissenen Zeile hängt."""
        try:
            roh = self._datei.read_bytes()
        except FileNotFoundError:
            return
        except OSError:
            log.exception("Sendungsbuch %s lässt sich nicht lesen und beginnt leer.", self._datei)
            return
        unlesbar = 0
        for nummer, zeile in enumerate(roh.decode("utf-8", errors="replace").split("\n"), start=1):
            if not zeile.strip():
                continue
            try:
                vermerk = _Vermerk.model_validate_json(zeile)
            except ValidationError:
                log.warning("Sendungsbuch %s: Zeile %d ist unlesbar und wird übersprungen.", self._datei, nummer)
                unlesbar += 1
                continue
            self._bekannt.pop(vermerk.kennung, None)
            self._bekannt[vermerk.kennung] = (vermerk.pfad, vermerk.zeit)
            self._zeilen_in_datei += 1
        self._vergessen()
        if unlesbar or (roh and not roh.endswith(b"\n")):
            try:
                self._verdichten()
            except OSError:
                log.exception("Sendungsbuch %s ließ sich nicht neu schreiben.", self._datei)

    def _anhaengen(self, vermerk: _Vermerk) -> None:
        self._datei.parent.mkdir(parents=True, exist_ok=True)
        with self._datei.open("a", encoding="utf-8") as datei:
            datei.write(vermerk.model_dump_json() + "\n")
        self._zeilen_in_datei += 1
        if self._zeilen_in_datei > 2 * len(self._bekannt) + _VERDICHTEN_AB:
            self._verdichten()

    def _verdichten(self) -> None:
        """Schreibt nur die noch gemerkten Kennungen neu, damit die Datei nicht endlos wächst."""
        neu = self._datei.with_suffix(".neu")
        zeilen = (_Vermerk(kennung=k, pfad=p, zeit=z).model_dump_json() + "\n" for k, (p, z) in self._bekannt.items())
        neu.write_text("".join(zeilen), "utf-8")
        neu.replace(self._datei)
        self._zeilen_in_datei = len(self._bekannt)
