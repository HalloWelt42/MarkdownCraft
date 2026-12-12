"""Verhalten eines Bereichs, für beide Speicher gleich (Cloud als Attrappe, NAS-Ordner in tmp_path)."""

from __future__ import annotations

import asyncio
import logging

import pytest
from conftest import Umgebung, warte_bis

from markdowncraft_sync.bereiche import Bereich
from markdowncraft_sync.ereignisse import sse_strom
from markdowncraft_sync.fehler import MarkdownCraftFehler

BASIS = "# Titel\n\neins\nzwei\ndrei\nvier\n"


async def test_schreiben_und_lesen(umgebung: Umgebung) -> None:
    b = umgebung.bereich
    neu = await b.schreibe_text("Seite.md", BASIS, None, None, "Mac")
    assert neu.text == BASIS and not neu.zusammengefuehrt
    gelesen = await b.lesen("Seite.md")
    assert gelesen.daten.decode() == BASIS
    assert gelesen.fassung == neu.fassung
    zweite = await b.schreibe_text("Seite.md", BASIS + "fünf\n", neu.fassung, BASIS, "Mac")
    assert zweite.fassung != neu.fassung and not zweite.zusammengefuehrt
    assert await umgebung.fremd_lesen("Seite.md") == (BASIS + "fünf\n").encode()


async def test_unterordner_entstehen_mit(umgebung: Umgebung) -> None:
    await umgebung.bereich.schreibe_text("a/b/c.md", "x\n", None, None, None)
    pfade = {e.pfad: e.art for e in await umgebung.bereich.baum()}
    assert pfade == {"a": "ordner", "a/b": "ordner", "a/b/c.md": "datei"}


async def test_lesen_fehlender_datei(umgebung: Umgebung) -> None:
    with pytest.raises(MarkdownCraftFehler) as fehler:
        await umgebung.bereich.lesen("fehlt.md")
    assert fehler.value.art == "nicht_gefunden"


async def test_nicht_ueberlappend_beide_aenderungen_bleiben(umgebung: Umgebung) -> None:
    b = umgebung.bereich
    start = await b.schreibe_text("S.md", BASIS, None, None, "Mac")
    mac = BASIS.replace("eins", "EINS (Mac)")
    await b.schreibe_text("S.md", mac, start.fassung, BASIS, "Mac")
    ipad = BASIS.replace("vier", "VIER (iPad)")
    antwort = await b.schreibe_text("S.md", ipad, start.fassung, BASIS, "iPad")
    erwartet = BASIS.replace("eins", "EINS (Mac)").replace("vier", "VIER (iPad)")
    assert antwort.zusammengefuehrt
    assert antwort.text == erwartet
    assert (await b.lesen("S.md")).daten.decode() == erwartet
    assert antwort.fassung == (await b.lesen("S.md")).fassung


async def test_ueberlappend_neuer_text_gewinnt(umgebung: Umgebung) -> None:
    b = umgebung.bereich
    start = await b.schreibe_text("S.md", BASIS, None, None, "Mac")
    await b.schreibe_text("S.md", BASIS.replace("zwei", "zwei (Mac)"), start.fassung, BASIS, "Mac")
    ipad = BASIS.replace("zwei", "zwei (iPad)")
    antwort = await b.schreibe_text("S.md", ipad, start.fassung, BASIS, "iPad")
    assert antwort.zusammengefuehrt and antwort.ueberlappungen == 1
    assert antwort.text == ipad


async def test_ueberlappend_verdraengter_stand_im_papierkorb(umgebung: Umgebung) -> None:
    """Überschriebene Zeilen eines anderen Geräts gehen nicht verloren, ihr Stand liegt im Papierkorb."""
    b = umgebung.bereich
    start = await b.schreibe_text("Ordner/S.md", BASIS, None, None, "Mac")
    mac = BASIS.replace("zwei", "zwei (Mac)")
    await b.schreibe_text("Ordner/S.md", mac, start.fassung, BASIS, "Mac")
    vorher = len(umgebung.ereignisse())
    antwort = await b.schreibe_text("Ordner/S.md", BASIS.replace("zwei", "zwei (iPad)"), start.fassung, BASIS, "iPad")
    assert antwort.ueberlappungen == 1 and antwort.verdraengt
    korb = umgebung.papierkorb_inhalt()
    assert len(korb) == 1 and korb[0].startswith("Ordner/")
    assert [e.pfad for e in await b.baum()] == ["Ordner", "Ordner/S.md"]
    # Nur das eigene Schreiben ist ein Ereignis; der verdrängte Stand erscheint nie als Änderung von außen.
    await asyncio.sleep(0.3)
    assert [(e.art, e.pfad) for e in umgebung.ereignisse()[vorher:]] == [("geaendert", "Ordner/S.md")]
    assert umgebung.fremde() == []


async def test_verdraengter_stand_hat_den_text_des_anderen_geraets(umgebung: Umgebung) -> None:
    b = umgebung.bereich
    start = await b.schreibe_text("S.md", BASIS, None, None, "Mac")
    mac = BASIS.replace("zwei", "zwei (Mac)")
    await b.schreibe_text("S.md", mac, start.fassung, BASIS, "Mac")
    antwort = await b.schreibe_text("S.md", BASIS.replace("zwei", "zwei (iPad)"), start.fassung, BASIS, "iPad")
    assert antwort.verdraengt is not None
    if umgebung.art == "nas":
        datei = umgebung.speicher._pfad(b.lokal, antwort.verdraengt)  # type: ignore[attr-defined]
        assert datei.read_text() == mac
    else:
        assert "verdrängt" in antwort.verdraengt and antwort.verdraengt.endswith(".md")


async def test_ohne_ueberlappung_nichts_im_papierkorb(umgebung: Umgebung) -> None:
    b = umgebung.bereich
    start = await b.schreibe_text("S.md", BASIS, None, None, "Mac")
    await b.schreibe_text("S.md", BASIS.replace("eins", "EINS"), start.fassung, BASIS, "Mac")
    antwort = await b.schreibe_text("S.md", BASIS.replace("vier", "VIER"), start.fassung, BASIS, "iPad")
    assert antwort.verdraengt is None and umgebung.papierkorb_inhalt() == []


async def test_ohne_basistext_gewinnt_neuer_text_ganz(umgebung: Umgebung) -> None:
    b = umgebung.bereich
    start = await b.schreibe_text("S.md", BASIS, None, None, None)
    await b.schreibe_text("S.md", "anders\n", start.fassung, BASIS, None)
    antwort = await b.schreibe_text("S.md", "ganz neu\n", start.fassung, None, None)
    assert antwort.text == "ganz neu\n" and antwort.zusammengefuehrt


async def test_neu_auf_zwei_geraeten_beide_bleiben(umgebung: Umgebung) -> None:
    b = umgebung.bereich
    await b.schreibe_text("Neu.md", "vom Mac\n", None, None, "Mac")
    antwort = await b.schreibe_text("Neu.md", "vom iPad\n", None, None, "iPad")
    assert antwort.text == "vom Mac\nvom iPad\n"


async def test_gleicher_text_schreibt_nicht(umgebung: Umgebung) -> None:
    b = umgebung.bereich
    start = await b.schreibe_text("S.md", BASIS, None, None, None)
    vorher = b.fassung
    antwort = await b.schreibe_text("S.md", BASIS, "veraltet", "egal\n", None)
    assert antwort.fassung == start.fassung and b.fassung == vorher


async def test_aenderung_zwischen_lesen_und_schreiben_wird_wiederholt(umgebung: Umgebung) -> None:
    """Ändert sich die Datei nach dem Lesen noch einmal, scheitert das Schreiben am Stand und läuft erneut."""
    b = umgebung.bereich
    start = await b.schreibe_text("S.md", BASIS, None, None, None)
    await b.schreibe_text("S.md", BASIS.replace("eins", "EINS"), start.fassung, BASIS, None)
    echtes_lesen = umgebung.speicher.lesen
    gestoert = False

    async def lesen_mit_stoerung(bereich: str, pfad: str):  # noqa: ANN202
        nonlocal gestoert
        gelesen = await echtes_lesen(bereich, pfad)
        if not gestoert:
            gestoert = True
            await umgebung.fremd_schreiben(pfad, BASIS.replace("eins", "EINS").replace("drei", "DREI (außen)").encode())
        return gelesen

    umgebung.speicher.lesen = lesen_mit_stoerung  # type: ignore[method-assign]
    antwort = await b.schreibe_text("S.md", BASIS.replace("vier", "VIER"), start.fassung, BASIS, "iPad")
    assert gestoert
    assert antwort.text == BASIS.replace("eins", "EINS").replace("drei", "DREI (außen)").replace("vier", "VIER")
    assert (await umgebung.fremd_lesen("S.md")) == antwort.text.encode()


async def test_reihenfolge_paralleler_schreibvorgaenge(umgebung: Umgebung) -> None:
    b = umgebung.bereich
    beginn = b.fassung
    ergebnisse = await asyncio.gather(
        *(b.schreibe_text(f"seite{i:02d}.md", f"Seite {i}\n", None, None, f"Gerät {i}") for i in range(15))
    )
    assert [r.bereich_fassung for r in ergebnisse] == list(range(beginn + 1, beginn + 16))
    eigene = [e for e in umgebung.ereignisse(beginn) if not e.von_aussen]
    assert [e.pfad for e in eigene] == [f"seite{i:02d}.md" for i in range(15)]
    assert [e.geraet for e in eigene] == [f"Gerät {i}" for i in range(15)]


async def test_parallel_dieselbe_datei_verliert_nichts(umgebung: Umgebung) -> None:
    b = umgebung.bereich
    zeilen = [f"zeile {i}\n" for i in range(10)]
    basis = "".join(zeilen)
    start = await b.schreibe_text("S.md", basis, None, None, None)

    def mit(i: int) -> str:
        return "".join(f"ZEILE {j} (Gerät {j})\n" if j == i else z for j, z in enumerate(zeilen))

    await asyncio.gather(*(b.schreibe_text("S.md", mit(i), start.fassung, basis, f"Gerät {i}") for i in range(10)))
    ende = (await b.lesen("S.md")).daten.decode()
    assert ende == "".join(f"ZEILE {j} (Gerät {j})\n" for j in range(10))


async def test_binaer_letzter_gewinnt(umgebung: Umgebung) -> None:
    b = umgebung.bereich
    erste = await b.schreibe_datei("bild.png", b"\x89PNG\x00eins", None)
    zweite = await b.schreibe_datei("bild.png", b"\x89PNG\x00zwei", None)
    assert erste.fassung != zweite.fassung
    assert (await b.lesen("bild.png")).daten == b"\x89PNG\x00zwei"


async def test_zu_grosse_datei(umgebung: Umgebung) -> None:
    """Über der Grenze ist die Datei zu groß, der Speicher ist nicht voll: eigene Art, Grenze und Größe."""
    grenze = umgebung.bereich._e.hoechste_dateigroesse
    with pytest.raises(MarkdownCraftFehler) as fehler:
        await umgebung.bereich.schreibe_datei("gross.bin", b"x" * (grenze + 1), None)
    assert (fehler.value.art, fehler.value.status, fehler.value.pfad) == ("zu_gross", 413, "gross.bin")
    assert fehler.value.angaben == {"grenze": grenze, "groesse": grenze + 1}
    with pytest.raises(MarkdownCraftFehler) as text:
        await umgebung.bereich.schreibe_text("gross.md", "ä" * grenze, None, None, None)
    assert text.value.art == "zu_gross" and text.value.angaben == {"grenze": grenze, "groesse": 2 * grenze}


async def test_ereignisse_mit_seit(umgebung: Umgebung) -> None:
    b = umgebung.bereich
    await b.schreibe_text("a.md", "a\n", None, None, "Mac")
    mitte = b.fassung
    await b.schreibe_text("b.md", "b\n", None, None, "iPad")
    await b.ordner_anlegen("Ordner", "iPad")
    nach = b.protokoll.seit(mitte)
    assert nach is not None
    assert [(e.art, e.pfad, e.geraet) for e in nach] == [("neu", "b.md", "iPad"), ("neu", "Ordner", "iPad")]
    assert b.protokoll.seit(b.fassung) == []
    assert b.protokoll.seit(b.fassung + 5) is None  # aus der Zukunft: neu laden


async def test_papierkorb(umgebung: Umgebung) -> None:
    b = umgebung.bereich
    await b.schreibe_text("weg/Seite.md", "Inhalt\n", None, None, None)
    await b.schreibe_text("bleibt.md", "x\n", None, None, None)
    await b.in_papierkorb("weg", "Mac")
    assert [e.pfad for e in await b.baum()] == ["bleibt.md"]
    assert "weg/Seite.md" in umgebung.papierkorb_inhalt()
    assert umgebung.ereignisse()[-1].art == "entfernt"
    with pytest.raises(MarkdownCraftFehler) as fehler:
        await b.in_papierkorb("weg", "Mac")
    assert fehler.value.art == "nicht_gefunden"


async def test_ordner_verschieben(umgebung: Umgebung) -> None:
    b = umgebung.bereich
    await b.schreibe_text("Projekt/eins.md", "1\n", None, None, None)
    await b.schreibe_text("Projekt/tief/zwei.md", "2\n", None, None, None)
    await b.schreibe_text("Ziel/da.md", "da\n", None, None, None)
    await b.verschieben("Projekt", "Ziel/Projekt", "Mac")
    pfade = sorted(e.pfad for e in await b.baum() if e.art == "datei")
    assert pfade == ["Ziel/Projekt/eins.md", "Ziel/Projekt/tief/zwei.md", "Ziel/da.md"]
    assert (await b.lesen("Ziel/Projekt/tief/zwei.md")).daten == b"2\n"
    letztes = umgebung.ereignisse()[-1]
    assert (letztes.art, letztes.pfad, letztes.nach) == ("verschoben", "Projekt", "Ziel/Projekt")


async def test_verschieben_regeln(umgebung: Umgebung) -> None:
    b = umgebung.bereich
    await b.schreibe_text("A/x.md", "x\n", None, None, None)
    await b.schreibe_text("B.md", "b\n", None, None, None)
    with pytest.raises(MarkdownCraftFehler) as in_sich:
        await b.verschieben("A", "A/Unter", None)
    assert in_sich.value.art == "ungueltiger_name"
    with pytest.raises(MarkdownCraftFehler) as belegt:
        await b.verschieben("A/x.md", "B.md", None)
    assert belegt.value.art == "existiert_schon"
    await b.verschieben("B.md", "b.md", None)  # nur Schreibweise
    assert "b.md" in [e.pfad for e in await b.baum()]


async def test_kopieren(umgebung: Umgebung) -> None:
    b = umgebung.bereich
    await b.schreibe_text("Vorlage/seite.md", "Vorlage\n", None, None, None)
    await b.kopieren("Vorlage", "Kopie", None)
    assert (await b.lesen("Kopie/seite.md")).daten == b"Vorlage\n"
    assert (await b.lesen("Vorlage/seite.md")).daten == b"Vorlage\n"
    with pytest.raises(MarkdownCraftFehler):
        await b.kopieren("Vorlage", "Kopie", None)


async def test_ordner_anlegen_doppelt(umgebung: Umgebung) -> None:
    b = umgebung.bereich
    await b.ordner_anlegen("Neu/Tief", None)
    assert {"Neu", "Neu/Tief"} <= {e.pfad for e in await b.baum()}
    with pytest.raises(MarkdownCraftFehler) as fehler:
        await b.ordner_anlegen("Neu/Tief", None)
    assert fehler.value.art == "existiert_schon"


async def test_markdowncraft_ordner_bleibt_verborgen(umgebung: Umgebung) -> None:
    b = umgebung.bereich
    await b.schreibe_text(".klartext/einstellungen.json", "{}", None, None, None)
    await b.schreibe_text("sichtbar.md", "x\n", None, None, None)
    assert [e.pfad for e in await b.baum()] == ["sichtbar.md"]
    with pytest.raises(MarkdownCraftFehler):
        await b.in_papierkorb(".klartext", None)


async def test_fremde_aenderungen_einmal_eigene_nie(umgebung: Umgebung) -> None:
    b = umgebung.bereich
    eigene = await b.schreibe_text("eigen.md", "eigen\n", None, None, "Mac")
    await b.schreibe_text("eigen.md", "eigen 2\n", eigene.fassung, "eigen\n", "Mac")
    await b.verschieben("eigen.md", "umbenannt.md", "Mac")
    await umgebung.fremd_schreiben("fremd.md", "von außen\n".encode())
    await warte_bis(lambda: any(e.pfad == "fremd.md" for e in umgebung.fremde()))
    await asyncio.sleep(0.3)  # weitere Abgleiche abwarten: es darf nichts mehr dazukommen
    assert [(e.art, e.pfad) for e in umgebung.fremde()] == [("neu", "fremd.md")]
    await umgebung.fremd_schreiben("fremd.md", "von außen, geändert\n".encode())
    await warte_bis(lambda: len(umgebung.fremde()) == 2)
    assert umgebung.fremde()[-1].art == "geaendert"
    gelesen = await b.lesen("fremd.md")
    antwort = await b.schreibe_text("fremd.md", "von MarkdownCraft\n", gelesen.fassung, gelesen.daten.decode(), "Mac")
    assert not antwort.zusammengefuehrt
    await asyncio.sleep(0.3)
    assert len(umgebung.fremde()) == 2


# ---- Ganze Bereiche: Papierkorb und Wiederherstellen ----


async def _strom_sammeln(b: Bereich, seit: int) -> list[str]:
    """Liest einen Ereignisstrom bis zu seinem Ende (höchstens 3 s)."""
    teile: list[str] = []

    async def lesen() -> None:
        async for teil in sse_strom(b.protokoll, seit, 0.5):
            teile.append(teil)

    await asyncio.wait_for(lesen(), 3)
    return teile


async def test_bereich_in_papierkorb_und_zurueck(umgebung: Umgebung) -> None:
    v, b = umgebung.verwaltung, umgebung.bereich
    await b.schreibe_text("Seite.md", BASIS, None, None, "Mac")
    folgen = await v.folgen(b.id)
    assert (folgen.id, folgen.name, folgen.fassung) == (b.id, "Notizen", b.fassung)
    assert folgen.papierkorb_art == ("cloud" if umgebung.art == "cloud" else "ordner")
    assert folgen.ort.endswith("Notizen")
    strom = asyncio.create_task(_strom_sammeln(b, b.fassung))
    await asyncio.sleep(0.05)
    weg = await v.in_papierkorb(b.id, folgen.fassung, "iPad")
    assert (weg.id, weg.speicher, weg.name) == (b.lokal, umgebung.art, "Notizen") and weg.geloescht > 0
    ende = await strom
    assert ende[-1].startswith("event: bereich_entfernt\n") and '"geraet":"iPad"' in ende[-1] and '"von_aussen":false' in ende[-1]
    with pytest.raises(MarkdownCraftFehler) as fehler:
        await v.hole(b.id)
    assert fehler.value.art == "bereich_weg" and fehler.value.status == 410
    assert b.id not in [x.id for x in await v.alle()]
    assert [(x.id, x.speicher) for x in await v.im_papierkorb()] == [(b.lokal, umgebung.art)]

    zurueck = await v.wiederherstellen(b.id)
    assert zurueck.id == b.id and zurueck.name == "Notizen"
    assert (await zurueck.lesen("Seite.md")).daten.decode() == BASIS
    assert zurueck.protokoll.seit(folgen.fassung)[0].art == "neu_laden"  # type: ignore[index]
    assert await v.im_papierkorb() == []


async def test_veraltete_vorschau_loescht_nichts(umgebung: Umgebung) -> None:
    v, b = umgebung.verwaltung, umgebung.bereich
    folgen = await v.folgen(b.id)
    await b.schreibe_text("Neu.md", "neu\n", None, None, "Mac")
    with pytest.raises(MarkdownCraftFehler) as fehler:
        await v.in_papierkorb(b.id, folgen.fassung, "iPad")
    assert fehler.value.art == "konflikt" and "deshalb ist nichts gelöscht" in fehler.value.meldung
    assert await v.hole(b.id) is b
    assert (await b.lesen("Neu.md")).daten == b"neu\n"
    await b.schreibe_text("Noch.md", "noch\n", None, None, "Mac")  # der Bereich folgt und schreibt weiter
    assert await v.im_papierkorb() == []


async def test_wiederherstellen_bei_belegtem_namen(umgebung: Umgebung) -> None:
    v, b = umgebung.verwaltung, umgebung.bereich
    await v.in_papierkorb(b.id, (await v.folgen(b.id)).fassung, None)
    await umgebung.fremd_bereich_anlegen("Notizen")
    zurueck = await v.wiederherstellen(b.id)
    assert zurueck.id == b.id and zurueck.name != "Notizen" and zurueck.name.startswith("Notizen ")
    assert sorted(x.name for x in await v.alle()) == sorted(["Notizen", zurueck.name])


async def test_von_aussen_geloescht_endet_ohne_warnschleife(umgebung: Umgebung, caplog: pytest.LogCaptureFixture) -> None:
    v, b = umgebung.verwaltung, umgebung.bereich
    strom = asyncio.create_task(_strom_sammeln(b, b.fassung))
    await asyncio.sleep(0.05)
    with caplog.at_level(logging.INFO):
        await umgebung.fremd_bereich_loeschen()
        ende = await strom
        await asyncio.sleep(0.3)  # länger als folgen_wiederholen_s: keine weiteren Versuche
    assert ende[-1].startswith("event: bereich_entfernt\n") and '"von_aussen":true' in ende[-1]
    assert not any("Neuer Versuch" in r.getMessage() for r in caplog.records)
    with pytest.raises(MarkdownCraftFehler) as fehler:
        await v.hole(b.id)
    assert fehler.value.art == "bereich_weg"


async def test_schreiben_in_geloeschten_bereich_ist_bereich_weg(umgebung: Umgebung) -> None:
    v, b = umgebung.verwaltung, umgebung.bereich
    await v.in_papierkorb(b.id, (await v.folgen(b.id)).fassung, None)
    with pytest.raises(MarkdownCraftFehler) as fehler:
        await b.schreibe_text("Spaet.md", "zu spät\n", None, None, "Mac")  # hielt den Bereich noch vor dem Löschen
    assert fehler.value.art == "bereich_weg"
