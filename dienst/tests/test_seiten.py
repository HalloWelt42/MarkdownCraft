"""Suche, Seitenbaum und Begriffe des Dienstes wie in der App.

Die Erwartungen in `gleich_wie_app.json` rechnet der Kern der App (tests/gleich-wie-app.test.ts), hier muss der Nachbau
in Python dasselbe liefern: einmal aus den Bausteinen, einmal durch den Katalog, der die Dateien liest wie im Betrieb
(Text, Kopf einer Handschrift-Notiz, `heft.json`, Reihenfolge)."""

from __future__ import annotations

import asyncio
import json
from collections.abc import Callable
from dataclasses import asdict
from pathlib import Path
from typing import Any, cast

import pytest

from markdowncraft_sync.bereiche import Bereich
from markdowncraft_sync.fehler import MarkdownCraftFehler
from markdowncraft_sync.seiten.baum import Knoten, baue_baum, reihenfolge_lesen
from markdowncraft_sync.seiten.begriffe import begriffe_lesen
from markdowncraft_sync.seiten.katalog import Seitenkatalog
from markdowncraft_sync.seiten.pfade import REIHENFOLGE_DATEI, ist_anhang_ordner, ist_handschrift, natuerlich
from markdowncraft_sync.seiten.suche import SuchIndex, falten
from markdowncraft_sync.seiten.symbol import heft_seiten_regel, ist_symbol_quelle, symbol_aus, symbol_aus_datei
from markdowncraft_sync.seiten.text import SeitenAnalyse, seite_analysieren, seiten_meta
from markdowncraft_sync.speicher import Eintrag, Gelesen, GelesenesStueck

PROBE: dict[str, Any] = json.loads((Path(__file__).parent / "gleich_wie_app.json").read_text("utf-8"))
INHALTE: dict[str, str] = {**PROBE["seiten"], **PROBE["dateien"]}


def _index() -> SuchIndex:
    """Wie der Katalog liest: Text in die Suche, Handschrift nur mit Titel, Seiten eines Hefts gar nicht."""
    im_heft = heft_seiten_regel(_eintraege())
    index = SuchIndex()
    for pfad, text in PROBE["seiten"].items():
        if not im_heft(pfad):
            index.setzen(pfad, "" if ist_handschrift(pfad) else text)
    return index


def _meta(index: SuchIndex) -> Any:
    """Wie `Seitenkatalog.meta`: ein Symbol aus Kopf oder `heft.json` geht vor, sonst die Angaben des Texts."""
    im_heft = heft_seiten_regel(_eintraege())
    symbole = {p: symbol_aus_datei(p, t) for p, t in INHALTE.items() if ist_symbol_quelle(p) and not im_heft(p)}
    return lambda pfad: SeitenAnalyse(symbol=symbole[pfad]) if pfad in symbole else index.analyse(pfad)


def _eintraege(fassung: Callable[[str], str] = lambda _: "1") -> list[Eintrag]:
    dateien = [*PROBE["seiten"], *PROBE["dateien"], *PROBE["weitere"]]
    ordner = dict.fromkeys("/".join(p.split("/")[:i]) for p in dateien for i in range(1, len(p.split("/"))))
    return [Eintrag(pfad=o, name=o.split("/")[-1], art="ordner", groesse=0, geaendert=1) for o in ordner] + [
        Eintrag(pfad=p, name=p.split("/")[-1], art="datei", groesse=1, geaendert=1, fassung=fassung(p)) for p in dateien
    ]


def _wie_dienst(k: Knoten) -> dict[str, Any]:
    roh = asdict(k)
    return {
        "titel": k.titel,
        "art": k.art,
        **{feld: roh[feld] for feld in ("datei", "ordner", "symbol") if roh[feld]},
        "kinder": [_wie_dienst(c) for c in k.kinder],
    }


@pytest.mark.parametrize("fall", PROBE["anfragen"], ids=lambda f: repr(f["anfrage"]))
def test_suche_wie_in_der_app(fall: dict[str, Any]) -> None:
    treffer = [
        {"pfad": t.pfad, "titel": t.titel, **({"ausschnitt": t.ausschnitt} if t.ausschnitt else {}), **({"anker": t.anker} if t.anker else {})}
        for t in _index().suchen(fall["anfrage"], 20)
    ]
    assert treffer == fall["treffer"]


@pytest.mark.parametrize("fall", PROBE["baeume"], ids=lambda f: f["anhang"])
def test_seitenbaum_wie_in_der_app(fall: dict[str, Any]) -> None:
    baum = baue_baum(_eintraege(), fall["reihenfolge"], _meta(_index()), fall["anhang"])
    assert [_wie_dienst(k) for k in baum] == fall["baum"]


class _ProbeBereich:
    """Ein Bereich mit den Dateien der Probe, wie ihn der Katalog liest; zählt, was gelesen wird."""

    id = "probe"

    def __init__(self, reihenfolge: dict[str, list[str]]) -> None:
        self.inhalte = {pfad: text.encode("utf-8") for pfad, text in INHALTE.items()}
        self.inhalte[REIHENFOLGE_DATEI] = json.dumps(reihenfolge).encode("utf-8")
        self.fassungen: dict[str, int] = {}
        """Fassung je geänderter Datei; alle anderen haben Fassung 1."""
        self.gelesen: list[str] = []
        self.anfaenge: list[tuple[str, int]] = []

    def fassung(self, pfad: str) -> str:
        return str(self.fassungen.get(pfad, 1))

    def aendern(self, pfad: str, text: str) -> None:
        """Wie Speichern in der App: neuer Inhalt, neue Fassung."""
        self.inhalte[pfad] = text.encode("utf-8")
        self.fassungen[pfad] = self.fassungen.get(pfad, 1) + 1

    async def baum(self) -> list[Eintrag]:
        return _eintraege(self.fassung)

    async def lesen(self, pfad: str) -> Gelesen:
        if pfad not in self.inhalte:
            raise MarkdownCraftFehler("nicht_gefunden", pfad=pfad)
        self.gelesen.append(pfad)
        return Gelesen(daten=self.inhalte[pfad], fassung=self.fassung(pfad))

    async def lesen_stueck(self, pfad: str, laenge: int, start: int = 0) -> GelesenesStueck:
        if pfad not in self.inhalte:
            raise MarkdownCraftFehler("nicht_gefunden", pfad=pfad)
        self.anfaenge.append((pfad, laenge))
        daten = self.inhalte[pfad]
        return GelesenesStueck(daten=daten[start : start + laenge], fassung=self.fassung(pfad), groesse=len(daten))

    async def fassung_von(self, pfad: str) -> str | None:
        return self.fassung(pfad) if pfad in self.inhalte else None


@pytest.mark.parametrize("fall", PROBE["baeume"], ids=lambda f: f["anhang"])
def test_katalog_liefert_den_baum_der_app(fall: dict[str, Any]) -> None:
    bereich = _ProbeBereich(fall["reihenfolge"])
    katalog = Seitenkatalog(cast(Bereich, bereich), fall["anhang"])
    baum = asyncio.run(katalog.baum())
    assert [_wie_dienst(k) for k in baum] == fall["baum"]
    # Von Notizen nur der Kopf, nie die ganze Datei; Seiten eines Hefts gar nicht.
    assert all(laenge == 4096 for _, laenge in bereich.anfaenge)
    assert {p for p, _ in bereich.anfaenge} == {p for p in PROBE["seiten"] if ist_handschrift(p) and not p.startswith("Heft ")}
    assert not any(ist_handschrift(p) for p in bereich.gelesen)
    assert "Heft Mathe/heft.json" in bereich.gelesen


def test_katalog_liest_symbole_nur_bei_neuer_fassung() -> None:
    bereich = _ProbeBereich({})
    katalog = Seitenkatalog(cast(Bereich, bereich), "assets")
    asyncio.run(katalog.baum())
    bereich.anfaenge.clear()
    bereich.gelesen.clear()
    asyncio.run(katalog.baum())
    assert bereich.anfaenge == [] and bereich.gelesen == []


def _symbole(baum: list[Knoten]) -> dict[str, str | None]:
    """Symbol je Knoten (Datei, sonst Ordner), über alle Ebenen."""
    return {k.kennung: k.symbol for k in baum} | {p: s for k in baum for p, s in _symbole(k.kinder).items()}


def test_katalog_liest_symbole_nach_neuer_fassung_neu() -> None:
    """Speichert die App eine Notiz oder ein Heft mit anderem Symbol (neue Fassung), liest der Katalog genau diese
    Dateien neu, von der Notiz wieder nur den Anfang; der Baum zeigt die neuen Symbole, alle anderen bleiben."""
    bereich = _ProbeBereich({})
    katalog = Seitenkatalog(cast(Bereich, bereich), "assets")
    vorher = _symbole(asyncio.run(katalog.baum()))
    notiz, heft = "Skizzen/Idee.handschrift.svg", "Heft Mathe/heft.json"
    assert vorher[notiz] and vorher[notiz] != "🧪" and vorher["Heft Mathe"] and vorher["Heft Mathe"] != "🧮"
    alt = INHALTE[notiz]
    anfang, ende = alt.index("<kt:kopf>"), alt.index("</kt:kopf>")
    bereich.aendern(notiz, f'{alt[:anfang]}<kt:kopf>{{"fassung":1,"symbol":"🧪"}}{alt[ende:]}')
    bereich.aendern(heft, '{"fassung": 1, "symbol": "🧮", "seiten": ["a1b2.handschrift.svg"]}')
    bereich.anfaenge.clear()
    bereich.gelesen.clear()
    nachher = _symbole(asyncio.run(katalog.baum()))
    assert nachher == vorher | {notiz: "🧪", "Heft Mathe": "🧮"}
    assert bereich.anfaenge == [(notiz, 4096)] and bereich.gelesen == [heft]


def test_symbol_wie_in_der_app() -> None:
    assert symbol_aus(" \ufeff🌱\u3000") == "🌱"
    assert symbol_aus("x" * 16) == "x" * 16 and symbol_aus("x" * 17) is None
    assert symbol_aus("a\nb") is None and symbol_aus("   ") is None and symbol_aus(3) is None
    kopf = '<metadata><kt:kopf>{"symbol":"&lt;&amp;&gt;"}</kt:kopf></metadata>'
    assert symbol_aus_datei("a.handschrift.svg", kopf) == "<&>"
    assert symbol_aus_datei("Heft/heft.json", '["kein Objekt"]') is None
    assert symbol_aus_datei("Seite.md", "---\nicon: 🚀\n---\n") is None


def test_probe_ist_nicht_leer() -> None:
    assert sum(1 for f in PROBE["anfragen"] if f["treffer"]) > 15
    assert all(f["baum"] for f in PROBE["baeume"])
    assert any("NaN" in f["text"] and not f["reihenfolge"] for f in PROBE["reihenfolgen"])


def test_index_fuehrt_nach_und_entfernt() -> None:
    index = SuchIndex()
    index.setzen("a.md", "# Eins\n\nApfel\n")
    index.setzen("b.md", "Birne\n")
    assert [t.pfad for t in index.suchen("apfel")] == ["a.md"]
    index.setzen("a.md", "Kirsche\n")
    assert index.suchen("apfel") == [] and [t.pfad for t in index.suchen("kirsche")] == ["a.md"]
    index.entfernen("a.md")
    assert index.suchen("kirsche") == [] and index.seiten() == ["b.md"]


def test_falten_und_natuerlich() -> None:
    assert falten("Größe Straße") == "groesse strasse"
    assert sorted(["Kapitel 10", "kapitel 1", "Kapitel 2"], key=natuerlich) == ["kapitel 1", "Kapitel 2", "Kapitel 10"]


def test_vorspann_und_ueberschriften() -> None:
    meta = seiten_meta("---\ntitle: 'Mein Titel'\nicon: 🚀\ntags: [a, b]\n---\nText\n")
    assert (meta.titel, meta.symbol, meta.schlagwoerter) == ("Mein Titel", "🚀", ["a", "b"])
    analyse = seite_analysieren("# Über uns\n\n## Über uns\n\nText mit **fett** und [[Ziel|Link]].\n")
    assert [u.anker for u in analyse.ueberschriften] == ["über-uns", "über-uns-1"]
    assert "fett" in analyse.klartext and "**" not in analyse.klartext


def test_anhangordner_regel() -> None:
    assert ist_anhang_ordner("Assets", "assets", [])
    assert ist_anhang_ordner("Reise.assets", "{seite}.assets/bilder", ["Reise"])
    assert not ist_anhang_ordner("Andere.assets", "{seite}.assets", ["Reise"])


@pytest.mark.parametrize("fall", PROBE["reihenfolgen"], ids=lambda f: repr(f["text"]))
def test_reihenfolge_wie_in_der_app(fall: dict[str, Any]) -> None:
    """Was `JSON.parse` der App nicht liest (etwa `NaN`), heißt auch im Dienst keine eigene Reihenfolge."""
    assert reihenfolge_lesen(fall["text"]) == fall["reihenfolge"]


def test_reihenfolge_unlesbar_heisst_keine() -> None:
    assert reihenfolge_lesen("{kaputt") == {} and reihenfolge_lesen("[1]") == {} and reihenfolge_lesen(None) == {}
    assert reihenfolge_lesen('{"": ["b.md", 3], "x": "y"}') == {"": ["b.md"]}


def test_begriffe_aus_der_tabelle() -> None:
    text = (
        "# Begriffe\n\nEinleitung\n\n"
        "| Beschreibung | Begriff | Varianten |\n|:--|---|---|\n"
        "| Rohr mit \\| Strich | Leitung | Rohr, Kabel |\n|  | | ohne Namen |\n\n"
        "| Zweite | Tabelle |\n|---|---|\n| bleibt | weg |\n"
    )
    begriffe = begriffe_lesen(text)
    assert [(b.name, b.varianten, b.beschreibung, b.ziel) for b in begriffe] == [("Leitung", ["Rohr", "Kabel"], "Rohr mit | Strich", "")]
    assert begriffe_lesen(None) == [] and begriffe_lesen("kein Tisch") == []
