"""Buchseiten aus BücherFreunde: Speicher, Bereich und Anbindung gegen eine Attrappe."""

from __future__ import annotations

from collections.abc import AsyncIterator
from pathlib import Path

import httpx
import pytest
from attrappe_buecherfreunde import ADRESSE, SCHLUESSEL, BuecherFreundeAttrappe, fassung
from conftest import einstellungen_fuer, warte_bis
from fastapi import FastAPI

from markdowncraft_sync.anbindungen import Anbindungen, anbindungs_wege
from markdowncraft_sync.anbindungen.buecherfreunde import BuecherFreunde
from markdowncraft_sync.api import speicher_aus
from markdowncraft_sync.bereiche import Bereich, Bereichsverwaltung
from markdowncraft_sync.buecherfreunde import BuecherFreundeZugang
from markdowncraft_sync.buecherfreunde_speicher import BEREICH, BuecherFreundeSpeicher
from markdowncraft_sync.fehler import MarkdownCraftFehler
from markdowncraft_sync.speicher import StandVeraltet

SEITE = "Mathe 5/Seite 47 2026-12-24.handschrift.svg"


def zugang_zu(attrappe: BuecherFreundeAttrappe) -> BuecherFreundeZugang:
    return BuecherFreundeZugang(ADRESSE, SCHLUESSEL, zeitgrenze_s=5, pruefen_s=1, transport=attrappe.transport())


@pytest.fixture
def attrappe() -> BuecherFreundeAttrappe:
    a = BuecherFreundeAttrappe()
    a.legen("n1", SEITE, b"<svg>eins</svg>")
    return a


@pytest.fixture
def speicher(attrappe: BuecherFreundeAttrappe, tmp_path: Path) -> BuecherFreundeSpeicher:
    return BuecherFreundeSpeicher(zugang_zu(attrappe), tmp_path / "beiwerk", bereich_name="Buchseiten", abfrage_s=0.05)


@pytest.fixture
async def bereich(speicher: BuecherFreundeSpeicher, tmp_path: Path) -> AsyncIterator[Bereich]:
    v = Bereichsverwaltung(einstellungen_fuer(tmp_path), [speicher])
    await v.starten()
    [b] = [b for b in v._bereiche.values()]
    yield b
    await v.anhalten()


async def test_baum_mit_ordner_je_buch(speicher: BuecherFreundeSpeicher) -> None:
    baum = {e.pfad: e for e in await speicher.baum(BEREICH)}
    assert set(baum) == {"Mathe 5", SEITE}
    assert baum["Mathe 5"].art == "ordner" and baum[SEITE].fassung == fassung(b"<svg>eins</svg>")
    assert await speicher.art(BEREICH, "Mathe 5") == "ordner" and await speicher.art(BEREICH, "Nichts") is None


async def test_schreiben_nur_auf_die_erwartete_fassung(speicher: BuecherFreundeSpeicher, attrappe: BuecherFreundeAttrappe) -> None:
    gelesen = await speicher.lesen(BEREICH, SEITE)
    assert gelesen is not None
    neu = await speicher.schreiben(BEREICH, SEITE, b"<svg>zwei</svg>", gelesen.fassung)
    assert attrappe.blaetter["n1"].inhalt == b"<svg>zwei</svg>" and await speicher.fassung(BEREICH, SEITE) == neu
    with pytest.raises(StandVeraltet):
        await speicher.schreiben(BEREICH, SEITE, b"<svg>drei</svg>", gelesen.fassung)
    with pytest.raises(StandVeraltet):
        await speicher.schreiben(BEREICH, SEITE, b"<svg>drei</svg>", None)


async def test_eben_entstandenes_blatt_ist_sofort_da(speicher: BuecherFreundeSpeicher, attrappe: BuecherFreundeAttrappe) -> None:
    await speicher.baum(BEREICH)
    attrappe.legen("n2", "Mathe 5/Seite 48 2026-12-24.handschrift.svg", b"<svg/>")
    assert await speicher.lesen(BEREICH, "Mathe 5/Seite 48 2026-12-24.handschrift.svg") is not None


async def test_papierkorb_und_spaetes_schreiben(speicher: BuecherFreundeSpeicher, attrappe: BuecherFreundeAttrappe) -> None:
    await speicher.papierkorb(BEREICH, "Mathe 5")
    assert attrappe.blaetter["n1"].geloescht_am and await speicher.baum(BEREICH) == []
    await speicher.schreiben(BEREICH, SEITE, b"<svg>spaet</svg>", None)  # ein Gerät ohne Netz schrieb noch darauf
    assert attrappe.blaetter["n1"].geloescht_am is None and attrappe.blaetter["n1"].inhalt == b"<svg>spaet</svg>"


async def test_was_buecherfreunde_gehoert_bleibt(speicher: BuecherFreundeSpeicher) -> None:
    for versuch in (
        speicher.schreiben(BEREICH, "Mathe 5/Neu.md", b"x", None),
        speicher.verschieben(BEREICH, SEITE, "Anders.handschrift.svg"),
        speicher.kopieren(BEREICH, SEITE, "Kopie.handschrift.svg"),
        speicher.ordner_anlegen(BEREICH, "Ordner"),
        speicher.bereich_anlegen("Mehr"),
        speicher.bereich_umbenennen(BEREICH, "Anders"),
        speicher.bereich_in_papierkorb(BEREICH),
    ):
        with pytest.raises(MarkdownCraftFehler) as f:
            await versuch
        assert f.value.art == "keine_berechtigung"


async def test_beiwerk_bleibt_beim_dienst(speicher: BuecherFreundeSpeicher, attrappe: BuecherFreundeAttrappe, tmp_path: Path) -> None:
    f1 = await speicher.schreiben(BEREICH, ".klartext/reihenfolge.json", b"{}", None)
    assert await speicher.fassung(BEREICH, ".klartext/reihenfolge.json") == f1
    gelesen = await speicher.lesen(BEREICH, ".klartext/reihenfolge.json")
    assert gelesen is not None and gelesen.daten == b"{}"
    assert await speicher.verdraengt_ablegen(BEREICH, SEITE, b"alt")
    assert len(attrappe.blaetter) == 1 and any((tmp_path / "beiwerk").rglob("reihenfolge.json"))
    assert ".klartext" not in {e.pfad.split("/")[0] for e in await speicher.baum(BEREICH)}


async def test_aenderung_im_buch_erreicht_die_geraete(bereich: Bereich, attrappe: BuecherFreundeAttrappe) -> None:
    await bereich.baum()
    gemeldet: list[tuple[str, str]] = []
    bisher = bereich.protokoll.melden

    def melden(art: str, pfad: str, *rest: object, **mehr: object) -> object:
        gemeldet.append((art, pfad))
        return bisher(art, pfad, *rest, **mehr)  # type: ignore[arg-type]

    bereich.protokoll.melden = melden  # type: ignore[method-assign, assignment]
    attrappe.legen("n2", "Mathe 5/Seite 48 2026-12-24.handschrift.svg", b"<svg/>")
    await warte_bis(lambda: ("neu", "Mathe 5/Seite 48 2026-12-24.handschrift.svg") in gemeldet)
    gelesen = await bereich.speicher.lesen(BEREICH, SEITE)
    assert gelesen is not None
    async with bereich.sperre:
        await bereich.speicher.schreiben(BEREICH, SEITE, b"<svg>eigen</svg>", gelesen.fassung)
    attrappe.blaetter["n2"].geloescht_am = "2026-12-24T11:00:00Z"
    await warte_bis(lambda: ("entfernt", "Mathe 5/Seite 48 2026-12-24.handschrift.svg") in gemeldet)
    assert ("geaendert", SEITE) not in gemeldet  # der eigene Strich ist keine fremde Änderung


async def test_nicht_erreichbar_verliert_nichts(speicher: BuecherFreundeSpeicher, attrappe: BuecherFreundeAttrappe) -> None:
    gelesen = await speicher.lesen(BEREICH, SEITE)
    assert gelesen is not None
    attrappe.erreichbar = False
    with pytest.raises(MarkdownCraftFehler) as f:
        await speicher.schreiben(BEREICH, SEITE, b"<svg>zwei</svg>", gelesen.fassung)
    assert f.value.status == 503 and "BücherFreunde" in f.value.meldung
    zustand = await speicher.zustand()
    assert zustand.erreichbar is False and zustand.fremd


async def test_anbindung_zustand_und_seitenbild(attrappe: BuecherFreundeAttrappe) -> None:
    a = BuecherFreunde(zugang_zu(attrappe))
    assert (await a.pruefen()).bereit and "1 Buchseite" in a.info().meldung
    app = FastAPI()
    app.include_router(anbindungs_wege(Anbindungen([a], 0)))
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://dienst") as client:
        r = await client.get("/api/v1/anbindungen/buecherfreunde/seite/7/47", params={"breite": 900})
        assert r.status_code == 200 and r.headers["content-type"] == "image/webp" and "immutable" in r.headers["cache-control"]
        assert (await client.get(r.request.url, headers={"If-None-Match": r.headers["etag"]})).status_code == 304
    attrappe.nimmt_an = False
    info = await a.pruefen()
    assert info.erreichbar and not info.bereit and "darf keine Buchseiten" in info.meldung
    leer = BuecherFreunde(BuecherFreundeZugang("", "", zeitgrenze_s=1, pruefen_s=1))
    assert "MARKDOWNCRAFT_BUECHERFREUNDE_ADRESSE" in (await leer.pruefen()).meldung


async def test_textstellen_mit_adresse_im_buch(attrappe: BuecherFreundeAttrappe) -> None:
    a = BuecherFreunde(zugang_zu(attrappe))
    app = FastAPI()
    app.include_router(anbindungs_wege(Anbindungen([a], 0)))
    weg = "/api/v1/anbindungen/buecherfreunde/textstellen"
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://dienst") as client:
        assert [t["id"] for t in (await client.get(weg)).json()] == [4, 3, 2]
        [t] = (await client.get(weg, params={"q": "deich vortrag"})).json()
        assert t["adresse"] == f"{ADRESSE}/book/12/read?page=47" and "weg" not in t
    attrappe.nimmt_an = False
    with pytest.raises(MarkdownCraftFehler) as f:
        await zugang_zu(attrappe).textstellen("", 5)
    assert f.value.art == "keine_berechtigung"


async def test_textstellen_ohne_buecherfreunde_reden_nicht_von_aenderungen() -> None:
    def weg(anfrage: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("weg", request=anfrage)

    zugang = BuecherFreundeZugang(ADRESSE, SCHLUESSEL, zeitgrenze_s=1, pruefen_s=1, transport=httpx.MockTransport(weg))
    with pytest.raises(MarkdownCraftFehler) as f:
        await zugang.textstellen("", 5)
    assert f.value.meldung.endswith("Es wurde nichts geholt.") and "Änderung" not in f.value.meldung


def test_speicher_nur_mit_adresse(tmp_path: Path) -> None:
    assert speicher_aus(einstellungen_fuer(tmp_path)) == []
    [s] = speicher_aus(einstellungen_fuer(tmp_path, buecherfreunde_adresse=ADRESSE + "/", cloud_schluessel=SCHLUESSEL))
    assert s.kennung == "buecherfreunde"
