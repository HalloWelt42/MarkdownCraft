"""Hilfe für die Proben des Umzugsplans: ein Stand aus Pfaden und Texten als `Lage` wie im Seitenkatalog."""

from __future__ import annotations

from typing import Any

from markdowncraft_sync.seiten.baum import baue_baum
from markdowncraft_sync.seiten.pfade import datei_name, eltern_pfad, ist_markdown
from markdowncraft_sync.seiten.text import seiten_meta
from markdowncraft_sync.seiten.umbau import Lage, Plan
from markdowncraft_sync.speicher import Eintrag


def lage_aus(dateien: dict[str, str], regel: str) -> Lage:
    """`dateien`: Pfad und Text; ein Pfad mit `/` am Ende ist ein leerer Ordner."""
    eintraege: dict[str, Eintrag] = {}

    def ordner(pfad: str) -> None:
        while pfad and pfad not in eintraege:
            eintraege[pfad] = Eintrag(pfad=pfad, name=datei_name(pfad), art="ordner", groesse=0, geaendert=0)
            pfad = eltern_pfad(pfad)

    for pfad, text in dateien.items():
        if pfad.endswith("/"):
            ordner(pfad[:-1])
            continue
        ordner(eltern_pfad(pfad))
        eintraege[pfad] = Eintrag(pfad=pfad, name=datei_name(pfad), art="datei", groesse=len(text.encode()), geaendert=0, fassung="1")
    texte = {p: t for p, t in dateien.items() if ist_markdown(p)}
    liste = sorted(eintraege.values(), key=lambda e: e.pfad)
    baum = baue_baum(liste, {}, lambda p: seiten_meta(texte[p]) if p in texte else None, regel)
    return Lage(baum=baum, eintraege=liste, anhang_regel=regel, texte=texte, titel_im_vorspann=lambda p: p in texte and seiten_meta(texte[p]).titel is not None)


def plan_als_dict(p: Plan) -> dict[str, Any]:
    return {
        "schritte": [{"alt": s.alt, "neu": s.neu, "seite_mit_datei": s.seite_mit_datei} for s in p.schritte],
        "anlegen": p.anlegen,
        "ziel": p.ziel,
        "ziel_ordner": p.ziel_ordner,
        "ziel_name": p.ziel_name,
        "herkunft": p.herkunft,
        "titel": list(p.titel) if p.titel else None,
    }
