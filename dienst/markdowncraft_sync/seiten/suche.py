"""Volltextsuche über die Seiten eines Bereichs, wie in der App (src/kern/suche.ts mit MiniSearch 7.2): Wörter aus
Buchstaben und Ziffern, Umlaute gefaltet (ä = ae, ß = ss), Felder Titel, Überschriften, Text und Schlagwörter mit den
Gewichten der App, Suche mit Präfix und unscharf (20 %), Bewertung nach BM25+, erst alle Wörter (UND), ohne Treffer
jedes (ODER). Der Ausschnitt steht um die erste Fundstelle, der Anker ist die Überschrift davor.

Nachgebildet sind die Formeln von MiniSearch (Gewichte für Präfix 0,375 und unscharf 0,45, BM25 mit k 1,2, b 0,7 und
d 0,5, Feldlänge als Zahl verschiedener Wörter, Güte als Zahl der getroffenen Suchwörter), damit Treffer und
Reihenfolge dieselben sind; `tests/suche_gleich.json` prüft beide Seiten gegen dieselben Fälle."""

from __future__ import annotations

import math
import re
import unicodedata
from dataclasses import dataclass, field

from .text import SeitenAnalyse, datei_analysieren, seiten_titel

FELDER = ("titel", "ueberschriften", "text", "schlagwoerter")
GEWICHT_FELD = {"titel": 3.0, "ueberschriften": 2.0, "text": 1.0, "schlagwoerter": 2.0}
GEWICHT_PRAEFIX = 0.375
GEWICHT_UNSCHARF = 0.45
UNSCHARF = 0.2
UNSCHARF_HOECHSTENS = 6
BM25_K, BM25_B, BM25_D = 1.2, 0.7, 0.5
AUSSCHNITT_VOR, AUSSCHNITT_NACH = 60, 120

_WORT = re.compile(r"[^\W_]+")
_UMLAUTE = {"ä": "ae", "ö": "oe", "ü": "ue", "ß": "ss"}


def falten(text: str) -> str:
    """Klein, Umlaute ausgeschrieben, übrige Akzente entfernt."""
    klein = re.sub("[äöüß]", lambda m: _UMLAUTE[m.group(0)], text.lower())
    return "".join(z for z in unicodedata.normalize("NFD", klein) if not unicodedata.category(z).startswith("M"))


def woerter(text: str) -> list[str]:
    return _WORT.findall(text)


@dataclass
class Treffer:
    pfad: str
    titel: str
    punkte: float
    """Gewicht des Treffers (höher passt besser); ordnet Treffer aus mehreren Bereichen."""
    ausschnitt: str | None = None
    anker: str | None = None


@dataclass
class _Ergebnis:
    punkte: float
    begriffe: list[str]
    """Getroffene Suchwörter (für die Güte)."""
    funde: dict[str, list[str]]
    """Getroffene Wörter der Seite je Feld."""


@dataclass
class _Dokument:
    analyse: SeitenAnalyse
    titel: str
    laengen: dict[str, int] = field(default_factory=dict)


def _gerundet(wert: float) -> int:
    """Wie Math.round: x,5 rundet auf."""
    return math.floor(wert + 0.5)


def _abstand(a: str, b: str, grenze: int) -> int | None:
    """Levenshtein-Abstand, wenn er höchstens `grenze` ist, sonst None."""
    if abs(len(a) - len(b)) > grenze:
        return None
    vorher = list(range(len(b) + 1))
    for i, za in enumerate(a, 1):
        jetzt = [i] + [0] * len(b)
        kleinster = i
        for j, zb in enumerate(b, 1):
            jetzt[j] = min(vorher[j] + 1, jetzt[j - 1] + 1, vorher[j - 1] + (za != zb))
            kleinster = min(kleinster, jetzt[j])
        if kleinster > grenze:
            return None
        vorher = jetzt
    return vorher[-1] if vorher[-1] <= grenze else None


class SuchIndex:
    """Index der Seiten eines Bereichs; `setzen` ersetzt eine Seite, `entfernen` nimmt sie heraus."""

    def __init__(self) -> None:
        self._dokumente: dict[str, _Dokument] = {}
        self._index: dict[str, dict[str, dict[str, int]]] = {}
        """Wort -> Feld -> Seite -> Häufigkeit; Seiten in der Reihenfolge ihres Eintrags."""

    def __contains__(self, pfad: str) -> bool:
        return pfad in self._dokumente

    def seiten(self) -> list[str]:
        return list(self._dokumente)

    def analyse(self, pfad: str) -> SeitenAnalyse | None:
        dok = self._dokumente.get(pfad)
        return dok.analyse if dok else None

    def titel(self, pfad: str) -> str:
        dok = self._dokumente.get(pfad)
        return dok.titel if dok else seiten_titel(pfad)

    def setzen(self, pfad: str, roh: str) -> SeitenAnalyse:
        self.entfernen(pfad)
        analyse = datei_analysieren(pfad, roh)
        titel = seiten_titel(pfad, analyse)
        werte = {
            "titel": titel,
            "ueberschriften": "\n".join(u.text for u in analyse.ueberschriften),
            "text": analyse.klartext,
            "schlagwoerter": " ".join(analyse.schlagwoerter),
        }
        dok = _Dokument(analyse=analyse, titel=titel)
        for feld, wert in werte.items():
            roh_woerter = woerter(wert)
            dok.laengen[feld] = len(set(roh_woerter))
            for wort in roh_woerter:
                begriff = falten(wort)
                if begriff:
                    haeufigkeit = self._index.setdefault(begriff, {}).setdefault(feld, {})
                    haeufigkeit[pfad] = haeufigkeit.get(pfad, 0) + 1
        self._dokumente[pfad] = dok
        return analyse

    def entfernen(self, pfad: str) -> None:
        if self._dokumente.pop(pfad, None) is None:
            return
        for begriff in list(self._index):
            felder = self._index[begriff]
            for feld in list(felder):
                felder[feld].pop(pfad, None)
                if not felder[feld]:
                    del felder[feld]
            if not felder:
                del self._index[begriff]

    # ---- Suchen ----

    def suchen(self, anfrage: str, grenze: int = 20) -> list[Treffer]:
        if not anfrage.strip():
            return []
        ergebnis = self._abfrage(anfrage, und=True) or self._abfrage(anfrage, und=False)
        return [self._mit_ausschnitt(pfad, e) for pfad, e in ergebnis[:grenze]]

    def _mittel(self, feld: str) -> float:
        if not self._dokumente:
            return 0.0
        return sum(d.laengen.get(feld, 0) for d in self._dokumente.values()) / len(self._dokumente)

    def _abfrage(self, anfrage: str, und: bool) -> list[tuple[str, _Ergebnis]]:
        begriffe = [b for b in (falten(w) for w in woerter(anfrage)) if b]
        if not begriffe:
            return []
        mittel = {feld: self._mittel(feld) for feld in FELDER}
        teile = [self._begriff_suchen(b, mittel) for b in begriffe]
        gesamt = teile[0]
        for teil in teile[1:]:
            gesamt = self._und(gesamt, teil) if und else self._oder(gesamt, teil)
        liste = [(pfad, _Ergebnis(e.punkte * (len(e.begriffe) or 1), e.begriffe, e.funde)) for pfad, e in gesamt.items()]
        return sorted(liste, key=lambda paar: -paar[1].punkte)

    def _begriff_suchen(self, begriff: str, mittel: dict[str, float]) -> dict[str, _Ergebnis]:
        ergebnisse: dict[str, _Ergebnis] = {}
        self._werten(begriff, begriff, 1.0, mittel, ergebnisse)
        grenze = min(UNSCHARF_HOECHSTENS, _gerundet(len(begriff) * UNSCHARF))
        unscharf: dict[str, int] = {}
        if grenze:
            for wort in self._index:
                abstand = _abstand(begriff, wort, grenze)
                if abstand:
                    unscharf[wort] = abstand
        for wort in self._index:
            abstand = len(wort) - len(begriff)
            if abstand and wort.startswith(begriff):
                unscharf.pop(wort, None)
                gewicht = GEWICHT_PRAEFIX * len(wort) / (len(wort) + 0.3 * abstand)
                self._werten(begriff, wort, gewicht, mittel, ergebnisse)
        for wort, abstand in unscharf.items():
            gewicht = GEWICHT_UNSCHARF * len(wort) / (len(wort) + abstand)
            self._werten(begriff, wort, gewicht, mittel, ergebnisse)
        return ergebnisse

    def _werten(self, quelle: str, wort: str, gewicht: float, mittel: dict[str, float], ergebnisse: dict[str, _Ergebnis]) -> None:
        felder = self._index.get(wort)
        if not felder:
            return
        anzahl = len(self._dokumente)
        for feld in FELDER:
            haeufigkeiten = felder.get(feld)
            if not haeufigkeiten:
                continue
            treffend = len(haeufigkeiten)
            for pfad, haeufigkeit in haeufigkeiten.items():
                laenge = self._dokumente[pfad].laengen.get(feld, 0)
                idf = math.log(1 + (anzahl - treffend + 0.5) / (treffend + 0.5))
                normal = 1 - BM25_B + BM25_B * laenge / mittel[feld] if mittel[feld] else math.inf
                roh = idf * (BM25_D + haeufigkeit * (BM25_K + 1) / (haeufigkeit + BM25_K * normal))
                punkte = gewicht * GEWICHT_FELD[feld] * roh
                vorhanden = ergebnisse.get(pfad)
                if vorhanden is None:
                    ergebnisse[pfad] = _Ergebnis(punkte, [quelle], {wort: [feld]})
                    continue
                vorhanden.punkte += punkte
                if quelle not in vorhanden.begriffe:
                    vorhanden.begriffe.append(quelle)
                vorhanden.funde.setdefault(wort, []).append(feld)

    @staticmethod
    def _und(a: dict[str, _Ergebnis], b: dict[str, _Ergebnis]) -> dict[str, _Ergebnis]:
        gemeinsam: dict[str, _Ergebnis] = {}
        for pfad, eb in b.items():
            ea = a.get(pfad)
            if ea is None:
                continue
            begriffe = ea.begriffe + [x for x in eb.begriffe if x not in ea.begriffe]
            gemeinsam[pfad] = _Ergebnis(ea.punkte + eb.punkte, begriffe, {**ea.funde, **eb.funde})
        return gemeinsam

    @staticmethod
    def _oder(a: dict[str, _Ergebnis], b: dict[str, _Ergebnis]) -> dict[str, _Ergebnis]:
        for pfad, eb in b.items():
            ea = a.get(pfad)
            if ea is None:
                a[pfad] = eb
                continue
            ea.punkte += eb.punkte
            ea.funde.update(eb.funde)
            ea.begriffe += [x for x in eb.begriffe if x not in ea.begriffe]
        return a

    # ---- Ausschnitt ----

    def _mit_ausschnitt(self, pfad: str, ergebnis: _Ergebnis) -> Treffer:
        """Ausschnitt um die erste Fundstelle wie in der App: Abstände in UTF-16-Einheiten (ein Emoji zählt doppelt),
        Leerraum wie `\\s` in JavaScript."""
        dok = self._dokumente[pfad]
        treffer = Treffer(pfad=pfad, titel=dok.titel, punkte=ergebnis.punkte)
        text = dok.analyse.klartext
        gefunden = set(ergebnis.funde)
        fund = next((m.start() for m in _WORT.finditer(text) if falten(m.group(0)) in gefunden), None)
        einheiten = _utf16(text)
        mitte = len(_utf16(text[:fund])) if fund else 0
        start = max(0, mitte - AUSSCHNITT_VOR)
        ende = min(len(einheiten), mitte + AUSSCHNITT_NACH)
        if start > 0:
            start = _wort_anfang(einheiten, start)
        if ende < len(einheiten):
            ende = _wort_ende(einheiten, ende)
        ausschnitt = _JS_LEERRAUM_FOLGE.sub(" ", _aus_utf16(einheiten[start:ende])).strip(" ")
        if ausschnitt:
            treffer.ausschnitt = ausschnitt
        if fund is not None:
            davor = [u for u in dok.analyse.ueberschriften if u.pos <= fund]
            if davor:
                treffer.anker = davor[-1].anker
        return treffer


_JS_LEERRAUM = "\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff"
"""Was `\\s` in JavaScript trifft (Python kennt dazu U+001C bis U+001F und U+0085 als Leerraum, aber nicht U+FEFF)."""
_JS_LEERRAUM_FOLGE = re.compile(f"[{_JS_LEERRAUM}]+")
_JS_LEER = re.compile(f"[{_JS_LEERRAUM}]")
_JS_LETZTES_WORT = re.compile(f"[{_JS_LEERRAUM}][^{_JS_LEERRAUM}]*\\Z")
"""`\\Z` statt `$`: In Python träfe `$` auch vor einem letzten Zeilenumbruch, in JavaScript nur am Ende."""


def _utf16(text: str) -> str:
    """Der Text in UTF-16-Einheiten, wie JavaScript ihn zählt: Zeichen jenseits von U+FFFF als Ersatzpaar."""
    if all(z <= "\uffff" for z in text):
        return text
    return "".join(
        z if z <= "\uffff" else chr(0xD800 + ((ord(z) - 0x10000) >> 10)) + chr(0xDC00 + ((ord(z) - 0x10000) & 0x3FF))
        for z in text
    )


def _aus_utf16(einheiten: str) -> str:
    """Zurück zu Zeichen; ein am Rand halbiertes Ersatzpaar wird U+FFFD (UTF-8 kann keine Hälfte tragen)."""
    return einheiten.encode("utf-16-le", "surrogatepass").decode("utf-16-le", "replace")


def _wort_anfang(text: str, pos: int) -> int:
    naechste = _JS_LEER.search(text, pos)
    return pos if naechste is None or naechste.start() - pos > 20 else naechste.start() + 1


def _wort_ende(text: str, pos: int) -> int:
    letzte = _JS_LETZTES_WORT.search(text[:pos])
    return pos if letzte is None or pos - letzte.start() > 20 else letzte.start()
