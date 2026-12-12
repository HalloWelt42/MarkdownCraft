"""Ordner-Speicher (NAS) in tmp_path: Kennung, atomares Schreiben, Fassung, Papierkorb, Abfrage von außen."""

from __future__ import annotations

import json
import os
import re
import shutil
from datetime import UTC, datetime
from pathlib import Path

import pytest
from conftest import einstellungen_fuer, warte_bis

from markdowncraft_sync.bereiche import Bereichsverwaltung
from markdowncraft_sync.fehler import MarkdownCraftFehler
from markdowncraft_sync.ordner_speicher import OrdnerSpeicher, papierkorb_stempel, stempel_zeit
from markdowncraft_sync.speicher import StandVeraltet


def _speicher(wurzel: Path, eingehaengt: bool = False) -> OrdnerSpeicher:
    return OrdnerSpeicher("nas", "NAS", wurzel, 0.05, muss_eingehaengt_sein=eingehaengt)


async def test_kennung_bleibt_beim_umbenennen(tmp_path: Path) -> None:
    (tmp_path / "Vorhanden").mkdir()
    speicher = _speicher(tmp_path)
    [vorhanden] = await speicher.bereiche()
    datei = tmp_path / "Vorhanden" / ".klartext" / "bereich.json"
    assert json.loads(datei.read_text())["id"] == vorhanden.id
    umbenannt = await speicher.bereich_umbenennen(vorhanden.id, "Neuer Name")
    assert umbenannt.id == vorhanden.id
    os.rename(tmp_path / "Neuer Name", tmp_path / "Von außen umbenannt")
    assert [(b.id, b.name) for b in await speicher.bereiche()] == [(vorhanden.id, "Von außen umbenannt")]
    with pytest.raises(MarkdownCraftFehler) as doppelt:
        await speicher.bereich_anlegen("Von außen umbenannt")
    assert doppelt.value.art == "existiert_schon"


async def test_atomar_und_fassung(tmp_path: Path) -> None:
    speicher = _speicher(tmp_path)
    b = await speicher.bereich_anlegen("B")
    f1 = await speicher.schreiben(b.id, "a.md", b"eins", None)
    assert re.fullmatch(r"[0-9a-f]+-[0-9a-f]+", f1)
    with pytest.raises(StandVeraltet):
        await speicher.schreiben(b.id, "a.md", b"zwei", None)
    with pytest.raises(StandVeraltet):
        await speicher.schreiben(b.id, "a.md", b"zwei", "0-0")
    f2 = await speicher.schreiben(b.id, "a.md", b"zwei!", f1)
    assert f2 != f1 and await speicher.fassung(b.id, "a.md") == f2
    assert sorted(p.name for p in (tmp_path / "B").iterdir()) == [".klartext", "a.md"]  # keine Zwischendatei


async def test_papierkorb_mit_zeitstempel(tmp_path: Path) -> None:
    speicher = _speicher(tmp_path)
    b = await speicher.bereich_anlegen("B")
    await speicher.schreiben(b.id, "Ordner/x.md", b"x", None)
    await speicher.papierkorb(b.id, "Ordner")
    [stempel] = list((tmp_path / "B" / ".klartext" / "papierkorb").iterdir())
    assert re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z", stempel.name)
    assert (stempel / "Ordner" / "x.md").read_bytes() == b"x"
    await speicher.schreiben(b.id, "Ordner/x.md", b"y", None)
    await speicher.papierkorb(b.id, "Ordner")  # gleiche Millisekunde oder nicht: nichts wird überschrieben
    assert len(list((tmp_path / "B" / ".klartext" / "papierkorb").rglob("x.md"))) == 2


async def test_nicht_eingehaengt_ist_nicht_erreichbar(tmp_path: Path) -> None:
    speicher = _speicher(tmp_path / "nas", eingehaengt=True)
    zustand = await speicher.zustand()
    assert not zustand.erreichbar
    (tmp_path / "nas").mkdir()
    zustand = await speicher.zustand()
    assert not zustand.erreichbar and "eingehängt" in zustand.meldung
    with pytest.raises(MarkdownCraftFehler) as fehler:
        await speicher.bereiche()
    assert fehler.value.status == 503


async def test_fremd_geloeschter_ordner_einmal_gemeldet(tmp_path: Path) -> None:
    (tmp_path / "nas").mkdir()
    speicher = _speicher(tmp_path / "nas")
    v = Bereichsverwaltung(einstellungen_fuer(tmp_path), [speicher])
    await v.starten()
    try:
        b = await v.anlegen("nas", "B")
        await b.schreibe_text("Ordner/a.md", "a\n", None, None, None)
        await b.schreibe_text("Ordner/b.md", "b\n", None, None, None)
        await b.folgt.wait()
        shutil.rmtree(tmp_path / "nas" / "B" / "Ordner")
        await warte_bis(lambda: any(e.von_aussen for e in b.protokoll.seit(0) or []))
        fremde = [(e.art, e.pfad) for e in b.protokoll.seit(0) or [] if e.von_aussen]
        assert fremde == [("entfernt", "Ordner")]
    finally:
        await v.anhalten()


async def test_bereich_im_papierkorb_der_wurzel(tmp_path: Path) -> None:
    speicher = _speicher(tmp_path)
    b = await speicher.bereich_anlegen("B")
    await speicher.schreiben(b.id, "a.md", b"a", None)
    weg = await speicher.bereich_in_papierkorb(b.id)
    [fach] = list((tmp_path / ".klartext" / "papierkorb").iterdir())
    assert re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z", fach.name)
    assert stempel_zeit(fach.name) == weg.geloescht
    assert weg.ort == str(fach / "B")
    assert json.loads((fach / "B" / ".klartext" / "bereich.json").read_text())["id"] == b.id
    assert (fach / "B" / "a.md").read_bytes() == b"a"
    assert await speicher.bereiche() == []  # der Punktordner der Wurzel ist kein Bereich
    assert [x.id for x in await speicher.bereiche_im_papierkorb()] == [b.id]
    folgen = await speicher.bereich_folgen((await speicher.bereich_anlegen("C")).id)
    assert folgen.papierkorb_ort == str(tmp_path / ".klartext" / "papierkorb")
    zurueck = await speicher.bereich_wiederherstellen(b.id)
    assert (zurueck.id, zurueck.name) == (b.id, "B")
    assert not fach.exists() and (tmp_path / "B" / "a.md").read_bytes() == b"a"


def test_stempel_rundlauf() -> None:
    zeit = datetime(2026, 12, 2, 9, 8, 7, 654_000, tzinfo=UTC)
    stempel = papierkorb_stempel(zeit)
    assert stempel_zeit(stempel) == int(zeit.timestamp() * 1000)
    assert stempel_zeit(f"{stempel}-2") == stempel_zeit(stempel)
    assert stempel_zeit("kein Stempel") is None
