"""Dienstkarten gegen die Attrappe der drei eigenen Dienste: keine echten Abrufe.

Geprüft werden Zustand und Lampe je Dienst (bereit, abgewiesen, ohne Freigabe, nicht erreichbar), die Suche samt
kleinen Bildern, das Erkennen einer Adresse, die Ablage unter `.klartext/vorschau/` mit dem Schlüssel des Links und
dass MarkdownCraft bei den Diensten nur liest.
"""

from __future__ import annotations

import asyncio
import io
import json
import re
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path

import httpx
import pytest
from attrappe_dienste import BILDARCHIV, CLOUD, SCHLUESSEL, VIDEOARCHIV, DiensteAttrappe
from conftest import einstellungen_fuer
from fastapi import FastAPI
from PIL import Image

from markdowncraft_sync.anbindungen import anbindungen_aus
from markdowncraft_sync.anbindungen.dienstkarten import format_aus, gleicher_ursprung, pfad_nach, zahl
from markdowncraft_sync.anbindungen.cloud_dateien import ALLES_LESEN
from markdowncraft_sync.api import erzeuge_app
from markdowncraft_sync.ordner_speicher import OrdnerSpeicher
from markdowncraft_sync.vorschau.ablage import Dienstvorschau, KartenAngaben, schluessel

BILD_ID = "6f1c2a4e-9b0d-4c3e-8a71-2d5f6e7a8b90"
OHNE_TITEL_ID = "0a9b8c7d-6e5f-4a3b-9c2d-1e0f9a8b7c6d"
BEET_ID = "11111111-2222-4333-8444-555555555553"


@dataclass
class Aufbau:
    client: httpx.AsyncClient
    dienste: DiensteAttrappe
    bereich: str
    ordner: Path
    app: FastAPI

    def datei(self, pfad: str) -> bytes:
        return (self.ordner / pfad).read_bytes()

    async def zustand(self, kennung: str) -> dict[str, object]:
        antwort = await self.client.post(f"/api/v1/anbindungen/{kennung}/pruefen")
        assert antwort.status_code == 200, antwort.text
        return antwort.json()

    async def suche(self, kennung: str, q: str, **weiter: object) -> httpx.Response:
        return await self.client.get(f"/api/v1/anbindungen/{kennung}/suche", params={"q": q, **weiter})

    async def holen(self, kennung: str, adresse: str) -> httpx.Response:
        return await self.client.post(
            f"/api/v1/anbindungen/{kennung}/holen", json={"bereich": self.bereich, "adresse": adresse}, headers={"X-Klartext-Geraet": "Mac"}
        )

    async def original(self, adresse: str) -> httpx.Response:
        return await self.client.post("/api/v1/anbindungen/bildarchiv/original", json={"adresse": adresse})


@asynccontextmanager
async def _aufbau(tmp_path: Path, dienste: DiensteAttrappe | None = None, **einstellungen: object) -> AsyncIterator[Aufbau]:
    dienste = dienste or DiensteAttrappe()
    transport = dienste.transport()
    wurzel = tmp_path / "nas"
    wurzel.mkdir(parents=True)
    werte: dict[str, object] = {
        "videoarchiv_adresse": VIDEOARCHIV,
        "bildarchiv_adresse": BILDARCHIV,
        "cloud_adresse": CLOUD,
        "cloud_schluessel": SCHLUESSEL,
        "karten_zeitgrenze_s": 2,
        "karten_pruefen_s": 1,
    }
    werte.update(einstellungen)
    e = einstellungen_fuer(tmp_path, **werte)
    app = erzeuge_app(
        e,
        fabrik=lambda e: [OrdnerSpeicher("nas", "NAS", wurzel, e.nas_abfrage_s, muss_eingehaengt_sein=False)],
        anbindungs_fabrik=lambda e: anbindungen_aus(e, transport),
    )
    async with app.router.lifespan_context(app):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app), base_url="http://markdowncraft.test") as client:
            bereich = (await client.post("/api/v1/bereiche", json={"speicher": "nas", "name": "Notizen"})).json()
            yield Aufbau(client, dienste, bereich["id"], wurzel / "Notizen", app)


@pytest.fixture
async def aufbau(tmp_path: Path) -> AsyncIterator[Aufbau]:
    async with _aufbau(tmp_path) as a:
        yield a


def _webp_groesse(daten: bytes) -> tuple[int, int]:
    with Image.open(io.BytesIO(daten)) as b:
        assert b.format == "WEBP"
        return b.size


# ---- Hilfen ----


def test_hilfen() -> None:
    assert format_aus("Bericht Garten.pdf") == "PDF"
    assert format_aus("ohne-endung", "image/jpeg") == "JPEG"
    assert format_aus(".versteckt", None) is None
    assert gleicher_ursprung("https://TUBE.attrappe:443/watch/x", VIDEOARCHIV)
    assert not gleicher_ursprung("http://tube.attrappe/watch/x", VIDEOARCHIV)
    assert not gleicher_ursprung("https://tube.attrappe.boese.test/watch/x", VIDEOARCHIV)
    assert pfad_nach(f"{VIDEOARCHIV}/watch/abc?t=12", VIDEOARCHIV, ("/watch/",)) == "abc"
    assert pfad_nach(f"{VIDEOARCHIV}/watch/", VIDEOARCHIV, ("/watch/",)) is None


# ---- Zustand ----


async def test_alle_drei_bereit_mit_angebot(aufbau: Aufbau) -> None:
    liste = {a["id"]: a for a in (await aufbau.client.get("/api/v1/anbindungen")).json()}
    for kennung, oberflaeche in (("videoarchiv", VIDEOARCHIV), ("bildarchiv", BILDARCHIV), ("cloud-dateien", CLOUD)):
        info = liste[kennung]
        assert info["eingerichtet"] and info["erreichbar"] and info["bereit"], info
        assert info["karten"]["oberflaeche"] == oberflaeche
        assert info["extern"] is False
    assert liste["videoarchiv"]["karten"]["pfade"] == ["/watch/", "/m/video/"]
    assert liste["cloud-dateien"]["karten"]["pfade"] == ["/dateien/"]
    assert "2.97.4" in liste["videoarchiv"]["meldung"]
    assert "0.5.0" in liste["bildarchiv"]["meldung"]
    # Andere Anbindungen machen keine Karten
    assert liste["linkvorschau"]["karten"] is None


async def test_ohne_adresse_nicht_eingerichtet_und_ohne_angebot(tmp_path: Path) -> None:
    async with _aufbau(tmp_path, videoarchiv_adresse="", bildarchiv_adresse="", cloud_dateien=False) as a:
        liste = {i["id"]: i for i in (await a.client.get("/api/v1/anbindungen")).json()}
        for kennung in ("videoarchiv", "bildarchiv", "cloud-dateien"):
            assert not liste[kennung]["eingerichtet"] and liste[kennung]["karten"] is None
        assert "MARKDOWNCRAFT_VIDEOARCHIV_ADRESSE" in liste["videoarchiv"]["meldung"]
        assert "MARKDOWNCRAFT_CLOUD_DATEIEN" in liste["cloud-dateien"]["meldung"]
        antwort = await a.suche("videoarchiv", "Garten")
        assert antwort.status_code == 404
        assert a.dienste.anfragen == []


async def test_proxy_laesst_nicht_durch(tmp_path: Path) -> None:
    async with _aufbau(tmp_path, DiensteAttrappe(proxy_laesst_durch=False)) as a:
        info = await a.zustand("videoarchiv")
        assert info["erreichbar"] and not info["bereit"]
        assert "Proxy" in info["meldung"]
        antwort = await a.suche("videoarchiv", "Garten")
        assert antwort.status_code == 403
        assert "Proxy" in antwort.json()["meldung"]


async def test_bildarchiv_nimmt_schluessel_nicht_an(tmp_path: Path) -> None:
    async with _aufbau(tmp_path, DiensteAttrappe(bildarchiv_nimmt_an=False)) as a:
        info = await a.zustand("bildarchiv")
        assert info["erreichbar"] and not info["bereit"]
        assert "App-Schlüssel" in info["meldung"]


async def test_cloud_ohne_alles_lesen(tmp_path: Path) -> None:
    async with _aufbau(tmp_path, DiensteAttrappe(alles_lesen=False)) as a:
        info = await a.zustand("cloud-dateien")
        assert info["erreichbar"] and not info["bereit"]
        assert '"Alles lesen"' in info["meldung"]
        antwort = await a.suche("cloud-dateien", "Garten")
        assert antwort.status_code == 403
        assert '"Alles lesen"' in antwort.json()["meldung"]
        # Wird die Freigabe erteilt, ist die Anbindung nach der nächsten Prüfung bereit
        a.dienste.alles_lesen = True
        assert (await a.zustand("cloud-dateien"))["bereit"]


async def test_meldung_ohne_alles_lesen_nennt_den_schalter_der_cloud(tmp_path: Path) -> None:
    # Der Schalter in der Cloud (Einstellungen, Zugänge) heißt so; "Alles lesen" steht dort erst, wenn er an ist.
    async with _aufbau(tmp_path, DiensteAttrappe(alles_lesen=False)) as a:
        info = await a.zustand("cloud-dateien")
        assert '"Darf alle Dateien dieses Kontos lesen"' in info["meldung"]
        assert "Einstellungen, Zugänge" in info["meldung"] and "Zugang MarkdownCraft" in info["meldung"]


class UnendlicheDauer(DiensteAttrappe):
    """Videoarchiv schreibt die Dauer als 1e400 (gültiges JSON, das Python als unendlich liest)."""

    async def bearbeiten(self, anfrage: httpx.Request) -> httpx.Response:
        antwort = await super().bearbeiten(anfrage)
        if anfrage.url.host != "tube.attrappe" or "json" not in antwort.headers.get("content-type", ""):
            return antwort
        roh = re.sub(rb'"duration":\s*\d+', b'"duration":1e400', antwort.content)
        return httpx.Response(antwort.status_code, content=roh, headers={"Content-Type": "application/json"})


async def test_unendliche_zahlen_eines_dienstes_bleiben_leer(tmp_path: Path) -> None:
    # Keine Dauer, aber Suche und Karte gehen weiter (statt Fehler 500 oder einer Meldung über die Anfrage)
    async with _aufbau(tmp_path, UnendlicheDauer()) as a:
        antwort = await a.suche("videoarchiv", "Gartenplanung")
        assert antwort.status_code == 200, antwort.text
        assert antwort.json()[0]["angaben"]["dauer_s"] is None
        holen = await a.holen("videoarchiv", f"{VIDEOARCHIV}/watch/aB3dE5fG7hJ")
        assert holen.status_code == 200, holen.text
        assert holen.json()["angaben"]["dauer_s"] is None


def test_zahl_nur_endlich() -> None:
    assert zahl(float("inf")) is None
    assert zahl(float("nan")) is None
    assert zahl(1834.0) == 1834


async def test_nicht_erreichbar_rote_lampe(aufbau: Aufbau) -> None:
    aufbau.dienste.erreichbar["tube.attrappe"] = False
    info = await aufbau.zustand("videoarchiv")
    assert not info["erreichbar"] and not info["bereit"]
    antwort = await aufbau.suche("videoarchiv", "Garten")
    assert antwort.status_code == 503
    assert "Videoarchiv" in antwort.json()["meldung"]


# ---- Suche ----


async def test_suche_videoarchiv_mit_bildern(aufbau: Aufbau) -> None:
    antwort = await aufbau.suche("videoarchiv", "  garten ")
    assert antwort.status_code == 200, antwort.text
    treffer = antwort.json()
    assert [t["titel"] for t in treffer] == ["Vortrag über Gartenplanung", "Der Garten im Herbst"]
    erster = treffer[0]
    assert erster["adresse"] == f"{VIDEOARCHIV}/watch/aB3dE5fG7hJ"
    assert erster["angaben"]["dauer_s"] == 1834 and erster["angaben"]["kanal"] == "Gartenkanal"
    assert erster["bild"] == "aB3dE5fG7hJ"
    # Kleines Bild der Suche, beim zweiten Mal aus dem Gedächtnis
    bild = await aufbau.client.get("/api/v1/anbindungen/videoarchiv/bild/aB3dE5fG7hJ")
    assert bild.status_code == 200 and bild.headers["content-type"] == "image/webp"
    assert _webp_groesse(bild.content) == (240, 135)
    vorher = aufbau.dienste.zahl("tube.attrappe")
    assert (await aufbau.client.get("/api/v1/anbindungen/videoarchiv/bild/aB3dE5fG7hJ")).status_code == 200
    assert aufbau.dienste.zahl("tube.attrappe") == vorher
    # Ein Bild nur über eine Umleitung holt MarkdownCraft nicht
    assert (await aufbau.client.get("/api/v1/anbindungen/videoarchiv/bild/Zz9_-Yy8Xx7")).status_code == 404
    assert not any("rss-thumb" in pfad for _, _, pfad in aufbau.dienste.anfragen)
    # Fremde Kennungen gehen nie an den Dienst
    assert (await aufbau.client.get("/api/v1/anbindungen/videoarchiv/bild/..%2Fapi")).status_code in (404, 422)


async def test_leere_suche_fragt_den_dienst_nicht(aufbau: Aufbau) -> None:
    antwort = await aufbau.suche("videoarchiv", "   ")
    assert antwort.status_code == 200 and antwort.json() == []
    assert not any(pfad.startswith("/api/search") for _, _, pfad in aufbau.dienste.anfragen)


async def test_suche_bildarchiv(aufbau: Aufbau) -> None:
    treffer = (await aufbau.suche("bildarchiv", "", anzahl=5)).json()
    assert treffer == []
    treffer = (await aufbau.suche("bildarchiv", "s")).json()
    nach_id = {t["bild"]: t for t in treffer}
    assert nach_id[BILD_ID]["titel"] == "Sonnenblumen am Zaun"
    assert nach_id[BILD_ID]["angaben"] == {**nach_id[BILD_ID]["angaben"], "breite": 4032, "hoehe": 3024, "format": "JPG"}
    # Ohne Titel steht der Dateiname da
    assert nach_id[OHNE_TITEL_ID]["titel"] == "skizze-grundriss.png"
    assert nach_id[OHNE_TITEL_ID]["adresse"] == f"{BILDARCHIV}/suche/{OHNE_TITEL_ID}"


async def test_suche_cloud_nur_dateien_namen_zuerst(aufbau: Aufbau) -> None:
    treffer = (await aufbau.suche("cloud-dateien", "garten")).json()
    assert [t["titel"] for t in treffer] == ["Bericht Garten.pdf", "Notizen.md"]
    bericht = treffer[0]
    assert bericht["adresse"] == f"{CLOUD}/dateien/Dokumente/2026/Bericht%20Garten.pdf"
    assert bericht["angaben"]["format"] == "PDF"
    assert bericht["angaben"]["ordner"] == "Dokumente/2026"
    assert bericht["angaben"]["groesse"] == 2415
    assert bericht["angaben"]["datum"] == "2026-11-20"
    assert bericht["bild"] is None
    beet = (await aufbau.suche("cloud-dateien", "beet (mai)")).json()
    assert beet[0]["bild"] == BEET_ID
    assert beet[0]["adresse"] == f"{CLOUD}/dateien/Bilder/Garten/Beet%20(Mai).jpg"
    bild = await aufbau.client.get(f"/api/v1/anbindungen/cloud-dateien/bild/{BEET_ID}")
    assert bild.status_code == 200 and _webp_groesse(bild.content) == (240, 180)


# ---- Holen und Ablage ----


async def test_holen_videoarchiv_legt_ab(aufbau: Aufbau) -> None:
    adresse = f"{VIDEOARCHIV}/watch/aB3dE5fG7hJ"
    antwort = await aufbau.holen("videoarchiv", adresse)
    assert antwort.status_code == 200, antwort.text
    daten = antwort.json()
    assert daten["art"] == "dienst" and daten["anbindung"] == "videoarchiv" and daten["dienst"] == "Videoarchiv"
    assert daten["titel"] == "Vortrag über Gartenplanung"
    assert daten["angaben"]["dauer_s"] == 1834 and daten["angaben"]["kanal"] == "Gartenkanal"
    s = schluessel("seite", adresse)
    assert daten["bild"] == f"{s}.webp"
    assert (daten["bild_breite"], daten["bild_hoehe"]) == (640, 360)
    assert json.loads(aufbau.datei(f".klartext/vorschau/{s}.json")) == daten
    assert _webp_groesse(aufbau.datei(f".klartext/vorschau/{s}.webp")) == (640, 360)


async def test_holen_erkennt_telefonadresse_und_zeitmarke(aufbau: Aufbau) -> None:
    for adresse in (f"{VIDEOARCHIV}/m/video/own_0123456789ab", f"{VIDEOARCHIV}/watch/own_0123456789ab?t=30"):
        antwort = await aufbau.holen("videoarchiv", adresse)
        assert antwort.status_code == 200, antwort.text
        assert antwort.json()["titel"] == "Probeaufnahme aus der Werkstatt"
        assert (aufbau.ordner / f".klartext/vorschau/{schluessel('seite', adresse)}.json").exists()


async def test_holen_ohne_bild_bleibt_ohne(aufbau: Aufbau) -> None:
    antwort = await aufbau.holen("videoarchiv", f"{VIDEOARCHIV}/watch/Zz9_-Yy8Xx7")
    assert antwort.status_code == 200
    assert antwort.json()["bild"] is None


@pytest.mark.parametrize(
    "adresse",
    [
        "https://anderswo.test/watch/aB3dE5fG7hJ",
        f"{VIDEOARCHIV}/kanal/aB3dE5fG7hJ",
        f"{VIDEOARCHIV}/watch/zu-kurz",
        f"{VIDEOARCHIV}/watch/aB3dE5fG7hJ/mehr",
        "javascript:alert(1)",
    ],
)
async def test_holen_fremde_adresse_abgewiesen(aufbau: Aufbau, adresse: str) -> None:
    antwort = await aufbau.holen("videoarchiv", adresse)
    assert antwort.status_code == 422
    assert aufbau.dienste.anfragen == [] or all(pfad == "/api/system/health" for _, _, pfad in aufbau.dienste.anfragen)


async def test_holen_unbekanntes_video(aufbau: Aufbau) -> None:
    antwort = await aufbau.holen("videoarchiv", f"{VIDEOARCHIV}/watch/xxxxxxxxxxx")
    assert antwort.status_code == 404
    assert antwort.json()["meldung"].startswith("Dieses Video gibt es in Videoarchiv nicht mehr.")
    assert not (aufbau.ordner / ".klartext/vorschau").exists()


async def test_holen_bildarchiv(aufbau: Aufbau) -> None:
    adresse = f"{BILDARCHIV}/zeitleiste/{BILD_ID.upper()}"
    daten = (await aufbau.holen("bildarchiv", adresse)).json()
    assert daten["titel"] == "Sonnenblumen am Zaun"
    assert daten["angaben"]["breite"] == 4032 and daten["angaben"]["format"] == "JPG"
    assert (daten["bild_breite"], daten["bild_hoehe"]) == (480, 360)
    assert daten["adresse"] == adresse


async def test_original_bildarchiv_in_voller_groesse(aufbau: Aufbau) -> None:
    antwort = await aufbau.original(f"{BILDARCHIV}/suche/{BILD_ID.upper()}")
    assert antwort.status_code == 200
    assert antwort.headers["content-type"] == "image/jpeg"
    assert antwort.headers["x-content-type-options"] == "nosniff"
    with Image.open(io.BytesIO(antwort.content)) as b:
        assert b.size == (4032, 3024)
    # Der Dienst legt nichts ab: Das macht das Gerät wie bei jeder Datei.
    assert not (aufbau.ordner / ".klartext/vorschau").exists()
    zustand = {a["id"]: a for a in (await aufbau.client.get("/api/v1/anbindungen")).json()}
    assert zustand["bildarchiv"]["karten"]["bilder"] is True
    assert zustand["videoarchiv"]["karten"]["bilder"] is False


async def test_original_svg_kommt_als_datei(aufbau: Aufbau) -> None:
    aufbau.dienste.originale[BILD_ID] = b'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><path d="M0 0h8v8z"/></svg>'
    antwort = await aufbau.original(f"{BILDARCHIV}/suche/{BILD_ID}")
    assert antwort.status_code == 200
    assert antwort.headers["content-type"].startswith("image/svg+xml")
    assert antwort.headers["content-disposition"] == "attachment"


async def test_original_abgelehnt_mit_grund(aufbau: Aufbau, tmp_path: Path) -> None:
    fremd = await aufbau.original(f"{BILDARCHIV}/zeitleiste/")
    assert fremd.status_code == 422
    weg = await aufbau.original(f"{BILDARCHIV}/suche/{'0' * 8}-0000-4000-8000-{'0' * 12}")
    assert weg.status_code == 404 and weg.json()["meldung"].startswith("Dieses Bild gibt es in Bildarchiv nicht mehr")
    aufbau.dienste.originale[BILD_ID] = b"kein Bild"
    kaputt = await aufbau.original(f"{BILDARCHIV}/suche/{BILD_ID}")
    assert kaputt.status_code == 502 and "Format" in kaputt.json()["meldung"]
    aufbau.dienste.fehlende_wege.add(("bilder.attrappe", "/api/v1/inhalt/bild/"))
    alt = await aufbau.original(f"{BILDARCHIV}/suche/{BILD_ID}")
    assert alt.status_code == 502 and "der Weg für das Bild in voller Größe" in alt.json()["meldung"]
    # Andere Dienste kennen den Weg gar nicht
    assert (await aufbau.client.post("/api/v1/anbindungen/videoarchiv/original", json={"adresse": f"{VIDEOARCHIV}/watch/x"})).status_code in (404, 405)
    async with _aufbau(tmp_path / "klein", karten_original_hoechstens_mb=0.01) as a:
        gross = await a.original(f"{BILDARCHIV}/suche/{BILD_ID}")
        assert gross.status_code == 413 and "größer als 0,01 MB" in gross.json()["meldung"]


async def test_holen_cloud_datei_und_ordner(aufbau: Aufbau) -> None:
    adresse = f"{CLOUD}/dateien/Bilder/Garten/Beet%20(Mai).jpg"
    daten = (await aufbau.holen("cloud-dateien", adresse)).json()
    assert daten["titel"] == "Beet (Mai).jpg"
    assert daten["angaben"]["format"] == "JPG" and daten["angaben"]["inhaltstyp"] == "image/jpeg"
    assert daten["angaben"]["ordner"] is None
    assert (daten["bild_breite"], daten["bild_hoehe"]) == (640, 480)
    # Eine Adresse wie aus dem Browser kopiert (encodeURIComponent) führt zur selben Datei
    assert (await aufbau.holen("cloud-dateien", f"{CLOUD}/dateien/Bilder/Garten/Beet%20%28Mai%29.jpg")).status_code == 200
    ordner = await aufbau.holen("cloud-dateien", f"{CLOUD}/dateien/Dokumente")
    assert ordner.status_code == 422
    fehlt = await aufbau.holen("cloud-dateien", f"{CLOUD}/dateien/Dokumente/weg.pdf")
    assert fehlt.status_code == 404
    assert fehlt.json()["meldung"] == (
        "Unter diesem Pfad liegt in der Cloud keine Datei mehr, vielleicht wurde sie verschoben, umbenannt oder gelöscht. "
        "In der Seite bleibt alles, wie es war."
    )


async def test_grosse_bilder_bekommen_kein_vorschaubild(tmp_path: Path) -> None:
    async with _aufbau(tmp_path, karten_bild_hoechstens_mb=0.01) as a:
        daten = (await a.holen("cloud-dateien", f"{CLOUD}/dateien/Bilder/Garten/Beet%20(Mai).jpg")).json()
        assert daten["bild"] is None
        assert not any(pfad.endswith("/inhalt") for _, _, pfad in a.dienste.anfragen)


# ---- Kleine Bilder der Suche: eigene Grenzen ----


async def test_in_der_suche_zeigen_grosse_bilder_ein_symbol(tmp_path: Path) -> None:
    # Beet (Mai).jpg hat 17 KB: zu groß für ein kleines Bild der Suche, nicht für die Karte selbst
    async with _aufbau(tmp_path, karten_suchbild_hoechstens_mb=0.01) as a:
        treffer = (await a.suche("cloud-dateien", "beet (mai)")).json()
        assert treffer[0]["titel"] == "Beet (Mai).jpg" and treffer[0]["bild"] is None
        assert (await a.client.get(f"/api/v1/anbindungen/cloud-dateien/bild/{BEET_ID}")).status_code == 404
        assert not any(pfad.endswith("/inhalt") for _, _, pfad in a.dienste.anfragen)
        daten = (await a.holen("cloud-dateien", f"{CLOUD}/dateien/Bilder/Garten/Beet%20(Mai).jpg")).json()
        assert (daten["bild_breite"], daten["bild_hoehe"]) == (640, 480)


@dataclass
class LangsameVorschaubilder(DiensteAttrappe):
    """Vorschaubilder von Videoarchiv brauchen etwas; zählt, wie viele gleichzeitig laufen."""

    laufend: int = 0
    hoechstens: list[int] = field(default_factory=lambda: [0])

    async def bearbeiten(self, anfrage: httpx.Request) -> httpx.Response:
        if not anfrage.url.path.endswith("/thumbnail"):
            return await super().bearbeiten(anfrage)
        self.laufend += 1
        self.hoechstens[0] = max(self.hoechstens[0], self.laufend)
        try:
            await asyncio.sleep(0.05)
            return await super().bearbeiten(anfrage)
        finally:
            self.laufend -= 1


async def test_kleine_bilder_der_suche_laufen_nur_begrenzt_gleichzeitig(tmp_path: Path) -> None:
    dienste = LangsameVorschaubilder()
    async with _aufbau(tmp_path, dienste, karten_suchbilder_gleichzeitig=1) as a:
        antworten = await asyncio.gather(
            *(a.client.get(f"/api/v1/anbindungen/videoarchiv/bild/{kennung}") for kennung in ("aB3dE5fG7hJ", "own_0123456789ab"))
        )
        assert [r.status_code for r in antworten] == [200, 200]
        assert dienste.hoechstens == [1]


@dataclass
class GehalteneVorschaubilder(DiensteAttrappe):
    """Vorschaubilder von Videoarchiv kommen erst, wenn der Test sie freigibt; `gefragt` nennt die Pfade schon vorher."""

    frei: asyncio.Event = field(default_factory=asyncio.Event)
    gefragt: list[str] = field(default_factory=list)

    async def bearbeiten(self, anfrage: httpx.Request) -> httpx.Response:
        if anfrage.url.path.endswith("/thumbnail"):
            self.gefragt.append(anfrage.url.path)
            await self.frei.wait()
        return await super().bearbeiten(anfrage)


async def _ohne_geraet(app: FastAPI, pfad: str) -> int:
    """GET direkt an die App von einem Gerät, das nicht mehr verbunden ist (etwa weil es seine Suche abgebrochen hat)."""
    gesendet: list[dict[str, object]] = []

    async def empfangen() -> dict[str, object]:
        return {"type": "http.disconnect"}

    async def senden(nachricht: dict[str, object]) -> None:
        gesendet.append(nachricht)

    scope = {
        "type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1", "method": "GET", "scheme": "http", "path": pfad,
        "raw_path": pfad.encode(), "query_string": b"", "root_path": "", "headers": [(b"host", b"markdowncraft.test")],
        "client": ("127.0.0.1", 50000), "server": ("markdowncraft.test", 80),
    }
    await app(scope, empfangen, senden)
    return next(int(str(n["status"])) for n in gesendet if n["type"] == "http.response.start")


async def test_abgebrochene_suche_holt_ihre_kleinen_bilder_nicht_mehr(tmp_path: Path) -> None:
    dienste = GehalteneVorschaubilder()
    async with _aufbau(tmp_path, dienste, karten_suchbilder_gleichzeitig=1) as a:
        weg = "/api/v1/anbindungen/videoarchiv/bild"
        # Das erste Bild belegt den einzigen Platz
        erstes = asyncio.create_task(a.client.get(f"{weg}/aB3dE5fG7hJ"))
        for _ in range(200):
            if dienste.gefragt:
                break
            await asyncio.sleep(0.005)
        # Das zweite wartet auf den Platz, sein Gerät hat die Suche inzwischen abgebrochen
        zweites = asyncio.create_task(_ohne_geraet(a.app, f"{weg}/own_0123456789ab"))
        await asyncio.sleep(0.05)
        dienste.frei.set()
        assert (await erstes).status_code == 200
        assert await zweites != 200
        # Beim Dienst kam nur das Bild an, auf das noch jemand wartet
        assert dienste.gefragt == ["/api/player/aB3dE5fG7hJ/thumbnail"]


# ---- Aktualisieren einer abgelegten Karte ----

VIDEO = f"{VIDEOARCHIV}/watch/aB3dE5fG7hJ"
KARTE_BLEIBT = "Die Karte bleibt, wie sie war."
#: Folge, wenn eine Anbindung beim Holen ablehnt: Auffrischen wie "Als Karte" lassen die Seite, wie sie ist
SEITE_BLEIBT = "In der Seite bleibt alles, wie es war."


def _dienstkarte_ablegen(ordner: Path, adresse: str) -> bytes:
    """Eine Dienstkarte, wie sie ein früheres Holen abgelegt hat; liefert den Inhalt der Datei."""
    daten = Dienstvorschau(
        anbindung="videoarchiv", dienst="Videoarchiv", adresse=adresse, titel="Vortrag über Gartenplanung",
        angaben=KartenAngaben(dauer_s=1834), bild=None, geholt=datetime(2026, 12, 1, tzinfo=UTC),
    )
    datei = ordner / f".klartext/vorschau/{schluessel('seite', adresse)}.json"
    datei.parent.mkdir(parents=True, exist_ok=True)
    datei.write_text(daten.model_dump_json(indent=2) + "\n")
    return datei.read_bytes()


async def test_linkvorschau_ersetzt_keine_dienstkarte(aufbau: Aufbau) -> None:
    # Ohne Karte holt die Linkvorschau die Seite, die unter der Adresse antwortet: die Anmeldung des Proxys
    anmeldung = await aufbau.holen("linkvorschau", f"{VIDEOARCHIV}/watch/own_0123456789ab")
    assert anmeldung.status_code == 200 and anmeldung.json()["titel"] == "Anmelden"
    assert (await aufbau.holen("videoarchiv", VIDEO)).status_code == 200
    s = schluessel("seite", VIDEO)
    vorher = aufbau.datei(f".klartext/vorschau/{s}.json")
    anfragen = len(aufbau.dienste.anfragen)
    antwort = await aufbau.holen("linkvorschau", VIDEO)
    assert antwort.status_code == 409
    assert antwort.json()["meldung"] == f"Diese Karte kommt aus Videoarchiv, deshalb holt die Linkvorschau sie nicht neu. {KARTE_BLEIBT}"
    assert aufbau.datei(f".klartext/vorschau/{s}.json") == vorher
    assert len(aufbau.dienste.anfragen) == anfragen


async def test_abgeschaltete_anbindung_holt_nichts_und_die_karte_bleibt(tmp_path: Path) -> None:
    async with _aufbau(tmp_path, videoarchiv_adresse="") as a:
        vorher = _dienstkarte_ablegen(a.ordner, VIDEO)
        antwort = await a.holen("videoarchiv", VIDEO)
        assert antwort.status_code == 404
        assert antwort.json()["meldung"] == f"Die Anbindung Videoarchiv ist im Sync-Dienst aus, deshalb holt MarkdownCraft nichts. {SEITE_BLEIBT}"
        # Auch die Linkvorschau holt die Karte nicht (ein Gerät mit altem Stand fiele auf sie zurück)
        assert (await a.holen("linkvorschau", VIDEO)).status_code == 409
        assert a.datei(f".klartext/vorschau/{schluessel('seite', VIDEO)}.json") == vorher
        assert a.dienste.anfragen == []


@pytest.mark.parametrize(
    ("einstellungen", "kennung", "adresse", "was"),
    [
        ({"cloud_schluessel": ""}, "videoarchiv", VIDEO, "der App-Schlüssel der Cloud (MARKDOWNCRAFT_CLOUD_SCHLUESSEL)"),
        ({"cloud_schluessel": ""}, "bildarchiv", f"{BILDARCHIV}/suche/{BILD_ID}", "der App-Schlüssel der Cloud (MARKDOWNCRAFT_CLOUD_SCHLUESSEL)"),
        ({"cloud_schluessel": ""}, "cloud-dateien", f"{CLOUD}/dateien/Dokumente/Bericht.pdf", "der App-Schlüssel der Cloud (MARKDOWNCRAFT_CLOUD_SCHLUESSEL)"),
        ({"cloud_adresse": ""}, "cloud-dateien", f"{CLOUD}/dateien/Dokumente/Bericht.pdf", "die Adresse der Cloud (MARKDOWNCRAFT_CLOUD_ADRESSE)"),
    ],
)
async def test_fehlt_eine_einstellung_sagt_die_meldung_welche(tmp_path: Path, einstellungen: dict[str, object], kennung: str, adresse: str, was: str) -> None:
    async with _aufbau(tmp_path, **einstellungen) as a:
        antwort = await a.holen(kennung, adresse)
        assert antwort.status_code == 404
        assert antwort.json()["meldung"] == f"Im Sync-Dienst fehlt {was}, deshalb holt MarkdownCraft nichts. {SEITE_BLEIBT}"
        assert a.dienste.anfragen == []


async def test_abgewiesen_beim_holen_nennt_die_folge_fuer_die_karte(tmp_path: Path) -> None:
    async with _aufbau(tmp_path, DiensteAttrappe(proxy_laesst_durch=False)) as a:
        antwort = await a.holen("videoarchiv", VIDEO)
        assert antwort.status_code == 403
        meldung = antwort.json()["meldung"]
        assert "Proxy" in meldung and meldung.endswith(SEITE_BLEIBT)


# ---- 404 unterscheiden: Weg fehlt, Freigabe fehlt, Eintrag weg ----

SUCHWEG_FEHLT = "fehlt der Weg für die Suche (404), vermutlich passen die Fassungen nicht zusammen. Solange findet MarkdownCraft dort nichts. Eingefügte Karten bleiben, wie sie sind."


@pytest.mark.parametrize(
    ("kennung", "weg", "anfang"),
    [("videoarchiv", ("tube.attrappe", "/api/search/"), "In Videoarchiv"), ("cloud-dateien", ("wolke.attrappe", "/api/v1/ablage/volltext"), "In der Cloud")],
)
async def test_fehlt_der_suchweg_sagt_die_meldung_das(tmp_path: Path, kennung: str, weg: tuple[str, str], anfang: str) -> None:
    async with _aufbau(tmp_path, DiensteAttrappe(fehlende_wege={weg})) as a:
        antwort = await a.suche(kennung, "Garten")
        assert antwort.status_code == 502
        assert antwort.json()["meldung"] == f"{anfang} {SUCHWEG_FEHLT}"
        # Die Lampe bleibt grün: Ihre Prüfung fragt andere Wege und fände den Dienst gleich wieder bereit.
        assert {i["id"]: i for i in (await a.client.get("/api/v1/anbindungen")).json()}[kennung]["bereit"]


@pytest.mark.parametrize(
    ("kennung", "adresse", "weg", "anfang"),
    [
        ("videoarchiv", VIDEO, ("tube.attrappe", "/api/videos/"), "In Videoarchiv fehlt der Weg für die Angaben (404), vermutlich passen die Fassungen nicht zusammen. Ob es dieses Video noch gibt"),
        ("bildarchiv", f"{BILDARCHIV}/suche/{BILD_ID}", ("bilder.attrappe", "/api/v1/bilder/"), "In Bildarchiv fehlt der Weg für die Angaben (404), vermutlich passen die Fassungen nicht zusammen. Ob es dieses Bild noch gibt"),
        (
            "cloud-dateien",
            f"{CLOUD}/dateien/Bilder/Garten/Beet%20(Mai).jpg",
            ("wolke.attrappe", "/api/v1/ablage/pfad"),
            "In der Cloud fehlt der Weg für die Angaben (404), vermutlich passen die Fassungen nicht zusammen. Ob es diese Datei noch gibt",
        ),
    ],
)
async def test_fehlt_der_weg_zum_eintrag_gilt_er_nicht_als_weg(tmp_path: Path, kennung: str, adresse: str, weg: tuple[str, str], anfang: str) -> None:
    async with _aufbau(tmp_path, DiensteAttrappe(fehlende_wege={weg})) as a:
        antwort = await a.holen(kennung, adresse)
        assert antwort.status_code == 502
        meldung = antwort.json()["meldung"]
        assert meldung.startswith(anfang) and meldung.endswith(f"ist damit offen. {SEITE_BLEIBT}")
        assert "nicht mehr" not in meldung
        assert not (a.ordner / ".klartext/vorschau").exists()


async def test_fehlt_der_weg_bleibt_eine_abgelegte_karte(tmp_path: Path) -> None:
    async with _aufbau(tmp_path, DiensteAttrappe(fehlende_wege={("tube.attrappe", "/api/videos/")})) as a:
        vorher = _dienstkarte_ablegen(a.ordner, VIDEO)
        assert (await a.holen("videoarchiv", VIDEO)).status_code == 502
        assert a.datei(f".klartext/vorschau/{schluessel('seite', VIDEO)}.json") == vorher


async def test_eintrag_weg_nur_wenn_der_dienst_es_sagt(aufbau: Aufbau) -> None:
    video = await aufbau.holen("videoarchiv", f"{VIDEOARCHIV}/watch/xxxxxxxxxxx")
    assert video.status_code == 404
    assert video.json()["meldung"] == f"Dieses Video gibt es in Videoarchiv nicht mehr. {SEITE_BLEIBT}"
    bild = await aufbau.holen("bildarchiv", f"{BILDARCHIV}/suche/{'0' * 8}-0000-4000-8000-{'0' * 12}")
    assert bild.status_code == 404
    assert bild.json()["meldung"] == f"Dieses Bild gibt es in Bildarchiv nicht mehr, oder es ist dort geschützt. {SEITE_BLEIBT}"


async def test_zurueckgezogene_freigabe_ist_keine_geloeschte_datei(tmp_path: Path) -> None:
    # Die letzte Prüfung gilt noch (wie im Betrieb 30 s), die Lampe ist grün.
    async with _aufbau(tmp_path, zustand_merken_s=300) as a:
        assert (await a.zustand("cloud-dateien"))["bereit"]
        # Die Freigabe "Alles lesen" geht weg: Die Datei ist dann bloß unsichtbar, die Cloud sagt 404.
        a.dienste.alles_lesen = False
        antwort = await a.holen("cloud-dateien", f"{CLOUD}/dateien/Bilder/Garten/Beet%20(Mai).jpg")
        assert antwort.status_code == 403
        assert antwort.json()["meldung"] == f"{ALLES_LESEN} {SEITE_BLEIBT}"
        # Erkannt am 404 der Datei und an der Wurzel, nicht an einer neuen Prüfung
        wege = [pfad.partition("?")[0] for r, _, pfad in a.dienste.anfragen if r == "wolke.attrappe"]
        assert wege[-2:] == ["/api/v1/ablage/pfad", "/api/v1/ablage/wurzel/kinder"]
        info = {i["id"]: i for i in (await a.client.get("/api/v1/anbindungen")).json()}["cloud-dateien"]
        assert not info["bereit"] and info["meldung"] == ALLES_LESEN


async def test_nur_lesend_und_mit_schluessel(aufbau: Aufbau) -> None:
    await aufbau.suche("videoarchiv", "garten")
    await aufbau.suche("bildarchiv", "sonne")
    await aufbau.suche("cloud-dateien", "garten")
    await aufbau.holen("videoarchiv", f"{VIDEOARCHIV}/watch/aB3dE5fG7hJ")
    await aufbau.holen("bildarchiv", f"{BILDARCHIV}/suche/{BILD_ID}")
    await aufbau.holen("cloud-dateien", f"{CLOUD}/dateien/Dokumente/2026/Bericht%20Garten.pdf")
    methoden = {(rechner, methode) for rechner, methode, _ in aufbau.dienste.anfragen}
    # Die Volltextsuche der Cloud ist ein POST, der nur liest; sonst nur GET
    assert methoden <= {("tube.attrappe", "GET"), ("bilder.attrappe", "GET"), ("wolke.attrappe", "GET"), ("wolke.attrappe", "POST")}
    assert all(m == "GET" or p.endswith("/volltext") for _, m, p in aufbau.dienste.anfragen)
