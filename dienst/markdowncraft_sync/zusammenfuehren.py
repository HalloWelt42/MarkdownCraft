"""Drei-Wege-Zusammenführung Zeile für Zeile mit difflib, ohne Konfliktmarken.

Beide Seiten (aktueller Stand und neuer Text) werden gegen die Basis verglichen. Jede Seite ergibt Stücke
"ersetze die Basiszeilen [von, bis) durch diese Zeilen" (bei Einfügungen ist von == bis). Stücke beider Seiten,
die sich berühren, bilden eine Stelle:

- Nur eine Seite hat dort etwas geändert: ihre Änderung gilt.
- Beide Seiten kommen an derselben Stelle zum gleichen Ergebnis: es gilt einmal.
- Beide Seiten fügen nur ein (keine Basiszeile geändert): beide Einfügungen bleiben, zuerst der aktuelle Stand.
  Ein überlappender Bereich von Basiszeilen ist das nicht, und ohne Versionen ginge sonst Text verloren.
- Sonst überlappen die Änderungen: der neue Text gewinnt für die ganze Stelle.

Stücke überlappen, wenn ein Stück innerhalb der Basiszeilen eines anderen beginnt. Ersetzt eine Seite gleich viele
Zeilen, zählt jede Zeile für sich. Ein Stück, das genau am Ende
eines anderen beginnt, ist unabhängig: Änderungen an benachbarten Zeilen bleiben beide erhalten.

Die letzte Zeile ohne Zeilenumbruch wird vorübergehend mit einem Umbruch versehen, damit Anfügen am Ende nicht
als Änderung der letzten Zeile gilt. Ob das Ergebnis mit Umbruch endet, entscheidet dieselbe Drei-Wege-Regel.
"""

from __future__ import annotations

from dataclasses import dataclass
from difflib import SequenceMatcher
from typing import Literal

Seite = Literal["aktuell", "neu"]


@dataclass(frozen=True)
class Zusammenfuehrung:
    text: str
    ueberlappungen: int
    """Zahl der Stellen, an denen der neue Text den aktuellen Stand überschrieben hat."""


@dataclass(frozen=True)
class _Stueck:
    von: int
    bis: int
    zeilen: tuple[str, ...]
    seite: Seite

    @property
    def einfuegung(self) -> bool:
        return self.von == self.bis


def zeilen(text: str) -> list[str]:
    """Zeilen mit ihrem Umbruch ("\\n"); der Text muss mit einem Umbruch enden oder leer sein."""
    if not text:
        return []
    return [z + "\n" for z in text[:-1].split("\n")]


def _stuecke(basis: list[str], andere: list[str], seite: Seite) -> list[_Stueck]:
    """Änderungen einer Seite gegen die Basis. Gleich viele ersetzte Zeilen gelten Zeile für Zeile einzeln,
    damit eine Änderung der Nachbarzeile auf der anderen Seite nicht als Überlappung zählt."""
    stuecke: list[_Stueck] = []
    for art, b1, b2, a1, a2 in SequenceMatcher(None, basis, andere, autojunk=False).get_opcodes():
        if art == "equal":
            continue
        if art == "replace" and b2 - b1 == a2 - a1:
            stuecke += [_Stueck(b1 + i, b1 + i + 1, (andere[a1 + i],), seite) for i in range(b2 - b1)]
        else:
            stuecke.append(_Stueck(b1, b2, tuple(andere[a1:a2]), seite))
    return stuecke


def _ueberlappt(stueck: _Stueck, von: int, bis: int) -> bool:
    if stueck.von < bis:
        return True
    return von == bis == stueck.von and stueck.einfuegung


def _seite_anwenden(basis: list[str], stuecke: list[_Stueck], von: int, bis: int) -> list[str]:
    ergebnis: list[str] = []
    stelle = von
    for stueck in stuecke:
        ergebnis += basis[stelle : stueck.von]
        ergebnis += stueck.zeilen
        stelle = stueck.bis
    ergebnis += basis[stelle:bis]
    return ergebnis


def _stelle_aufloesen(basis: list[str], gruppe: list[_Stueck], von: int, bis: int) -> tuple[list[str], bool]:
    """(Zeilen der Stelle, ob der neue Text den aktuellen Stand überschrieben hat)."""
    aktuell = [s for s in gruppe if s.seite == "aktuell"]
    neu = [s for s in gruppe if s.seite == "neu"]
    if not aktuell:
        return _seite_anwenden(basis, neu, von, bis), False
    if not neu:
        return _seite_anwenden(basis, aktuell, von, bis), False
    zeilen_aktuell = _seite_anwenden(basis, aktuell, von, bis)
    zeilen_neu = _seite_anwenden(basis, neu, von, bis)
    if zeilen_aktuell == zeilen_neu:
        return zeilen_neu, False
    if von == bis:
        return zeilen_aktuell + zeilen_neu, False
    return zeilen_neu, True


def _zeilen_zusammenfuehren(basis: list[str], aktuell: list[str], neu: list[str]) -> tuple[list[str], int]:
    alle = sorted(
        _stuecke(basis, aktuell, "aktuell") + _stuecke(basis, neu, "neu"),
        key=lambda s: (s.von, s.bis, s.seite != "aktuell"),
    )
    ergebnis: list[str] = []
    ueberlappungen = 0
    stelle = 0
    i = 0
    while i < len(alle):
        gruppe = [alle[i]]
        von, bis = alle[i].von, alle[i].bis
        i += 1
        while i < len(alle) and _ueberlappt(alle[i], von, bis):
            gruppe.append(alle[i])
            bis = max(bis, alle[i].bis)
            i += 1
        ergebnis += basis[stelle:von]
        zeilen_stelle, ueberschrieben = _stelle_aufloesen(basis, gruppe, von, bis)
        ergebnis += zeilen_stelle
        ueberlappungen += ueberschrieben
        stelle = bis
    ergebnis += basis[stelle:]
    return ergebnis, ueberlappungen


def drei_wege(basis: str, aktuell: str, neu: str) -> Zusammenfuehrung:
    """Führt `neu` mit `aktuell` über die gemeinsame `basis` zusammen; bei Überlappung gewinnt `neu`."""
    if aktuell == neu or basis == aktuell:
        return Zusammenfuehrung(neu, 0)
    if basis == neu:
        return Zusammenfuehrung(aktuell, 0)

    def umbruch(text: str) -> bool:
        return text.endswith("\n") or text == ""

    def mit_umbruch(text: str) -> str:
        return text if umbruch(text) else text + "\n"

    zeilen_ergebnis, ueberlappungen = _zeilen_zusammenfuehren(
        zeilen(mit_umbruch(basis)), zeilen(mit_umbruch(aktuell)), zeilen(mit_umbruch(neu))
    )
    text = "".join(zeilen_ergebnis)
    endet_mit_umbruch = umbruch(neu) if umbruch(neu) != umbruch(basis) else umbruch(aktuell)
    if not endet_mit_umbruch and text.endswith("\n"):
        text = text[:-1]
    return Zusammenfuehrung(text, ueberlappungen)
