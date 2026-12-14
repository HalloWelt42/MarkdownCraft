"""Kommentare einer Seite zusammenführen (FORMAT.md "Kommentare").

Die Begleitdatei `.klartext/kommentare/<seite>.json` steht in Zeilenform: der Kopf `{"fassung": 1` ohne schließende
Klammer, je Kommentar eine Zeile `,"k-<uuid>": {...}`, zuletzt `}`. Zeile für Zeile (`zusammenfuehren.drei_wege`) ginge
verloren, was zwei Geräte an derselben oder an benachbarten Zeilen ändern: Löscht eines den letzten Kommentar und legt
einen neuen an, während das andere den gelöschten bearbeitet, sähe der Zeilenvergleich eine ersetzte Zeile, und einer
der beiden verschwände. Schreibt ein Gerät nach dem Speichern der Seite neue Stellen, während ein anderes den Faden
erledigt, überschriebe eine Änderung die andere.

Deshalb führt der Dienst diese Dateien über die Kennungen zusammen, mit den Regeln des Geräts
(`src/kern/kommentare/aenderungen.ts`):

- Neue Kommentare beider Seiten bleiben.
- Je Kommentar und Angabe gilt die Seite, die sie geändert hat; ändern beide verschiedene Angaben (etwa Text und
  Stelle), bleiben beide. Ändern beide dieselbe Angabe verschieden, gilt der neue Text; das ist eine Überlappung, und
  der verdrängte Stand kommt in den Papierkorb wie bei Seiten.
- Löscht eine Seite einen Kommentar, den die andere bearbeitet oder erledigt, bleibt er mit dieser Änderung.
- Die Stelle (`anker`) schreibt das Gerät nach dem Speichern der Seite von selbst. Sie hält ein Löschen nicht auf, und
  zwei verschiedene neue Stellen sind keine Überlappung (es gilt die des neuen Texts).
- Unveränderte Zeilen und der unveränderte Kopf bleiben wörtlich. Reihenfolge wie im aktuellen Stand, was nur der neue
  Text hat, steht dort, wo es im neuen Text steht.

Steht einer der drei Texte nicht in dieser Form (etwa von Hand eingerückt) oder lässt er sich nicht lesen, liefert
`kommentare_drei_wege` None, und es gilt die Zusammenführung Zeile für Zeile.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from typing import Any

from .zusammenfuehren import Zusammenfuehrung

ORDNER = ".klartext/kommentare/"
ENDUNG = ".json"

STELLE = "anker"
"""Angabe, die das Gerät von selbst schreibt: kein Inhalt eines Kommentars."""

_ZEILE = re.compile(r'^,[ \t]*("(?:[^"\\]|\\.)*")[ \t]*:[ \t]*(\{.*\})[ \t]*$')
_ERSATZZEICHEN = re.compile("[\ud800-\udfff]")
_FEHLT = object()


def ist_kommentardatei(pfad: str) -> bool:
    return pfad.startswith(ORDNER) and pfad.endswith(ENDUNG)


@dataclass(frozen=True)
class _Eintrag:
    """Eine Zeile der Datei (Kopf oder Kommentar) mit ihrem gelesenen Wert."""

    zeile: str
    wert: dict[str, Any]


@dataclass(frozen=True)
class _Datei:
    kopf: _Eintrag | None
    eintraege: dict[str, _Eintrag]


def _lesen(text: str) -> _Datei | None:
    """Datei in Zeilenform; None in jeder anderen Form. Ein leerer Text ist eine Datei ohne Kommentare."""
    if text == "":
        return _Datei(kopf=None, eintraege={})
    zeilen = text.removeprefix("﻿").split("\n")
    if zeilen[-1] == "":
        zeilen.pop()
    zeilen = [z.removesuffix("\r") for z in zeilen]
    if len(zeilen) < 2 or zeilen[-1].strip() != "}":
        return None
    kopf = _kopf_lesen(zeilen[0])
    if kopf is None:
        return None
    eintraege: dict[str, _Eintrag] = {}
    for zeile in zeilen[1:-1]:
        treffer = _ZEILE.match(zeile)
        if not treffer:
            return None
        try:
            kennung, wert = json.loads(treffer[1]), json.loads(treffer[2])
        except ValueError:
            return None
        if not isinstance(kennung, str) or not isinstance(wert, dict) or kennung in eintraege or kennung in kopf.wert:
            return None
        eintraege[kennung] = _Eintrag(zeile, wert)
    return _Datei(kopf=kopf, eintraege=eintraege)


@dataclass(frozen=True)
class KommentarZeilen:
    """Eine Kommentardatei in Zeilenform: Kopf und Kommentare mit Kennung, Wert und wörtlicher Zeile."""

    kopf: dict[str, Any]
    kopfzeile: str
    kommentare: list[tuple[str, dict[str, Any], str]]


LEERER_KOPF = '{"fassung": 1'
"""Kopfzeile einer neuen Datei (`LEERER_TEXT` in format.ts)."""


def zeilen_lesen(text: str) -> KommentarZeilen | None:
    """Kommentare einer Datei in Zeilenform (für den Programmweg); None in jeder anderen Form."""
    d = _lesen(text)
    if d is None:
        return None
    if d.kopf is None:
        return KommentarZeilen(kopf={"fassung": 1}, kopfzeile=LEERER_KOPF, kommentare=[])
    return KommentarZeilen(
        kopf=d.kopf.wert, kopfzeile=d.kopf.zeile, kommentare=[(k, e.wert, e.zeile) for k, e in d.eintraege.items()]
    )


def kommentar_zeile(kennung: str, wert: dict[str, Any]) -> str:
    """Eine Zeile wie das Gerät sie schreibt: Komma, Kennung, Wert in einer Zeile."""
    return f",{_einzeilig(kennung)}: {_einzeilig(wert)}"


def zeilen_text(kopfzeile: str, zeilen: list[str]) -> str:
    return "\n".join([kopfzeile, *zeilen, "}"]) + "\n"


def _kopf_lesen(zeile: str) -> _Eintrag | None:
    if not zeile.startswith("{") or zeile.rstrip().endswith("}"):
        return None
    try:
        wert = json.loads(zeile + "}")
    except ValueError:
        return None
    return _Eintrag(zeile, wert) if isinstance(wert, dict) else None


def _einzeilig(wert: object) -> str:
    """JSON in einer Zeile wie das Gerät (`einzeilig` in format.ts); einzelne Ersatzzeichen bleiben geschützt."""
    text = json.dumps(wert, ensure_ascii=False, separators=(", ", ": "))
    return _ERSATZZEICHEN.sub(lambda m: f"\\u{ord(m.group()):04x}", text)


def _reihenfolge(aktuell: list[str], neu: list[str]) -> list[str]:
    """Namen des aktuellen Stands, dazu die nur im neuen Text vor dem nächsten Namen, den beide kennen."""
    namen = list(aktuell)
    for i, name in enumerate(neu):
        if name in namen:
            continue
        naechster = next((n for n in neu[i + 1 :] if n in namen), None)
        namen.insert(namen.index(naechster) if naechster is not None else len(namen), name)
    return namen


def _angaben(basis: dict[str, Any], aktuell: dict[str, Any], neu: dict[str, Any]) -> tuple[dict[str, Any], int]:
    """Drei-Wege je Angabe; (Ergebnis, ob der neue Text eine Angabe des aktuellen Stands überschrieben hat)."""
    ergebnis: dict[str, Any] = {}
    ueberlappt = 0
    for name in _reihenfolge(list(aktuell), list(neu)):
        b, a, n = basis.get(name, _FEHLT), aktuell.get(name, _FEHLT), neu.get(name, _FEHLT)
        if a == n or a == b:
            wert = n
        elif n == b:
            wert = a
        else:
            wert = n
            ueberlappt = ueberlappt or int(name != STELLE)
        if wert is not _FEHLT:
            ergebnis[name] = wert
    return ergebnis, ueberlappt


def _ohne_stelle(wert: dict[str, Any]) -> dict[str, Any]:
    return {k: v for k, v in wert.items() if k != STELLE}


def _eintrag(
    praefix: str, basis: _Eintrag | None, aktuell: _Eintrag | None, neu: _Eintrag | None
) -> tuple[_Eintrag | None, int]:
    """Ein Kommentar (oder der Kopf) aus den drei Ständen; None, wenn er gelöscht bleibt."""
    if aktuell is None or neu is None:
        geblieben = aktuell or neu
        if geblieben is None or basis is None:
            return geblieben, 0
        # Eine Seite hat gelöscht: Was die andere am Inhalt geändert hat, bleibt, eine neue Stelle allein nicht.
        return (None, 0) if _ohne_stelle(geblieben.wert) == _ohne_stelle(basis.wert) else (geblieben, 0)
    if aktuell.wert == neu.wert:
        return aktuell, 0
    wert, ueberlappt = _angaben(basis.wert if basis else {}, aktuell.wert, neu.wert)
    for e in (aktuell, neu):
        if wert == e.wert:
            return e, ueberlappt
    return _Eintrag(praefix + _einzeilig(wert), wert), ueberlappt


def _kopfzeile(wert: dict[str, Any]) -> str:
    return "{" + ", ".join(f"{_einzeilig(k)}: {_einzeilig(v)}" for k, v in wert.items())


def kommentare_drei_wege(basis: str, aktuell: str, neu: str) -> Zusammenfuehrung | None:
    """Führt `neu` mit `aktuell` über `basis` zusammen, je Kommentar über seine Kennung; None, wenn ein Text nicht in
    Zeilenform steht."""
    if aktuell == neu or basis == aktuell:
        return Zusammenfuehrung(neu, 0)
    if basis == neu:
        return Zusammenfuehrung(aktuell, 0)
    b, a, n = _lesen(basis), _lesen(aktuell), _lesen(neu)
    if b is None or a is None or n is None or a.kopf is None or n.kopf is None:
        return None
    kopf, ueberlappungen = _eintrag("", b.kopf, a.kopf, n.kopf)
    assert kopf is not None
    if kopf not in (a.kopf, n.kopf):
        kopf = _Eintrag(_kopfzeile(kopf.wert), kopf.wert)
    zeilen = [kopf.zeile]
    for kennung in _reihenfolge(list(a.eintraege), list(n.eintraege)):
        eintrag, ueberlappt = _eintrag(
            f",{_einzeilig(kennung)}: ", b.eintraege.get(kennung), a.eintraege.get(kennung), n.eintraege.get(kennung)
        )
        ueberlappungen += ueberlappt
        if eintrag is not None:
            zeilen.append(eintrag.zeile)
    return Zusammenfuehrung("\n".join([*zeilen, "}"]) + "\n", ueberlappungen)
