"""Linkvorschau und Kartenbilder gegen Attrappen über httpx.MockTransport: keine echten Abrufe.

Geprüft werden die Grenzen des Abrufs (nur http/https, nur GET, ohne Kekse, Umleitungen mit derselben Prüfung,
Zeit- und Größengrenze), die Metadaten als reiner Text, das verkleinerte Bild, der Zusammenbau des Kartenbilds aus
wenigen Kacheln und die Ablage im Bereich unter `.klartext/vorschau/`.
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
from markdowncraft_sync.ordner_speicher import OrdnerSpeicher
from markdowncraft_sync.vorschau.ablage import schluessel
from markdowncraft_sync.vorschau.karte import Kartenort, Ort, kachelplan, kartenort_aus, welt_pixel
from markdowncraft_sync.vorschau.seite import metadaten_aus_html, text_sauber

Antwort = Callable[[httpx.Request], httpx.Response]


def png(breite: int, hoehe: int, farbe: tuple[int, int, int] = (40, 120, 200)) -> bytes:
    ausgabe = io.BytesIO()
    Image.new("RGB", (breite, hoehe), farbe).save(ausgabe, "PNG")
    return ausgabe.getvalue()


SEITE = """<!doctype html><html><head>
<meta charset="iso-8859-1">
<title>Titel aus dem Kopf</title>
<meta property="og:title" content="Gr\xfc\xdfe &amp; mehr">
<meta property="og:description" content="Eine   Beschreibung
mit Zeilenumbruch und <b>Markup</b> als Text">
<meta property="og:site_name" content="Beispielseite">
<meta property="og:image" content="/bilder/gross.png">
<script>alert("nie")</script>
</head><body><p>Inhalt</p></body></html>""".encode("iso-8859-1")


@dataclass
class Netz:
    """Antwortet je Adresse; merkt sich jede Anfrage."""

    seiten: dict[str, Antwort] = field(default_factory=dict)
    anfragen: list[httpx.Request] = field(default_factory=list)

    async def __call__(self, anfrage: httpx.Request) -> httpx.Response:
        self.anfragen.append(anfrage)
        adresse = str(anfrage.url)
        antwort = self.seiten.get(adresse)
        if antwort is None:
            return httpx.Response(404, text="nicht da")
        ergebnis = antwort(anfrage)
        if asyncio.iscoroutine(ergebnis):
            return await ergebnis
        return ergebnis


@dataclass
class Aufbau:
    client: httpx.AsyncClient
    netz: Netz
    bereich: str
    ordner: Path

    def datei(self, pfad: str) -> bytes:
        return (self.ordner / pfad).read_bytes()


@asynccontextmanager
async def _aufbau(tmp_path: Path, **einstellungen: object) -> AsyncIterator[Aufbau]:
    netz = Netz()
    transport = httpx.MockTransport(netz)
    wurzel = tmp_path / "nas"
    wurzel.mkdir(parents=True)
    werte: dict[str, object] = {"abruf_zeitgrenze_s": 2, "abruf_kennung": "MarkdownCraft-Sync/Test (+kontakt@beispiel.test)"}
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
            yield Aufbau(client, netz, bereich["id"], wurzel / "Notizen")


@pytest.fixture
async def aufbau(tmp_path: Path) -> AsyncIterator[Aufbau]:
    async with _aufbau(tmp_path) as a:
        yield a


async def _vorschau(a: Aufbau, adresse: str) -> httpx.Response:
    return await a.client.post(
        "/api/v1/anbindungen/linkvorschau/holen", json={"bereich": a.bereich, "adresse": adresse}, headers={"X-Klartext-Geraet": "Mac"}
    )


# ---- Linkvorschau ----


async def test_metadaten_bild_und_ablage(aufbau: Aufbau) -> None:
    aufbau.netz.seiten["https://beispiel.test/artikel"] = lambda _: httpx.Response(
        200, content=SEITE, headers={"Content-Type": "text/html; charset=ISO-8859-1"}
    )
    aufbau.netz.seiten["https://beispiel.test/bilder/gross.png"] = lambda _: httpx.Response(
        200, content=png(1200, 800), headers={"Content-Type": "image/png"}
    )
    antwort = await _vorschau(aufbau, "https://beispiel.test/artikel#abschnitt")
    assert antwort.status_code == 200, antwort.text
    daten = antwort.json()
    assert daten["titel"] == "Grüße & mehr"
    assert daten["beschreibung"] == "Eine Beschreibung mit Zeilenumbruch und <b>Markup</b> als Text"
    assert daten["seitenname"] == "Beispielseite"
    assert daten["wirt"] == "beispiel.test"
    assert daten["adresse"] == "https://beispiel.test/artikel#abschnitt"
    s = schluessel("seite", "https://beispiel.test/artikel#abschnitt")
    assert daten["bild"] == f"{s}.webp"
    assert (daten["bild_breite"], daten["bild_hoehe"]) == (640, 427)
    # Abgelegt im Bereich: JSON wie die Antwort, Bild verkleinert als WebP
    gespeichert = json.loads(aufbau.datei(f".klartext/vorschau/{s}.json"))
    assert gespeichert == daten
    with Image.open(io.BytesIO(aufbau.datei(f".klartext/vorschau/{s}.webp"))) as bild:
        assert bild.format == "WEBP" and bild.size == (640, 427)
    # Nur GET, ohne Anker, mit eigenem User-Agent
    assert [(r.method, str(r.url)) for r in aufbau.netz.anfragen] == [
        ("GET", "https://beispiel.test/artikel"),
        ("GET", "https://beispiel.test/bilder/gross.png"),
    ]
    assert all(r.headers["user-agent"] == "MarkdownCraft-Sync/Test (+kontakt@beispiel.test)" for r in aufbau.netz.anfragen)


async def test_schluessel_wie_im_editor() -> None:
    # Gleiche Prüfwerte in tests/linkvorschau.test.ts: Dienst und Editor bilden denselben Dateinamen.
    assert schluessel("seite", "https://beispiel.test/artikel") == "662011d350588aa633c505f4f0ef74a3"
    assert schluessel("seite", " https://beispiel.test/artikel ") == "662011d350588aa633c505f4f0ef74a3"
    assert schluessel("karte", "https://www.openstreetmap.org/#map=15/52.52/13.405") == "6ef3f4dc4d22fff1a1b5abb6e598b77f"
    assert schluessel("seite", "x") != schluessel("karte", "x")


async def test_umleitungen_ohne_kekse(aufbau: Aufbau) -> None:
    aufbau.netz.seiten["http://kurz.test/a"] = lambda _: httpx.Response(
        301, headers={"Location": "https://lang.test/b", "Set-Cookie": "sitzung=geheim; Path=/"}
    )
    aufbau.netz.seiten["https://lang.test/b"] = lambda _: httpx.Response(
        302, headers={"Location": "/ziel?x=1", "Set-Cookie": "zweiter=auch"}
    )
    aufbau.netz.seiten["https://lang.test/ziel?x=1"] = lambda _: httpx.Response(
        200, text="<title>Ziel</title>", headers={"Content-Type": "text/html"}
    )
    antwort = await _vorschau(aufbau, "http://kurz.test/a")
    assert antwort.status_code == 200, antwort.text
    assert antwort.json()["titel"] == "Ziel"
    assert antwort.json()["endadresse"] == "https://lang.test/ziel?x=1"
    assert antwort.json()["bild"] is None
    assert len(aufbau.netz.anfragen) == 3
    assert all("cookie" not in r.headers for r in aufbau.netz.anfragen)


async def test_umleitung_auf_fremdes_schema_wird_abgewiesen(aufbau: Aufbau) -> None:
    aufbau.netz.seiten["https://beispiel.test/weiter"] = lambda _: httpx.Response(302, headers={"Location": "file:///etc/passwd"})
    antwort = await _vorschau(aufbau, "https://beispiel.test/weiter")
    assert antwort.status_code == 422
    assert "nur http und https" in antwort.json()["meldung"]
    assert len(aufbau.netz.anfragen) == 1
    assert not (aufbau.ordner / ".klartext" / "vorschau").exists()


async def test_hoechstens_wenige_umleitungen(aufbau: Aufbau) -> None:
    for i in range(6):
        aufbau.netz.seiten[f"https://kreis.test/{i}"] = lambda _, i=i: httpx.Response(302, headers={"Location": f"/{i + 1}"})
    antwort = await _vorschau(aufbau, "https://kreis.test/0")
    assert antwort.status_code == 502
    assert "mehr als 3 Mal" in antwort.json()["meldung"]
    assert len(aufbau.netz.anfragen) == 4


@pytest.mark.parametrize(
    "adresse",
    ["ftp://beispiel.test/datei", "javascript:alert(1)", "file:///etc/passwd", "https://nutzer:kennwort@beispiel.test/", "https://", "https://bei spiel.test/"],
)
async def test_nur_http_und_https(aufbau: Aufbau, adresse: str) -> None:
    antwort = await _vorschau(aufbau, adresse)
    assert antwort.status_code == 422
    assert antwort.json()["art"] == "ungueltiger_name"
    assert aufbau.netz.anfragen == []


async def test_groessengrenze(tmp_path: Path) -> None:
    async with _aufbau(tmp_path, abruf_seite_hoechstens_kb=16, abruf_bild_hoechstens_mb=0.01) as a:
        seite = b"<title>Lang</title><meta property='og:image' content='https://bild.test/x.png'>" + b"x" * 200_000
        a.netz.seiten["https://lang.test/"] = lambda _: httpx.Response(200, content=seite, headers={"Content-Type": "text/html"})
        a.netz.seiten["https://bild.test/x.png"] = lambda _: httpx.Response(200, content=png(2000, 2000, (1, 2, 3)) + b"\0" * 20_000, headers={"Content-Type": "image/png"})
        antwort = await _vorschau(a, "https://lang.test/")
        assert antwort.status_code == 200, antwort.text
        assert antwort.json()["titel"] == "Lang"
        # Das Bild ist größer als erlaubt: die Vorschau bleibt ohne Bild
        assert antwort.json()["bild"] is None


async def test_zeitgrenze(tmp_path: Path) -> None:
    async with _aufbau(tmp_path, abruf_zeitgrenze_s=0.2) as a:

        async def langsam(_: httpx.Request) -> httpx.Response:
            await asyncio.sleep(2)
            return httpx.Response(200, text="<title>zu spät</title>", headers={"Content-Type": "text/html"})

        a.netz.seiten["https://langsam.test/"] = langsam
        antwort = await _vorschau(a, "https://langsam.test/")
        assert antwort.status_code == 504
        assert "0.2 s" in antwort.json()["meldung"]


async def test_fehlerstatus_und_keine_verbindung(aufbau: Aufbau) -> None:
    antwort = await _vorschau(aufbau, "https://beispiel.test/fehlt")
    assert antwort.status_code == 502 and "Fehler 404" in antwort.json()["meldung"]

    def weg(anfrage: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("weg", request=anfrage)

    aufbau.netz.seiten["https://weg.test/"] = weg
    antwort = await _vorschau(aufbau, "https://weg.test/")
    assert antwort.status_code == 502 and "keine Verbindung" in antwort.json()["meldung"]


async def test_bild_und_andere_dateien_ohne_html(aufbau: Aufbau) -> None:
    aufbau.netz.seiten["https://beispiel.test/fotos/Hafen%20am%20Abend.png"] = lambda _: httpx.Response(
        200, content=png(300, 200), headers={"Content-Type": "image/png"}
    )
    aufbau.netz.seiten["https://beispiel.test/plan.pdf"] = lambda _: httpx.Response(
        200, content=b"%PDF-1.7", headers={"Content-Type": "application/pdf"}
    )
    bild = (await _vorschau(aufbau, "https://beispiel.test/fotos/Hafen%20am%20Abend.png")).json()
    assert bild["titel"] == "Hafen am Abend.png" and bild["bild"] and bild["bild_breite"] == 300
    pdf = (await _vorschau(aufbau, "https://beispiel.test/plan.pdf")).json()
    assert pdf["titel"] == "plan.pdf" and pdf["bild"] is None and pdf["beschreibung"] == ""


async def test_svg_wird_kein_vorschaubild(aufbau: Aufbau) -> None:
    aufbau.netz.seiten["https://beispiel.test/"] = lambda _: httpx.Response(
        200, text='<meta property="og:image" content="https://beispiel.test/logo.svg">', headers={"Content-Type": "text/html"}
    )
    aufbau.netz.seiten["https://beispiel.test/logo.svg"] = lambda _: httpx.Response(
        200, text="<svg onload='alert(1)'/>", headers={"Content-Type": "image/svg+xml"}
    )
    daten = (await _vorschau(aufbau, "https://beispiel.test/")).json()
    assert daten["bild"] is None
    assert daten["titel"] == ""


async def test_linkvorschau_abschaltbar(tmp_path: Path) -> None:
    async with _aufbau(tmp_path, linkvorschau=False) as a:
        liste = {x["id"]: x for x in (await a.client.get("/api/v1/anbindungen")).json()}
        assert liste["linkvorschau"]["eingerichtet"] is False and liste["linkvorschau"]["extern"] is True
        assert "MARKDOWNCRAFT_LINKVORSCHAU" in liste["linkvorschau"]["meldung"]
        antwort = await _vorschau(a, "https://beispiel.test/")
        assert antwort.status_code == 404
        assert a.netz.anfragen == []


async def test_pruefen_geht_nicht_ins_netz(aufbau: Aufbau) -> None:
    liste = {x["id"]: x for x in (await aufbau.client.get("/api/v1/anbindungen")).json()}
    for kennung in ("linkvorschau", "karte"):
        assert liste[kennung]["bereit"] is True and liste[kennung]["extern"] is True
        assert (await aufbau.client.post(f"/api/v1/anbindungen/{kennung}/pruefen")).status_code == 200
    assert liste["codesandbox"]["extern"] is False
    assert liste["karte"]["adresse"] == "https://tile.openstreetmap.org/{z}/{x}/{y}.png"
    assert "tile.openstreetmap.org" in liste["karte"]["meldung"]
    assert aufbau.netz.anfragen == []


async def test_unbekannter_bereich(aufbau: Aufbau) -> None:
    antwort = await aufbau.client.post("/api/v1/anbindungen/linkvorschau/holen", json={"bereich": "nas:gibtsnicht", "adresse": "https://x.test/"})
    assert antwort.status_code == 410 and antwort.json()["art"] == "bereich_weg"
    assert aufbau.netz.anfragen == []


def test_metadaten_reihenfolge_und_text() -> None:
    html = b"""<title> Nur   Titel </title><meta name="description" content="Kurz"><meta name="twitter:image" content="b.png">"""
    m = metadaten_aus_html(html, None, "https://x.test/a/")
    assert (m.titel, m.beschreibung, m.bild) == ("Nur Titel", "Kurz", "https://x.test/a/b.png")
    assert text_sauber("a‮b\x00c " + "wort " * 200, 40).endswith("...")
    assert len(text_sauber("wort " * 200, 40)) <= 40


# ---- Kartenbilder ----


def test_kartenort_aus_adressen() -> None:
    ort = kartenort_aus("https://www.openstreetmap.org/?mlat=52.52&mlon=13.405#map=15/52.5200/13.4050", 640)
    assert ort == Kartenort(15, Ort(52.52, 13.405), Ort(52.52, 13.405))
    eingebettet = kartenort_aus(
        "https://www.openstreetmap.org/export/embed.html?bbox=13.38,52.51,13.43,52.53&layer=mapnik&marker=52.52,13.405", 640
    )
    assert eingebettet.zoom == 14 and eingebettet.markierung == Ort(52.52, 13.405)
    assert kartenort_aus("https://www.openstreetmap.org/?mlat=48.1&mlon=11.5", 640).zoom == 15
    for falsch in ("https://maps.beispiel.test/#map=15/52/13", "https://www.openstreetmap.org/", "https://www.openstreetmap.org/#map=15/99/13"):
        with pytest.raises(Exception, match="keine Karte als Bild"):
            kartenort_aus(falsch, 640)


def test_kachelplan_wenige_kacheln() -> None:
    ort = Kartenort(15, Ort(52.52, 13.405), None)
    kacheln, (links, oben) = kachelplan(ort, 640, 320)
    assert 6 <= len(kacheln) <= 12
    mx, my = welt_pixel(ort.mitte, 15)
    assert (round(mx - links), round(my - oben)) == (320, 160)
    # Jede Kachel überdeckt einen Teil des Bilds
    assert all(-256 < k.links < 640 and -256 < k.oben < 320 for k in kacheln)
    # Am Rand der Welt: Längen wiederholen sich, Breiten außerhalb fehlen
    rand, _ = kachelplan(Kartenort(1, Ort(85, 179.9), None), 640, 320)
    assert all(0 <= k.x < 2 and 0 <= k.y < 2 for k in rand)


async def _karte(a: Aufbau, adresse: str) -> httpx.Response:
    return await a.client.post("/api/v1/anbindungen/karte/holen", json={"bereich": a.bereich, "adresse": adresse})


def _kacheln_anbieten(a: Aufbau) -> None:
    async def kachel(anfrage: httpx.Request) -> httpx.Response:
        return httpx.Response(200, content=png(256, 256, (200, 220, 200)), headers={"Content-Type": "image/png"})

    a.netz.seiten = _Kachelnetz(kachel)  # type: ignore[assignment]


class _Kachelnetz(dict[str, Antwort]):
    """Antwortet auf jede Kachel von tile.openstreetmap.org mit demselben Bild."""

    def __init__(self, antwort: Callable[[httpx.Request], object]) -> None:
        super().__init__()
        self._antwort = antwort

    def get(self, adresse: str, vorgabe: Antwort | None = None) -> Antwort | None:  # type: ignore[override]
        return self._antwort if adresse.startswith("https://tile.openstreetmap.org/") else vorgabe  # type: ignore[return-value]


async def test_kartenbild_aus_kacheln(aufbau: Aufbau) -> None:
    _kacheln_anbieten(aufbau)
    adresse = "https://www.openstreetmap.org/?mlat=52.52&mlon=13.405#map=15/52.52/13.405"
    antwort = await _karte(aufbau, adresse)
    assert antwort.status_code == 200, antwort.text
    daten = antwort.json()
    assert (daten["zoom"], daten["breite"], daten["laenge"]) == (15, 52.52, 13.405)
    assert daten["markierung"] == {"breite": 52.52, "laenge": 13.405}
    assert daten["vermerk"] == "© OpenStreetMap-Mitwirkende" and daten["quelle"] == "tile.openstreetmap.org"
    s = schluessel("karte", adresse)
    assert daten["bild"] == f"{s}.webp"
    assert json.loads(aufbau.datei(f".klartext/vorschau/{s}.json")) == daten
    with Image.open(io.BytesIO(aufbau.datei(f".klartext/vorschau/{s}.webp"))) as bild:
        assert bild.size == (640, 320)
        rot, gruen, blau = bild.convert("RGB").getpixel((320, 160))
        assert rot > 150 and gruen < 120 and blau < 120  # Markierung in der Mitte
        assert bild.convert("RGB").getpixel((10, 10))[1] > 200  # sonst die Kachel
    anfragen = aufbau.netz.anfragen
    assert 6 <= len(anfragen) <= 12
    assert all(r.url.host == "tile.openstreetmap.org" and r.url.path.startswith("/15/") for r in anfragen)
    assert all(r.headers["user-agent"].startswith("MarkdownCraft-Sync/") and "cookie" not in r.headers for r in anfragen)


async def test_kachelquelle_einstellbar_und_abschaltbar(tmp_path: Path) -> None:
    async with _aufbau(tmp_path, karte_kacheln="https://kacheln.heim.test/{z}/{x}/{y}.png", karte_vermerk="Eigene Kacheln") as a:

        async def kachel(_: httpx.Request) -> httpx.Response:
            return httpx.Response(200, content=png(256, 256), headers={"Content-Type": "image/png"})

        class Heimnetz(dict[str, Antwort]):
            def get(self, adresse: str, vorgabe: Antwort | None = None) -> Antwort | None:  # type: ignore[override]
                return kachel if adresse.startswith("https://kacheln.heim.test/") else vorgabe  # type: ignore[return-value]

        a.netz.seiten = Heimnetz()
        daten = (await _karte(a, "https://www.openstreetmap.org/#map=12/48.1/11.5")).json()
        assert daten["vermerk"] == "Eigene Kacheln" and daten["quelle"] == "kacheln.heim.test"
        assert daten["markierung"] is None
    async with _aufbau(tmp_path / "aus", karte_kacheln="") as a:
        info = {x["id"]: x for x in (await a.client.get("/api/v1/anbindungen")).json()}["karte"]
        assert info["eingerichtet"] is False
        antwort = await _karte(a, "https://www.openstreetmap.org/#map=12/48.1/11.5")
        assert antwort.status_code == 404 and a.netz.anfragen == []


async def test_kachelfehler_faerbt_die_lampe(aufbau: Aufbau) -> None:
    antwort = await _karte(aufbau, "https://www.openstreetmap.org/#map=15/52.52/13.405")
    assert antwort.status_code == 502
    assert "Die Kachelquelle antwortet mit Fehler 404" in antwort.json()["meldung"]
    info = {x["id"]: x for x in (await aufbau.client.get("/api/v1/anbindungen")).json()}["karte"]
    assert info["erreichbar"] is False and "hat nicht geklappt" in info["meldung"]
    # Die Lampe ist rot, aber die Karten bleiben abrufbar: sonst käme der nächste Versuch nie (Gegenprüfung).
    assert info["bereit"] is True
    assert len(aufbau.netz.anfragen) == 1  # beim ersten Fehler hört der Zusammenbau auf
    _kacheln_anbieten(aufbau)
    assert (await _karte(aufbau, "https://www.openstreetmap.org/#map=15/52.52/13.405")).status_code == 200
    info = {x["id"]: x for x in (await aufbau.client.get("/api/v1/anbindungen")).json()}["karte"]
    assert info["bereit"] is True


async def test_karte_nur_von_openstreetmap(aufbau: Aufbau) -> None:
    antwort = await _karte(aufbau, "https://karten.beispiel.test/#map=15/52.52/13.405")
    assert antwort.status_code == 422
    assert aufbau.netz.anfragen == []


async def test_ungueltige_kachelquelle(tmp_path: Path) -> None:
    async with _aufbau(tmp_path, karte_kacheln="ftp://kacheln.test/kachel.png") as a:
        info = {x["id"]: x for x in (await a.client.get("/api/v1/anbindungen")).json()}["karte"]
        assert info["eingerichtet"] is True and info["erreichbar"] is False and "{z}" in info["meldung"]
        assert (await _karte(a, "https://www.openstreetmap.org/#map=15/52.52/13.405")).status_code == 503


# ---- Grenzen beim Entpacken (Gegenprüfung) ----


async def _strom(daten: bytes, stueck: int = 65536) -> AsyncIterator[bytes]:
    """Antwort in Stücken wie aus dem Netz (Bytes am Stück liest httpx sofort und entpackt sie selbst)."""
    for i in range(0, len(daten), stueck):
        yield daten[i : i + stueck]


async def test_gepackte_antwort_nur_bis_zur_grenze_entpackt() -> None:
    import gzip
    import tracemalloc

    from markdowncraft_sync.vorschau.abruf import Abruf

    bombe = gzip.compress(b"<title>Klein gepackt</title>" + b"\0" * 100_000_000, 9)
    anfragen: list[httpx.Request] = []

    def antwort(anfrage: httpx.Request) -> httpx.Response:
        anfragen.append(anfrage)
        return httpx.Response(200, headers={"Content-Type": "text/html", "Content-Encoding": "gzip"}, content=_strom(bombe))

    abruf = Abruf(kennung="Test", zeitgrenze_s=5, umleitungen=0, transport=httpx.MockTransport(antwort))
    tracemalloc.start()
    try:
        ergebnis = await abruf.holen("https://bombe.test/", hoechstens=64 * 1024, annehmen="text/html")
        _, spitze = tracemalloc.get_traced_memory()
    finally:
        tracemalloc.stop()
    assert ergebnis.gekuerzt and len(ergebnis.daten) == 64 * 1024
    assert ergebnis.daten.startswith(b"<title>Klein gepackt</title>")
    assert spitze < 4_000_000, f"Spitze {spitze} Bytes"
    assert anfragen[0].headers["accept-encoding"] == "gzip, deflate"


@pytest.mark.parametrize("roh", [True, False])
async def test_deflate_mit_und_ohne_kopf(roh: bool) -> None:
    import zlib

    from markdowncraft_sync.vorschau.abruf import Abruf

    packer = zlib.compressobj(wbits=-zlib.MAX_WBITS if roh else zlib.MAX_WBITS)
    daten = packer.compress(b"<title>Deflate</title>") + packer.flush()
    transport = httpx.MockTransport(
        lambda _: httpx.Response(200, headers={"Content-Type": "text/html", "Content-Encoding": "deflate"}, content=_strom(daten))
    )
    ergebnis = await Abruf(kennung="Test", zeitgrenze_s=5, umleitungen=0, transport=transport).holen(
        "https://deflate.test/", hoechstens=1024, annehmen="text/html"
    )
    assert ergebnis.daten == b"<title>Deflate</title>" and not ergebnis.gekuerzt


async def test_nicht_angefragtes_packverfahren(aufbau: Aufbau) -> None:
    aufbau.netz.seiten["https://br.test/"] = lambda _: httpx.Response(
        200, content=_strom(b"\x1b\x00\x00"), headers={"Content-Type": "text/html", "Content-Encoding": "br"}
    )
    antwort = await _vorschau(aufbau, "https://br.test/")
    assert antwort.status_code == 502
    assert "Packverfahren (br)" in antwort.json()["meldung"]
    assert not (aufbau.ordner / ".klartext" / "vorschau").exists()


@pytest.mark.filterwarnings("ignore::PIL.Image.DecompressionBombWarning")
def test_bild_ueber_der_pixelgrenze_wird_nicht_entpackt() -> None:
    from markdowncraft_sync.vorschau.bild import HOECHSTE_PIXEL, verkleinern

    # Zwischen der Grenze und ihrem Doppelten warnt Pillow nur; die Vorschau nimmt das Bild trotzdem nicht.
    ausgabe = io.BytesIO()
    Image.new("1", (8000, 6000)).save(ausgabe, "PNG")
    assert 8000 * 6000 > HOECHSTE_PIXEL
    assert verkleinern(ausgabe.getvalue(), 640) is None
    assert verkleinern(png(1200, 800), 640) is not None


async def test_zeitgrenze_fuer_das_ganze_kartenbild(tmp_path: Path) -> None:
    async with _aufbau(tmp_path, karte_zeitgrenze_s=0.3) as a:

        async def langsam(_: httpx.Request) -> httpx.Response:
            await asyncio.sleep(0.2)  # jede Kachel für sich in der Frist eines Abrufs, alle zusammen nicht
            return httpx.Response(200, content=png(256, 256), headers={"Content-Type": "image/png"})

        a.netz.seiten = _Kachelnetz(langsam)  # type: ignore[assignment]
        antwort = await _karte(a, "https://www.openstreetmap.org/#map=15/52.52/13.405")
        assert antwort.status_code == 504
        assert "nicht innerhalb von 0.3 s" in antwort.json()["meldung"]
        assert len(a.netz.anfragen) < 12
        assert not (a.ordner / ".klartext" / "vorschau").exists()
        info = {x["id"]: x for x in (await a.client.get("/api/v1/anbindungen")).json()}["karte"]
        assert info["erreichbar"] is False and info["bereit"] is True
