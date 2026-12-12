"""Cloud-Speicher: Wurzel aus ich().zweig, Journal, Lücke, fremde Verschiebungen, echte Klasse über MockTransport."""

from __future__ import annotations

from pathlib import Path

import httpx
import pytest
from appkern.kellerwolke import Kellerwolke as Cloud, ZuGross
from attrappe import CloudAttrappe, http_fassade
from conftest import einstellungen_fuer, warte_bis

from markdowncraft_sync.bereiche import Bereichsverwaltung
from markdowncraft_sync.fehler import MarkdownCraftFehler
from markdowncraft_sync.cloud_speicher import CloudSpeicher
from markdowncraft_sync.speicher import StandVeraltet


async def _verwaltung(tmp_path: Path, attrappe: CloudAttrappe) -> Bereichsverwaltung:
    v = Bereichsverwaltung(einstellungen_fuer(tmp_path), [CloudSpeicher("cloud", "Cloud", attrappe)])
    await v.starten()
    return v


async def test_wurzel_ist_der_zweig_der_app(tmp_path: Path) -> None:
    attrappe = CloudAttrappe()
    v = await _verwaltung(tmp_path, attrappe)
    try:
        b = await v.anlegen("cloud", "Notizen")
        assert b.id == f"cloud:{b.lokal}"
        assert (await attrappe.knoten(b.lokal)).pfad == "Apps/MarkdownCraft/Notizen"
        await attrappe.ordner("Apps/MarkdownCraft/Von außen")
        namen = [x.name for x in await v.alle()]
        assert namen == ["Notizen", "Von außen"]
        with pytest.raises(MarkdownCraftFehler) as doppelt:
            await v.anlegen("cloud", "notizen")
        assert doppelt.value.art == "existiert_schon"
        umbenannt = await v.umbenennen(b.id, "Tagebuch")
        assert umbenannt.id == b.id and umbenannt.name == "Tagebuch"
        await umbenannt.schreibe_text("a.md", "a\n", None, None, None)
        assert await attrappe.finden("Apps/MarkdownCraft/Tagebuch/a.md") is not None
    finally:
        await v.anhalten()


async def test_fremd_verschoben_und_geloescht(tmp_path: Path) -> None:
    attrappe = CloudAttrappe()
    v = await _verwaltung(tmp_path, attrappe)
    try:
        b = await v.anlegen("cloud", "Notizen")
        await b.folgt.wait()
        await b.schreibe_text("Ordner/Seite.md", "x\n", None, None, None)
        seite = await attrappe.finden("Apps/MarkdownCraft/Notizen/Ordner/Seite.md")
        wurzel = await attrappe.finden("Apps/MarkdownCraft/Notizen")
        assert seite and wurzel
        await attrappe.umziehen(seite.id, wurzel.id, "Oben.md")
        await warte_bis(lambda: any(e.art == "verschoben" and e.von_aussen for e in b.protokoll.seit(0) or []))
        verschoben = [e for e in b.protokoll.seit(0) or [] if e.art == "verschoben"][-1]
        assert (verschoben.pfad, verschoben.nach) == ("Ordner/Seite.md", "Oben.md")
        await attrappe.loeschen(seite.id)
        await warte_bis(lambda: any(e.art == "entfernt" and e.von_aussen for e in b.protokoll.seit(0) or []))
        assert [e.pfad for e in await b.baum()] == ["Ordner"]
        aussen = await attrappe.ordner("Apps/MarkdownCraft/Ablage/Hinein")
        await attrappe.schreiben("Apps/MarkdownCraft/Ablage/Hinein/mit.md", b"mit\n", nur_neu=True)
        await attrappe.umziehen(aussen.id, wurzel.id)
        await warte_bis(lambda: "Hinein/mit.md" in [e.pfad for e in b.speicher._baeume[b.lokal].eintraege()])
    finally:
        await v.anhalten()


async def test_luecke_im_journal_heisst_neu_laden(tmp_path: Path) -> None:
    attrappe = CloudAttrappe()
    v = await _verwaltung(tmp_path, attrappe)
    try:
        b = await v.anlegen("cloud", "Notizen")
        await b.folgt.wait()
        await b.schreibe_text("a.md", "a\n", None, None, None)
        attrappe.journal_kuerzen()
        await attrappe.fremd_schreiben("Apps/MarkdownCraft/Notizen/b.md", b"b\n")
        await warte_bis(lambda: any(e.art == "neu_laden" for e in b.protokoll.seit(0) or []), 5)
        await warte_bis(lambda: "b.md" in [e.pfad for e in b.speicher._baeume[b.lokal].eintraege()], 5)
    finally:
        await v.anhalten()


async def test_neustart_meldet_neu_laden(tmp_path: Path) -> None:
    attrappe = CloudAttrappe()
    v = await _verwaltung(tmp_path, attrappe)
    b = await v.anlegen("cloud", "Notizen")
    await b.schreibe_text("a.md", "a\n", None, None, None)
    vorher = b.fassung
    await v.anhalten()
    v2 = await _verwaltung(tmp_path, attrappe)
    try:
        b2 = await v2.hole(b.id)
        assert b2.fassung == vorher + 1
        assert b2.protokoll.seit(vorher)[0].art == "neu_laden"  # type: ignore[index]
    finally:
        await v2.anhalten()


async def test_echte_klasse_ueber_mocktransport(tmp_path: Path) -> None:
    """Die echte Cloud-Klasse gegen die HTTP-Fassade: If-Match, 412 und Fehlerarten kommen richtig an."""
    attrappe = CloudAttrappe()
    client = httpx.AsyncClient(transport=http_fassade(attrappe))
    kw = Cloud("http://cloud.test", "probe-schluessel", client=client, geduld_s=0)
    speicher = CloudSpeicher("cloud", "Cloud", kw)
    try:
        info = await speicher.bereich_anlegen("Notizen")
        assert (await attrappe.knoten(info.id)).pfad == "Apps/MarkdownCraft/Notizen"
        fassung = await speicher.schreiben(info.id, "Ordner/a.md", b"eins\n", None)
        gelesen = await speicher.lesen(info.id, "Ordner/a.md")
        assert gelesen is not None and gelesen.daten == b"eins\n" and gelesen.fassung == fassung
        with pytest.raises(StandVeraltet):
            await speicher.schreiben(info.id, "Ordner/a.md", b"zwei\n", "falsch")
        with pytest.raises(StandVeraltet):
            await speicher.schreiben(info.id, "Ordner/a.md", b"zwei\n", None)
        neu = await speicher.schreiben(info.id, "Ordner/a.md", b"zwei\n", fassung)
        assert neu != fassung
        await speicher.verschieben(info.id, "Ordner", "Umbenannt")
        await speicher.kopieren(info.id, "Umbenannt", "Kopie")
        await speicher.papierkorb(info.id, "Umbenannt")
        assert [e.pfad for e in await speicher.baum(info.id)] == ["Kopie", "Kopie/a.md"]
        assert attrappe.im_papierkorb() == ["Apps/MarkdownCraft/Notizen/Umbenannt", "Apps/MarkdownCraft/Notizen/Umbenannt/a.md"]
        with pytest.raises(MarkdownCraftFehler) as belegt:
            await speicher.ordner_anlegen(info.id, "Kopie")
        assert belegt.value.art == "existiert_schon"
        assert (await speicher.zustand()).erreichbar
    finally:
        await client.aclose()


async def test_zu_gross_fuer_die_cloud(tmp_path: Path) -> None:
    """Nimmt die Cloud eine Datei als zu groß nicht an (413), ist ihr Speicher nicht voll."""
    attrappe = CloudAttrappe()
    v = await _verwaltung(tmp_path, attrappe)
    try:
        b = await v.anlegen("cloud", "Notizen")

        async def zu_gross(*_: object, **__: object) -> None:
            raise ZuGross("Datei über der Grenze", 413)

        attrappe.schreiben = zu_gross  # type: ignore[method-assign]
        with pytest.raises(MarkdownCraftFehler) as fehler:
            await b.schreibe_datei("bild.png", b"x", None)
        assert (fehler.value.art, fehler.value.status, fehler.value.pfad) == ("zu_gross", 413, "bild.png")
        # Keine Grenze (die Cloud nennt sie nicht), aber wer ablehnt: Die App nennt den richtigen Speicher.
        assert fehler.value.angaben == {"speicher": "Cloud"} and "zu groß für die Cloud" in fehler.value.meldung
    finally:
        await v.anhalten()


async def test_voll_ist_ablage_voll() -> None:
    """Ist der Speicher der Cloud voll (507), ist das `ablage_voll` mit 507, nicht `unbekannt`: Mit
    `unbekannt` sendete jedes Gerät seine Änderung immer wieder. Die echte Klasse kennt für 507 keine eigene Art."""
    attrappe = CloudAttrappe()
    fassade = http_fassade(attrappe)

    async def voll(anfrage: httpx.Request) -> httpx.Response:
        if anfrage.method == "PUT":
            return httpx.Response(507, json={"detail": "Kein Platz mehr"})
        return await fassade.handle_async_request(anfrage)

    client = httpx.AsyncClient(transport=httpx.MockTransport(voll))
    speicher = CloudSpeicher("cloud", "Cloud", Cloud("http://cloud.test", "probe-schluessel", client=client, geduld_s=0))
    try:
        info = await speicher.bereich_anlegen("Notizen")
        for pfad, stand in (("neu.md", None), ("Ordner/auch.md", None)):
            with pytest.raises(MarkdownCraftFehler) as fehler:
                await speicher.schreiben(info.id, pfad, b"eins\n", stand)
            assert (fehler.value.art, fehler.value.status, fehler.value.pfad) == ("ablage_voll", 507, pfad)
            assert "Cloud ist voll (Kein Platz mehr)" in fehler.value.meldung
        assert not [e.pfad for e in await speicher.baum(info.id) if e.pfad.endswith(".md")]
        assert (await speicher.zustand()).erreichbar
    finally:
        await client.aclose()


async def test_nicht_erreichbar_ist_503(tmp_path: Path) -> None:
    def weg(_: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("keine Verbindung")

    client = httpx.AsyncClient(transport=httpx.MockTransport(weg))
    speicher = CloudSpeicher("cloud", "Cloud", Cloud("http://kw.test", "s", client=client, geduld_s=0))
    try:
        zustand = await speicher.zustand()
        assert not zustand.erreichbar and "nicht" in zustand.meldung
        with pytest.raises(MarkdownCraftFehler) as fehler:
            await speicher.bereiche()
        assert fehler.value.status == 503
    finally:
        await client.aclose()


async def test_bereich_gesperrt_bleibt_und_folgen_zeigen_links(tmp_path: Path) -> None:
    attrappe = CloudAttrappe()
    v = await _verwaltung(tmp_path, attrappe)
    try:
        b = await v.anlegen("cloud", "Notizen")
        await b.schreibe_text("Seite.md", "x\n", None, None, None)
        attrappe.folgen = {
            "folgen": [{"id": "1", "name": "Seite.md", "art": "verweis", "pfad": "Apps/Fotos/Seite.md"}],
            "verborgen": 2,
        }
        folgen = await v.folgen(b.id)
        assert folgen.ort == "Apps/MarkdownCraft/Notizen"
        assert [(m.pfad, m.art) for m in folgen.mitgenommen] == [("Apps/Fotos/Seite.md", "verweis")]
        assert folgen.verborgen == 2
        attrappe.sperre_setzen("Apps/MarkdownCraft/Notizen/Seite.md")
        with pytest.raises(MarkdownCraftFehler) as fehler:
            await v.in_papierkorb(b.id, folgen.fassung, None)
        assert fehler.value.art == "keine_berechtigung" and "Notizen" in fehler.value.meldung
        assert await v.hole(b.id) is b and attrappe.im_papierkorb() == []
        await b.schreibe_text("Danach.md", "y\n", None, None, None)  # folgt weiter
    finally:
        await v.anhalten()


async def test_bereich_papierkorb_ueber_mocktransport(tmp_path: Path) -> None:
    """Die neuen Wege der echten Klasse (Papierkorb, Wiederherstellen, Löschfolgen) gegen die HTTP-Fassade."""
    attrappe = CloudAttrappe()
    client = httpx.AsyncClient(transport=http_fassade(attrappe))
    kw = Cloud("http://cloud.test", "probe-schluessel", client=client, geduld_s=0)
    speicher = CloudSpeicher("cloud", "Cloud", kw)
    try:
        info = await speicher.bereich_anlegen("Notizen")
        await speicher.schreiben(info.id, "Ordner/a.md", b"eins\n", None)
        folgen = await speicher.bereich_folgen(info.id)
        assert (folgen.ort, folgen.mitgenommen, folgen.verborgen) == ("Apps/MarkdownCraft/Notizen", [], 0)
        weg = await speicher.bereich_in_papierkorb(info.id)
        assert weg.id == info.id and not await speicher.bereich_da(info.id)
        assert [b.id for b in await speicher.bereiche()] == []
        assert [(b.id, b.name) for b in await speicher.bereiche_im_papierkorb()] == [(info.id, "Notizen")]
        await speicher.bereich_anlegen("Notizen")
        zurueck = await speicher.bereich_wiederherstellen(info.id)
        assert zurueck.id == info.id and zurueck.name == "Notizen (wiederhergestellt)"
        assert [e.pfad for e in await speicher.baum(info.id)] == ["Ordner", "Ordner/a.md"]
        with pytest.raises(MarkdownCraftFehler) as fehler:
            await speicher.bereich_wiederherstellen(info.id)
        assert fehler.value.art == "nicht_gefunden"
    finally:
        await client.aclose()
