"""Was andere Programme mit MarkdownCraft tun dürfen, für HTTP und MCP gleich.

Jeder Vorgang prüft zuerst das Recht des Schlüssels und die Grenze seiner Bereiche, dann den Pfad, und trägt sich ins
Protokoll ein (ohne Inhalte). Rechte: `lesen` (Seitenbaum, Seite, Begriffe, Kommentare), `suchen` (Volltext), `schreiben`
(Seite schreiben und anlegen, Seite in den Papierkorb), `kommentieren` (Kommentare anlegen, beantworten, eigene
bearbeiten, Fäden erledigen;, `kommentare.py`), `anhaenge` (Anhänge ablegen und in den Papierkorb legen,
`anhaenge.py`; lesen darf jeder Schlüssel mit `lesen`). Als Autor eines Kommentars steht der Name des Schlüssels. Die Liste der Bereiche sieht jeder Schlüssel, aber nur die Bereiche, für die er gilt.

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
from ..seiten.adresse import seiten_adresse
from ..seiten.baum import Knoten
from ..seiten.begriffe import Begriff, begriff_links, begriffe_fuer, begriffe_lesen
from ..seiten.bloecke import bloecke as seiten_bloecke
from ..seiten.katalog import Kataloge
from ..seiten.pfade import BEGRIFFE_DATEI, TEXT_SEITEN_ENDUNGEN, datei_name, ist_text_seite, ist_verborgen
from ..seiten.text import datei_analysieren, seiten_titel
from ..zugang.protokoll import Zugriff, Zugriffsprotokoll
from ..zugang.schluessel import Recht, Schluessel
from . import kommentare as km
from .anhaenge import anhang_art, anhangpfad
from .kommentare import KommentarGeschrieben, Kommentare
from .umbau import UmbauErgebnis, Umbauer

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


class Abschnitt(BaseModel):
    titel: str
    ebene: int
    anker: str
    """Wie die App ihn vergibt (Doppelte mit `-1`, `-2`)."""
    adresse: str
    """Adresse des Abschnitts in der App, für Links in Kommentaren und auf Karten."""


class BegriffLinkAntwort(BaseModel):
    ziel: str
    """So, wie es im Link steht."""
    begriff: str
    mappe: str = ""
    """Mappe des Begriffs; leer heißt ganzer Bereich."""


class Seite(BaseModel):
    bereich: str
    pfad: str
    titel: str
    fassung: str
    """Mitgeben beim Schreiben; hat sich die Seite inzwischen geändert, wird nichts geschrieben (409)."""
    text: str
    adresse: str
    """Adresse der Seite in der App; ohne eingestellte Adresse der App nur der Pfad ab `/`."""
    abschnitte: list[Abschnitt] = Field(default_factory=list)
    bloecke: list[km.BlockStelle] = Field(default_factory=list)
    """Blöcke ohne eigenen Fließtext (Diagramm, Formel, Bild und so weiter), an die ein Kommentar gehen kann."""
    begriff_links: list[BegriffLinkAntwort] = Field(default_factory=list)
    """Wiki-Links, deren Ziel ein Begriff ist, mit dem Begriff, der auf dieser Seite gilt, und seiner Mappe."""


class Anhang(BaseModel):
    bereich: str
    pfad: str
    art: str
    fassung: str
    daten: bytes


class Entfernt(BaseModel):
    bereich: str
    pfad: str
    """Liegt jetzt im Papierkorb des Speichers; die App holt ihn von dort zurück."""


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
    mappe: str = ""
    """Ordner, in dem der Begriff gilt; leer heißt ganzer Bereich."""


# ---- Vorgänge ----


_RECHT_TEXT: dict[Recht, str] = {
    "lesen": "Lesen", "suchen": "Suchen", "schreiben": "Schreiben", "kommentieren": "Kommentieren", "anhaenge": "Anhänge"
}


def _knoten(k: Knoten) -> SeitenKnoten:
    return SeitenKnoten(
        titel=k.titel, art=k.art, datei=k.datei, ordner=k.ordner, symbol=k.symbol, kinder=[_knoten(c) for c in k.kinder]
    )


def _nicht_verborgen(pfad: str) -> None:
    if ist_verborgen(pfad):
        raise MarkdownCraftFehler(
            "keine_berechtigung", f"'{pfad}' liegt in einem Punktordner wie .klartext, dort liegen keine Seiten. Es hat sich nichts geändert.", pfad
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
        self._anhang_regel = e.anhang_ordner
        self._umbauer = Umbauer(e.anhang_ordner)
        self._basis = e.oberflaeche_adresse
        self.treffer_hoechstens = e.zugang_treffer_hoechstens
        self.anhang_hoechstens = e.zugang_anhang_hoechstens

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
            analyse = datei_analysieren(pfad, text)
            abschnitte = [
                Abschnitt(titel=u.text, ebene=u.ebene, anker=u.anker, adresse=seiten_adresse(b.id, pfad, u.anker, self._basis))
                for u in analyse.ueberschriften
            ]
            links = begriff_links(text, pfad, await self._begriffe_von(b)) if pfad.lower().endswith((".md", ".markdown")) else []
            return Seite(
                bereich=b.id, pfad=pfad, titel=seiten_titel(pfad, analyse), fassung=gelesen.fassung, text=text,
                adresse=seiten_adresse(b.id, pfad, None, self._basis), abschnitte=abschnitte,
                bloecke=[km.BlockStelle(art=x.art, nr=x.nr, auszug=x.auszug) for x in seiten_bloecke(text)],
                begriff_links=[BegriffLinkAntwort(ziel=x.ziel, begriff=x.begriff, mappe=x.mappe) for x in links],
            )

    async def begriffe(self, s: Schluessel, bereich_id: str, pfad: str | None = None) -> list[BegriffAntwort]:
        """Alle Begriffe des Bereichs; mit `pfad` nur die, die auf dieser Seite gelten, in der Reihenfolge der Suche
        (innerste Mappe zuerst, zuletzt der ganze Bereich)."""
        with self._vorgang(s, "begriffe", bereich_id, pfad):
            self._recht(s, "lesen")
            b = await self._bereich(s, bereich_id)
            if pfad is not None:
                seitenpfad(pfad)
            liste = await self._begriffe_von(b)
            if pfad is not None:
                liste = begriffe_fuer(liste, pfad)
            return [BegriffAntwort(**vars(x)) for x in liste]

    async def _begriffe_von(self, b: Bereich) -> list[Begriff]:
        try:
            gelesen = await b.lesen(BEGRIFFE_DATEI)
        except MarkdownCraftFehler as fehler:
            if fehler.art == "nicht_gefunden":
                return []
            raise
        return begriffe_lesen(gelesen.daten.decode("utf-8", errors="replace"))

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

    # ---- Umbenennen und Verschieben ----

    async def seite_umbenennen(self, s: Schluessel, bereich_id: str, pfad: str, titel: str, vorschau: bool) -> UmbauErgebnis:
        """Wie Umbenennen in der App: Datei, Unterseiten und Anhänge ziehen um, Links mit Pfad werden angepasst, der
        Titel im Vorspann gesetzt, Wiki-Links auf den alten Titel führt eine Weiterleitung weiter. `vorschau`: nur die
        Folgen, nichts ändert sich."""
        with self._vorgang(s, "seite_umbenennen", bereich_id, pfad):
            self._recht(s, "schreiben")
            b = await self._bereich(s, bereich_id)
            pruefe_pfad(pfad)
            _nicht_verborgen(pfad)
            return await self._umbauer.umbenennen(b, self._kataloge.von(b), pfad, titel, vorschau, geraet_sauber(s.name))

    async def seite_verschieben(self, s: Schluessel, bereich_id: str, pfad: str, unter: str | None, vorschau: bool) -> UmbauErgebnis:
        """Wie Verschieben in der App: unter die Seite `unter` (leer: oberste Ebene). `vorschau`: nur die Folgen."""
        with self._vorgang(s, "seite_verschieben", bereich_id, pfad):
            self._recht(s, "schreiben")
            b = await self._bereich(s, bereich_id)
            for p in (pfad, unter):
                if p:
                    pruefe_pfad(p)
                    _nicht_verborgen(p)
            return await self._umbauer.verschieben(b, self._kataloge.von(b), pfad, unter, vorschau, geraet_sauber(s.name))

    # ---- Anhänge und Papierkorb ----

    async def anhang_lesen(self, s: Schluessel, bereich_id: str, pfad: str) -> Anhang:
        with self._vorgang(s, "anhang_lesen", bereich_id, pfad):
            self._recht(s, "lesen")
            b = await self._bereich(s, bereich_id)
            anhangpfad(pfad, self._anhang_regel)
            gelesen = await b.lesen(pfad)
            art = anhang_art(datei_name(pfad)) or "application/octet-stream"
            return Anhang(bereich=b.id, pfad=pfad, art=art, fassung=gelesen.fassung, daten=gelesen.daten)

    async def anhang_ablegen(self, s: Schluessel, bereich_id: str, pfad: str, daten: bytes, fassung: str | None) -> Geschrieben:
        """Ohne `fassung` nur anlegen (gibt es die Datei schon, 409 mit ihrer Fassung), sonst nur auf diese Fassung."""
        with self._vorgang(s, "anhang_ablegen", bereich_id, pfad, erfolg=200 if fassung else 201):
            self._recht(s, "anhaenge")
            b = await self._bereich(s, bereich_id)
            anhangpfad(pfad, self._anhang_regel)
            self.anhang_groesse_pruefen(len(daten), pfad)
            ergebnis = await b.schreibe_bedingt(pfad, daten, (fassung or "").strip() or None, geraet_sauber(s.name))
            return Geschrieben(bereich=b.id, pfad=pfad, fassung=ergebnis.fassung)

    async def anhang_vorab(self, s: Schluessel, bereich_id: str, pfad: str) -> None:
        """Recht, Bereich und Pfad, bevor der Weg den Rumpf liest: Ein Schlüssel ohne Recht schickt keine 25 MB umsonst."""
        self._recht(s, "anhaenge")
        await self._bereich(s, bereich_id)
        anhangpfad(pfad, self._anhang_regel)

    def anhang_groesse_pruefen(self, groesse: int, pfad: str | None = None) -> None:
        if groesse > self.anhang_hoechstens:
            mb = self.anhang_hoechstens / (1024 * 1024)
            raise MarkdownCraftFehler(
                "zu_gross",
                f"Der Anhang ist größer als {mb:g} MB. Es hat sich nichts geändert.",
                pfad,
                angaben={"grenze": self.anhang_hoechstens, "groesse": groesse},
            )

    async def in_papierkorb(self, s: Schluessel, bereich_id: str, pfad: str, fassung: str) -> Entfernt:
        """Eine Seite (Recht `schreiben`) oder einen Anhang (Recht `anhaenge`) in den Papierkorb, nur in der gelesenen
        Fassung. Eine Seite mit Unterseiten bleibt liegen: Die Unterseiten verlören sonst ihre Seite."""
        with self._vorgang(s, "papierkorb", bereich_id, pfad):
            ist_seite = ist_text_seite(datei_name(pfad))
            self._recht(s, "schreiben" if ist_seite else "anhaenge")
            b = await self._bereich(s, bereich_id)
            seitenpfad(pfad) if ist_seite else anhangpfad(pfad, self._anhang_regel)
            if not fassung.strip():
                raise MarkdownCraftFehler("ungueltiger_name", "Gib die Version aus dem Lesen mit. Es hat sich nichts geändert.", pfad)
            if ist_seite:
                unter = f"{pfad.rsplit('.', 1)[0]}/"
                if any(e.pfad.startswith(unter) for e in await b.baum()):
                    raise MarkdownCraftFehler(
                        "konflikt",
                        f"'{pfad}' hat Unterseiten. Leg zuerst sie in den Papierkorb oder verschieb sie mit seite_verschieben. "
                        "Es hat sich nichts geändert.",
                        pfad,
                    )
            await b.in_papierkorb(pfad, geraet_sauber(s.name), erwartet={pfad: fassung.strip()})
            return Entfernt(bereich=b.id, pfad=pfad)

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
        self,
        s: Schluessel,
        bereich_id: str,
        pfad: str,
        zitat: str | None,
        text: str,
        vorkommen: int = 1,
        block: km.BlockWahl | None = None,
        seite: bool = False,
    ) -> KommentarGeschrieben:
        """Neuer Faden an einer Textstelle (`zitat`), an einem Block (`block`) oder an der ganzen Seite (`seite`)."""
        with self._vorgang(s, "kommentar_anlegen", bereich_id, pfad, erfolg=201):
            self._recht(s, "kommentieren")
            if sum((zitat is not None, block is not None, seite)) != 1:
                raise MarkdownCraftFehler(
                    "ungueltiger_name", "Gib genau eins an: `zitat`, `block` oder `seite`. Es hat sich nichts geändert.", pfad
                )
            b = await self._bereich(s, bereich_id)
            roh = await self._seite_da(b, pfad)
            if block is not None:
                anker = km.block_anker_bilden(pfad, roh, block.art, block.nr)
            elif seite:
                anker = dict(km.SEITEN_ANKER)
            else:
                anker = km.anker_bilden(pfad, roh, zitat or "", vorkommen)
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
