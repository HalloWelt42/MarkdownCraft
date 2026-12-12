"""Sendungen der Geräte: Eine Änderung wird nie zweimal eingearbeitet, auch wenn ihre Antwort verloren ging.

Gefunden im Prüfbrowser: Neu geladen, während der Dienst fünf eingefügte Karten schrieb; der neue Tab schickte danach
die sechste Karte auf der alten Basis, und die Zusammenführung Zeile für Zeile fügte die fünf ein zweites Mal ein.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from conftest import Umgebung, einstellungen_fuer

from markdowncraft_sync.bereiche import Bereichsverwaltung
from markdowncraft_sync.fehler import MarkdownCraftFehler
from markdowncraft_sync.ordner_speicher import OrdnerSpeicher
from markdowncraft_sync.sendungen import Sendungsbuch

SEITE = "# Sammlung\n\nKarten aus den eigenen Diensten.\n"


def karte(n: int) -> str:
    return f"\n[Karte {n}](https://dienst.attrappe/eintrag/{n}) <!-- kt:vorschau -->\n"


def mit_karten(bis: int) -> str:
    return SEITE + "".join(karte(n) for n in range(1, bis + 1))


# ---- Das Buch ----


class Uhr:
    def __init__(self) -> None:
        self.jetzt = 1_000_000

    def __call__(self) -> int:
        return self.jetzt


def test_buch_kennt_vermerkte_sendungen_auch_nach_neustart(tmp_path: Path) -> None:
    datei = tmp_path / "sendungen" / "nas" / "b.jsonl"
    buch = Sendungsbuch(datei, 60)
    assert not buch.kennt("s-1", "S.md")
    buch.vermerken("s-1", "S.md")
    buch.vermerken("s-1", "S.md")
    assert buch.kennt("s-1", "S.md") and not buch.kennt("s-2", "S.md")
    assert len(datei.read_text().splitlines()) == 1
    assert Sendungsbuch(datei, 60).kennt("s-1", "S.md")


def test_buch_vergisst_nach_der_frist(tmp_path: Path) -> None:
    uhr = Uhr()
    datei = tmp_path / "b.jsonl"
    buch = Sendungsbuch(datei, 10, uhr)
    buch.vermerken("alt", "S.md")
    uhr.jetzt += 5_000
    buch.vermerken("neu", "S.md")
    uhr.jetzt += 6_000
    assert not buch.kennt("alt", "S.md") and buch.kennt("neu", "S.md")
    assert not Sendungsbuch(datei, 10, uhr).kennt("alt", "S.md")


def test_buch_verdichtet_die_datei_und_behaelt_was_gilt(tmp_path: Path) -> None:
    uhr = Uhr()
    datei = tmp_path / "b.jsonl"
    buch = Sendungsbuch(datei, 1, uhr)
    for n in range(400):
        buch.vermerken(f"s-{n}", "S.md")
        uhr.jetzt += 100
    zeilen = len(datei.read_text().splitlines())
    assert zeilen < 400
    gemerkt = [f"s-{n}" for n in range(400) if buch.kennt(f"s-{n}", "S.md")]
    assert gemerkt == [f"s-{n}" for n in range(391, 400)]  # jünger als eine Sekunde
    assert all(Sendungsbuch(datei, 1, uhr).kennt(k, "S.md") for k in gemerkt)


def test_buch_ueberspringt_unlesbare_zeilen(tmp_path: Path) -> None:
    datei = tmp_path / "b.jsonl"
    Sendungsbuch(datei, 60).vermerken("s-1", "S.md")
    with datei.open("a", encoding="utf-8") as f:
        f.write("kaputt\n")
    assert Sendungsbuch(datei, 60).kennt("s-1", "S.md")


def test_buch_behaelt_den_vermerk_wenn_die_datei_nicht_geht(tmp_path: Path) -> None:
    datei = tmp_path / "b.jsonl"
    buch = Sendungsbuch(datei, 60)
    datei.mkdir()  # an ihrer Stelle liegt jetzt ein Ordner: Anhängen scheitert
    buch.vermerken("s-1", "S.md")
    assert buch.kennt("s-1", "S.md")


def test_buch_beginnt_mit_dem_lesbaren_wenn_die_datei_beschaedigt_ist(tmp_path: Path) -> None:
    """Stromausfall beim Anhängen: Die letzte Zeile reißt mitten in einem Zeichen ab. Das Buch liest, was lesbar ist, und
    der nächste Vermerk hängt nicht an der abgerissenen Zeile (sonst wäre er nach dem nächsten Start unlesbar)."""
    datei = tmp_path / "b.jsonl"
    Sendungsbuch(datei, 60).vermerken("s-1", "S.md")
    with datei.open("ab") as f:
        f.write('{"kennung": "s-ä'.encode()[:-1])
    buch = Sendungsbuch(datei, 60)
    assert buch.kennt("s-1", "S.md")
    buch.vermerken("s-2", "S.md")
    neu = Sendungsbuch(datei, 60)
    assert neu.kennt("s-1", "S.md") and neu.kennt("s-2", "S.md")


def test_buch_beginnt_leer_wenn_die_datei_nicht_lesbar_ist(tmp_path: Path) -> None:
    datei = tmp_path / "b.jsonl"
    datei.mkdir()  # an ihrer Stelle liegt ein Ordner
    buch = Sendungsbuch(datei, 60)
    assert not buch.kennt("s-1", "S.md")
    buch.vermerken("s-1", "S.md")
    assert buch.kennt("s-1", "S.md")


async def test_beschaedigtes_sendungsbuch_haelt_den_dienst_nicht_an(tmp_path: Path) -> None:
    """Ein unlesbares Buch kostet nur das Wiedererkennen (dann wird wie früher zusammengeführt), nie den Start des Dienstes
    oder die Bereiche eines Speichers."""
    e = einstellungen_fuer(tmp_path)
    wurzel = tmp_path / "nas"
    wurzel.mkdir()
    verwaltung = Bereichsverwaltung(e, [OrdnerSpeicher("nas", "NAS", wurzel, e.nas_abfrage_s, muss_eingehaengt_sein=False)])
    await verwaltung.starten()
    bereich = await verwaltung.anlegen("nas", "Notizen")
    await bereich.schreibe_text("S.md", "a\n", None, None, "Mac", sendung="s-1")
    await verwaltung.anhalten()
    buch = tmp_path / "daten" / "sendungen" / "nas" / f"{bereich.lokal}.jsonl"
    buch.write_bytes(buch.read_bytes() + b'{"kennung": "\xff')

    wieder = Bereichsverwaltung(e, [OrdnerSpeicher("nas", "NAS", wurzel, e.nas_abfrage_s, muss_eingehaengt_sein=False)])
    try:
        await wieder.starten()
        [b] = await wieder.alle()
        assert b.sendungen.kennt("s-1", "S.md")
        assert (await b.schreibe_text("S.md", "a\n", None, None, "Mac", sendung="s-1")).text == "a\n"
    finally:
        await wieder.anhalten()


# ---- Schreiben mit Kennung ----


async def test_verlorene_antwort_wiederholt_schreibt_nicht_noch_einmal(umgebung: Umgebung) -> None:
    """Die Wiederholung derselben Sendung antwortet mit dem geltenden Stand, auch wenn inzwischen ein anderes Gerät
    weitergeschrieben hat; die nächste Änderung beruht dann auf dem gesendeten Text."""
    b = umgebung.bereich
    start = await b.schreibe_text("S.md", SEITE, None, None, "Mac")
    fuenf = await b.schreibe_text("S.md", mit_karten(5), start.fassung, SEITE, "Mac", sendung="s-1")
    assert fuenf.text == mit_karten(5)
    anderes = mit_karten(5) + "\nVom iPad.\n"
    await b.schreibe_text("S.md", anderes, fuenf.fassung, mit_karten(5), "iPad")
    vorher = b.fassung

    noch_einmal = await b.schreibe_text("S.md", mit_karten(5), start.fassung, SEITE, "Mac", sendung="s-1")
    assert noch_einmal.text == anderes and noch_einmal.zusammengefuehrt
    assert b.fassung == vorher
    assert (await umgebung.fremd_lesen("S.md")) == anderes.encode()

    # Beide fügen am Ende ein: zuerst der Stand des Dienstes, dahinter die sechste Karte, jede Karte einmal.
    weiter = await b.schreibe_text("S.md", mit_karten(6), None, mit_karten(5), "Mac", sendung="s-2")
    assert weiter.text == anderes + karte(6)
    assert umgebung.papierkorb_inhalt() == []


async def test_spaete_erste_anfrage_nach_der_wiederholung_schreibt_nichts(umgebung: Umgebung) -> None:
    """Die erste Anfrage kommt erst an, nachdem die Wiederholung geschrieben und das Gerät weitergeschrieben hat."""
    b = umgebung.bereich
    start = await b.schreibe_text("S.md", SEITE, None, None, "Mac")
    wiederholt = await b.schreibe_text("S.md", mit_karten(5), start.fassung, SEITE, "Mac", sendung="s-1")
    sechs = await b.schreibe_text("S.md", mit_karten(6), wiederholt.fassung, mit_karten(5), "Mac", sendung="s-2")
    vorher = b.fassung

    spaet = await b.schreibe_text("S.md", mit_karten(5), start.fassung, SEITE, "Mac", sendung="s-1")
    assert spaet.text == mit_karten(6) and spaet.fassung == sechs.fassung
    assert b.fassung == vorher and (await umgebung.fremd_lesen("S.md")) == mit_karten(6).encode()


async def test_ohne_kennung_bleibt_es_beim_zusammenfuehren(umgebung: Umgebung) -> None:
    """Gegenprobe: Dieselbe späte Anfrage ohne Kennung führt wie bisher Zeile für Zeile zusammen (beide Einfügungen)."""
    b = umgebung.bereich
    start = await b.schreibe_text("S.md", SEITE, None, None, "Mac")
    fuenf = await b.schreibe_text("S.md", mit_karten(5), start.fassung, SEITE, "Mac")
    await b.schreibe_text("S.md", mit_karten(6), fuenf.fassung, mit_karten(5), "Mac")
    spaet = await b.schreibe_text("S.md", mit_karten(5), start.fassung, SEITE, "Mac")
    assert spaet.text.count("[Karte 1]") == 2


async def test_bekannte_sendung_legt_eine_inzwischen_fehlende_datei_neu_an(umgebung: Umgebung) -> None:
    b = umgebung.bereich
    await b.schreibe_text("S.md", "a\n", None, None, "Mac", sendung="s-1")
    await b.in_papierkorb("S.md", "iPad")
    wieder = await b.schreibe_text("S.md", "a\n", None, None, "Mac", sendung="s-1")
    assert wieder.text == "a\n" and (await umgebung.fremd_lesen("S.md")) == b"a\n"


# ---- Sendungen, die den Spiegel der Kommentare berühren ----

K = ".klartext/kommentare"


def kommentare(**je_kennung: str) -> str:
    zeilen = "".join(f",{json.dumps(k)}: {json.dumps({'autor': 'Gerät', 'text': t}, ensure_ascii=False)}\n" for k, t in je_kennung.items())
    return '{"fassung": 1\n' + zeilen + "}\n"


def beiseite(u: Umgebung) -> list[str]:
    return [e.pfad for e in u.ereignisse(0) if e.nach and e.nach.startswith(".klartext/papierkorb/")]


async def test_wiederholte_sendung_auf_den_spiegel_folgt_dem_umzug_nur_einmal(umgebung: Umgebung) -> None:
    """Der Mac schreibt einen Kommentar, die Antwort geht verloren. Das iPad benennt die Seite um (der Spiegel zieht mit)
    und löscht den Kommentar. Die Wiederholung landet am neuen Ort, schreibt dort aber nicht noch einmal: Der gelöschte
    Kommentar kommt nicht zurück, am alten Ort entsteht nichts, nichts kommt beiseite."""
    u = umgebung
    b = u.bereich
    await b.schreibe_text("A.md", "# A\n", None, None, "Mac")
    erster = await b.schreibe_text(f"{K}/A.md.json", kommentare(k1="eins"), None, None, "Mac")
    gesendet = kommentare(k1="eins", k2="zwei")
    mit_zwei = await b.schreibe_text(f"{K}/A.md.json", gesendet, erster.fassung, kommentare(k1="eins"), "Mac", umzug_folgen=True, sendung="s-1")
    await b.verschieben("A.md", "B.md", "iPad")
    await b.schreibe_text(f"{K}/B.md.json", kommentare(k1="eins"), mit_zwei.fassung, gesendet, "iPad")
    vorher = b.fassung

    wieder = await b.schreibe_text(f"{K}/A.md.json", gesendet, erster.fassung, kommentare(k1="eins"), "Mac", umzug_folgen=True, sendung="s-1")
    assert wieder.pfad == f"{K}/B.md.json"
    assert wieder.text == kommentare(k1="eins") and wieder.zusammengefuehrt
    assert b.fassung == vorher
    assert await u.fremd_lesen(f"{K}/B.md.json") == kommentare(k1="eins").encode()
    assert await u.fremd_lesen(f"{K}/A.md.json") is None
    assert beiseite(u) == [] and u.papierkorb_inhalt() == []


async def test_wiederholtes_anlegen_legt_die_kommentare_der_seite_nicht_beiseite(umgebung: Umgebung) -> None:
    """Eine neue Seite legt beim ersten Mal ab, was von einer früheren Seite im Spiegel lag. Danach bekommt sie einen
    Kommentar und kommt in den Papierkorb (der Spiegel bleibt liegen). Die Wiederholung des Anlegens holt sie zurück,
    mit ihrem Kommentar: Sie legt nichts ein zweites Mal beiseite."""
    u = umgebung
    b = u.bereich
    await b.schreibe_text(f"{K}/N.md.json", kommentare(alt="von einer früheren Seite"), None, None, "Mac")
    await b.schreibe_text("N.md", "# Neu\n", None, None, "Mac", nur_anlegen=True, sendung="s-1")
    assert beiseite(u) == [f"{K}/N.md.json"]
    await b.schreibe_text(f"{K}/N.md.json", kommentare(k1="vom iPad"), None, None, "iPad", umzug_folgen=True)
    await b.in_papierkorb("N.md", "iPad")

    wieder = await b.schreibe_text("N.md", "# Neu\n", None, None, "Mac", nur_anlegen=True, sendung="s-1")
    assert wieder.text == "# Neu\n" and await u.fremd_lesen("N.md") == b"# Neu\n"
    assert await u.fremd_lesen(f"{K}/N.md.json") == kommentare(k1="vom iPad").encode()
    assert beiseite(u) == [f"{K}/N.md.json"]


async def test_ohne_kennung_legt_neues_anlegen_die_kommentare_beiseite(umgebung: Umgebung) -> None:
    """Gegenprobe: Ohne Kennung ist dasselbe Anlegen eine neue Seite, die ohne Kommentare beginnt."""
    u = umgebung
    b = u.bereich
    await b.schreibe_text("N.md", "# Neu\n", None, None, "Mac", nur_anlegen=True)
    await b.schreibe_text(f"{K}/N.md.json", kommentare(k1="vom iPad"), None, None, "iPad", umzug_folgen=True)
    await b.in_papierkorb("N.md", "iPad")
    await b.schreibe_text("N.md", "# Neu\n", None, None, "Mac", nur_anlegen=True)
    assert await u.fremd_lesen(f"{K}/N.md.json") is None
    assert beiseite(u) == [f"{K}/N.md.json"]


# ---- Dieselbe Kennung an einem anderen Pfad ----
#
# Bekannter Fall (tests/zentral-umbau-gegenpruefung.test.ts, `it.fails`): Eine neue Seite "Idee", deren Anlegen ohne
# Antwort blieb, wird im Gerät umbenannt. Ihr Eintrag zieht im Ausgang um und wiederholt die Sendung jetzt an "Plan".
# Geschrieben ist sie aber nur an "Idee"; an "Plan" ist es eine neue Seite wie vor.


async def test_wiederholung_an_einem_anderen_pfad_beginnt_ohne_fremden_spiegel(umgebung: Umgebung) -> None:
    """Eine frühere Seite "Plan" liegt im Papierkorb, ihr Spiegel mit einem Kommentar blieb liegen. Die neue Seite unter
    diesem Namen beginnt ohne ihn, er kommt beiseite."""
    u = umgebung
    b = u.bereich
    await b.schreibe_text("Plan.md", "# Plan, früher\n", None, None, "iPad")
    await b.schreibe_text(f"{K}/Plan.md.json", kommentare(alt="zur früheren Seite"), None, None, "iPad")
    await b.in_papierkorb("Plan.md", "iPad")
    await b.schreibe_text("Idee.md", "Vom iPad\n", None, None, "Mac", nur_anlegen=True, sendung="s-1")

    wieder = await b.schreibe_text("Plan.md", "Vom iPad\n", None, None, "Mac", nur_anlegen=True, umzug_folgen=True, sendung="s-1")
    assert wieder.text == "Vom iPad\n" and await u.fremd_lesen("Plan.md") == b"Vom iPad\n"
    assert await u.fremd_lesen(f"{K}/Plan.md.json") is None
    assert beiseite(u) == [f"{K}/Plan.md.json"]


async def test_wiederholung_an_einem_anderen_pfad_trifft_auf_eine_andere_seite(umgebung: Umgebung) -> None:
    """Unter dem neuen Namen hat inzwischen ein anderes Gerät eine Seite angelegt: Das ist ein Zusammenstoß, keine Antwort
    mit dem Text der anderen Seite (das Gerät übernähme ihn sonst in die eigene Seite)."""
    u = umgebung
    b = u.bereich
    await b.schreibe_text("Idee.md", "Vom iPad\n", None, None, "Mac", nur_anlegen=True, sendung="s-1")
    await b.schreibe_text("Plan.md", "Vom Rechner\n", None, None, "Rechner", nur_anlegen=True)
    vorher = b.fassung

    with pytest.raises(MarkdownCraftFehler) as fehler:
        await b.schreibe_text("Plan.md", "Vom iPad\n", None, None, "Mac", nur_anlegen=True, umzug_folgen=True, sendung="s-1")
    assert fehler.value.art == "existiert_schon"
    assert await u.fremd_lesen("Plan.md") == b"Vom Rechner\n" and b.fassung == vorher


async def test_nach_der_wiederholung_am_neuen_pfad_gilt_die_kennung_dort(umgebung: Umgebung) -> None:
    """Hat die Wiederholung am neuen Pfad geschrieben und geht auch ihre Antwort verloren, schreibt die nächste
    Wiederholung dort nicht noch einmal."""
    u = umgebung
    b = u.bereich
    await b.schreibe_text("Idee.md", "a\n", None, None, "Mac", nur_anlegen=True, sendung="s-1")
    await b.schreibe_text("Plan.md", "a\n", None, None, "Mac", nur_anlegen=True, sendung="s-1")
    weiter = await b.schreibe_text("Plan.md", "a\nvom iPad\n", None, "a\n", "iPad")
    vorher = b.fassung

    wieder = await b.schreibe_text("Plan.md", "a\n", None, None, "Mac", nur_anlegen=True, sendung="s-1")
    assert wieder.text == "a\nvom iPad\n" and wieder.fassung == weiter.fassung and b.fassung == vorher
    assert Sendungsbuch(b.sendungen._datei, 60).kennt("s-1", "Plan.md")


async def test_abgewiesene_sendung_ist_nicht_vermerkt(umgebung: Umgebung) -> None:
    b = umgebung.bereich
    await b.schreibe_text("A.md", "vom Mac\n", None, None, "Mac")
    with pytest.raises(MarkdownCraftFehler) as fehler:
        await b.schreibe_text("A.md", "vom iPad\n", None, None, "iPad", nur_anlegen=True, sendung="s-1")
    assert fehler.value.art == "existiert_schon"
    assert not b.sendungen.kennt("s-1", "A.md")


async def test_sendungsbuch_liegt_je_bereich_im_datenordner(umgebung: Umgebung, tmp_path: Path) -> None:
    b = umgebung.bereich
    await b.schreibe_text("S.md", "a\n", None, None, "Mac", sendung="s-1")
    dateien = list((tmp_path / "daten" / "sendungen").rglob("*.jsonl"))
    assert [d.name for d in dateien] == [f"{b.lokal}.jsonl"]
    assert '"s-1"' in dateien[0].read_text()
