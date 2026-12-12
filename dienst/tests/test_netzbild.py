"""Bilder aus dem Netz gegen eine Attrappe des Netzes über httpx.MockTransport: keine echten Abrufe.

Geprüft werden die Schutzregeln des Wegs `POST /api/v1/anbindungen/netzbild/holen`: nur http und https (auch nach einer
Umleitung), ohne Zugangsdaten, nur GET ohne Kekse, Zeit- und Größengrenze, nur Bilder nach Kopf und Inhalt, nie SVG, und
dass der Dienst nichts ablegt. Dazu die gemeinsame Probe der Bildtypen mit App und Oberfläche.
"""

from __future__ import annotations

import asyncio
import io
import json
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from pathlib import Path

import httpx
import pytest
from conftest import einstellungen_fuer
from PIL import Image

from markdowncraft_sync.anbindungen import anbindungen_aus
from markdowncraft_sync.api import erzeuge_app
from markdowncraft_sync.einstellungen import Einstellungen
from markdowncraft_sync.ordner_speicher import OrdnerSpeicher
from markdowncraft_sync.vorschau.bildtyp import MEDIENTYPEN, bildtyp_von, ist_svg

PROBE = json.loads((Path(__file__).parent / "gleich_netzbild.json").read_text("utf-8"))
WEG = "/api/v1/anbindungen/netzbild/holen"

Antwort = Callable[[httpx.Request], httpx.Response]


def png(breite: int = 24, hoehe: int = 16) -> bytes:
    ausgabe = io.BytesIO()
    Image.new("RGB", (breite, hoehe), (40, 120, 200)).save(ausgabe, "PNG")
    return ausgabe.getvalue()


def jpeg() -> bytes:
    ausgabe = io.BytesIO()
    Image.new("RGB", (32, 32), (200, 80, 40)).save(ausgabe, "JPEG")
    return ausgabe.getvalue()


SVG = b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'


@dataclass
class Netz:
    """Antwortet je Adresse; merkt sich jede Anfrage. Unbekanntes ist 404."""

    seiten: dict[str, Antwort] = field(default_factory=dict)
    anfragen: list[httpx.Request] = field(default_factory=list)

    async def __call__(self, anfrage: httpx.Request) -> httpx.Response:
        self.anfragen.append(anfrage)
        antwort = self.seiten.get(str(anfrage.url))
        if antwort is None:
            return httpx.Response(404, text="nicht da")
        ergebnis = antwort(anfrage)
        return await ergebnis if asyncio.iscoroutine(ergebnis) else ergebnis


@dataclass
class Aufbau:
    client: httpx.AsyncClient
    netz: Netz
    ordner: Path

    async def holen(self, adresse: str) -> httpx.Response:
        return await self.client.post(WEG, json={"adresse": adresse}, headers={"X-Klartext-Geraet": "Mac"})

    def bild(self, adresse: str, daten: bytes, typ: str = "image/png", **koepfe: str) -> None:
        self.netz.seiten[adresse] = lambda _: httpx.Response(200, content=daten, headers={"Content-Type": typ, **koepfe})


@asynccontextmanager
async def _aufbau(tmp_path: Path, **einstellungen: object) -> AsyncIterator[Aufbau]:
    netz = Netz()
    wurzel = tmp_path / "nas"
    wurzel.mkdir(parents=True)
    werte: dict[str, object] = {"netzbild_zeitgrenze_s": 2, "abruf_kennung": "MarkdownCraft-Sync/Test (+kontakt@beispiel.test)"}
    werte.update(einstellungen)
    e = einstellungen_fuer(tmp_path, **werte)
    app = erzeuge_app(
        e,
        fabrik=lambda e: [OrdnerSpeicher("nas", "NAS", wurzel, e.nas_abfrage_s, muss_eingehaengt_sein=False)],
        anbindungs_fabrik=lambda e: anbindungen_aus(e, httpx.MockTransport(netz)),
    )
    async with app.router.lifespan_context(app):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app), base_url="http://markdowncraft.test") as client:
            await client.post("/api/v1/bereiche", json={"speicher": "nas", "name": "Notizen"})
            yield Aufbau(client, netz, wurzel / "Notizen")


@pytest.fixture
async def aufbau(tmp_path: Path) -> AsyncIterator[Aufbau]:
    async with _aufbau(tmp_path) as a:
        yield a


def _dateien(ordner: Path) -> list[str]:
    return sorted(str(p.relative_to(ordner)) for p in ordner.rglob("*") if p.is_file())


# ---- Bildtyp am Inhalt ----


def test_vorgaben_wie_in_der_app_und_in_der_hilfe() -> None:
    vorgabe = {name: feld.default for name, feld in Einstellungen.model_fields.items()}
    v = PROBE["vorgaben"]
    assert vorgabe["netzbild_hoechstens_mb"] == v["hoechstensMb"]
    assert vorgabe["netzbild_zeitgrenze_s"] == v["zeitgrenzeS"]
    assert vorgabe["abruf_umleitungen"] == v["umleitungen"]


@pytest.mark.parametrize("probe", PROBE["proben"], ids=lambda p: p["name"])
def test_gemeinsame_probe_der_bildtypen(probe: dict[str, object]) -> None:
    daten = bytes.fromhex(str(probe["daten"]))
    erwartet = probe["ergebnis"]
    if erwartet == "svg":
        assert bildtyp_von(daten) is None and ist_svg(daten)
    else:
        assert bildtyp_von(daten) == erwartet
        assert not ist_svg(daten)


def test_die_probe_deckt_jeden_medientyp() -> None:
    assert {p["ergebnis"] for p in PROBE["proben"]} >= set(MEDIENTYPEN)


# ---- Holen ----


async def test_holt_ein_bild_unveraendert_und_legt_nichts_ab(aufbau: Aufbau) -> None:
    vorher = _dateien(aufbau.ordner)
    daten = png()
    aufbau.bild("https://bilder.beispiel.test/katze.png?groesse=gross", daten, "image/png", **{"Set-Cookie": "sitzung=1"})
    antwort = await aufbau.holen("https://bilder.beispiel.test/katze.png?groesse=gross#oben")
    assert antwort.status_code == 200, antwort.text
    assert antwort.content == daten
    assert antwort.headers["content-type"] == "image/png"
    assert antwort.headers["x-content-type-options"] == "nosniff"
    assert antwort.headers["cache-control"] == "no-store"
    # Nur GET, ohne Anker, mit eigener Kennung, ohne Kekse und mit Bildern als Wunsch
    [anfrage] = aufbau.netz.anfragen
    assert (anfrage.method, str(anfrage.url)) == ("GET", "https://bilder.beispiel.test/katze.png?groesse=gross")
    assert anfrage.headers["user-agent"].startswith("MarkdownCraft-Sync/") and "cookie" not in anfrage.headers
    assert anfrage.headers["accept"].startswith("image/")
    assert _dateien(aufbau.ordner) == vorher


async def test_der_inhalt_bestimmt_den_typ(aufbau: Aufbau) -> None:
    aufbau.bild("https://beispiel.test/foto", jpeg(), "application/octet-stream")
    aufbau.bild("https://beispiel.test/falsch.png", jpeg(), "image/png")
    for adresse in ("https://beispiel.test/foto", "https://beispiel.test/falsch.png"):
        antwort = await aufbau.holen(adresse)
        assert antwort.status_code == 200 and antwort.headers["content-type"] == "image/jpeg"


async def test_adressen_im_heimnetz_sind_erlaubt_wie_bei_der_linkvorschau(aufbau: Aufbau) -> None:
    for adresse in ("http://127.0.0.1:8080/bild.png", "https://bilder.example.org/bild.png", "http://[::1]/bild.png"):
        aufbau.bild(adresse, png())
        assert (await aufbau.holen(adresse)).status_code == 200


async def test_umleitung_mit_derselben_pruefung(aufbau: Aufbau) -> None:
    aufbau.netz.seiten["https://kurz.test/b"] = lambda _: httpx.Response(302, headers={"Location": "/echt/bild.png"})
    aufbau.bild("https://kurz.test/echt/bild.png", png())
    assert (await aufbau.holen("https://kurz.test/b")).status_code == 200
    aufbau.netz.anfragen.clear()
    aufbau.netz.seiten["https://kurz.test/ftp"] = lambda _: httpx.Response(301, headers={"Location": "ftp://kurz.test/bild.png"})
    antwort = await aufbau.holen("https://kurz.test/ftp")
    assert antwort.status_code == 422 and "nur http und https" in antwort.json()["meldung"]
    assert len(aufbau.netz.anfragen) == 1
    for n in range(5):
        aufbau.netz.seiten[f"https://kreis.test/{n}"] = lambda _, n=n: httpx.Response(302, headers={"Location": f"/{n + 1}"})
    antwort = await aufbau.holen("https://kreis.test/0")
    assert antwort.status_code == 502 and "leitet mehr als 3 Mal um" in antwort.json()["meldung"]


@pytest.mark.parametrize(
    ("adresse", "grund"),
    [
        ("ftp://beispiel.test/bild.png", "nur http und https"),
        ("javascript:alert(1)", "nur http und https"),
        ("file:///etc/passwd", "nur http und https"),
        ("https://nutzer:geheim@beispiel.test/bild.png", "Zugangsdaten"),
        ("https:///bild.png", "der Rechner fehlt"),
        ("https://beispiel.test/ein bild.png", "Leer- oder Steuerzeichen"),
    ],
)
async def test_abgelehnte_adressen_gehen_nie_ins_netz(aufbau: Aufbau, adresse: str, grund: str) -> None:
    antwort = await aufbau.holen(adresse)
    assert antwort.status_code == 422
    assert grund in antwort.json()["meldung"] and "Es wurde nichts geholt." in antwort.json()["meldung"]
    assert aufbau.netz.anfragen == []


async def test_leere_und_zu_lange_adressen_weist_schon_die_anfrage_ab(aufbau: Aufbau) -> None:
    assert (await aufbau.holen("")).status_code == 422
    assert (await aufbau.holen("https://beispiel.test/" + "a" * 2100)).status_code == 422
    assert aufbau.netz.anfragen == []


async def test_eine_seite_wird_nicht_gelesen(aufbau: Aufbau) -> None:
    gelesen: list[bool] = []

    async def rumpf() -> AsyncIterator[bytes]:
        gelesen.append(True)
        yield b"<!doctype html><html></html>"

    aufbau.netz.seiten["https://beispiel.test/seite"] = lambda _: httpx.Response(
        200, content=rumpf(), headers={"Content-Type": "text/html; charset=utf-8"}
    )
    antwort = await aufbau.holen("https://beispiel.test/seite")
    assert antwort.status_code == 502
    assert antwort.json()["meldung"] == "Unter dieser Adresse liegt kein Bild als PNG, JPEG, GIF, WebP, AVIF oder BMP. Es wurde nichts geholt."
    assert gelesen == []


async def test_kein_bild_trotz_bildkopf(aufbau: Aufbau) -> None:
    aufbau.bild("https://beispiel.test/tarnung.png", b"<!doctype html><html><body>kein Bild</body></html>", "image/png")
    antwort = await aufbau.holen("https://beispiel.test/tarnung.png")
    assert antwort.status_code == 502 and "kein Bild als PNG" in antwort.json()["meldung"]


async def test_svg_nie(aufbau: Aufbau) -> None:
    aufbau.bild("https://beispiel.test/a.svg", SVG, "image/svg+xml")
    aufbau.bild("https://beispiel.test/b", SVG, "application/octet-stream")
    for adresse in ("https://beispiel.test/a.svg", "https://beispiel.test/b"):
        antwort = await aufbau.holen(adresse)
        assert antwort.status_code == 502
        assert "SVG-Grafik" in antwort.json()["meldung"] and "Skripte" in antwort.json()["meldung"]


async def test_groessengrenze(tmp_path: Path) -> None:
    async with _aufbau(tmp_path, netzbild_hoechstens_mb=0.01) as a:
        a.bild("https://beispiel.test/klein.png", png(8, 8))
        a.bild("https://beispiel.test/gross.png", png(8, 8) + bytes(20_000))
        assert (await a.holen("https://beispiel.test/klein.png")).status_code == 200
        antwort = await a.holen("https://beispiel.test/gross.png")
        assert antwort.status_code == 502
        assert antwort.json()["meldung"] == "Das Bild ist größer als 0,01 MB. Es wurde nichts geholt."


async def test_zeitgrenze_und_fehler_der_gegenstelle(tmp_path: Path) -> None:
    async with _aufbau(tmp_path, netzbild_zeitgrenze_s=0.2) as a:

        async def langsam(_: httpx.Request) -> httpx.Response:
            await asyncio.sleep(1)
            return httpx.Response(200, content=png(), headers={"Content-Type": "image/png"})

        a.netz.seiten["https://langsam.test/bild.png"] = langsam
        antwort = await a.holen("https://langsam.test/bild.png")
        assert antwort.status_code == 504
        assert antwort.json()["meldung"] == "Der Server des Bildes hat nicht innerhalb von 0.2 s geantwortet. Es wurde nichts geholt."
        antwort = await a.holen("https://beispiel.test/fehlt.png")
        assert antwort.status_code == 502
        assert antwort.json()["meldung"] == "Der Server des Bildes antwortet mit Fehler 404. Es wurde nichts geholt."


async def test_anbindung_mit_lampe_und_abschaltbar(tmp_path: Path) -> None:
    async with _aufbau(tmp_path) as a:
        liste = {x["id"]: x for x in (await a.client.get("/api/v1/anbindungen")).json()}
        info = liste["netzbild"]
        assert info["name"] == "Bilder aus dem Netz" and info["extern"] is True
        assert info["bereit"] is True and "höchstens 25 MB" in info["meldung"]
    async with _aufbau(tmp_path / "aus", netzbild=False) as a:
        info = {x["id"]: x for x in (await a.client.get("/api/v1/anbindungen")).json()}["netzbild"]
        assert info["eingerichtet"] is False and "MARKDOWNCRAFT_NETZBILD=true" in info["meldung"]
        a.bild("https://beispiel.test/bild.png", png())
        antwort = await a.holen("https://beispiel.test/bild.png")
        assert antwort.status_code == 404 and a.netz.anfragen == []


async def test_hoechstens_zwei_bilder_zugleich(aufbau: Aufbau) -> None:
    offen = 0
    hoechstens = 0

    async def langsam(_: httpx.Request) -> httpx.Response:
        nonlocal offen, hoechstens
        offen += 1
        hoechstens = max(hoechstens, offen)
        await asyncio.sleep(0.2)
        offen -= 1
        return httpx.Response(200, content=png(), headers={"Content-Type": "image/png"})

    for n in range(4):
        aufbau.netz.seiten[f"https://langsam.test/{n}.png"] = langsam
    antworten = await asyncio.gather(*(aufbau.holen(f"https://langsam.test/{n}.png") for n in range(4)))
    assert [a.status_code for a in antworten] == [200] * 4
    assert hoechstens == 2
