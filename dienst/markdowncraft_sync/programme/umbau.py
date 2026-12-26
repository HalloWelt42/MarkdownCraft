"""Umbenennen und Verschieben einer Seite über den Programmweg, wie `planUmsetzen` der App
(src/kern/arbeitsbereich.svelte.ts).

Ablauf: Plan auf dem aktuellen Stand (`seiten/umbau.py`), dann die Dateien verschieben (Kommentare ziehen im Bereich mit,
`Bereich.verschieben`), danach in allen Markdown-Seiten die Links mit Pfad nachziehen und beim Umbenennen den Titel im
Vorspann setzen, einen geleerten Unterseiten-Ordner in den Papierkorb legen, `.klartext/reihenfolge.json` und
`.klartext/begriffe.md` nachführen und die Schritte in `.klartext/umzuege.json` merken. Jede Seite wird frisch gelesen
und nur auf die gelesene Fassung geschrieben. Mit `vorschau` bleibt alles, wie es ist, und die Antwort nennt die Folgen.
"""

from __future__ import annotations

import asyncio
from collections.abc import Callable
from dataclasses import dataclass

from pydantic import BaseModel, Field

from ..bereiche import Bereich
from ..fehler import MarkdownCraftFehler
from ..seiten.baum import Knoten, reihenfolge_lesen, reihenfolge_text, reihenfolge_umziehen
from ..seiten.begriffe import (
    Begriff,
    BegriffeDatei,
    begriff_finden,
    begriff_schluessel,
    begriffe_nach_umzug,
    mappen_kette,
    neue_mappe,
    seiten_ziel_pfad,
    wiki_ziele,
    ziel_zerlegen,
)
from ..seiten.katalog import Seitenkatalog
from ..seiten.links import Schritt, links_anpassen, umzug_funktion
from ..seiten.pfade import BEGRIFFE_DATEI, REIHENFOLGE_DATEI, ist_markdown, ist_verborgen
from ..seiten.text import seiten_meta
from ..seiten.titel import titel_gesperrt, titel_setzen
from ..seiten.umbau import Lage, Plan, Umbau, alle_knoten, ist_ordner_seite
from ..seiten.umzuege import UMZUEGE_DATEI, umzuege_anhaengen, umzuege_lesen, umzuege_text
from ..speicher import Eintrag

GLEICHZEITIG_LESEN = 8


class UmbauDatei(BaseModel):
    alt: str
    neu: str


class UmbauLinks(BaseModel):
    pfad: str
    """Seite nach dem Umzug."""
    anzahl: int
    """Links mit Pfad, die angepasst werden."""


class BegriffStelle(BaseModel):
    begriff: str
    mappe: str
    """Mappe des Begriffs nach dem Umzug; leer heißt ganzer Bereich."""


class BegriffWechsel(BaseModel):
    pfad: str
    """Seite nach dem Umzug."""
    ziel: str
    """Ziel des Wiki-Links, wie es dort steht."""
    anzahl: int
    vorher: BegriffStelle | None
    """Begriff, über den der Link bisher ging; None: über keinen."""
    nachher: BegriffStelle | None
    """Begriff, über den der Link danach geht; None: über keinen (dann über einen Seitentitel oder ins Leere)."""


class UmbauErgebnis(BaseModel):
    bereich: str
    pfad: str
    """Seite vorher (Datei, bei einer Seite ohne Text ihr Ordner)."""
    ziel: str
    """Seite danach."""
    vorschau: bool
    dateien: list[UmbauDatei] = Field(default_factory=list)
    """Was umzieht: Datei, Ordner der Unterseiten, Anhänge."""
    links: list[UmbauLinks] = Field(default_factory=list)
    titel_im_vorspann: bool = False
    """Der neue Titel wird auch im Vorspann gesetzt."""
    titel_links: int = 0
    """Wiki-Links auf den bisherigen Titel; eine Weiterleitung in den Begriffen führt sie weiter."""
    begriff_wechsel: list[BegriffWechsel] = Field(default_factory=list)
    """Wiki-Links auf den umziehenden Seiten, die danach über einen anderen Begriff gehen (andere Mappe)."""
    geschrieben: list[str] = Field(default_factory=list)
    """Seiten, die beim Umbau umgeschrieben wurden (Links, Titel)."""


@dataclass
class _Stand:
    eintraege: list[Eintrag]
    baum: list[Knoten]
    texte: dict[str, str]
    begriffe_text: str | None


class Umbauer:
    """Plant und führt Umbauten in einem Bereich aus; je Bereich läuft immer nur einer."""

    def __init__(self, anhang_regel: str) -> None:
        self._regel = anhang_regel
        self._sperren: dict[str, asyncio.Lock] = {}

    async def umbenennen(self, b: Bereich, katalog: Seitenkatalog, pfad: str, titel: str, vorschau: bool, geraet: str | None) -> UmbauErgebnis:
        if not titel.strip():
            raise MarkdownCraftFehler("ungueltiger_name", "Gib einen neuen Titel an. Es hat sich nichts geändert.", pfad)
        return await self._umbauen(b, katalog, pfad, vorschau, geraet, lambda u: u.umbenennen(pfad, titel), titel=titel.strip())

    async def verschieben(self, b: Bereich, katalog: Seitenkatalog, pfad: str, unter: str | None, vorschau: bool, geraet: str | None) -> UmbauErgebnis:
        return await self._umbauen(b, katalog, pfad, vorschau, geraet, lambda u: u.verschieben(pfad, unter or None))

    # ---- Ablauf ----

    async def _umbauen(
        self,
        b: Bereich,
        katalog: Seitenkatalog,
        pfad: str,
        vorschau: bool,
        geraet: str | None,
        planen: Callable[[Umbau], Plan],
        titel: str | None = None,
    ) -> UmbauErgebnis:
        async with self._sperren.setdefault(b.id, asyncio.Lock()):
            stand = await self._stand(b, katalog)
            lage = Lage(
                baum=stand.baum,
                eintraege=stand.eintraege,
                anhang_regel=self._regel,
                texte=stand.texte,
                titel_im_vorspann=lambda p: p in stand.texte and seiten_meta(stand.texte[p]).titel is not None,
            )
            umbau = Umbau(lage)
            plan = planen(umbau)
            k = umbau.knoten(pfad)
            if titel is not None and k.datei in stand.texte and titel_gesperrt(stand.texte[k.datei], titel):
                raise MarkdownCraftFehler(
                    "konflikt",
                    f"Der Titel von '{pfad}' steht im Vorspann in einer Form, die MarkdownCraft beim Umbenennen nicht sicher "
                    "ändert. Schreib die Zeile mit seite_schreiben als 'title: Neuer Titel' und benenne dann um. "
                    "Es hat sich nichts geändert.",
                    pfad,
                )
            umzug = umzug_funktion(plan.schritte)
            begriffe = BegriffeDatei(stand.begriffe_text).liste()
            ergebnis = UmbauErgebnis(
                bereich=b.id,
                pfad=pfad,
                ziel=plan.ziel,
                vorschau=vorschau,
                dateien=[UmbauDatei(alt=s.alt, neu=s.neu) for s in plan.schritte],
                links=self._links(stand.texte, umzug),
                titel_im_vorspann=plan.titel is not None,
                titel_links=_titel_links(stand.texte, begriffe, k.titel) if titel is not None else 0,
                begriff_wechsel=self._wechsel(stand, begriffe, umzug),
            )
            if vorschau or (not plan.schritte and plan.titel is None):
                return ergebnis
            # Wie die App: eine Weiterleitung nur, wenn Wiki-Links auf den alten Titel zeigen und die Seite danach
            # wirklich anders heißt (geprüft in `_begriffe` am Baum nach dem Umzug).
            weiterleitung = (k.titel, plan.ziel) if titel is not None and ergebnis.titel_links > 0 else None
            await self._ausfuehren(b, katalog, stand, plan, geraet, ergebnis, weiterleitung)
            return ergebnis

    async def _ausfuehren(
        self,
        b: Bereich,
        katalog: Seitenkatalog,
        stand: _Stand,
        plan: Plan,
        geraet: str | None,
        ergebnis: UmbauErgebnis,
        weiterleitung: tuple[str, str] | None,
    ) -> None:
        for ordner in plan.anlegen:
            await b.ordner_anlegen(ordner, geraet)
        erledigt: list[Schritt] = []
        fehler: MarkdownCraftFehler | None = None
        for s in plan.schritte:
            try:
                await b.verschieben(s.alt, s.neu, geraet)
            except MarkdownCraftFehler as f:
                fehler = f
                break
            erledigt.append(s)
        umzug = umzug_funktion(erledigt)
        titel = None if fehler else plan.titel
        ergebnis.geschrieben = await self._links_nachziehen(b, stand.texte, umzug, titel, geraet)
        if not fehler and plan.herkunft:
            await self._leeren_ordner_entfernen(b, stand.baum, plan.herkunft, geraet)
        await self._reihenfolge(b, umzug, geraet)
        if erledigt or titel:
            await self._begriffe(b, katalog, umzug, None if fehler else weiterleitung, geraet)
        await self._umzuege_merken(b, erledigt, geraet)
        if fehler:
            raise MarkdownCraftFehler(
                fehler.art,
                f"Nur ein Teil ist umgezogen: {fehler.meldung} Was schon umgezogen ist, bleibt dort, die Links darauf sind angepasst.",
                fehler.pfad,
                angaben={"umgezogen": [{"alt": s.alt, "neu": s.neu} for s in erledigt]},
            )

    # ---- Stand und Folgen ----

    async def _stand(self, b: Bereich, katalog: Seitenkatalog) -> _Stand:
        eintraege, baum = await katalog.stand()
        seiten = [e.pfad for e in eintraege if e.art == "datei" and ist_markdown(e.pfad) and not ist_verborgen(e.pfad)]
        grenze = asyncio.Semaphore(GLEICHZEITIG_LESEN)
        texte: dict[str, str] = {}

        async def lesen(pfad: str) -> None:
            async with grenze:
                text = await _text_oder_none(b, pfad)
            if text is not None:
                texte[pfad] = text

        await asyncio.gather(*(lesen(p) for p in seiten))
        return _Stand(eintraege=eintraege, baum=baum, texte={p: texte[p] for p in seiten if p in texte}, begriffe_text=await _text_oder_none(b, BEGRIFFE_DATEI))

    @staticmethod
    def _links(texte: dict[str, str], umzug: Callable[[str], str | None]) -> list[UmbauLinks]:
        aus: list[UmbauLinks] = []
        for alt, text in texte.items():
            neu = umzug(alt) or alt
            anzahl = links_anpassen(text, alt, neu, umzug).anzahl
            if anzahl:
                aus.append(UmbauLinks(pfad=neu, anzahl=anzahl))
        return aus

    @staticmethod
    def _wechsel(stand: _Stand, begriffe: list[Begriff], umzug: Callable[[str], str | None]) -> list[BegriffWechsel]:
        """Wie `umzugsWechsel` der App, auf Begriffe beschränkt: Links, deren Begriff mit dem Umzug ein anderer wird."""
        if not begriffe:
            return []
        nachher_text = begriffe_nach_umzug(stand.begriffe_text, umzug, None, lambda _ziel: None)
        nachher = BegriffeDatei(nachher_text).liste() if nachher_text is not None else begriffe
        wechsel: dict[tuple[str, str], BegriffWechsel] = {}
        for alt, text in stand.texte.items():
            neu = umzug(alt)
            if neu is None:
                continue
            for ziel in wiki_ziele(text):
                seite, _anker = ziel_zerlegen(ziel)
                if not seite:
                    continue
                v = begriff_finden(begriffe, seite, mappen_kette(alt))
                n = begriff_finden(nachher, seite, mappen_kette(neu))
                vorher = BegriffStelle(begriff=v.name, mappe=neue_mappe(v.mappe, umzug) or v.mappe) if v else None
                danach = BegriffStelle(begriff=n.name, mappe=n.mappe) if n else None
                if _gleiche_stelle(vorher, danach):
                    continue
                schluessel = (neu, ziel)
                if schluessel in wechsel:
                    wechsel[schluessel].anzahl += 1
                else:
                    wechsel[schluessel] = BegriffWechsel(pfad=neu, ziel=ziel, anzahl=1, vorher=vorher, nachher=danach)
        return list(wechsel.values())

    # ---- Nachziehen ----

    async def _links_nachziehen(
        self, b: Bereich, texte: dict[str, str], umzug: Callable[[str], str | None], titel: tuple[str, str] | None, geraet: str | None
    ) -> list[str]:
        geschrieben: list[str] = []
        for alt, text in texte.items():
            neu = umzug(alt) or alt
            titel_hier = titel is not None and titel[0] == neu
            if not titel_hier and links_anpassen(text, alt, neu, umzug).anzahl == 0:
                continue

            def umschreiben(t: str, alt: str = alt, neu: str = neu, titel_hier: bool = titel_hier) -> str:
                angepasst = links_anpassen(t, alt, neu, umzug).text
                if titel_hier and titel is not None:
                    mit_titel = titel_setzen(angepasst, titel[1])
                    return angepasst if mit_titel is None else mit_titel
                return angepasst

            if await _frisch_umschreiben(b, neu, umschreiben, geraet):
                geschrieben.append(neu)
        return geschrieben

    @staticmethod
    async def _leeren_ordner_entfernen(b: Bereich, baum: list[Knoten], ordner: str, geraet: str | None) -> None:
        """Der Unterseiten-Ordner einer Seite mit eigener Datei, aus dem die letzte Unterseite wegzog (wie die App)."""
        k = next((x for x in alle_knoten(baum) if x.ordner == ordner), None)
        if k is None or not k.datei or ist_ordner_seite(k):
            return
        if any(e.pfad.startswith(f"{ordner}/") for e in await b.baum()):
            return
        try:
            await b.in_papierkorb(ordner, geraet, erwartet={})
        except MarkdownCraftFehler:
            return  # inzwischen nicht mehr leer oder schon weg: Der Ordner bleibt, wie er ist.

    @staticmethod
    async def _reihenfolge(b: Bereich, umzug: Callable[[str], str | None], geraet: str | None) -> None:
        def umschreiben(text: str) -> str:
            neu = reihenfolge_text(reihenfolge_umziehen(reihenfolge_lesen(text), umzug))
            return text if reihenfolge_lesen(text) == reihenfolge_lesen(neu) else neu

        await _frisch_umschreiben(b, REIHENFOLGE_DATEI, umschreiben, geraet)

    @staticmethod
    async def _begriffe(
        b: Bereich, katalog: Seitenkatalog, umzug: Callable[[str], str | None], weiterleitung: tuple[str, str] | None, geraet: str | None
    ) -> None:
        _eintraege, baum = await katalog.stand()
        titel_je_ziel: dict[str, str] = {}
        for k in alle_knoten(baum):
            datei = k.datei or (f"{k.ordner}.md" if k.ordner else None)
            if datei:
                titel_je_ziel.setdefault(seiten_ziel_pfad(datei), k.titel)
        if weiterleitung is not None:
            neuer_titel = next((x.titel for x in alle_knoten(baum) if weiterleitung[1] in (x.datei, x.ordner)), "")
            if begriff_schluessel(neuer_titel) == begriff_schluessel(weiterleitung[0]):
                weiterleitung = None
        for _ in range(2):
            gelesen = await _gelesen_oder_none(b, BEGRIFFE_DATEI)
            text = gelesen[0] if gelesen else None
            neu = begriffe_nach_umzug(text, umzug, weiterleitung, titel_je_ziel.get)
            if neu is None:
                return
            try:
                await b.schreibe_text_bedingt(BEGRIFFE_DATEI, neu, gelesen[1] if gelesen else None, geraet)
                return
            except MarkdownCraftFehler as f:
                if f.art not in ("konflikt", "existiert_schon"):
                    raise

    @staticmethod
    async def _umzuege_merken(b: Bereich, erledigt: list[Schritt], geraet: str | None) -> None:
        if not erledigt:
            return
        for _ in range(2):
            gelesen = await _gelesen_oder_none(b, UMZUEGE_DATEI)
            neu = umzuege_text(umzuege_anhaengen(umzuege_lesen(gelesen[0] if gelesen else None), erledigt))
            try:
                await b.schreibe_text_bedingt(UMZUEGE_DATEI, neu, gelesen[1] if gelesen else None, geraet)
                return
            except MarkdownCraftFehler as f:
                if f.art not in ("konflikt", "existiert_schon"):
                    raise


# ---- Hilfen ----


def _gleiche_stelle(a: BegriffStelle | None, b: BegriffStelle | None) -> bool:
    if a is None or b is None:
        return a is b
    return begriff_schluessel(a.begriff) == begriff_schluessel(b.begriff) and begriff_schluessel(a.mappe) == begriff_schluessel(b.mappe)


def _titel_links(texte: dict[str, str], begriffe: list[Begriff], titel: str) -> int:
    """Wiki-Links auf den Titel einer Seite wie `verweiseAufTitel` der App: Gilt auf einer Seite ein Begriff mit diesem
    Namen, geht ihr Link über ihn und zählt nicht."""
    schluessel = begriff_schluessel(titel)
    if not schluessel:
        return 0
    anzahl = 0
    for pfad, text in texte.items():
        if begriff_finden(begriffe, titel, mappen_kette(pfad)) is not None:
            continue
        for ziel in wiki_ziele(text):
            seite, _anker = ziel_zerlegen(ziel)
            rest = seite[seite.rfind("/") + 1 :]
            if begriff_schluessel(seite) == schluessel or begriff_schluessel(rest) == schluessel:
                anzahl += 1
    return anzahl


async def _gelesen_oder_none(b: Bereich, pfad: str) -> tuple[str, str] | None:
    try:
        g = await b.lesen(pfad)
    except MarkdownCraftFehler as f:
        if f.art == "nicht_gefunden":
            return None
        raise
    return g.daten.decode("utf-8", errors="replace"), g.fassung


async def _text_oder_none(b: Bereich, pfad: str) -> str | None:
    g = await _gelesen_oder_none(b, pfad)
    return g[0] if g else None


async def _frisch_umschreiben(b: Bereich, pfad: str, umschreiben: Callable[[str], str], geraet: str | None) -> bool:
    """Liest die Datei frisch, schreibt sie nur auf diese Fassung um und versucht es einmal neu, wenn sie sich
    dazwischen geändert hat (wie `frischUmschreiben` der App). Gibt es die Datei nicht, bleibt alles, wie es ist."""
    for _ in range(2):
        gelesen = await _gelesen_oder_none(b, pfad)
        if gelesen is None:
            return False
        neu = umschreiben(gelesen[0])
        if neu == gelesen[0]:
            return False
        try:
            await b.schreibe_text_bedingt(pfad, neu, gelesen[1], geraet)
            return True
        except MarkdownCraftFehler as f:
            if f.art != "konflikt":
                return False
    return False

