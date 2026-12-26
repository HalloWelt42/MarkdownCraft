"""Schlüssel für andere Programme: Name, Rechte (lesen, suchen, schreiben), erlaubte Bereiche (alle oder eine Liste),
angelegt, zuletzt benutzt, widerrufen. Der Wert (`kt_` und 43 Zeichen aus 32 Zufallsbytes) steht nur in der Antwort auf
das Anlegen; gespeichert wird seine SHA-256-Prüfsumme, dazu der Anfang zum Wiedererkennen. Ein widerrufener Schlüssel
bleibt mit seinem Datum in der Liste (sichtbarer Verlauf) und gilt nie wieder.

Ablage: eine JSON-Datei im Datenordner des Dienstes (`zugang/schluessel.json`, Rechte 600), atomar geschrieben. Die
letzte Nutzung schreibt der Dienst höchstens alle `merken_s` Sekunden und beim Beenden. Die Datei ist die eine Wahrheit:
Ändert sie sich von außen, liest der Bund sie vor dem nächsten Zugriff neu (noch nicht geschriebene Nutzung geht dabei
verloren).

Lässt sie sich nicht lesen, ist der Bund gesperrt: Kein Schlüssel gilt, anlegen, umbenennen und widerrufen
gehen nicht, und der Dienst schreibt nie über die Datei. Er läuft sonst weiter; `zustand` sagt, was los ist und wo die
Datei liegt. Ist sie wieder in Ordnung (oder weg), gilt sie beim nächsten Zugriff, ohne Neustart."""

from __future__ import annotations

import hashlib
import hmac
import logging
import os
import secrets
import time
import uuid
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field, ValidationError

from ..fehler import MarkdownCraftFehler

log = logging.getLogger(__name__)

Recht = Literal["lesen", "suchen", "schreiben", "kommentieren", "anhaenge"]
RECHTE: tuple[Recht, ...] = ("lesen", "suchen", "schreiben", "kommentieren", "anhaenge")
PRAEFIX = "kt_"
ANFANG_ZEICHEN = 8
"""So viele Zeichen des Werts (samt `kt_`) bleiben zum Wiedererkennen sichtbar."""
NAME_HOECHSTENS = 80


class Schluessel(BaseModel):
    """Ein Schlüssel ohne seinen Wert, so wie die Verwaltung ihn zeigt."""

    id: str
    name: str
    anfang: str
    rechte: list[Recht]
    bereiche: list[str] | None = None
    """Erlaubte Bereiche; None heißt alle, auch später angelegte."""
    angelegt: datetime
    zuletzt: datetime | None = None
    zugriffe: int = 0
    widerrufen: datetime | None = None

    def darf(self, recht: Recht) -> bool:
        return recht in self.rechte

    def bereich_erlaubt(self, bereich_id: str) -> bool:
        return self.bereiche is None or bereich_id in self.bereiche


class _Gespeichert(Schluessel):
    pruefsumme: str


class _Datei(BaseModel):
    schluessel: list[_Gespeichert] = Field(default_factory=list)


class ZugangZustand(BaseModel):
    """Ob die Schlüssel gelten; sonst, warum nicht, mit dem Ort der Datei (nur für die Verwaltung, nie für Programme)."""

    bereit: bool
    meldung: str | None = None


_Stand = tuple[int, int, int] | None
"""Kennzeichen der Datei (Inode, Größe, Änderungszeit); None, wenn es sie nicht gibt."""


def _stand_von(datei: Path) -> _Stand:
    try:
        st = datei.stat()
    except FileNotFoundError:
        return None
    return (st.st_ino, st.st_size, st.st_mtime_ns)


def _grund(fehler: Exception) -> str:
    """Was mit der Datei los ist, ohne ihren Inhalt (eine Prüfmeldung von pydantic zitierte ihn)."""
    if isinstance(fehler, PermissionError):
        return "keine Leserechte"
    if isinstance(fehler, IsADirectoryError):
        return "dort liegt ein Ordner"
    if isinstance(fehler, OSError):
        return "Lesefehler im Dateisystem"
    return "der Inhalt ist beschädigt"


def pruefsumme(wert: str) -> str:
    return hashlib.sha256(wert.encode("utf-8")).hexdigest()


def sauberer_name(name: str) -> str:
    sauber = " ".join(name.split())[:NAME_HOECHSTENS]
    if not sauber:
        raise MarkdownCraftFehler("ungueltiger_name", "Gib dem Schlüssel einen Namen, etwa das Programm, das ihn nutzt.")
    return sauber


class Schluesselbund:
    def __init__(self, datei: Path, merken_s: float = 30.0, uhr: Callable[[], float] = time.monotonic) -> None:
        self._datei = datei
        self._merken_s = merken_s
        self._uhr = uhr
        self._gemerkt = uhr()
        self._ungespeichert = False
        self._liste: list[_Gespeichert] = []
        self._stand: _Stand = None
        self._sperre: str | None = None
        """Warum die Datei sich nicht lesen ließ; None, solange sie gilt."""
        self._laden()

    # ---- Datei ----

    def _laden(self) -> None:
        """Liest die Datei. Geht das nicht, gilt kein Schlüssel: lieber keiner als ein falscher."""
        try:
            stand = _stand_von(self._datei)
            liste = [] if stand is None else _Datei.model_validate_json(self._datei.read_bytes()).schluessel
        except (OSError, ValidationError, ValueError) as fehler:
            grund = _grund(fehler)
            if grund != self._sperre:
                log.warning("Schlüssel für Programme gesperrt: %s lässt sich nicht lesen (%s).", self._datei, grund)
            self._liste, self._stand, self._sperre = [], None, grund
            return
        if self._sperre is not None:
            log.info("Schlüssel für Programme gelten wieder: %s ist lesbar.", self._datei)
        self._liste, self._stand, self._sperre = liste, stand, None
        self._ungespeichert = False

    def _auffrischen(self) -> None:
        """Vor jedem Zugriff: neu lesen, wenn gesperrt oder die Datei sich seit dem letzten Lesen oder Schreiben geändert hat."""
        if not self._unveraendert():
            self._laden()

    def _unveraendert(self) -> bool:
        """Gilt die Datei und ist sie noch die, die zuletzt gelesen oder geschrieben wurde?"""
        try:
            return self._sperre is None and _stand_von(self._datei) == self._stand
        except OSError:
            return False

    def _bereit(self) -> None:
        """Für die Verwaltung: aufgefrischt und nicht gesperrt, sonst MarkdownCraftFehler 503 mit dem Ort der Datei."""
        self._auffrischen()
        if self._sperre is not None:
            raise MarkdownCraftFehler("unbekannt", self._sperrmeldung(), status=503)

    def _sperrmeldung(self) -> str:
        return (
            f"Die Schlüssel für andere Programme lassen sich nicht lesen ({self._sperre}). Sie liegen im Datenordner des "
            f"Sync-Dienstes in {self._datei.absolute()}. Solange das so ist, lässt MarkdownCraft keine Programme herein, und "
            "neue Schlüssel gehen auch nicht. MarkdownCraft überschreibt die Datei nicht: Hol sie aus einer Sicherung zurück "
            "oder bring sie in Ordnung. Löschst du sie, gilt kein alter Schlüssel mehr und du legst neue an."
        )

    def _speichern(self) -> None:
        """Atomar, und nur über die Datei, die zuletzt gelesen oder geschrieben wurde: Hat sie sich inzwischen geändert,
        gilt sie, und hier wird nichts geschrieben."""
        if not self._unveraendert():
            self._laden()
            if self._sperre is not None:
                raise MarkdownCraftFehler("unbekannt", self._sperrmeldung(), status=503)
            raise MarkdownCraftFehler(
                "konflikt", "Die Schlüssel haben sich gerade außerhalb von MarkdownCraft geändert. Es hat sich nichts geändert."
            )
        self._datei.parent.mkdir(parents=True, exist_ok=True)
        inhalt = _Datei(schluessel=self._liste).model_dump_json(indent=2)
        zwischen = self._datei.with_name(f".{self._datei.name}.{uuid.uuid4().hex}")
        try:
            fd = os.open(zwischen, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(fd, "w", encoding="utf-8") as f:
                f.write(inhalt)
            os.replace(zwischen, self._datei)
        finally:
            zwischen.unlink(missing_ok=True)
        self._stand = _stand_von(self._datei)
        self._gemerkt = self._uhr()
        self._ungespeichert = False

    def zustand(self) -> ZugangZustand:
        self._auffrischen()
        return ZugangZustand(bereit=self._sperre is None, meldung=self._sperrmeldung() if self._sperre else None)

    def gesperrt(self) -> bool:
        """Für die Prüfung einer Anfrage: aufgefrischt, und lässt sich die Datei nicht lesen?"""
        self._auffrischen()
        return self._sperre is not None

    # ---- Verwaltung ----

    def liste(self) -> list[Schluessel]:
        """Neueste zuerst, widerrufene am Ende."""
        self._bereit()
        geordnet = sorted(self._liste, key=lambda s: (s.widerrufen is not None, -s.angelegt.timestamp()))
        return [Schluessel.model_validate(s.model_dump(exclude={"pruefsumme"})) for s in geordnet]

    def anlegen(self, name: str, rechte: list[Recht], bereiche: list[str] | None) -> tuple[Schluessel, str]:
        """Neuer Schlüssel; der Wert kommt nur hier zurück."""
        self._bereit()
        rechte_sauber = [r for r in RECHTE if r in set(rechte)]
        if not rechte_sauber:
            raise MarkdownCraftFehler("ungueltiger_name", "Wähl mindestens ein Recht: lesen, suchen, schreiben, kommentieren oder anhaenge.")
        if bereiche is not None:
            bereiche = sorted(set(bereiche))
            if not bereiche:
                raise MarkdownCraftFehler("ungueltiger_name", "Wähl mindestens einen Bereich oder alle Bereiche.")
        wert = PRAEFIX + secrets.token_urlsafe(32)
        neu = _Gespeichert(
            id=str(uuid.uuid4()),
            name=sauberer_name(name),
            anfang=wert[:ANFANG_ZEICHEN],
            rechte=rechte_sauber,
            bereiche=bereiche,
            angelegt=datetime.now(UTC),
            pruefsumme=pruefsumme(wert),
        )
        self._liste.append(neu)
        self._speichern()
        return self._ansicht(neu), wert

    def umbenennen(self, kennung: str, name: str) -> Schluessel:
        s = self._hole(kennung)
        s.name = sauberer_name(name)
        self._speichern()
        return self._ansicht(s)

    def widerrufen(self, kennung: str) -> Schluessel:
        """Ab sofort gilt der Schlüssel nicht mehr; er bleibt mit dem Datum in der Liste."""
        s = self._hole(kennung)
        if s.widerrufen is None:
            s.widerrufen = datetime.now(UTC)
            self._speichern()
        return self._ansicht(s)

    def _hole(self, kennung: str) -> _Gespeichert:
        self._bereit()
        for s in self._liste:
            if s.id == kennung:
                return s
        raise MarkdownCraftFehler("nicht_gefunden", "Diesen Schlüssel gibt es nicht. Es hat sich nichts geändert.")

    @staticmethod
    def _ansicht(s: _Gespeichert) -> Schluessel:
        return Schluessel.model_validate(s.model_dump(exclude={"pruefsumme"}))

    # ---- Prüfen ----

    def finden(self, wert: str) -> Schluessel | None:
        """Der Schlüssel zu einem Wert, auch ein widerrufener (die Prüfung sagt dann, warum er nicht gilt)."""
        if not wert.startswith(PRAEFIX):
            return None
        self._auffrischen()
        summe = pruefsumme(wert)
        gefunden = None
        for s in self._liste:
            if hmac.compare_digest(s.pruefsumme, summe):
                gefunden = s
        return self._ansicht(gefunden) if gefunden else None

    def benutzt(self, kennung: str) -> None:
        """Zählt eine Nutzung; geschrieben wird gesammelt (höchstens alle `merken_s` Sekunden)."""
        for s in self._liste:
            if s.id == kennung:
                s.zuletzt = datetime.now(UTC)
                s.zugriffe += 1
                self._ungespeichert = True
        if self._ungespeichert and self._uhr() - self._gemerkt >= self._merken_s:
            self._sichern()

    def schliessen(self) -> None:
        if self._ungespeichert:
            self._sichern()

    def _sichern(self) -> None:
        try:
            self._speichern()
        except (OSError, MarkdownCraftFehler) as fehler:
            log.warning("Letzte Nutzung der Schlüssel nicht gespeichert: %s", fehler)
