"""Bereiche über allen Speichern: Sperre je Bereich, Zusammenführen beim Schreiben, Ereignisse an die Geräte.

Alles hier gilt für jeden Speicher gleich. Die Sperre (asyncio.Lock) bedient Wartende in der Reihenfolge ihres
Eintreffens; vor dem Eintritt wird nichts abgewartet, daher gilt die Reihenfolge der Anfragen auch für die
Schreibvorgänge und Fassungen. Auch der Abgleich mit Änderungen von außen läuft unter dieser Sperre.
"""

from __future__ import annotations

import asyncio
import contextlib
import logging
import re
from collections.abc import AsyncIterator, Callable, Iterator
from typing import Literal

from pydantic import BaseModel

from .einstellungen import Einstellungen
from .ereignisse import Ereignis, EreignisArt, Ereignisprotokoll
from .fehler import MarkdownCraftFehler, zu_gross
from .pfade import liegt_in, papierkorb_stempel, pruefe_pfad
from .speicher import (
    BereichFolgen,
    BereichImPapierkorb,
    BereichInfo,
    Eintrag,
    Gelesen,
    GelesenesStueck,
    Speicher,
    SpeicherInfo,
    StandVeraltet,
)
from .begleitdateien import (
    beiseite_ort,
    kuenftige_seite,
    ordner_der_seite_ohne_text,
    seite_zur_spiegel_datei,
    spaeter_ort,
    spiegel_umzuege,
    spiegel_von,
)
from .kommentare import ist_kommentardatei, kommentare_drei_wege
from .sendungen import Sendungsbuch
from .zusammenfuehren import Zusammenfuehrung, drei_wege

log = logging.getLogger(__name__)

LOKALE_ID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")


class TextErgebnis(BaseModel):
    pfad: str | None = None
    """Wo der Text steht, wenn nicht am gesendeten Pfad: Spiegel einer inzwischen umgezogenen Seite."""
    fassung: str
    text: str
    """Der Text, der jetzt gilt (weicht vom gesendeten ab, wenn zusammengeführt wurde)."""
    zusammengefuehrt: bool
    ueberlappungen: int = 0
    verdraengt: str | None = None
    """Ort des verdrängten Stands im Papierkorb des Speichers, wenn Zeilen eines anderen Geräts überschrieben wurden."""
    bereich_fassung: int


class DateiErgebnis(BaseModel):
    fassung: str
    zusammengefuehrt: bool = False
    bereich_fassung: int


class AenderungsErgebnis(BaseModel):
    pfad: str
    bereich_fassung: int


class BereichLoeschfolgen(BereichFolgen):
    """Folgenvorschau zum Löschen eines Bereichs: Ort, Mitnahme und die Fassung, für die die Bestätigung gilt."""

    id: str
    speicher: str
    name: str
    fassung: int


class BereichImPapierkorbAntwort(BereichImPapierkorb):
    speicher: str


class Verbleib(BaseModel):
    """Wohin eine Quelle inzwischen kam, die ein Gerät verschieben, kopieren oder in den Papierkorb legen wollte.

    Aus dem Ereignisprotokoll seit der Fassung, die das Gerät kannte: `verschoben` mit dem neuen Ort (auch umbenannt
    oder mit einem Ordner darüber verschoben), `papierkorb` (über den Dienst in den Papierkorb gelegt) oder `weg` (am
    Dienst vorbei entfernt)."""

    art: Literal["verschoben", "papierkorb", "weg"]
    pfad: str | None = None


def verbleib_aus(ereignisse: list[Ereignis], pfad: str) -> Verbleib | None:
    """Folgt `pfad` durch die Ereignisse; None, wenn sie nichts über ihn sagen."""
    ort = pfad
    entfernt: Verbleib | None = None
    for e in ereignisse:
        if e.art == "verschoben" and e.nach and liegt_in(ort, e.pfad):
            ort = e.nach + ort[len(e.pfad) :]
            entfernt = None
        elif e.art == "entfernt" and liegt_in(ort, e.pfad):
            entfernt = Verbleib(art="weg" if e.von_aussen else "papierkorb")
        elif e.art == "neu" and e.pfad == ort:
            entfernt = None
    if entfernt is not None:
        return entfernt
    return Verbleib(art="verschoben", pfad=ort) if ort != pfad else None


def bereich_kennung(speicher: str, lokal: str) -> str:
    return f"{speicher}:{lokal}"


def _zusammenfuehren(pfad: str, basis: str, aktuell: str, neu: str) -> Zusammenfuehrung:
    """Kommentare einer Seite über ihre Kennungen (`kommentare.py`), alles andere Zeile für Zeile."""
    if ist_kommentardatei(pfad):
        ergebnis = kommentare_drei_wege(basis, aktuell, neu)
        if ergebnis is not None:
            return ergebnis
    return drei_wege(basis, aktuell, neu)


def _als_text(daten: bytes) -> str | None:
    if b"\0" in daten[:8192]:
        return None
    try:
        return daten.decode("utf-8")
    except UnicodeDecodeError:
        return None


_VIELLEICHT_WEG = frozenset({"nicht_gefunden", "konflikt", "bereich_weg"})
"""Fehlerarten einer Änderung, hinter denen ein von außen gelöschter Bereich stecken kann."""


class Bereich:
    def __init__(
        self,
        speicher: Speicher,
        info: BereichInfo,
        protokoll: Ereignisprotokoll,
        sendungen: Sendungsbuch,
        einstellungen: Einstellungen,
        bei_verschwunden: Callable[[Bereich], None] | None = None,
    ) -> None:
        self.speicher = speicher
        self._bei_verschwunden = bei_verschwunden
        self.lokal = info.id
        self.name = info.name
        self.protokoll = protokoll
        self.sendungen = sendungen
        self._e = einstellungen
        self.sperre = asyncio.Lock()
        self._folgen_aufgabe: asyncio.Task[None] | None = None
        self.folgt = asyncio.Event()
        """Gesetzt, sobald der erste Abgleich mit dem Speicher durch ist (ab dann gilt jede fremde Änderung)."""

    @property
    def id(self) -> str:
        return bereich_kennung(self.speicher.kennung, self.lokal)

    @property
    def fassung(self) -> int:
        return self.protokoll.fassung

    # ---- Lebenslauf ----

    def starten(self) -> None:
        if self.protokoll.fassung > 0:
            # Was sich geändert hat, während der Dienst nicht lief, kennt kein Protokoll: Geräte laden neu.
            self.protokoll.melden("neu_laden", "", None, von_aussen=True)
        self.folgen_starten()

    def folgen_starten(self) -> None:
        self._folgen_aufgabe = asyncio.create_task(self._folgen(), name=f"folgen-{self.id}")

    async def anhalten(self) -> None:
        if self._folgen_aufgabe is not None and self._folgen_aufgabe is not asyncio.current_task():
            self._folgen_aufgabe.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await self._folgen_aufgabe
            self._folgen_aufgabe = None

    async def _folgen(self) -> None:
        """Folgt den Änderungen von außen; nach einem Abbruch beginnt es neu und die Geräte laden neu."""
        while True:
            try:
                async for anstoss in self.speicher.aenderungen_folgen(self.lokal):
                    async with self.sperre:
                        aenderungen = await self.speicher.abgleichen(self.lokal, anstoss)
                    self.folgt.set()
                    for a in aenderungen:
                        self.protokoll.melden(a.art, a.pfad, None, a.nach, von_aussen=True)
            except asyncio.CancelledError:
                raise
            except Exception as fehler:  # noqa: BLE001 - jeder Abbruch führt zu einem Neubeginn
                if await self._verschwunden():
                    return
                meldung = fehler.meldung if isinstance(fehler, MarkdownCraftFehler) else repr(fehler)
                log.warning(
                    "Bereich %s: Folgen der Änderungen abgebrochen (%s). Neuer Versuch in %.0f s.",
                    self.id,
                    meldung,
                    self._e.folgen_wiederholen_s,
                )
            await asyncio.sleep(self._e.folgen_wiederholen_s)
            self.protokoll.melden("neu_laden", "", None, von_aussen=True)

    async def _verschwunden(self) -> bool:
        """Nach einem Abbruch: Gibt es den Bereich im Speicher nicht mehr, meldet er das einmal und folgt nicht weiter.
        Ist der Speicher gerade nicht erreichbar, bleibt es beim Neubeginn."""
        try:
            da = await self.speicher.bereich_da(self.lokal)
        except Exception:  # noqa: BLE001 - nicht erreichbar oder unklar: weiter versuchen
            return False
        if da:
            return False
        log.info("Bereich %s gibt es im Speicher nicht mehr.", self.id)
        if self._bei_verschwunden is not None:
            self._bei_verschwunden(self)
        return True

    @contextlib.asynccontextmanager
    async def _solange_da(self) -> AsyncIterator[None]:
        """Scheitert eine Änderung, weil es den Bereich im Speicher nicht mehr gibt (am Dienst vorbei gelöscht, bevor das
        Folgen es merkte), wird daraus `bereich_weg`: Das Gerät behält die Änderung, statt sie als `nicht_gefunden` zu
        verwerfen oder als `konflikt` falsch zu erklären."""
        try:
            yield
        except MarkdownCraftFehler as fehler:
            if fehler.art in _VIELLEICHT_WEG and await self._verschwunden():
                raise MarkdownCraftFehler("bereich_weg") from fehler
            raise

    # ---- Lesen ----

    async def lesen(self, pfad: str) -> Gelesen:
        pruefe_pfad(pfad)
        async with self.sperre:
            gelesen = await self.speicher.lesen(self.lokal, pfad)
        if gelesen is None:
            raise MarkdownCraftFehler("nicht_gefunden", f"Die Datei '{pfad}' gibt es nicht mehr.", pfad)
        return gelesen

    async def lesen_stueck(self, pfad: str, laenge: int, start: int = 0) -> GelesenesStueck:
        """`laenge` Bytes ab `start` ( Kopf einer Handschrift-Notiz, große Dateien)."""
        pruefe_pfad(pfad)
        async with self.sperre:
            gelesen = await self.speicher.lesen_stueck(self.lokal, pfad, laenge, start)
        if gelesen is None:
            raise MarkdownCraftFehler("nicht_gefunden", f"Die Datei '{pfad}' gibt es nicht mehr.", pfad)
        return gelesen

    async def baum(self) -> list[Eintrag]:
        async with self.sperre:
            return await self.speicher.baum(self.lokal)

    async def fassung_von(self, pfad: str) -> str | None:
        """Fassung einer Datei, None ohne Datei; auch unter `.klartext/`, das der Baum nicht zeigt."""
        pruefe_pfad(pfad)
        async with self.sperre:
            return await self.speicher.fassung(self.lokal, pfad)

    # ---- Schreiben ----

    def _groesse_pruefen(self, pfad: str, groesse: int) -> None:
        if groesse > self._e.hoechste_dateigroesse:
            raise zu_gross(self._e.hoechste_dateigroesse, groesse, pfad)

    def _zu_oft(self, pfad: str) -> MarkdownCraftFehler:
        return MarkdownCraftFehler(
            "konflikt",
            f"'{pfad}' hat sich während des Speicherns {self._e.schreib_versuche}-mal von außen geändert. "
            "Der Text ist nicht gespeichert und wird noch einmal gesendet.",
            pfad,
        )

    def _gemeldet(self, art: EreignisArt, pfad: str, geraet: str | None, nach: str | None = None) -> int:
        return self.protokoll.melden(art, pfad, geraet, nach).fassung

    async def schreibe_text(
        self,
        pfad: str,
        text: str,
        basis: str | None,
        basis_text: str | None,
        geraet: str | None,
        nur_anlegen: bool = False,
        nur_auf_basis: bool = False,
        umzug_folgen: bool = False,
        sendung: str | None = None,
    ) -> TextErgebnis:
        """Schreibt einen Text; weicht der Stand von `basis` ab, wird über `basis_text` zusammengeführt.

        `nur_anlegen`: Ein Gerät hat die Datei neu angelegt, womöglich ohne Netz. Gibt es sie inzwischen schon,
        wird nichts geschrieben und nichts zusammengeführt (`existiert_schon`), das Gerät fragt dann. Steht dort schon
        genau dieser Text oder der mitgeschickte `basis_text` (eine frühere Antwort ging unterwegs verloren), gilt sie
        als angelegt.

        `nur_auf_basis` (Stufe 7): Das Gerät führt diese Datei selbst über ihren Inhalt zusammen (Handschrift
        über die Kennungen der Striche, `heft.json` je Angabe), Zeile für Zeile ginge dort etwas verloren. Steht beim
        Speicher noch die Basis (Fassung `basis` oder Text `basis_text`), wird geschrieben, sonst nichts geschrieben und
        `konflikt` gemeldet; das Gerät liest dann den Stand, führt zusammen und sendet auf dessen Fassung. Eine fehlende
        Datei wird wie immer angelegt.

        Eine neue Seite (`nur_anlegen`) beginnt ohne Begleitdateien. Mit `umzug_folgen` landet ein spätes Schreiben auf
        die Begleitdatei einer umgezogenen Seite an ihrem neuen Ort, die Antwort nennt ihn (`pfad`). Geräte bis
        0.7.3 senden es nicht: Sie ziehen Kommentare noch selbst um und leeren danach den alten Ort; folgte dieses Leeren
        dem Umzug, löschte es die Kommentare am neuen.

        `sendung`: Kennung dieses Sendens, vom Gerät vergeben. Hat der Dienst sie schon geschrieben (die
        Antwort ging verloren und das Gerät sendet sie noch einmal, oder die erste Anfrage kommt erst nach der
        Wiederholung an), schreibt er nichts und antwortet mit dem Stand, der jetzt gilt (`sendungen.py`). Das Ziel
        steht vorher fest: Ist die Seite inzwischen umgezogen, gilt der Stand am neuen Ort, und die Wiederholung zieht
        nicht ein zweites Mal hinterher. Die Kennung gilt nur am gesendeten Pfad: Hat das Gerät den Eintrag inzwischen
        bei sich umgezogen (neue Seite ohne Antwort, dann umbenannt), ist am neuen Pfad nichts geschrieben, und die
        Sendung geht dort wie jedes Senden hinaus."""
        pruefe_pfad(pfad)
        neu = text.encode("utf-8")
        self._groesse_pruefen(pfad, len(neu))
        async with self.sperre, self._solange_da():
            ziel = await self._spiegel_folgen(pfad) if umzug_folgen else pfad
            if sendung is not None and self.sendungen.kennt(sendung, pfad):
                ergebnis = await self._schon_geschrieben(ziel, text, neu, geraet)
            else:
                ergebnis = await self._text_schreiben(ziel, text, neu, basis, basis_text, geraet, nur_anlegen, nur_auf_basis)
                if sendung is not None:
                    self.sendungen.vermerken(sendung, pfad)
            if ziel != pfad:
                ergebnis.pfad = ziel
            return ergebnis

    async def _schon_geschrieben(self, pfad: str, text: str, neu: bytes, geraet: str | None) -> TextErgebnis:
        """Eine Sendung, die der Dienst schon geschrieben hat, kam noch einmal: nichts schreiben, den geltenden Stand
        melden. Fehlt die Datei inzwischen (Papierkorb, verschoben) oder ist sie kein Text mehr, legt die Sendung sie
        wieder an wie jedes späte Schreiben, aber nie als neue Seite (`nur_anlegen`): Ihr Spiegel bleibt, wie er ist,
        nichts kommt beiseite. Zusammengeführt wird dabei nichts, die Änderung steckt schon im früheren Stand."""
        gelesen = await self.speicher.lesen(self.lokal, pfad)
        aktuell = _als_text(gelesen.daten) if gelesen is not None else None
        if gelesen is not None and aktuell is not None:
            log.info("Bereich %s: '%s' kam mit derselben Sendung noch einmal, sie ist schon geschrieben.", self.id, pfad)
            return TextErgebnis(fassung=gelesen.fassung, text=aktuell, zusammengefuehrt=aktuell != text, bereich_fassung=self.fassung)
        log.info("Bereich %s: '%s' kam mit derselben Sendung noch einmal und fehlt inzwischen, sie legt es wieder an.", self.id, pfad)
        return await self._text_schreiben(pfad, text, neu, None, None, geraet, nur_anlegen=False, nur_auf_basis=False)

    async def _text_schreiben(
        self,
        pfad: str,
        text: str,
        neu: bytes,
        basis: str | None,
        basis_text: str | None,
        geraet: str | None,
        nur_anlegen: bool,
        nur_auf_basis: bool,
    ) -> TextErgebnis:
        """Schreiben unter der Sperre, mit neuen Versuchen, wenn sich die Datei dabei von außen ändert."""
        for versuch in range(self._e.schreib_versuche):
            bekannt = await self.speicher.fassung(self.lokal, pfad)
            try:
                if bekannt is None:
                    if nur_anlegen:
                        await self._spiegel_freimachen(pfad, geraet, mit_ordner=False)
                    fassung = await self.speicher.schreiben(self.lokal, pfad, neu, None)
                    return TextErgebnis(
                        fassung=fassung, text=text, zusammengefuehrt=False, bereich_fassung=self._gemeldet("neu", pfad, geraet)
                    )
                if nur_anlegen:
                    ergebnis = await self._schon_angelegt(pfad, text, basis_text, geraet)
                    if ergebnis is not None:
                        return ergebnis
                    continue
                if versuch == 0 and basis is not None and basis == bekannt:
                    fassung = await self.speicher.schreiben(self.lokal, pfad, neu, bekannt)
                    return TextErgebnis(
                        fassung=fassung, text=text, zusammengefuehrt=False, bereich_fassung=self._gemeldet("geaendert", pfad, geraet)
                    )
                if nur_auf_basis:
                    ergebnis = await self._nur_auf_basis(pfad, text, basis, basis_text, geraet)
                    if ergebnis is not None:
                        return ergebnis
                    continue
                ergebnis = await self._zusammenfuehren_und_schreiben(pfad, text, basis, basis_text, geraet)
                if ergebnis is not None:
                    return ergebnis
            except StandVeraltet:
                log.info("Bereich %s: '%s' änderte sich beim Schreiben, Versuch %d.", self.id, pfad, versuch + 1)
        raise self._zu_oft(pfad)

    async def _schon_angelegt(self, pfad: str, text: str, basis_text: str | None, geraet: str | None) -> TextErgebnis | None:
        """Neu Angelegtes trifft auf eine vorhandene Datei: dieselbe (früher gesendet) oder ein Zusammenstoß. None, wenn
        die Datei zwischendurch verschwand (dann neuer Versuch)."""
        gelesen = await self.speicher.lesen(self.lokal, pfad)
        if gelesen is None:
            return None
        aktuell = _als_text(gelesen.daten)
        if aktuell == text:
            return TextErgebnis(fassung=gelesen.fassung, text=text, zusammengefuehrt=False, bereich_fassung=self.fassung)
        if basis_text is not None and aktuell == basis_text:
            fassung = await self.speicher.schreiben(self.lokal, pfad, text.encode("utf-8"), gelesen.fassung)
            return TextErgebnis(
                fassung=fassung, text=text, zusammengefuehrt=False, bereich_fassung=self._gemeldet("geaendert", pfad, geraet)
            )
        raise MarkdownCraftFehler(
            "existiert_schon",
            f"'{pfad}' gibt es inzwischen schon. Deine neue Seite ist noch nicht gespeichert, sie wartet auf dem Gerät.",
            pfad,
        )

    async def _nur_auf_basis(
        self, pfad: str, text: str, basis: str | None, basis_text: str | None, geraet: str | None
    ) -> TextErgebnis | None:
        """Schreibt nur, wenn beim Speicher die Basis steht (oder schon dieser Text); sonst `konflikt`, nichts geschrieben.
        None, wenn die Datei zwischendurch verschwand (dann neuer Versuch)."""
        gelesen = await self.speicher.lesen(self.lokal, pfad)
        if gelesen is None:
            return None
        aktuell = _als_text(gelesen.daten)
        if aktuell == text:
            return TextErgebnis(fassung=gelesen.fassung, text=text, zusammengefuehrt=False, bereich_fassung=self.fassung)
        if (basis is not None and basis == gelesen.fassung) or (basis_text is not None and aktuell == basis_text):
            fassung = await self.speicher.schreiben(self.lokal, pfad, text.encode("utf-8"), gelesen.fassung)
            return TextErgebnis(
                fassung=fassung, text=text, zusammengefuehrt=False, bereich_fassung=self._gemeldet("geaendert", pfad, geraet)
            )
        raise MarkdownCraftFehler(
            "konflikt",
            "Ein anderes Gerät hat hier inzwischen etwas geändert. MarkdownCraft führt beides zusammen und sendet es gleich noch einmal.",
            pfad,
        )

    async def _zusammenfuehren_und_schreiben(
        self, pfad: str, text: str, basis: str | None, basis_text: str | None, geraet: str | None
    ) -> TextErgebnis | None:
        """None, wenn die Datei zwischendurch verschwand (dann neuer Versuch)."""
        gelesen = await self.speicher.lesen(self.lokal, pfad)
        if gelesen is None:
            return None
        aktuell = _als_text(gelesen.daten)
        ueberlappungen = 0
        ganz_ersetzt = False
        if basis is not None and basis == gelesen.fassung:
            geltend, zusammen = text, False
        elif aktuell == text:
            return TextErgebnis(fassung=gelesen.fassung, text=text, zusammengefuehrt=False, bereich_fassung=self.fassung)
        else:
            vorlage = basis_text if basis_text is not None else ("" if basis is None else None)
            if aktuell is None or vorlage is None:
                geltend, ganz_ersetzt = text, True  # Binärer Stand oder Basis unbekannt: der neue Text gilt ganz
            else:
                zusammen_ergebnis = _zusammenfuehren(pfad, vorlage, aktuell, text)
                geltend, ueberlappungen = zusammen_ergebnis.text, zusammen_ergebnis.ueberlappungen
            zusammen = True
        if geltend == aktuell:
            return TextErgebnis(
                fassung=gelesen.fassung, text=geltend, zusammengefuehrt=zusammen, bereich_fassung=self.fassung
            )
        # Gehen Zeilen eines anderen Geräts verloren, kommt ihr Stand vorher in den Papierkorb. Scheitert das,
        # wird nicht geschrieben: Das Gerät behält seine Änderung im Ausgang und sendet später erneut.
        verdraengt = None
        if ueberlappungen > 0 or (ganz_ersetzt and gelesen.daten):
            verdraengt = await self.speicher.verdraengt_ablegen(self.lokal, pfad, gelesen.daten)
            log.info("Bereich %s: verdrängter Stand von '%s' liegt unter '%s'.", self.id, pfad, verdraengt)
        fassung = await self.speicher.schreiben(self.lokal, pfad, geltend.encode("utf-8"), gelesen.fassung)
        return TextErgebnis(
            fassung=fassung,
            text=geltend,
            zusammengefuehrt=zusammen,
            ueberlappungen=ueberlappungen,
            verdraengt=verdraengt,
            bereich_fassung=self._gemeldet("geaendert", pfad, geraet),
        )

    async def schreibe_text_bedingt(self, pfad: str, text: str, erwartet: str | None, geraet: str | None) -> DateiErgebnis:
        """Schreibt nur auf die erwartete Fassung, ohne Zusammenführen (andere Programme).

        `erwartet` None heißt anlegen: Gibt es die Datei schon, `existiert_schon`. Sonst muss die Datei in genau dieser
        Fassung vorliegen, andernfalls `konflikt`; beide Fehler nennen die Fassung, die jetzt gilt (`fassung`)."""
        return await self.schreibe_bedingt(pfad, text.encode("utf-8"), erwartet, geraet)

    async def schreibe_bedingt(self, pfad: str, neu: bytes, erwartet: str | None, geraet: str | None) -> DateiErgebnis:
        """Wie `schreibe_text_bedingt`, für beliebige Bytes (Anhänge über den Programmweg)."""
        pruefe_pfad(pfad)
        self._groesse_pruefen(pfad, len(neu))
        async with self.sperre, self._solange_da():
            bekannt = await self.speicher.fassung(self.lokal, pfad)
            if erwartet is None and bekannt is not None:
                raise MarkdownCraftFehler(
                    "existiert_schon", f"'{pfad}' gibt es schon. Es hat sich nichts geändert.", pfad, angaben={"fassung": bekannt}
                )
            if erwartet is not None and bekannt is None:
                raise MarkdownCraftFehler("nicht_gefunden", f"Die Datei '{pfad}' gibt es nicht. Es hat sich nichts geändert.", pfad)
            if erwartet is not None and bekannt != erwartet:
                raise self._andere_fassung(pfad, bekannt)
            if bekannt is None:
                await self._spiegel_freimachen(pfad, geraet, mit_ordner=False)
            try:
                fassung = await self.speicher.schreiben(self.lokal, pfad, neu, bekannt)
            except StandVeraltet:
                raise self._andere_fassung(pfad, await self.speicher.fassung(self.lokal, pfad)) from None
            art: EreignisArt = "neu" if bekannt is None else "geaendert"
            return DateiErgebnis(fassung=fassung, bereich_fassung=self._gemeldet(art, pfad, geraet))

    @staticmethod
    def _andere_fassung(pfad: str, jetzt: str | None) -> MarkdownCraftFehler:
        return MarkdownCraftFehler(
            "konflikt",
            f"'{pfad}' hat inzwischen eine neue Version. Lies die Seite neu und schreib dann auf diese Version. "
            "Dein Text ist nicht gespeichert.",
            pfad,
            angaben={"fassung": jetzt} if jetzt else None,
        )

    async def schreibe_datei(self, pfad: str, daten: bytes, geraet: str | None) -> DateiErgebnis:
        """Binärdateien: der letzte Schreiber gewinnt."""
        pruefe_pfad(pfad)
        self._groesse_pruefen(pfad, len(daten))
        async with self.sperre, self._solange_da():
            for _ in range(self._e.schreib_versuche):
                bekannt = await self.speicher.fassung(self.lokal, pfad)
                try:
                    fassung = await self.speicher.schreiben(self.lokal, pfad, daten, bekannt)
                except StandVeraltet:
                    continue
                art: EreignisArt = "neu" if bekannt is None else "geaendert"
                return DateiErgebnis(fassung=fassung, bereich_fassung=self._gemeldet(art, pfad, geraet))
            raise self._zu_oft(pfad)

    async def ordner_anlegen(self, pfad: str, geraet: str | None) -> AenderungsErgebnis:
        pruefe_pfad(pfad)
        async with self.sperre, self._solange_da():
            await self.speicher.ordner_anlegen(self.lokal, pfad)
            gemeldet = self._gemeldet("neu", pfad, geraet)
            await self._spiegel_freimachen(pfad, geraet, mit_ordner=False)
            return AenderungsErgebnis(pfad=pfad, bereich_fassung=gemeldet)

    @contextlib.contextmanager
    def _mit_verbleib(self, quelle: str, seit: int | None) -> Iterator[None]:
        """Fehlt die Quelle eines Umbaus, nennt der Fehler, wohin sie seit der Fassung `seit` kam."""
        try:
            yield
        except MarkdownCraftFehler as fehler:
            if fehler.art == "nicht_gefunden" and fehler.pfad == quelle and seit is not None:
                verbleib = verbleib_aus(self.protokoll.seit(seit) or [], quelle)
                if verbleib is not None:
                    fehler.angaben["verbleib"] = verbleib.model_dump(exclude_none=True)
            raise

    async def _geaendert_unter(self, pfad: str, erwartet: dict[str, str]) -> list[str]:
        """Dateien unter `pfad`, die das Gerät nicht in dieser Fassung kannte (`*` gilt für jede Fassung)."""
        geaendert = []
        for e in await self.speicher.baum(self.lokal):
            if e.art != "datei" or not liegt_in(e.pfad, pfad):
                continue
            soll = erwartet.get(e.pfad)
            if soll != "*" and soll != e.fassung:
                geaendert.append(e.pfad)
        return sorted(geaendert)

    async def verschieben(self, von: str, nach: str, geraet: str | None, seit: int | None = None) -> AenderungsErgebnis:
        pruefe_pfad(von)
        pruefe_pfad(nach)
        async with self.sperre, self._solange_da():
            with self._mit_verbleib(von, seit):
                await self.speicher.verschieben(self.lokal, von, nach)
            self._gemeldet("verschoben", von, geraet, nach)
            await self._spiegel_umziehen(von, nach, geraet)
            return AenderungsErgebnis(pfad=nach, bereich_fassung=self.fassung)

    async def kopieren(self, von: str, nach: str, geraet: str | None, seit: int | None = None) -> AenderungsErgebnis:
        pruefe_pfad(von)
        pruefe_pfad(nach)
        async with self.sperre, self._solange_da():
            with self._mit_verbleib(von, seit):
                await self.speicher.kopieren(self.lokal, von, nach)
            self._gemeldet("neu", nach, geraet)
            await self._spiegel_freimachen(nach, geraet, mit_ordner=True)
            return AenderungsErgebnis(pfad=nach, bereich_fassung=self.fassung)

    # ---- Begleitdateien (`begleitdateien.py`) ----

    async def _spiegel_umziehen(self, von: str, nach: str, geraet: str | None) -> None:
        """Der Spiegel zieht mit (unter der Sperre): Am Ziel beginnt die Seite mit ihrem eigenen Spiegel oder ohne. Was
        dabei scheitert, lässt den Umzug der Seite gelten: Der Spiegel bleibt dann am alten Ort, verloren geht nichts."""
        for alt, neu in spiegel_umzuege(von, nach, await self._seite_ohne_text(von, nach)):
            try:
                if alt.lower() != neu.lower() and await self.speicher.art(self.lokal, neu) is not None:
                    await self._beiseitelegen(neu, geraet)
                if await self.speicher.art(self.lokal, alt) is None:
                    continue
                await self.speicher.verschieben(self.lokal, alt, neu)
                self._gemeldet("verschoben", alt, geraet, neu)
            except MarkdownCraftFehler as fehler:
                log.warning("Bereich %s: Begleitdatei '%s' blieb am alten Ort (%s).", self.id, alt, fehler.art)

    async def _seite_ohne_text(self, von: str, nach: str) -> bool:
        """Ist der umgezogene Pfad ein Ordner, dessen Seite ohne Text mitzieht? Nur, wenn an keinem der beiden Orte eine
        Seite mit Text liegt; die zieht sonst selbst um (vorher oder gleich danach)."""
        if await self.speicher.art(self.lokal, nach) != "ordner":
            return False
        for seite in (kuenftige_seite(von), kuenftige_seite(nach)):
            if await self.speicher.art(self.lokal, seite) is not None:
                return False
        return True

    async def _spiegel_freimachen(self, pfad: str, geraet: str | None, mit_ordner: bool) -> None:
        """Eine neue Seite, ein neuer Ordner oder das Ziel einer Kopie beginnt ohne Spiegel: Was dort von einer früheren
        Seite liegt, kommt beiseite, bei einem Ordner ohne Seite mit Text auch der Spiegel seiner Seite ohne Text."""
        for spiegel in spiegel_von(pfad, mit_ordner, await self._hat_seite_ohne_text(pfad)):
            try:
                if await self.speicher.art(self.lokal, spiegel) is not None:
                    await self._beiseitelegen(spiegel, geraet)
            except MarkdownCraftFehler as fehler:
                log.warning("Bereich %s: Begleitdatei '%s' blieb liegen (%s).", self.id, spiegel, fehler.art)

    async def _hat_seite_ohne_text(self, pfad: str) -> bool:
        """Ist `pfad` ein Ordner, dessen Seite ohne Text (`Ordner.md`) keine Datei hat?"""
        if await self.speicher.art(self.lokal, pfad) != "ordner":
            return False
        return await self.speicher.art(self.lokal, kuenftige_seite(pfad)) is None

    async def _beiseitelegen(self, pfad: str, geraet: str | None) -> None:
        """Nach `.klartext/papierkorb/<zeitstempel>/<pfad>`, mit Zusatz, falls der Ort schon belegt ist."""
        stempel = papierkorb_stempel()
        nummer = 0
        while await self.speicher.art(self.lokal, beiseite_ort(pfad, stempel, nummer)) is not None:
            nummer += 1
        ziel = beiseite_ort(pfad, stempel, nummer)
        await self.speicher.verschieben(self.lokal, pfad, ziel)
        self._gemeldet("verschoben", pfad, geraet, ziel)

    async def _spiegel_folgen(self, pfad: str) -> str:
        """Ein spätes Schreiben auf den Spiegel einer Seite, die inzwischen umgezogen ist, landet am neuen Ort. Steht an
        ihrem alten Pfad wieder eine Seite (etwa neu angelegt unter dem alten Namen), gehört der Spiegel dieser."""
        seite = seite_zur_spiegel_datei(pfad)
        if seite is None or await self.speicher.art(self.lokal, pfad) is not None or await self._seite_da(seite):
            return pfad
        ort = spaeter_ort(self.protokoll.behaltene(), pfad)
        if ort is None:
            return pfad
        log.info("Bereich %s: '%s' ist nach '%s' umgezogen, dort wird geschrieben.", self.id, pfad, ort)
        return ort

    async def _seite_da(self, seite: str) -> bool:
        """Steht an `seite` eine Seite, als Datei oder als Seite ohne Text eines Ordners (`Ordner.md`)?"""
        if await self.speicher.art(self.lokal, seite) is not None:
            return True
        ordner = ordner_der_seite_ohne_text(seite)
        return ordner is not None and await self.speicher.art(self.lokal, ordner) == "ordner"

    async def in_papierkorb(
        self, pfad: str, geraet: str | None, seit: int | None = None, erwartet: dict[str, str] | None = None
    ) -> AenderungsErgebnis:
        """In den Papierkorb des Speichers. Mit `erwartet` (Pfad und Fassung je Datei) nur, wenn darunter
        nichts liegt, was das Gerät nicht in dieser Fassung kannte: Sonst `konflikt` mit `geaendert`, nichts bewegt."""
        pruefe_pfad(pfad)
        async with self.sperre, self._solange_da():
            if erwartet is not None:
                geaendert = await self._geaendert_unter(pfad, erwartet)
                if geaendert:
                    raise MarkdownCraftFehler(
                        "konflikt",
                        f"Unter '{pfad}' hat sich inzwischen etwas geändert, das du nicht gesehen hast. Es liegt weiter an seinem Platz.",
                        pfad,
                        angaben={"geaendert": geaendert},
                    )
            with self._mit_verbleib(pfad, seit):
                await self.speicher.papierkorb(self.lokal, pfad)
            return AenderungsErgebnis(pfad=pfad, bereich_fassung=self._gemeldet("entfernt", pfad, geraet))


class Bereichsverwaltung:
    """Kennt die eingerichteten Speicher und ihre Bereiche; Bereichskennungen tragen die Kennung des Speichers vorn."""

    def __init__(self, einstellungen: Einstellungen, speicher: list[Speicher]) -> None:
        self._e = einstellungen
        self.speicher = {s.kennung: s for s in speicher}
        self._bereiche: dict[str, Bereich] = {}

    # ---- Lebenslauf ----

    async def starten(self) -> None:
        for speicher in self.speicher.values():
            await speicher.starten()
            try:
                await self._auffrischen(speicher)
            except MarkdownCraftFehler as fehler:
                log.warning("Speicher %s beim Start nicht nutzbar: %s", speicher.name, fehler.meldung)

    async def anhalten(self) -> None:
        await asyncio.gather(*(b.anhalten() for b in self._bereiche.values()))
        for speicher in self.speicher.values():
            await speicher.schliessen()

    # ---- Abfragen ----

    async def zustaende(self) -> list[SpeicherInfo]:
        return list(await asyncio.gather(*(s.zustand() for s in self.speicher.values())))

    async def alle(self) -> list[Bereich]:
        """Bereiche aller erreichbaren Speicher, frisch aus den Speichern (auch von außen angelegte)."""
        gefunden: list[Bereich] = []
        for speicher in self.speicher.values():
            try:
                gefunden += await self._auffrischen(speicher)
            except MarkdownCraftFehler as fehler:
                log.info("Speicher %s gerade nicht nutzbar: %s", speicher.name, fehler.meldung)
        return gefunden

    async def hole(self, kennung: str) -> Bereich:
        bereich = self._bereiche.get(kennung)
        if bereich is not None:
            return bereich
        speicher_kennung, _, lokal = kennung.partition(":")
        speicher = self.speicher.get(speicher_kennung)
        if speicher is not None and LOKALE_ID.match(lokal):
            await self._auffrischen(speicher)
            bereich = self._bereiche.get(kennung)
            if bereich is not None:
                return bereich
        raise MarkdownCraftFehler("bereich_weg")

    def _speicher(self, kennung: str) -> Speicher:
        speicher = self.speicher.get(kennung)
        if speicher is None:
            bekannt = ", ".join(self.speicher) or "keiner"
            raise MarkdownCraftFehler("nicht_gefunden", f"Den Speicher '{kennung}' gibt es hier nicht (eingerichtet: {bekannt}).")
        return speicher

    # ---- Ändern ----

    async def anlegen(self, speicher_kennung: str, name: str) -> Bereich:
        speicher = self._speicher(speicher_kennung)
        info = await speicher.bereich_anlegen(name)
        return self._aufnehmen(speicher, info)

    async def umbenennen(self, kennung: str, name: str) -> Bereich:
        bereich = await self.hole(kennung)
        async with bereich.sperre:
            info = await bereich.speicher.bereich_umbenennen(bereich.lokal, name)
        bereich.name = info.name
        return bereich

    # ---- Papierkorb ----

    async def folgen(self, kennung: str) -> BereichLoeschfolgen:
        """Was das Löschen beträfe; `fassung` nennt den Stand, für den eine Bestätigung gilt."""
        bereich = await self.hole(kennung)
        async with bereich.sperre:
            folgen = await bereich.speicher.bereich_folgen(bereich.lokal)
            return BereichLoeschfolgen(
                id=bereich.id, speicher=bereich.speicher.kennung, name=bereich.name, fassung=bereich.fassung, **folgen.model_dump()
            )

    async def in_papierkorb(self, kennung: str, fassung: int, geraet: str | None) -> BereichImPapierkorbAntwort:
        """Legt den ganzen Bereich in den Papierkorb seines Speichers, aber nur im Stand der Vorschau."""
        bereich = await self.hole(kennung)
        async with bereich.sperre:
            if bereich.fassung != fassung:
                raise MarkdownCraftFehler(
                    "konflikt", "Der Bereich hat sich seit der Vorschau geändert, deshalb ist nichts gelöscht. Sieh dir die neue Vorschau an."
                )
            await bereich.anhalten()
            try:
                info = await bereich.speicher.bereich_in_papierkorb(bereich.lokal)
            except BaseException:
                bereich.folgen_starten()
                raise
            self._entfernen(bereich, geraet, von_aussen=False)
        return BereichImPapierkorbAntwort(speicher=bereich.speicher.kennung, **info.model_dump())

    async def im_papierkorb(self) -> list[BereichImPapierkorbAntwort]:
        """Gelöschte Bereiche aller erreichbaren Speicher, zuletzt gelöschte zuerst."""
        gefunden: list[BereichImPapierkorbAntwort] = []
        for speicher in self.speicher.values():
            try:
                liste = await speicher.bereiche_im_papierkorb()
            except MarkdownCraftFehler as fehler:
                log.info("Papierkorb von %s gerade nicht lesbar: %s", speicher.name, fehler.meldung)
                continue
            gefunden += [BereichImPapierkorbAntwort(speicher=speicher.kennung, **b.model_dump()) for b in liste]
        return sorted(gefunden, key=lambda b: -b.geloescht)

    async def wiederherstellen(self, kennung: str) -> Bereich:
        """Holt einen Bereich mit derselben Kennung zurück; die Geräte laden ihn neu (`neu_laden`)."""
        speicher_kennung, _, lokal = kennung.partition(":")
        speicher = self._speicher(speicher_kennung)
        if not LOKALE_ID.match(lokal):
            raise MarkdownCraftFehler("nicht_gefunden", f"Den Bereich '{kennung}' gibt es im Papierkorb nicht.")
        info = await speicher.bereich_wiederherstellen(lokal)
        bereich = self._bereiche.get(kennung) or self._aufnehmen(speicher, info)
        bereich.name = info.name
        return bereich

    # ---- Innenleben ----

    async def _auffrischen(self, speicher: Speicher) -> list[Bereich]:
        infos = await speicher.bereiche()
        da = set()
        ergebnis = []
        for info in infos:
            if not LOKALE_ID.match(info.id):
                log.warning("Speicher %s: Bereich mit ungewohnter Kennung '%s' übersprungen.", speicher.name, info.id)
                continue
            bereich = self._bereiche.get(bereich_kennung(speicher.kennung, info.id)) or self._aufnehmen(speicher, info)
            bereich.name = info.name
            da.add(bereich.id)
            ergebnis.append(bereich)
        for kennung, bereich in list(self._bereiche.items()):
            if bereich.speicher is speicher and kennung not in da:
                log.info("Bereich %s gibt es nicht mehr.", kennung)
                self._entfernen(bereich, None, von_aussen=True)
                await bereich.anhalten()
        return sorted(ergebnis, key=lambda b: (b.name.lower(), b.id))

    def _verschwunden(self, bereich: Bereich) -> None:
        """Rückruf eines Bereichs, den es im Speicher nicht mehr gibt (in der Cloud oder auf dem NAS gelöscht)."""
        self._entfernen(bereich, None, von_aussen=True)

    def _entfernen(self, bereich: Bereich, geraet: str | None, von_aussen: bool) -> None:
        """Vergisst den Bereich und beendet die Ströme der Geräte mit `bereich_entfernt`. Die Ereignisdatei bleibt für
        ein Wiederherstellen liegen."""
        if self._bereiche.get(bereich.id) is not bereich:
            return
        del self._bereiche[bereich.id]
        bereich.protokoll.abschliessen(bereich.name, geraet, von_aussen)

    def _aufnehmen(self, speicher: Speicher, info: BereichInfo) -> Bereich:
        datei = self._e.daten_ordner / "ereignisse" / speicher.kennung / f"{info.id}.jsonl"
        protokoll = Ereignisprotokoll(datei, self._e.ereignisse_behalten)
        buch = self._e.daten_ordner / "sendungen" / speicher.kennung / f"{info.id}.jsonl"
        sendungen = Sendungsbuch(buch, self._e.sendungen_behalten_tage * 86_400)
        bereich = Bereich(speicher, info, protokoll, sendungen, self._e, self._verschwunden)
        self._bereiche[bereich.id] = bereich
        bereich.starten()
        return bereich
