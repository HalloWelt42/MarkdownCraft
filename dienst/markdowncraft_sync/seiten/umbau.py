"""Plan zum Umbenennen und Verschieben einer Seite über den Programmweg, Zwilling von `planUmbenennen`,
`planVerschieben`, `seitenSchritte` und `anhangSchritte` in src/kern/arbeitsbereich.svelte.ts.

Eine Seite nimmt mit: ihre Datei, den Ordner ihrer Unterseiten, den Anhangordner, wenn er am Seitennamen hängt
(`{seite}.assets`), und beim Verschieben die Anhänge im gemeinsamen Anhangordner, die nur sie nutzt. Der Plan ist
rein: Er rechnet auf Baum, Einträgen und Texten und ändert nichts. Die gemeinsame Probe steht in
tests/gleich_umbau.json.
"""

from __future__ import annotations

import re
import unicodedata
from collections.abc import Callable
from dataclasses import dataclass, field

from ..fehler import MarkdownCraftFehler
from ..speicher import Eintrag
from .baum import Knoten
from .links import Schritt, aufloesen, finde_links, praefix_tauschen, umzug_funktion, ziel_aufloesen
from .pfade import datei_name, eltern_pfad, endung, ist_handschrift, ist_ordner_seiten_name, ohne_endung

OHNE_TITEL = "Ohne Titel"
"""Ersatzname der App für einen Titel ohne brauchbare Zeichen (`KERN_TEXTE.ohneTitel`)."""

_VERBOTEN = re.compile(r'[/\\:*?"<>|#^\[\]\x00-\x1f\x7f]')
_RESERVIERT = re.compile(r"(con|prn|aux|nul|com\d|lpt\d)\Z", re.I)
NAME_HOECHSTLAENGE = 120


@dataclass
class Plan:
    schritte: list[Schritt]
    anlegen: list[str]
    ziel: str
    """Kennung der Seite nach dem Umzug (Datei oder Ordner)."""
    ziel_ordner: str
    ziel_name: str
    herkunft: str | None = None
    """Ordner, aus dem die Seite beim Verschieben kommt (für das Aufräumen eines leeren Unterseiten-Ordners)."""
    titel: tuple[str, str] | None = None
    """Datei nach dem Umzug und neuer Titel, wenn der Titel im Vorspann steht."""


@dataclass
class Lage:
    """Was der Plan über den Bereich wissen muss."""

    baum: list[Knoten]
    eintraege: list[Eintrag]
    anhang_regel: str
    texte: dict[str, str] = field(default_factory=dict)
    """Markdown-Seiten mit ihrem Text (für die Anhänge, die nur eine Seite nutzt)."""
    titel_im_vorspann: Callable[[str], bool] = lambda _pfad: False


def _fehler(art: str, pfad: str, text: str) -> MarkdownCraftFehler:
    return MarkdownCraftFehler(art, f"{text} Es hat sich nichts geändert.", pfad)


# ---- Namen ----


def _ganze_zeichen_bis(text: str, laenge: int) -> str:
    """Anfang mit höchstens `laenge` UTF-16-Einheiten, ohne ein Zeichen zu teilen (wie die App)."""
    aus, n = "", 0
    for z in text:
        breite = 2 if ord(z) > 0xFFFF else 1
        if n + breite > laenge:
            break
        aus, n = aus + z, n + breite
    return aus


def dateiname_aus_titel(titel: str, ersatz: str = OHNE_TITEL) -> str:
    """Dateiname aus einem Titel wie `dateinameAusTitel` der App."""
    name = re.sub(r"\s+", " ", _VERBOTEN.sub("-", unicodedata.normalize("NFC", titel))).strip()
    name = re.sub(r"^[.\s]+|[.\s]+$", "", name)
    if len(name.encode("utf-16-le")) // 2 > NAME_HOECHSTLAENGE:
        name = _ganze_zeichen_bis(name, NAME_HOECHSTLAENGE).strip()
    if not name or _RESERVIERT.match(name):
        return ersatz
    return name


def echte_endung(pfad: str) -> str:
    """Endung, wie sie in der Datei steht (`.md`, `.MD`)."""
    e = endung(pfad)
    return datei_name(pfad)[-len(e) :] if e else ""


def _verbinden(*teile: str) -> str:
    return "/".join(t for t in teile if t)


def eindeutiger_name(stamm: str, endung_mit_punkt: str, belegt: set[str], trenner: str = " ", start: int = 2) -> str:
    vergeben = {n.lower() for n in belegt}
    if (stamm + endung_mit_punkt).lower() not in vergeben:
        return stamm + endung_mit_punkt
    n = start
    while f"{stamm}{trenner}{n}{endung_mit_punkt}".lower() in vergeben:
        n += 1
    return f"{stamm}{trenner}{n}{endung_mit_punkt}"


# ---- Knoten ----


def alle_knoten(baum: list[Knoten]) -> list[Knoten]:
    aus: list[Knoten] = []
    for k in baum:
        aus.append(k)
        aus.extend(alle_knoten(k.kinder))
    return aus


def ist_ordner_seite(k: Knoten) -> bool:
    return bool(k.datei and k.ordner and eltern_pfad(k.datei) == k.ordner and ist_ordner_seiten_name(datei_name(k.datei)))


def knoten_ort(k: Knoten) -> str:
    """Ordner, in dem der Knoten steht (`knotenOrt` der App)."""
    if k.ordner and (not k.datei or eltern_pfad(k.datei) == k.ordner):
        return eltern_pfad(k.ordner)
    return eltern_pfad(k.datei or k.kennung)


def knoten_name(k: Knoten) -> str:
    if k.datei and not (k.ordner and ist_ordner_seiten_name(datei_name(k.datei)) and eltern_pfad(k.datei) == k.ordner):
        return datei_name(k.datei)
    return datei_name(k.ordner or k.kennung)


def _stamm_von(k: Knoten) -> str:
    if k.datei and not ist_ordner_seite(k):
        return ohne_endung(k.datei)
    return datei_name(k.ordner or k.kennung)


def _name_nach_umzug(k: Knoten, umzug: Callable[[str], str | None]) -> str:
    if k.datei and not ist_ordner_seite(k):
        return datei_name(umzug(k.datei) or k.datei)
    ordner = k.ordner or k.kennung
    return datei_name(umzug(ordner) or ordner)


def anhang_je_seite(regel: str) -> bool:
    return "{seite}" in regel


def anhang_ordner_von(regel: str, seiten_pfad: str) -> str:
    return _verbinden(eltern_pfad(seiten_pfad), regel.replace("{seite}", ohne_endung(seiten_pfad)))


class Umbau:
    """Plant Umbenennen und Verschieben auf einem Stand des Bereichs."""

    def __init__(self, lage: Lage) -> None:
        self.lage = lage
        self._knoten = {k.kennung: k for k in alle_knoten(lage.baum)}
        self._ordner = {e.pfad for e in lage.eintraege if e.art == "ordner"}
        self._dateien = {e.pfad for e in lage.eintraege if e.art == "datei"}

    def knoten(self, kennung: str) -> Knoten:
        k = self._knoten.get(kennung)
        if k is None:
            raise _fehler("nicht_gefunden", kennung, f"Die Seite '{kennung}' gibt es nicht.")
        return k

    # ---- Pläne ----

    def umbenennen(self, kennung: str, titel: str) -> Plan:
        k = self.knoten(kennung)
        ort = knoten_ort(k)
        eigene = set(self._eigene_pfade(k))
        belegt = self._namen_in(ort, eigene)
        stamm = dateiname_aus_titel(titel)
        schritte = self._seiten_schritte(k, ort, stamm)
        for s in schritte:
            if eltern_pfad(s.neu) == ort and datei_name(s.neu).lower() in belegt:
                raise _fehler("existiert_schon", s.neu, f"In diesem Ordner gibt es schon '{datei_name(s.neu)}'.")
        if stamm.lower() in belegt:
            raise _fehler("existiert_schon", _verbinden(ort, stamm), f"In diesem Ordner gibt es schon '{stamm}'.")
        bewegt = [s for s in schritte if s.alt != s.neu]
        umzug = umzug_funktion(bewegt)
        plan = Plan(schritte=bewegt, anlegen=[], ziel=umzug(k.kennung) or k.kennung, ziel_ordner=ort, ziel_name=_name_nach_umzug(k, umzug))
        if k.datei and self.lage.titel_im_vorspann(k.datei):
            plan.titel = (umzug(k.datei) or k.datei, titel.strip())
        return plan

    def verschieben(self, kennung: str, eltern: str | None) -> Plan:
        k = self.knoten(kennung)
        ziel_ordner, anlegen = self.unterseiten_ordner(eltern)
        if eltern == k.kennung or (k.ordner and (ziel_ordner == k.ordner or ziel_ordner.startswith(f"{k.ordner}/"))):
            raise _fehler("ungueltiger_name", ziel_ordner, "Eine Seite kann nicht unter sich selbst liegen.")
        ort = knoten_ort(k)
        if ziel_ordner == ort:
            return Plan(schritte=[], anlegen=[], ziel=k.kennung, ziel_ordner=ziel_ordner, ziel_name=knoten_name(k))
        alt_stamm = _stamm_von(k)
        ext = echte_endung(k.datei) if k.datei and not ist_ordner_seite(k) else ""
        stamm = self._freier_stamm(ziel_ordner, alt_stamm, ext or ".md")
        schritte = self._seiten_schritte(k, ziel_ordner, stamm)
        if k.datei and not ist_ordner_seite(k) and not anhang_je_seite(self.lage.anhang_regel):
            schritte.extend(self._anhang_schritte(k.datei, _verbinden(ziel_ordner, stamm + ext)))
        umzug = umzug_funktion(schritte)
        return Plan(
            schritte=schritte,
            anlegen=[ziel_ordner] if anlegen else [],
            ziel=umzug(k.kennung) or k.kennung,
            ziel_ordner=ziel_ordner,
            ziel_name=_name_nach_umzug(k, umzug),
            herkunft=ort,
        )

    def unterseiten_ordner(self, eltern: str | None) -> tuple[str, bool]:
        """Ordner für Unterseiten von `eltern` ("" oder None: oben im Bereich) und ob er erst angelegt wird."""
        if not eltern:
            return "", False
        k = self.knoten(eltern)
        if k.ordner:
            return k.ordner, False
        if k.art != "seite" or not k.datei or ist_handschrift(k.datei):
            raise _fehler("ungueltiger_name", eltern, f"Unter '{eltern}' können keine Seiten liegen.")
        ordner = _verbinden(eltern_pfad(k.datei), ohne_endung(k.datei))
        if any(x is not k and (x.ordner or "").lower() == ordner.lower() for x in self._knoten.values()):
            raise _fehler("existiert_schon", ordner, f"Den Ordner '{ordner}' nutzt schon eine andere Seite.")
        return ordner, True

    # ---- Schritte ----

    def _seiten_schritte(self, k: Knoten, ziel_ordner: str, stamm: str) -> list[Schritt]:
        if ist_ordner_seite(k) or not k.datei:
            return [Schritt(k.ordner, _verbinden(ziel_ordner, stamm))] if k.ordner else []
        neue_datei = _verbinden(ziel_ordner, stamm + echte_endung(k.datei))
        schritte = [Schritt(k.datei, neue_datei)]
        if k.ordner:
            schritte.append(Schritt(k.ordner, _verbinden(ziel_ordner, stamm), seite_mit_datei=True))
        regel = self.lage.anhang_regel
        if anhang_je_seite(regel):
            alt = anhang_ordner_von(regel, k.datei)
            if alt in self._ordner:
                schritte.append(Schritt(alt, anhang_ordner_von(regel, neue_datei)))
        return schritte

    def _anhang_schritte(self, seite: str, neue_seite: str) -> list[Schritt]:
        """Anhänge im gemeinsamen Anhangordner, die nur diese Seite nutzt, wandern mit."""
        regel = self.lage.anhang_regel
        ordner = anhang_ordner_von(regel, seite)
        ziel_ordner = anhang_ordner_von(regel, neue_seite)
        eigene: list[str] = []
        for ziel in self._ziele(seite):
            if ziel.startswith(f"{ordner}/") and ziel in self._dateien and ziel not in eigene:
                eigene.append(ziel)
        for andere in self.lage.texte:
            if andere == seite or not eigene:
                continue
            fremd = set(self._ziele(andere, mit_wiki=True))
            eigene = [e for e in eigene if e not in fremd]
        belegt = self._namen_in(ziel_ordner, set())
        schritte: list[Schritt] = []
        for alt in eigene:
            name = eindeutiger_name(ohne_endung(alt), echte_endung(alt), belegt, "-", 1)
            belegt.add(name.lower())
            innen = praefix_tauschen(alt, ordner, "") or ""
            schritte.append(Schritt(alt, _verbinden(ziel_ordner, re.sub(r"[^/]+\Z", name, innen) if innen else name)))
        return schritte

    def _ziele(self, seite: str, mit_wiki: bool = False) -> list[str]:
        """Pfade, auf die die Links mit Pfad einer Seite zeigen. `mit_wiki`: auch Wiki-Links, als Pfad vom Bereich und von
        der Seite aus gelesen; das zählt eher zu viel, damit ein Anhang, den eine andere Seite nutzt, sicher bleibt."""
        text = self.lage.texte.get(seite, "")
        ziele: list[str] = []
        for f in finde_links(text):
            if f.art == "wiki":
                if mit_wiki:
                    pfad = f.ziel.split("#", 1)[0].strip()
                    ziele.extend(p for p in (pfad, aufloesen(seite, pfad)) if p)
                continue
            aufgeloest = ziel_aufloesen(seite, f.ziel)
            if aufgeloest is not None:
                ziele.append(aufgeloest[0])
        return ziele

    # ---- Namen im Ordner ----

    def _eigene_pfade(self, k: Knoten) -> list[str]:
        pfade = [k.kennung]
        if k.datei:
            pfade.append(k.datei)
        if k.ordner:
            pfade.append(k.ordner)
        if k.datei and anhang_je_seite(self.lage.anhang_regel):
            pfade.append(anhang_ordner_von(self.lage.anhang_regel, k.datei))
        return pfade

    def _namen_in(self, ordner: str, ausser: set[str]) -> set[str]:
        return {datei_name(e.pfad).lower() for e in self.lage.eintraege if eltern_pfad(e.pfad) == ordner and e.pfad not in ausser}

    def _freier_stamm(self, ordner: str, stamm: str, ext: str) -> str:
        belegt = self._namen_in(ordner, set())

        def frei(s: str) -> bool:
            return (s + ext).lower() not in belegt and s.lower() not in belegt

        if frei(stamm):
            return stamm
        n = 2
        while not frei(f"{stamm} {n}"):
            n += 1
        return f"{stamm} {n}"

