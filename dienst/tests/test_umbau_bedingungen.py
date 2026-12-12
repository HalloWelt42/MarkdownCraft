"""Bedingungen für Umbauten, die ein Gerät ohne Netz vorgemerkt hat und später nachholt.

Für beide Speicher gleich: neu Angelegtes trifft nie still auf eine vorhandene Datei (`nur_anlegen`), eine fehlende
Quelle nennt, wohin sie inzwischen kam (`verbleib` aus dem Ereignisprotokoll seit der Fassung, die das Gerät kannte),
und der Papierkorb mit `erwartet` legt nichts weg, was das Gerät nicht in dieser Fassung kannte.
"""

from __future__ import annotations

import pytest
from conftest import Umgebung, warte_bis

from markdowncraft_sync.bereiche import Verbleib, verbleib_aus
from markdowncraft_sync.ereignisse import Ereignis
from markdowncraft_sync.fehler import MarkdownCraftFehler


async def _fehler(arbeit: object) -> MarkdownCraftFehler:
    with pytest.raises(MarkdownCraftFehler) as fehler:
        await arbeit  # type: ignore[misc]
    return fehler.value


# ---- Neu angelegt ----


async def test_nur_anlegen_auf_freiem_pfad(umgebung: Umgebung) -> None:
    neu = await umgebung.bereich.schreibe_text("Einkauf.md", "# Einkauf\n", None, None, "iPad", nur_anlegen=True)
    assert neu.text == "# Einkauf\n" and not neu.zusammengefuehrt
    assert await umgebung.fremd_lesen("Einkauf.md") == b"# Einkauf\n"


async def test_nur_anlegen_trifft_vorhandene_datei_und_schreibt_nichts(umgebung: Umgebung) -> None:
    b = umgebung.bereich
    await b.schreibe_text("Einkauf.md", "# Einkauf\n\nvom Mac\n", None, None, "Mac")
    vorher = b.fassung
    f = await _fehler(b.schreibe_text("Einkauf.md", "# Einkauf\n\nvom iPad\n", None, None, "iPad", nur_anlegen=True))
    assert (f.art, f.pfad) == ("existiert_schon", "Einkauf.md")
    assert await umgebung.fremd_lesen("Einkauf.md") == b"# Einkauf\n\nvom Mac\n"
    assert b.fassung == vorher
    assert umgebung.papierkorb_inhalt() == []


async def test_nur_anlegen_gleicher_text_gilt_als_angelegt(umgebung: Umgebung) -> None:
    """Die Antwort auf das erste Senden ging verloren; das Gerät sendet denselben Text noch einmal."""
    b = umgebung.bereich
    erst = await b.schreibe_text("Neu.md", "a\n", None, None, "iPad", nur_anlegen=True)
    noch = await b.schreibe_text("Neu.md", "a\n", None, None, "iPad", nur_anlegen=True)
    assert noch.fassung == erst.fassung and noch.text == "a\n"


async def test_nur_anlegen_mit_dem_zuletzt_gesendeten_text_als_basis(umgebung: Umgebung) -> None:
    """Antwort verloren, danach weitergeschrieben: Steht dort der zuletzt gesendete Text, gilt das Neue."""
    b = umgebung.bereich
    await b.schreibe_text("Neu.md", "a\n", None, None, "iPad", nur_anlegen=True)
    weiter = await b.schreibe_text("Neu.md", "a\nb\n", None, "a\n", "iPad", nur_anlegen=True)
    assert weiter.text == "a\nb\n"
    assert await umgebung.fremd_lesen("Neu.md") == b"a\nb\n"


async def test_ohne_nur_anlegen_bleibt_das_zusammenfuehren(umgebung: Umgebung) -> None:
    b = umgebung.bereich
    await b.schreibe_text("S.md", "Mac\n", None, None, "Mac")
    r = await b.schreibe_text("S.md", "iPad\n", None, None, "iPad")
    assert r.zusammengefuehrt


# ---- Nur auf der Basis (Stufe 7) ----


async def test_nur_auf_basis_schreibt_auf_der_basis(umgebung: Umgebung) -> None:
    b = umgebung.bereich
    erst = await b.schreibe_text("H.handschrift.svg", "a\n", None, None, "Mac")
    ueber_fassung = await b.schreibe_text("H.handschrift.svg", "a\nb\n", erst.fassung, "a\n", "iPad", nur_auf_basis=True)
    assert ueber_fassung.text == "a\nb\n" and not ueber_fassung.zusammengefuehrt
    # Ohne Fassung genügt der Text der Basis (das Gerät kannte die Fassung nicht, nur den Text).
    ueber_text = await b.schreibe_text("H.handschrift.svg", "a\nb\nc\n", None, "a\nb\n", "iPad", nur_auf_basis=True)
    assert ueber_text.text == "a\nb\nc\n"
    assert await umgebung.fremd_lesen("H.handschrift.svg") == b"a\nb\nc\n"


async def test_nur_auf_basis_fuehrt_nie_zeilenweise_zusammen(umgebung: Umgebung) -> None:
    """Hat ein anderes Gerät inzwischen geschrieben, bleibt dessen Stand unberührt, kein Papierkorb, `konflikt`."""
    b = umgebung.bereich
    erst = await b.schreibe_text("H.handschrift.svg", "kopf\n", None, None, "Mac")
    await b.schreibe_text("H.handschrift.svg", "kopf\nmac\n", erst.fassung, "kopf\n", "Mac")
    vorher = b.fassung
    f = await _fehler(b.schreibe_text("H.handschrift.svg", "kopf\nipad\n", erst.fassung, "kopf\n", "iPad", nur_auf_basis=True))
    assert (f.art, f.pfad, f.status) == ("konflikt", "H.handschrift.svg", 409)
    assert await umgebung.fremd_lesen("H.handschrift.svg") == b"kopf\nmac\n"
    assert b.fassung == vorher
    assert umgebung.papierkorb_inhalt() == []


async def test_nur_auf_basis_gleicher_text_und_neue_datei(umgebung: Umgebung) -> None:
    b = umgebung.bereich
    neu = await b.schreibe_text("Heft/heft.json", "{}\n", None, "", "iPad", nur_auf_basis=True)
    assert neu.text == "{}\n"
    noch = await b.schreibe_text("Heft/heft.json", "{}\n", None, "alt\n", "iPad", nur_auf_basis=True)
    assert noch.fassung == neu.fassung and not noch.zusammengefuehrt


# ---- Verbleib einer fehlenden Quelle ----


async def test_umbenannt_auf_anderem_geraet(umgebung: Umgebung) -> None:
    b = umgebung.bereich
    await b.schreibe_text("Notiz.md", "x\n", None, None, "Mac")
    seit = b.fassung
    await b.verschieben("Notiz.md", "Liste.md", "Mac")
    f = await _fehler(b.verschieben("Notiz.md", "Einkauf.md", "iPad", seit))
    assert f.art == "nicht_gefunden"
    assert f.angaben["verbleib"] == {"art": "verschoben", "pfad": "Liste.md"}


async def test_ordner_darueber_verschoben(umgebung: Umgebung) -> None:
    b = umgebung.bereich
    await b.schreibe_text("Projekt/Notiz.md", "x\n", None, None, "Mac")
    seit = b.fassung
    await b.verschieben("Projekt", "Archiv/Projekt", "Mac")
    await b.verschieben("Archiv/Projekt/Notiz.md", "Archiv/Projekt/Alt.md", "Mac")
    f = await _fehler(b.kopieren("Projekt/Notiz.md", "Kopie.md", "iPad", seit))
    assert f.angaben["verbleib"] == {"art": "verschoben", "pfad": "Archiv/Projekt/Alt.md"}


async def test_im_papierkorb_auf_anderem_geraet(umgebung: Umgebung) -> None:
    b = umgebung.bereich
    await b.schreibe_text("Notiz.md", "x\n", None, None, "Mac")
    seit = b.fassung
    await b.in_papierkorb("Notiz.md", "Mac")
    f = await _fehler(b.verschieben("Notiz.md", "Ordner/Notiz.md", "iPad", seit))
    assert f.angaben["verbleib"] == {"art": "papierkorb"}
    f = await _fehler(b.in_papierkorb("Notiz.md", "iPad", seit))
    assert f.angaben["verbleib"] == {"art": "papierkorb"}


async def test_ohne_seit_kein_verbleib(umgebung: Umgebung) -> None:
    b = umgebung.bereich
    await b.schreibe_text("Notiz.md", "x\n", None, None, "Mac")
    await b.verschieben("Notiz.md", "Liste.md", "Mac")
    f = await _fehler(b.verschieben("Notiz.md", "Einkauf.md", "iPad"))
    assert f.art == "nicht_gefunden" and "verbleib" not in f.angaben


def test_verbleib_aus_ereignissen() -> None:
    def e(fassung: int, art: str, pfad: str, nach: str | None = None, von_aussen: bool = False) -> Ereignis:
        return Ereignis(fassung=fassung, art=art, pfad=pfad, nach=nach, von_aussen=von_aussen, zeit=0)  # type: ignore[arg-type]

    assert verbleib_aus([e(1, "geaendert", "A.md")], "A.md") is None
    assert verbleib_aus([e(1, "verschoben", "A.md", "B.md"), e(2, "verschoben", "B.md", "C.md")], "A.md") == Verbleib(
        art="verschoben", pfad="C.md"
    )
    assert verbleib_aus([e(1, "entfernt", "Ordner", von_aussen=True)], "Ordner/A.md") == Verbleib(art="weg")
    # Erst weg, dann neu angelegt: die Ereignisse sagen nichts mehr darüber, wohin die alte kam.
    assert verbleib_aus([e(1, "entfernt", "A.md"), e(2, "neu", "A.md")], "A.md") is None
    # Ein Ordner gleichen Anfangs ist ein anderer Ordner.
    assert verbleib_aus([e(1, "verschoben", "Pro", "Alt")], "Projekt/A.md") is None


# ---- Papierkorb nur im bekannten Stand ----


async def _seite_mit_bild(umgebung: Umgebung) -> dict[str, str]:
    b = umgebung.bereich
    await b.schreibe_text("Reise.md", "# Reise\n", None, None, "Mac")
    await b.schreibe_text("Reise/Tag 1.md", "Tag 1\n", None, None, "Mac")
    await b.schreibe_datei("Reise/bild.png", b"\x89PNG\x00", "Mac")
    return {e.pfad: e.fassung or "" for e in await b.baum() if e.art == "datei"}


async def test_papierkorb_im_bekannten_stand(umgebung: Umgebung) -> None:
    b = umgebung.bereich
    bekannt = await _seite_mit_bild(umgebung)
    await b.in_papierkorb("Reise", "iPad", b.fassung, {p: f for p, f in bekannt.items() if p.startswith("Reise/")})
    assert [e.pfad for e in await b.baum()] == ["Reise.md"]


async def test_papierkorb_nach_fremder_aenderung_legt_nichts_weg(umgebung: Umgebung) -> None:
    b = umgebung.bereich
    bekannt = await _seite_mit_bild(umgebung)
    await b.schreibe_text("Reise/Tag 1.md", "Tag 1 vom Mac\n", bekannt["Reise/Tag 1.md"], "Tag 1\n", "Mac")
    f = await _fehler(b.in_papierkorb("Reise", "iPad", None, bekannt))
    assert (f.art, f.angaben["geaendert"]) == ("konflikt", ["Reise/Tag 1.md"])
    assert {"Reise/Tag 1.md", "Reise/bild.png"} <= {e.pfad for e in await b.baum()}
    assert umgebung.papierkorb_inhalt() == []


async def test_papierkorb_nach_fremder_neuer_datei_legt_nichts_weg(umgebung: Umgebung) -> None:
    b = umgebung.bereich
    bekannt = await _seite_mit_bild(umgebung)
    await umgebung.fremd_schreiben("Reise/Tag 2.md", b"Tag 2\n")
    await warte_bis(lambda: any(e.pfad == "Reise/Tag 2.md" for e in umgebung.fremde()))
    f = await _fehler(b.in_papierkorb("Reise", "iPad", None, bekannt))
    assert f.angaben["geaendert"] == ["Reise/Tag 2.md"]


async def test_papierkorb_stern_gilt_fuer_jede_fassung(umgebung: Umgebung) -> None:
    """Eine Kopie, die das Gerät selbst vorgemerkt hat, bekommt beim Speicher eine Fassung, die es nicht kennt."""
    b = umgebung.bereich
    bekannt = await _seite_mit_bild(umgebung)
    await b.kopieren("Reise/Tag 1.md", "Reise/Tag 1 Kopie.md", "iPad")
    await b.in_papierkorb("Reise", "iPad", None, {**bekannt, "Reise/Tag 1 Kopie.md": "*"})
    assert [e.pfad for e in await b.baum()] == ["Reise.md"]


async def test_papierkorb_einer_einzelnen_datei_nach_aenderung(umgebung: Umgebung) -> None:
    b = umgebung.bereich
    bekannt = await _seite_mit_bild(umgebung)
    await b.schreibe_text("Reise.md", "# Reise\n\nNeu\n", bekannt["Reise.md"], "# Reise\n", "Mac")
    f = await _fehler(b.in_papierkorb("Reise.md", "iPad", None, {"Reise.md": bekannt["Reise.md"]}))
    assert f.angaben["geaendert"] == ["Reise.md"]
    await b.in_papierkorb("Reise.md", "iPad")  # ohne Bedingung wie bisher
    assert "Reise.md" not in {e.pfad for e in await b.baum()}
