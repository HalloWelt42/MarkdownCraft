"""Was andere Programme mit MarkdownCraft tun dürfen, für HTTP und MCP gleich.

Jeder Vorgang prüft zuerst das Recht des Schlüssels und die Grenze seiner Bereiche, dann den Pfad, und trägt sich ins
Protokoll ein (ohne Inhalte). Rechte: `lesen` (Seitenbaum, Seite, Begriffe, Kommentare), `suchen` (Volltext), `schreiben`
(Seite schreiben und anlegen), `kommentieren` (Kommentare anlegen, beantworten, eigene bearbeiten, Fäden erledigen;, `kommentare.py`). Als Autor eines Kommentars steht der Name des Schlüssels. Die Liste der Bereiche sieht jeder Schlüssel, aber nur die Bereiche, für die er gilt.

Seiten sind Textseiten (`.md`, `.markdown`, `.txt`) außerhalb von Punktordnern wie `.klartext/`, wie in der Suche der
App (auch in Anhangordnern, die nur der Seitenbaum ausblendet). Geschrieben wird nur auf die gelesene Fassung, ohne
Zusammenführen (sonst 409 mit der Fassung, die jetzt gilt); angelegt nur, wo noch nichts liegt.
"""

from __future__ import annotations

import logging
from collections.abc import Callable, Iterator
from contextlib import contextmanager

from pydantic import BaseModel, Field

from ..bereiche import Bereich, Bereichsverwaltung
from ..einstellungen import Einstellungen
from ..fehler import MarkdownCraftFehler
from ..geraet import geraet_sauber
from ..pfade import pruefe_pfad
from ..seiten.baum import Knoten
from ..seiten.begriffe import begriffe_lesen
from ..seiten.katalog import Kataloge
from ..seiten.pfade import BEGRIFFE_DATEI, TEXT_SEITEN_ENDUNGEN, datei_name, ist_text_seite, ist_verborgen
from ..seiten.text import datei_analysieren, seiten_titel
from ..zugang.protokoll import Zugriff, Zugriffsprotokoll
from ..zugang.schluessel import Recht, Schluessel
from . import kommentare as km
from .kommentare import KommentarGeschrieben, Kommentare

log = logging.getLogger(__name__)


# ---- Antworten ----


class BereichKurz(BaseModel):
    id: str
    name: str
    speicher: str


class SeitenKnoten(BaseModel):
    titel: str
    art: str
    """`seite`, `handschrift` (nur Titel, kein Text für Programme) oder `heft`."""
    datei: str | None = None
    """Pfad zum Lesen und Schreiben; fehlt bei einer Seite ohne Text und bei einem Heft."""
    ordner: str | None = None
    """Ordner der Unterseiten; eine neue Unterseite legst du darin an."""
    symbol: str | None = None
    kinder: list[SeitenKnoten] = Field(default_factory=list)


class Seite(BaseModel):
    bereich: str
    pfad: str
    titel: str
    fassung: str
    """Mitgeben beim Schreiben; hat sich die Seite inzwischen geändert, wird nichts geschrieben (409)."""
    text: str


class Geschrieben(BaseModel):
    bereich: str
    pfad: str
    fassung: str


class Fund(BaseModel):
    bereich: str
    pfad: str
    titel: str
    ausschnitt: str | None = None
    anker: str | None = None
    """Überschrift über dem Fund, als Anker (`pfad#anker`)."""


class Suchergebnis(BaseModel):
    treffer: list[Fund]
    nicht_erreicht: list[str] = Field(default_factory=list)
    """Bereiche, deren Speicher gerade nicht antwortet; ihre Seiten fehlen in den Treffern."""


class BegriffAntwort(BaseModel):
    name: str
    ziel: str = ""
    varianten: list[str] = Field(default_factory=list)
    beschreibung: str = ""


# ---- Vorgänge ----


_RECHT_TEXT: dict[Recht, str] = {"lesen": "Lesen", "suchen": "Suchen", "schreiben": "Schreiben", "kommentieren": "Kommentieren"}


def _knoten(k: Knoten) -> SeitenKnoten:
    return SeitenKnoten(
        titel=k.titel, art=k.art, datei=k.datei, ordner=k.ordner, symbol=k.symbol, kinder=[_knoten(c) for c in k.kinder]
    )


def seitenpfad(pfad: str) -> str:
    """Der Pfad einer Textseite außerhalb von Punktordnern; sonst `ungueltiger_name` oder `keine_berechtigung`."""
    pruefe_pfad(pfad)
    if not ist_text_seite(datei_name(pfad)):
        raise MarkdownCraftFehler(
            "ungueltiger_name",
            f"'{pfad}' ist keine Textseite. Seiten enden auf {', '.join(TEXT_SEITEN_ENDUNGEN)}. Es hat sich nichts geändert.",
            pfad,
        )
    if ist_verborgen(pfad):
        raise MarkdownCraftFehler(
            "keine_berechtigung",
            f"'{pfad}' liegt in einem Punktordner wie .klartext, dort liegen keine Seiten. Es hat sich nichts geändert.",
            pfad,
        )
    return pfad


class Programmzugriff:
    """Die Vorgänge für andere Programme; jeder bekommt den geprüften Schlüssel der Anfrage."""

    def __init__(self, verwaltung: Bereichsverwaltung, protokoll: Zugriffsprotokoll, e: Einstellungen) -> None:
        self._v = verwaltung
        self._protokoll = protokoll
        self._kataloge = Kataloge(e.anhang_ordner)
        self.treffer_hoechstens = e.zugang_treffer_hoechstens

    @contextmanager
    def _vorgang(
        self, s: Schluessel, vorgang: str, bereich: str | None = None, pfad: str | None = None, erfolg: int = 200
    ) -> Iterator[None]:
        status = erfolg
        try:
            yield
        except MarkdownCraftFehler as fehler:
            status = fehler.status
            raise
        except Exception:
            status = 500
            raise
        finally:
            self._protokoll.eintragen(
                Zugriff(schluessel=s.id, name=s.name, vorgang=vorgang, bereich=bereich, pfad=pfad, status=status)
            )

    @staticmethod
    def _recht(s: Schluessel, recht: Recht) -> None:
        if not s.darf(recht):
            raise MarkdownCraftFehler(
                "keine_berechtigung",
                f"Dieser Schlüssel hat das Recht {_RECHT_TEXT[recht]} nicht. Es hat sich nichts geändert.",
            )

    async def _bereich(self, s: Schluessel, bereich_id: str) -> Bereich:
        if not s.bereich_erlaubt(bereich_id):
            raise MarkdownCraftFehler("keine_berechtigung", "Dieser Schlüssel gilt nicht für diesen Bereich. Es hat sich nichts geändert.")
        return await self._v.hole(bereich_id)

    async def _erlaubte(self, s: Schluessel) -> list[Bereich]:
        return [b for b in await self._v.alle() if s.bereich_erlaubt(b.id)]

    # ---- Lesen ----

    async def bereiche(self, s: Schluessel) -> list[BereichKurz]:
        with self._vorgang(s, "bereiche"):
            return [BereichKurz(id=b.id, name=b.name, speicher=b.speicher.kennung) for b in await self._erlaubte(s)]

    async def seitenbaum(self, s: Schluessel, bereich_id: str) -> list[SeitenKnoten]:
        with self._vorgang(s, "seitenbaum", bereich_id):
            self._recht(s, "lesen")
            b = await self._bereich(s, bereich_id)
            return [_knoten(k) for k in await self._kataloge.von(b).baum()]

    async def seite_lesen(self, s: Schluessel, bereich_id: str, pfad: str) -> Seite:
        with self._vorgang(s, "seite_lesen", bereich_id, pfad):
            self._recht(s, "lesen")
            b = await self._bereich(s, bereich_id)
            seitenpfad(pfad)
            gelesen = await b.lesen(pfad)
            text = gelesen.daten.decode("utf-8", errors="replace")
            titel = seiten_titel(pfad, datei_analysieren(pfad, text))
            return Seite(bereich=b.id, pfad=pfad, titel=titel, fassung=gelesen.fassung, text=text)

    async def begriffe(self, s: Schluessel, bereich_id: str) -> list[BegriffAntwort]:
        with self._vorgang(s, "begriffe", bereich_id):
            self._recht(s, "lesen")
            b = await self._bereich(s, bereich_id)
            try:
                gelesen = await b.lesen(BEGRIFFE_DATEI)
            except MarkdownCraftFehler as fehler:
                if fehler.art == "nicht_gefunden":
                    return []
                raise
            text = gelesen.daten.decode("utf-8", errors="replace")
            return [BegriffAntwort(**vars(x)) for x in begriffe_lesen(text)]

    # ---- Suchen ----

    async def suchen(self, s: Schluessel, anfrage: str, bereich_id: str | None, anzahl: int) -> Suchergebnis:
        with self._vorgang(s, "suchen", bereich_id):
            self._recht(s, "suchen")
            if not anfrage.strip():
                raise MarkdownCraftFehler("ungueltiger_name", "Gib mindestens ein Suchwort an.")
            anzahl = max(1, min(anzahl, self.treffer_hoechstens))
            bereiche = [await self._bereich(s, bereich_id)] if bereich_id else await self._erlaubte(s)
            funde: list[tuple[float, Fund]] = []
            nicht_erreicht: list[str] = []
            for b in bereiche:
                try:
                    treffer = await self._kataloge.von(b).suchen(anfrage, anzahl)
                except MarkdownCraftFehler as fehler:
                    if bereich_id:
                        raise
                    log.info("Suche: Bereich %s ausgelassen (%s).", b.id, fehler.art)
                    nicht_erreicht.append(b.id)
                    continue
                funde += [
                    (t.punkte, Fund(bereich=b.id, pfad=t.pfad, titel=t.titel, ausschnitt=t.ausschnitt, anker=t.anker))
                    for t in treffer
                ]
            funde.sort(key=lambda paar: -paar[0])
            return Suchergebnis(treffer=[f for _, f in funde[:anzahl]], nicht_erreicht=nicht_erreicht)

    # ---- Schreiben ----

    async def seite_schreiben(self, s: Schluessel, bereich_id: str, pfad: str, text: str, fassung: str) -> Geschrieben:
        with self._vorgang(s, "seite_schreiben", bereich_id, pfad):
            self._recht(s, "schreiben")
            b = await self._bereich(s, bereich_id)
            seitenpfad(pfad)
            if not fassung.strip():
                raise MarkdownCraftFehler("ungueltiger_name", "Gib die Version aus dem Lesen mit. Es hat sich nichts geändert.", pfad)
            ergebnis = await b.schreibe_text_bedingt(pfad, text, fassung.strip(), geraet_sauber(s.name))
            return Geschrieben(bereich=b.id, pfad=pfad, fassung=ergebnis.fassung)

    async def seite_anlegen(self, s: Schluessel, bereich_id: str, pfad: str, text: str) -> Geschrieben:
        with self._vorgang(s, "seite_anlegen", bereich_id, pfad, erfolg=201):
            self._recht(s, "schreiben")
            b = await self._bereich(s, bereich_id)
            seitenpfad(pfad)
            ergebnis = await b.schreibe_text_bedingt(pfad, text, None, geraet_sauber(s.name))
            return Geschrieben(bereich=b.id, pfad=pfad, fassung=ergebnis.fassung)

    # ---- Kommentare ----

    KOMMENTAR_VERSUCHE = 3
    """So oft wiederholt eine Änderung ihren Schritt, wenn ein Gerät die Datei gerade geschrieben hat."""

    async def _seite_da(self, b: Bereich, pfad: str) -> str:
        seitenpfad(pfad)
        return (await b.lesen(pfad)).daten.decode("utf-8", errors="replace")

    async def _kommentare_lesen(self, b: Bereich, pfad: str) -> tuple[km.Stand, str | None]:
        datei = km.kommentardatei(pfad)
        try:
            gelesen = await b.lesen(datei)
        except MarkdownCraftFehler as fehler:
            if fehler.art == "nicht_gefunden":
                return km.Stand.aus(None, pfad), None
            raise
        return km.Stand.aus(gelesen.daten.decode("utf-8", errors="replace"), pfad), gelesen.fassung

    async def _kommentare_aendern(self, s: Schluessel, b: Bereich, pfad: str, aenderung: Callable[[km.Stand], str]) -> str:
        """Liest die Datei frisch, wendet `aenderung` an und schreibt auf die gelesene Fassung; bei einem Gerät
        dazwischen dasselbe noch einmal auf dem neuen Stand. Gibt zurück, was `aenderung` liefert (eine Kennung)."""
        datei = km.kommentardatei(pfad)
        for versuch in range(self.KOMMENTAR_VERSUCHE):
            stand, fassung = await self._kommentare_lesen(b, pfad)
            vorher = stand.text()
            kennung = aenderung(stand)
            if stand.text() == vorher and fassung is not None:
                return kennung
            try:
                await b.schreibe_text_bedingt(datei, stand.text(), fassung, geraet_sauber(s.name))
                return kennung
            except MarkdownCraftFehler as fehler:
                if fehler.art not in ("konflikt", "existiert_schon") or versuch == self.KOMMENTAR_VERSUCHE - 1:
                    raise
        raise AssertionError("nicht erreichbar")

    async def kommentare(self, s: Schluessel, bereich_id: str, pfad: str) -> Kommentare:
        with self._vorgang(s, "kommentare", bereich_id, pfad):
            self._recht(s, "lesen")
            b = await self._bereich(s, bereich_id)
            await self._seite_da(b, pfad)
            stand, _ = await self._kommentare_lesen(b, pfad)
            return Kommentare(bereich=b.id, pfad=pfad, faeden=km.faeden(stand))

    async def kommentar_anlegen(
        self, s: Schluessel, bereich_id: str, pfad: str, zitat: str, text: str, vorkommen: int = 1
    ) -> KommentarGeschrieben:
        with self._vorgang(s, "kommentar_anlegen", bereich_id, pfad, erfolg=201):
            self._recht(s, "kommentieren")
            b = await self._bereich(s, bereich_id)
            anker = km.anker_bilden(pfad, await self._seite_da(b, pfad), zitat, vorkommen)
            sauber = km.sauberer_text(text, pfad)
            kennung = await self._kommentare_aendern(s, b, pfad, lambda st: km.anlegen(st, anker, s.name, sauber))
            return KommentarGeschrieben(bereich=b.id, pfad=pfad, id=kennung)

    async def kommentar_antworten(self, s: Schluessel, bereich_id: str, pfad: str, zu: str, text: str) -> KommentarGeschrieben:
        with self._vorgang(s, "kommentar_antworten", bereich_id, pfad, erfolg=201):
            self._recht(s, "kommentieren")
            b = await self._bereich(s, bereich_id)
            await self._seite_da(b, pfad)
            sauber = km.sauberer_text(text, pfad)
            kennung = await self._kommentare_aendern(s, b, pfad, lambda st: km.antworten(st, zu, s.name, sauber, pfad))
            return KommentarGeschrieben(bereich=b.id, pfad=pfad, id=kennung)

    async def kommentar_bearbeiten(self, s: Schluessel, bereich_id: str, pfad: str, kennung: str, text: str) -> KommentarGeschrieben:
        with self._vorgang(s, "kommentar_bearbeiten", bereich_id, pfad):
            self._recht(s, "kommentieren")
            b = await self._bereich(s, bereich_id)
            await self._seite_da(b, pfad)
            sauber = km.sauberer_text(text, pfad)

            def aendern(st: km.Stand) -> str:
                km.bearbeiten(st, kennung, s.name, sauber, pfad)
                return kennung

            await self._kommentare_aendern(s, b, pfad, aendern)
            return KommentarGeschrieben(bereich=b.id, pfad=pfad, id=kennung)

    async def kommentar_erledigen(self, s: Schluessel, bereich_id: str, pfad: str, kennung: str, erledigt: bool) -> KommentarGeschrieben:
        with self._vorgang(s, "kommentar_erledigen", bereich_id, pfad):
            self._recht(s, "kommentieren")
            b = await self._bereich(s, bereich_id)
            await self._seite_da(b, pfad)

            def aendern(st: km.Stand) -> str:
                km.erledigen(st, kennung, s.name, erledigt, pfad)
                return kennung

            await self._kommentare_aendern(s, b, pfad, aendern)
            return KommentarGeschrieben(bereich=b.id, pfad=pfad, id=kennung)
