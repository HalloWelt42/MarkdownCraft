"""Seitenbaum eines Bereichs wie in der App (src/kern/seitenbaum.ts, ohne "Alle Dateien zeigen"): Seiten sind `.md`,
`.markdown`, `.txt` und Handschrift-Notizen; Unterseiten liegen im gleichnamigen Ordner (`Seite.md` und `Seite/`), ein
Ordner ohne Datei nimmt `index.md` oder `README.md` als Text oder ist eine Seite ohne Text, ein Ordner mit `heft.json`
ein Heft. Verborgen bleiben Punktordner und Anhangordner (Regel wie die Einstellung `anhangOrdner` der App, Vorgabe
`assets`). Reihenfolge aus `.klartext/reihenfolge.json`, sonst natürlich nach Titel."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Literal

from ..speicher import Eintrag
from .json_wie_app import json_objekt
from .pfade import (
    ANHANG_ORDNER,
    ist_anhang_ordner,
    HEFT_DATEI,
    datei_name,
    eltern_pfad,
    ist_handschrift,
    ist_markdown,
    ist_ordner_seiten_name,
    ist_seiten_datei,
    natuerlich,
    ohne_endung,
)
from .text import SeitenAnalyse

KnotenArt = Literal["seite", "handschrift", "heft"]

Reihenfolge = dict[str, list[str]]
"""Ordnerpfad ("" ist die Wurzel) -> Namen in der gewünschten Reihenfolge."""


@dataclass
class Knoten:
    titel: str
    art: KnotenArt
    datei: str | None = None
    """Datei der Seite; fehlt bei einer Seite ohne Text und bei einem Heft."""
    ordner: str | None = None
    """Ordner der Unterseiten."""
    symbol: str | None = None
    kinder: list[Knoten] = field(default_factory=list)

    @property
    def kennung(self) -> str:
        return self.datei or self.ordner or ""


def reihenfolge_lesen(text: str | None) -> Reihenfolge:
    """Inhalt von `.klartext/reihenfolge.json` (src/kern/seitenbaum.ts `reihenfolgeLesen`); Unlesbares heißt: keine
    eigene Reihenfolge."""
    roh = json_objekt(text) if text else None
    if roh is None:
        return {}
    return {str(k): [str(n) for n in v if isinstance(n, str)] for k, v in roh.items() if isinstance(v, list)}


def _knoten_name(k: Knoten) -> str:
    if k.datei and not (k.ordner and ist_ordner_seiten_name(datei_name(k.datei)) and eltern_pfad(k.datei) == k.ordner):
        return datei_name(k.datei)
    return datei_name(k.ordner or "")


def _endungs_rang(e: Eintrag) -> tuple[int, tuple[tuple[int, int | str], ...]]:
    name = e.name.lower()
    return (0 if name.endswith(".md") else 1 if name.endswith(".markdown") else 2), natuerlich(e.name)


def baue_baum(
    eintraege: list[Eintrag],
    reihenfolge: Reihenfolge,
    meta: Callable[[str], SeitenAnalyse | None],
    anhang_regel: str = ANHANG_ORDNER,
) -> list[Knoten]:
    gruppen: dict[str, list[Eintrag]] = {}
    for e in eintraege:
        gruppen.setdefault(eltern_pfad(e.pfad), []).append(e)

    def seiten_knoten(datei: str, ersatz: str, ordner: str | None = None, kinder: list[Knoten] | None = None) -> Knoten:
        angaben = meta(datei) if ist_markdown(datei) or ist_handschrift(datei) else None
        titel = (angaben.titel if angaben and ist_markdown(datei) else None) or ersatz
        art: KnotenArt = "handschrift" if ist_handschrift(datei) else "seite"
        return Knoten(titel=titel, art=art, datei=datei, ordner=ordner, symbol=angaben.symbol if angaben else None, kinder=kinder or [])

    def ebene(ordner: str, ausgenommen: str | None = None) -> list[Knoten]:
        kinder = [e for e in gruppen.get(ordner, []) if not e.name.startswith(".") and e.pfad != ausgenommen]
        seiten = sorted((e for e in kinder if e.art == "datei" and ist_seiten_datei(e.name)), key=_endungs_rang)
        nach_stamm: dict[str, Eintrag] = {}
        for s in seiten:
            if not ist_handschrift(s.name):
                nach_stamm.setdefault(ohne_endung(s.name).lower(), s)
        staemme = [ohne_endung(s.name) for s in seiten]
        verbraucht: set[str] = set()
        knoten: list[Knoten] = []
        for unter in (e for e in kinder if e.art == "ordner"):
            # Eine Seite gleichen Namens macht den Ordner zu ihrem Ordner für Unterseiten, nicht zum Anhangordner.
            if unter.name.lower() not in nach_stamm and ist_anhang_ordner(unter.name, anhang_regel, staemme):
                continue
            seite = nach_stamm.get(unter.name.lower())
            if seite:
                verbraucht.add(seite.pfad)
                knoten.append(seiten_knoten(seite.pfad, ohne_endung(seite.name), unter.pfad, ebene(unter.pfad)))
                continue
            inhalt = gruppen.get(unter.pfad, [])
            index = _ordner_seite(inhalt)
            if index:
                knoten.append(seiten_knoten(index.pfad, unter.name, unter.pfad, ebene(unter.pfad, index.pfad)))
                continue
            heft = next((e for e in inhalt if e.art == "datei" and e.name.lower() == HEFT_DATEI), None)
            k = Knoten(titel=unter.name, art="heft" if heft else "seite", ordner=unter.pfad, kinder=ebene(unter.pfad))
            if heft and (angaben := meta(heft.pfad)) and angaben.symbol:
                k.symbol = angaben.symbol
            knoten.append(k)
        for s in seiten:
            if s.pfad not in verbraucht:
                knoten.append(seiten_knoten(s.pfad, ohne_endung(s.name)))
        return _sortieren(knoten, reihenfolge.get(ordner))

    return ebene("")


def _ordner_seite(inhalt: list[Eintrag]) -> Eintrag | None:
    """`index.md` vor `README.md` als Text der Ordnerseite."""
    kandidaten = [e for e in inhalt if e.art == "datei" and ist_ordner_seiten_name(e.name)]
    kandidaten.sort(key=lambda e: (ohne_endung(e.name).lower() != "index", _endungs_rang(e)))
    return kandidaten[0] if kandidaten else None


def _sortieren(knoten: list[Knoten], gewuenscht: list[str] | None) -> list[Knoten]:
    rang = {name.lower(): i for i, name in enumerate(gewuenscht or [])}

    def schluessel(k: Knoten) -> tuple[float, tuple[tuple[int, int | str], ...], tuple[tuple[int, int | str], ...]]:
        return rang.get(_knoten_name(k).lower(), float("inf")), natuerlich(k.titel), natuerlich(_knoten_name(k))

    return sorted(knoten, key=schluessel)


def reihenfolge_umziehen(rf: Reihenfolge, umzug: Callable[[str], str | None]) -> Reihenfolge:
    """Reihenfolge nach einem Umzug wie `reihenfolgeUmziehen` der App: Namen ziehen mit ihrem Ordner um, ein Name,
    der in einen anderen Ordner gewandert ist, fällt hier weg (dort ordnet der Aufrufer ein)."""
    neu: Reihenfolge = {}
    for ordner, namen in rf.items():
        ziel_ordner = "" if ordner == "" else (umzug(ordner) or ordner)
        liste: list[str] = []
        for name in namen:
            ziel = umzug(f"{ordner}/{name}" if ordner else name)
            if ziel and eltern_pfad(ziel) != ziel_ordner:
                continue
            liste.append(datei_name(ziel) if ziel else name)
        vorhanden = neu.get(ziel_ordner, [])
        neu[ziel_ordner] = [*vorhanden, *(n for n in liste if n not in vorhanden)]
    return neu


def reihenfolge_text(rf: Reihenfolge) -> str:
    """Inhalt von `.klartext/reihenfolge.json` wie `reihenfolgeText` der App."""
    import json

    sortiert = dict(sorted(((k, v) for k, v in rf.items() if v), key=lambda e: natuerlich(e[0])))
    return json.dumps(sortiert, ensure_ascii=False, indent=2) + "\n"
