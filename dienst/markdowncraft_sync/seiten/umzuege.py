"""Gemerkte Umzüge eines Bereichs in `.klartext/umzuege.json` (FORMAT.md), Zwilling von src/kern/umzuege.ts.

Jedes Umbenennen und Verschieben, aus der App wie über den Programmweg, hängt seine Schritte an; eine Adresse, die ihre
Seite nicht mehr findet, folgt ihnen der Reihe nach. Gemerkt werden die neuesten `UMZUEGE_HOECHSTENS`. Gemeinsame
Probe: tests/gleich_umzuege.json.
"""

from __future__ import annotations

import json

from .links import Schritt

UMZUEGE_DATEI = ".klartext/umzuege.json"
UMZUEGE_HOECHSTENS = 500


def umzuege_lesen(text: str | None) -> list[Schritt]:
    """Liest die Datei; Unlesbares und fremde Einträge zählen nicht."""
    if not text:
        return []
    try:
        roh = json.loads(text)
    except ValueError:
        return []
    liste = roh.get("umzuege") if isinstance(roh, dict) else None
    if not isinstance(liste, list):
        return []
    umzuege: list[Schritt] = []
    for e in liste:
        if not isinstance(e, dict):
            continue
        alt, neu = e.get("alt"), e.get("neu")
        if not isinstance(alt, str) or not isinstance(neu, str) or not alt or not neu or alt == neu:
            continue
        umzuege.append(Schritt(alt, neu, e.get("seiteMitDatei") is True))
    return umzuege


def umzuege_anhaengen(liste: list[Schritt], neue: list[Schritt], hoechstens: int = UMZUEGE_HOECHSTENS) -> list[Schritt]:
    sauber = [Schritt(u.alt, u.neu, u.seite_mit_datei) for u in neue if u.alt and u.neu and u.alt != u.neu]
    return [*liste, *sauber][-hoechstens:]


def umzuege_text(liste: list[Schritt]) -> str:
    eintraege = [{"alt": u.alt, "neu": u.neu, **({"seiteMitDatei": True} if u.seite_mit_datei else {})} for u in liste]
    return json.dumps({"umzuege": eintraege}, ensure_ascii=False, indent=2) + "\n"
