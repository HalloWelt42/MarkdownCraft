"""Schnittstelle /api/v1 gegen einen echten uvicorn-Server (Cloud als Attrappe, NAS in tmp_path)."""

from __future__ import annotations

import contextlib
import json
import threading
import time
from collections.abc import Iterator
from pathlib import Path

import httpx
import pytest
import uvicorn
from appkern.kellerwolke import KellerwolkeFehler as CloudFehler, ZuGross
from attrappe import CloudAttrappe
from conftest import einstellungen_fuer

from markdowncraft_sync.api import erzeuge_app
from markdowncraft_sync.einstellungen import Einstellungen
from markdowncraft_sync.cloud_speicher import CloudSpeicher
from markdowncraft_sync.ordner_speicher import OrdnerSpeicher
from markdowncraft_sync.speicher import Speicher


@pytest.fixture
def dienst(tmp_path: Path) -> Iterator[httpx.Client]:
    with _laufender_dienst(tmp_path) as client:
        yield client


@contextlib.contextmanager
def _laufender_dienst(tmp_path: Path, cloud: CloudAttrappe | None = None, **einstellungen: object) -> Iterator[httpx.Client]:
    (tmp_path / "nas").mkdir()

    def fabrik(e: Einstellungen) -> list[Speicher]:
        return [
            CloudSpeicher("cloud", "Cloud", cloud or CloudAttrappe()),
            OrdnerSpeicher("nas", "NAS", tmp_path / "nas", e.nas_abfrage_s, e.nas_muss_eingehaengt_sein),
        ]

    app = erzeuge_app(einstellungen_fuer(tmp_path, cors_urspruenge="https://markdowncraft.test", **einstellungen), fabrik)
    server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=0, log_level="warning", timeout_graceful_shutdown=1))
    faden = threading.Thread(target=server.run, daemon=True)
    faden.start()
    ende = time.monotonic() + 5
    while not server.started:
        assert time.monotonic() < ende, "Dienst startet nicht"
        time.sleep(0.02)
    port = server.servers[0].sockets[0].getsockname()[1]
    with httpx.Client(base_url=f"http://127.0.0.1:{port}/api/v1", timeout=5) as client:
        yield client
    server.should_exit = True
    faden.join(5)


def test_zustand_und_speicher(dienst: httpx.Client) -> None:
    zustand = dienst.get("/zustand").json()
    assert zustand["bereit"] is True
    assert [s["id"] for s in zustand["speicher"]] == ["cloud", "nas"]
    assert all(s["erreichbar"] for s in dienst.get("/speicher").json())


@pytest.mark.parametrize("speicher", ["cloud", "nas"])
def test_ablauf(dienst: httpx.Client, speicher: str) -> None:
    angelegt = dienst.post("/bereiche", json={"speicher": speicher, "name": "Notizen"})
    assert angelegt.status_code == 201, angelegt.text
    bid = angelegt.json()["id"]
    assert bid.startswith(f"{speicher}:")
    assert bid in [b["id"] for b in dienst.get("/bereiche").json()]

    neu = dienst.put(f"/bereiche/{bid}/text", params={"pfad": "Seite.md"}, json={"text": "a\nb\nc\n", "geraet": "Mac"})
    assert neu.status_code == 200, neu.text
    basis = neu.json()["fassung"]
    dienst.put(f"/bereiche/{bid}/text", params={"pfad": "Seite.md"}, json={"text": "A\nb\nc\n", "basis": basis, "basis_text": "a\nb\nc\n"})
    zusammen = dienst.put(
        f"/bereiche/{bid}/text",
        params={"pfad": "Seite.md"},
        json={"text": "a\nb\nC\n", "basis": basis, "basis_text": "a\nb\nc\n", "geraet": "iPad"},
    ).json()
    assert zusammen["text"] == "A\nb\nC\n" and zusammen["zusammengefuehrt"] is True

    gelesen = dienst.get(f"/bereiche/{bid}/datei", params={"pfad": "Seite.md"})
    assert gelesen.content == b"A\nb\nC\n"
    assert gelesen.headers["content-type"].startswith("text/markdown")
    assert gelesen.headers["etag"] == f'"{zusammen["fassung"]}"'
    assert dienst.get(f"/bereiche/{bid}/datei", params={"pfad": "Seite.md"}, headers={"If-None-Match": gelesen.headers["etag"]}).status_code == 304

    bild = dienst.put(f"/bereiche/{bid}/datei", params={"pfad": "Bilder/a.png"}, content=b"\x89PNG\x00", headers={"X-Klartext-Geraet": "iPhone"})
    assert bild.status_code == 200, bild.text
    assert dienst.post(f"/bereiche/{bid}/ordner", json={"pfad": "Leer"}).status_code == 200
    assert dienst.post(f"/bereiche/{bid}/verschieben", json={"von": "Bilder", "nach": "Leer/Bilder"}).status_code == 200
    assert dienst.post(f"/bereiche/{bid}/kopieren", json={"von": "Seite.md", "nach": "Kopie.md"}).status_code == 200
    assert dienst.post(f"/bereiche/{bid}/papierkorb", json={"pfad": "Kopie.md"}).status_code == 200
    baum = {e["pfad"]: e["art"] for e in dienst.get(f"/bereiche/{bid}/baum").json()}
    assert baum == {"Leer": "ordner", "Leer/Bilder": "ordner", "Leer/Bilder/a.png": "datei", "Seite.md": "datei"}

    umbenannt = dienst.post(f"/bereiche/{bid}/umbenennen", json={"name": "Tagebuch"}).json()
    assert umbenannt["id"] == bid and umbenannt["name"] == "Tagebuch"


@pytest.mark.parametrize("speicher", ["cloud", "nas"])
def test_anfang_einer_datei(dienst: httpx.Client, speicher: str) -> None:
    """`Range: bytes=0-N` liefert nur den Anfang (Kopf einer Notiz für den Seitenbaum) mit der ganzen Größe."""
    bid = dienst.post("/bereiche", json={"speicher": speicher, "name": "Notizen"}).json()["id"]
    inhalt = b"<svg>" + b"x" * 10_000 + b"</svg>\n"
    assert dienst.put(f"/bereiche/{bid}/datei", params={"pfad": "Handschrift/A.handschrift.svg"}, content=inhalt).status_code == 200
    ganz = dienst.get(f"/bereiche/{bid}/datei", params={"pfad": "Handschrift/A.handschrift.svg"})
    teil = dienst.get(f"/bereiche/{bid}/datei", params={"pfad": "Handschrift/A.handschrift.svg"}, headers={"Range": "bytes=0-4095"})
    assert teil.status_code == 206
    assert teil.content == inhalt[:4096]
    assert teil.headers["content-range"] == f"bytes 0-4095/{len(inhalt)}"
    assert teil.headers["etag"] == ganz.headers["etag"] and teil.headers["x-klartext-fassung"] == ganz.headers["x-klartext-fassung"]
    # Kürzer als verlangt: die ganze Datei als Bereich
    kurz = dienst.get(f"/bereiche/{bid}/datei", params={"pfad": "Handschrift/A.handschrift.svg"}, headers={"Range": "bytes=0-99999"})
    assert kurz.status_code == 206 and kurz.content == inhalt and kurz.headers["content-range"] == f"bytes 0-{len(inhalt) - 1}/{len(inhalt)}"
    # Ein Stück aus der Mitte, auch über das Ende hinaus; ganz dahinter gibt es nichts
    mitte = dienst.get(f"/bereiche/{bid}/datei", params={"pfad": "Handschrift/A.handschrift.svg"}, headers={"Range": "bytes=10-20"})
    assert mitte.status_code == 206 and mitte.content == inhalt[10:21] and mitte.headers["content-range"] == f"bytes 10-20/{len(inhalt)}"
    n = len(inhalt)
    rest = dienst.get(f"/bereiche/{bid}/datei", params={"pfad": "Handschrift/A.handschrift.svg"}, headers={"Range": f"bytes={n - 5}-{n + 99}"})
    assert rest.status_code == 206 and rest.content == inhalt[-5:] and rest.headers["content-range"] == f"bytes {n - 5}-{n - 1}/{n}"
    hinter = dienst.get(f"/bereiche/{bid}/datei", params={"pfad": "Handschrift/A.handschrift.svg"}, headers={"Range": f"bytes={n}-{n + 9}"})
    assert hinter.status_code == 416 and hinter.content == b"" and hinter.headers["content-range"] == f"bytes */{n}"
    # Andere Formen liefern die ganze Datei
    for form in ("bytes=5-", "bytes=-5", "bytes=20-10", "bytes=0-1,4-5"):
        ganze = dienst.get(f"/bereiche/{bid}/datei", params={"pfad": "Handschrift/A.handschrift.svg"}, headers={"Range": form})
        assert ganze.status_code == 200 and ganze.content == inhalt
    # Leere Datei: ganz und leer
    assert dienst.put(f"/bereiche/{bid}/datei", params={"pfad": "leer.txt"}, content=b"").status_code == 200
    leer = dienst.get(f"/bereiche/{bid}/datei", params={"pfad": "leer.txt"}, headers={"Range": "bytes=0-4095"})
    assert leer.status_code == 200 and leer.content == b""
    fehlt = dienst.get(f"/bereiche/{bid}/datei", params={"pfad": "fehlt.svg"}, headers={"Range": "bytes=0-4095"})
    assert fehlt.status_code == 404 and fehlt.json()["art"] == "nicht_gefunden"


@pytest.mark.parametrize("speicher", ["cloud", "nas"])
def test_html_und_svg_laufen_nie_mit_skript(dienst: httpx.Client, speicher: str) -> None:
    """Gleicher Ursprung wie die App: kein Raten des Typs, HTML und SVG als Seite abgeschottet."""
    bid = dienst.post("/bereiche", json={"speicher": speicher, "name": "Abschottung"}).json()["id"]
    for pfad in ("böse.html", "Bild.svg", "ohne"):
        assert dienst.put(f"/bereiche/{bid}/datei", params={"pfad": pfad}, content=b"<script>alert(1)</script>").status_code == 200
        antwort = dienst.get(f"/bereiche/{bid}/datei", params={"pfad": pfad})
        assert antwort.headers["x-content-type-options"] == "nosniff"
        assert antwort.headers["content-security-policy"].startswith("sandbox")
    assert dienst.put(f"/bereiche/{bid}/datei", params={"pfad": "a.png"}, content=b"\x89PNG").status_code == 200
    bild = dienst.get(f"/bereiche/{bid}/datei", params={"pfad": "a.png"})
    assert bild.headers["x-content-type-options"] == "nosniff"
    assert "content-security-policy" not in bild.headers


def test_anfang_liest_nur_den_anfang_aus_der_cloud(tmp_path: Path) -> None:
    """Die Cloud liefert nur den verlangten Bereich; die ganze Datei geht nicht durchs Netz."""
    import asyncio

    attrappe = CloudAttrappe()
    speicher = CloudSpeicher("cloud", "Cloud", attrappe)

    async def ablauf() -> None:
        bereich = await speicher.bereich_anlegen("B")
        fassung = await speicher.schreiben(bereich.id, "a.svg", b"k" * 100 + b"r" * 1_000_000, None)
        vorher = dict(attrappe.aufrufe)
        anfang = await speicher.lesen_stueck(bereich.id, "a.svg", 100)
        assert anfang is not None and anfang.daten == b"k" * 100 and anfang.groesse == 1_000_100 and anfang.fassung == fassung
        assert attrappe.aufrufe.get("lesen_ganz", 0) == vorher.get("lesen_ganz", 0)
        assert attrappe.aufrufe.get("lesen", 0) == vorher.get("lesen", 0) + 1
        mitte = await speicher.lesen_stueck(bereich.id, "a.svg", 4, 98)
        assert mitte is not None and mitte.daten == b"kkrr"
        dahinter = await speicher.lesen_stueck(bereich.id, "a.svg", 4, 1_000_100)
        assert dahinter is not None and dahinter.daten == b"" and dahinter.groesse == 1_000_100
        assert attrappe.aufrufe.get("lesen_ganz", 0) == vorher.get("lesen_ganz", 0)
        assert await speicher.lesen_stueck(bereich.id, "fehlt.svg", 100) is None

    asyncio.run(ablauf())


def test_fehler_als_json(dienst: httpx.Client) -> None:
    bid = dienst.post("/bereiche", json={"speicher": "nas", "name": "B"}).json()["id"]
    falsch = dienst.get(f"/bereiche/{bid}/datei", params={"pfad": "../geheim"})
    assert falsch.status_code == 400 and falsch.json()["art"] == "ungueltiger_name"
    fehlt = dienst.get(f"/bereiche/{bid}/datei", params={"pfad": "fehlt.md"})
    assert fehlt.status_code == 404 and fehlt.json()["art"] == "nicht_gefunden" and fehlt.json()["pfad"] == "fehlt.md"
    # Auf Wunsch kommt "gibt es nicht" als leere Antwort, nicht als Fehler; andere Fehler bleiben Fehler.
    leer = dienst.get(f"/bereiche/{bid}/datei", params={"pfad": "fehlt.md"}, headers={"X-Klartext-Fehlt": "leer"})
    assert leer.status_code == 204 and leer.headers["X-Klartext-Fehlt"] == "leer" and leer.content == b""
    falsch_leer = dienst.get(f"/bereiche/{bid}/datei", params={"pfad": "../geheim"}, headers={"X-Klartext-Fehlt": "leer"})
    assert falsch_leer.status_code == 400
    unbekannt = dienst.get("/bereiche/nas:00000000-0000-0000-0000-000000000000/baum")
    assert unbekannt.status_code == 410 and unbekannt.json()["art"] == "bereich_weg"
    kaputt = dienst.put(f"/bereiche/{bid}/text", params={"pfad": "a.md"}, content=b"kein json")
    assert kaputt.status_code == 422 and "meldung" in kaputt.json()
    speicher = dienst.post("/bereiche", json={"speicher": "gibtsnicht", "name": "x"})
    assert speicher.status_code == 404 and "eingerichtet" in speicher.json()["meldung"]


def test_zu_gross_ist_nicht_voll(tmp_path: Path) -> None:
    """Eine Datei über der Grenze beantwortet der Dienst mit `413 zu_gross`, Grenze und Größe in Bytes.
    413, nicht 507: Eine ältere App, die die Art nicht kennt, liest 413 als endgültig und sendet nicht endlos neu."""
    with _laufender_dienst(tmp_path, hoechste_dateigroesse_mb=0.001) as dienst:
        grenze = int(0.001 * 1024 * 1024)
        bid = dienst.post("/bereiche", json={"speicher": "nas", "name": "B"}).json()["id"]
        text = dienst.put(f"/bereiche/{bid}/text", params={"pfad": "a.md"}, json={"text": "x" * 2000})
        assert text.status_code == 413
        assert {k: v for k, v in text.json().items() if k != "meldung"} == {"art": "zu_gross", "pfad": "a.md", "grenze": grenze, "groesse": 2000}
        assert "nicht gespeichert" in text.json()["meldung"]
        datei = dienst.put(f"/bereiche/{bid}/datei", params={"pfad": "b.bin"}, content=b"x" * 2000)
        assert datei.status_code == 413
        assert {k: v for k, v in datei.json().items() if k != "meldung"} == {"art": "zu_gross", "grenze": grenze, "groesse": 2000}
        # Text samt Basistext über der Grenze des Rumpfs: Gemessen ist nur die Anfrage, die Antwort behauptet nichts über
        # die Datei. Der Text allein (500 Bytes) liegt unter der Grenze der Datei.
        rumpf = dienst.put(f"/bereiche/{bid}/text", params={"pfad": "a.md"}, json={"text": "x" * 500, "basis_text": "y" * 3000})
        assert rumpf.status_code == 413
        assert {k: v for k, v in rumpf.json().items() if k != "meldung"} == {"art": "zu_gross", "anfrage_grenze": grenze * 3}
        assert "Anfrage ist größer" in rumpf.json()["meldung"] and "Datei" not in rumpf.json()["meldung"]
        assert dienst.get(f"/bereiche/{bid}/baum").json() == []


def test_zu_gross_fuer_die_cloud_nennt_sie(tmp_path: Path) -> None:
    """Lehnt die Cloud eine Datei als zu groß ab, nennt die Antwort sie als `speicher` und keine Grenze: Die App
    sagt dann nicht, der Sync-Dienst nehme die Datei nicht an."""
    attrappe = CloudAttrappe()

    async def zu_gross(*_: object, **__: object) -> None:
        raise ZuGross("Datei über der Grenze", 413)

    with _laufender_dienst(tmp_path, attrappe) as dienst:
        bid = dienst.post("/bereiche", json={"speicher": "cloud", "name": "Notizen"}).json()["id"]
        attrappe.schreiben = zu_gross  # type: ignore[method-assign]
        antwort = dienst.put(f"/bereiche/{bid}/datei", params={"pfad": "bild.png"}, content=b"x")
        assert antwort.status_code == 413
        assert {k: v for k, v in antwort.json().items() if k != "meldung"} == {"art": "zu_gross", "pfad": "bild.png", "speicher": "Cloud"}


def test_cloud_voll_ist_ablage_voll(tmp_path: Path) -> None:
    """Ist der Speicher der Cloud voll, antwortet der Dienst mit `507 ablage_voll`, nicht mit
    `500 unbekannt`: Jede App, auch eine ältere, kennt `ablage_voll` als endgültig und sendet nicht endlos neu."""
    attrappe = CloudAttrappe()

    async def voll(*_: object, **__: object) -> None:
        raise CloudFehler("Kein Platz mehr", 507)

    with _laufender_dienst(tmp_path, attrappe) as dienst:
        bid = dienst.post("/bereiche", json={"speicher": "cloud", "name": "Notizen"}).json()["id"]
        attrappe.schreiben = voll  # type: ignore[method-assign]
        attrappe.neue_version = voll  # type: ignore[method-assign]
        for antwort in (
            dienst.put(f"/bereiche/{bid}/text", params={"pfad": "a.md"}, json={"text": "eins\n"}),
            dienst.put(f"/bereiche/{bid}/text", params={"pfad": "neu.md"}, json={"text": "neu\n", "nur_anlegen": True}),
            dienst.put(f"/bereiche/{bid}/datei", params={"pfad": "b.bin"}, content=b"x"),
        ):
            assert antwort.status_code == 507
            assert antwort.json()["art"] == "ablage_voll" and "Cloud ist voll" in antwort.json()["meldung"]
        assert dienst.get(f"/bereiche/{bid}/baum").json() == []


def test_cors(dienst: httpx.Client) -> None:
    antwort = dienst.options(
        "/bereiche", headers={"Origin": "https://markdowncraft.test", "Access-Control-Request-Method": "PUT",
                              "Access-Control-Request-Headers": "X-Klartext-Geraet"}
    )
    assert antwort.headers["access-control-allow-origin"] == "https://markdowncraft.test"


def _ereignisse(dienst: httpx.Client, bid: str, anzahl: int, **parameter: object) -> list[dict]:
    gefunden: list[dict] = []
    with dienst.stream("GET", f"/bereiche/{bid}/ereignisse", params=parameter) as strom:
        art = "message"
        for zeile in strom.iter_lines():
            if zeile.startswith("event:"):
                art = zeile.split(":", 1)[1].strip()
            elif zeile.startswith("data:"):
                gefunden.append({"event": art, **json.loads(zeile.split(":", 1)[1])})
                art = "message"
            if len([g for g in gefunden if g["event"] == "message"]) >= anzahl:
                break
    return gefunden


def test_ereignisse_mit_seit_und_herzschlag(dienst: httpx.Client) -> None:
    bid = dienst.post("/bereiche", json={"speicher": "cloud", "name": "E"}).json()["id"]
    for name in ("a.md", "b.md", "c.md"):
        dienst.put(f"/bereiche/{bid}/text", params={"pfad": name}, json={"text": name, "geraet": "Mac"})
    nach = _ereignisse(dienst, bid, 2, seit=1)
    meldungen = [g for g in nach if g["event"] == "message"]
    assert [(m["fassung"], m["pfad"], m["geraet"]) for m in meldungen] == [(2, "b.md", "Mac"), (3, "c.md", "Mac")]
    zukunft = _ereignisse(dienst, bid, 1, seit=99)
    assert [g["art"] for g in zukunft if g["event"] == "message"] == ["neu_laden"]
    with dienst.stream("GET", f"/bereiche/{bid}/ereignisse") as strom:
        zeilen = []
        for zeile in strom.iter_lines():
            zeilen.append(zeile)
            if len([z for z in zeilen if z == "event: herzschlag"]) >= 2:
                break
    assert any('"fassung":3' in z for z in zeilen)


@pytest.mark.parametrize("speicher", ["cloud", "nas"])
def test_bereich_papierkorb_ablauf(dienst: httpx.Client, speicher: str) -> None:
    bid = dienst.post("/bereiche", json={"speicher": speicher, "name": "Weg"}).json()["id"]
    dienst.put(f"/bereiche/{bid}/text", params={"pfad": "Seite.md"}, json={"text": "x\n"})
    folgen = dienst.get(f"/bereiche/{bid}/loeschfolgen").json()
    assert folgen["id"] == bid and folgen["name"] == "Weg" and folgen["fassung"] >= 1
    veraltet = dienst.post(f"/bereiche/{bid}/in-papierkorb", json={"fassung": folgen["fassung"] - 1})
    assert veraltet.status_code == 409 and veraltet.json()["art"] == "konflikt"
    weg = dienst.post(f"/bereiche/{bid}/in-papierkorb", json={"fassung": folgen["fassung"]}, headers={"X-Klartext-Geraet": "Mac"})
    assert weg.status_code == 200, weg.text
    assert weg.json()["speicher"] == speicher and weg.json()["name"] == "Weg"
    fort = dienst.put(f"/bereiche/{bid}/text", params={"pfad": "Seite.md"}, json={"text": "später\n"})
    assert fort.status_code == 410 and fort.json()["art"] == "bereich_weg"
    korb = dienst.get("/papierkorb").json()
    assert [(b["id"], b["speicher"]) for b in korb] == [(bid.split(":", 1)[1], speicher)]
    zurueck = dienst.post(f"/papierkorb/{bid}/wiederherstellen")
    assert zurueck.status_code == 200 and zurueck.json()["id"] == bid
    assert dienst.get(f"/bereiche/{bid}/datei", params={"pfad": "Seite.md"}).content == b"x\n"
    assert dienst.get("/papierkorb").json() == []
    nochmal = dienst.post(f"/papierkorb/{bid}/wiederherstellen")
    assert nochmal.status_code == 404 and nochmal.json()["art"] == "nicht_gefunden"


def test_strom_endet_mit_bereich_entfernt(dienst: httpx.Client) -> None:
    bid = dienst.post("/bereiche", json={"speicher": "nas", "name": "Strom"}).json()["id"]
    fassung = dienst.get(f"/bereiche/{bid}/loeschfolgen").json()["fassung"]
    zeilen: list[str] = []

    def lesen() -> None:
        with dienst.stream("GET", f"/bereiche/{bid}/ereignisse") as strom:
            zeilen.extend(strom.iter_lines())

    faden = threading.Thread(target=lesen)
    faden.start()
    time.sleep(0.3)
    assert dienst.post(f"/bereiche/{bid}/in-papierkorb", json={"fassung": fassung}).status_code == 200
    faden.join(5)
    assert not faden.is_alive(), "Strom endet nicht"
    assert "event: bereich_entfernt" in zeilen


@pytest.mark.parametrize("speicher", ["cloud", "nas"])
def test_bedingungen_fuer_nachgeholte_umbauten(dienst: httpx.Client, speicher: str) -> None:
    """`nur_anlegen`, `seit` mit `verbleib` und `erwartet` mit `geaendert` über die Schnittstelle."""
    bid = dienst.post("/bereiche", json={"speicher": speicher, "name": "Umbau"}).json()["id"]
    text = f"/bereiche/{bid}/text"
    assert dienst.put(text, params={"pfad": "A.md"}, json={"text": "Mac\n", "geraet": "Mac"}).status_code == 200
    belegt = dienst.put(text, params={"pfad": "A.md"}, json={"text": "iPad\n", "nur_anlegen": True})
    assert belegt.status_code == 409 and belegt.json()["art"] == "existiert_schon" and belegt.json()["pfad"] == "A.md"

    seit = next(b["fassung"] for b in dienst.get("/bereiche").json() if b["id"] == bid)
    assert dienst.post(f"/bereiche/{bid}/verschieben", json={"von": "A.md", "nach": "B.md"}).status_code == 200
    weg = dienst.post(f"/bereiche/{bid}/verschieben", json={"von": "A.md", "nach": "C.md", "seit": seit})
    assert weg.status_code == 404
    assert weg.json()["verbleib"] == {"art": "verschoben", "pfad": "B.md"}

    fassung = next(e["fassung"] for e in dienst.get(f"/bereiche/{bid}/baum").json() if e["pfad"] == "B.md")
    dienst.put(text, params={"pfad": "B.md"}, json={"text": "Mac geändert\n", "basis": fassung, "basis_text": "Mac\n"})
    korb = dienst.post(f"/bereiche/{bid}/papierkorb", json={"pfad": "B.md", "erwartet": {"B.md": fassung}})
    assert korb.status_code == 409 and korb.json()["art"] == "konflikt" and korb.json()["geaendert"] == ["B.md"]
    assert dienst.post(f"/bereiche/{bid}/papierkorb", json={"pfad": "B.md", "erwartet": {"B.md": "*"}}).status_code == 200


@pytest.mark.parametrize("speicher", ["cloud", "nas"])
def test_dieselbe_sendung_schreibt_nur_einmal(dienst: httpx.Client, speicher: str) -> None:
    """Die Kennung einer Sendung kommt über die Schnittstelle an; ihre Wiederholung schreibt nicht noch einmal."""
    bid = dienst.post("/bereiche", json={"speicher": speicher, "name": "Sendungen"}).json()["id"]
    text = f"/bereiche/{bid}/text"
    erst = dienst.put(text, params={"pfad": "S.md"}, json={"text": "a\n", "sendung": "s-1"}).json()
    weiter = dienst.put(text, params={"pfad": "S.md"}, json={"text": "a\nb\n", "basis": erst["fassung"], "basis_text": "a\n"}).json()
    wieder = dienst.put(text, params={"pfad": "S.md"}, json={"text": "a\n", "sendung": "s-1"})
    assert wieder.status_code == 200, wieder.text
    assert wieder.json()["text"] == "a\nb\n" and wieder.json()["fassung"] == weiter["fassung"]
    assert dienst.get(f"/bereiche/{bid}/datei", params={"pfad": "S.md"}).content == b"a\nb\n"
    leer = dienst.put(text, params={"pfad": "S.md"}, json={"text": "x\n", "sendung": ""})
    assert leer.status_code == 422 and dienst.get(f"/bereiche/{bid}/datei", params={"pfad": "S.md"}).content == b"a\nb\n"


@pytest.mark.parametrize("speicher", ["cloud", "nas"])
def test_nur_auf_basis_ueber_die_schnittstelle(dienst: httpx.Client, speicher: str) -> None:
    """, Stufe 7: Das Gerät führt Handschrift selbst zusammen; abweichender Stand ergibt 409 ohne Schreiben."""
    bid = dienst.post("/bereiche", json={"speicher": speicher, "name": "Hand"}).json()["id"]
    text = f"/bereiche/{bid}/text"
    pfad = {"pfad": "Handschrift/A.handschrift.svg"}
    erst = dienst.put(text, params=pfad, json={"text": "a\n", "geraet": "Mac"}).json()
    dienst.put(text, params=pfad, json={"text": "a\nmac\n", "basis": erst["fassung"], "basis_text": "a\n", "geraet": "Mac"})
    eigen = {"text": "a\nipad\n", "basis": erst["fassung"], "basis_text": "a\n", "nur_auf_basis": True}
    alt = dienst.put(text, params=pfad, json=eigen)
    assert alt.status_code == 409 and alt.json()["art"] == "konflikt"
    stand = dienst.get(f"/bereiche/{bid}/datei", params=pfad)
    assert stand.text == "a\nmac\n"
    fassung = stand.headers["etag"].strip('"')
    zusammen = {"text": "a\nmac\nipad\n", "basis": fassung, "basis_text": stand.text, "nur_auf_basis": True}
    neu = dienst.put(text, params=pfad, json=zusammen)
    assert neu.status_code == 200 and neu.json()["text"] == "a\nmac\nipad\n"


@pytest.mark.parametrize("speicher", ["cloud", "nas"])
def test_spaetes_schreiben_folgt_dem_umzug_nur_auf_wunsch(dienst: httpx.Client, speicher: str) -> None:
    """Mit `umzug_folgen` landet ein Kommentar an den alten Ort beim neuen, die Antwort nennt ihn (`pfad`).
    Ohne (Geräte bis 0.7.3) bleibt es beim gesendeten Pfad."""
    bid = dienst.post("/bereiche", json={"speicher": speicher, "name": "Folgen"}).json()["id"]
    text = f"/bereiche/{bid}/text"
    k = ".klartext/kommentare"
    assert dienst.put(text, params={"pfad": "A.md"}, json={"text": "# A\n"}).status_code == 200
    erst = dienst.put(text, params={"pfad": f"{k}/A.md.json"}, json={"text": '{"fassung": 1\n}\n'}).json()
    assert dienst.post(f"/bereiche/{bid}/verschieben", json={"von": "A.md", "nach": "B.md"}).status_code == 200
    spaet = {"text": '{"fassung": 1\n,"k-1": {"text": "spät"}\n}\n', "basis": erst["fassung"], "basis_text": '{"fassung": 1\n}\n'}
    gefolgt = dienst.put(text, params={"pfad": f"{k}/A.md.json"}, json={**spaet, "umzug_folgen": True})
    assert gefolgt.status_code == 200 and gefolgt.json()["pfad"] == f"{k}/B.md.json"
    assert dienst.get(f"/bereiche/{bid}/datei", params={"pfad": f"{k}/B.md.json"}).text == spaet["text"]
    alt = dienst.put(text, params={"pfad": f"{k}/A.md.json"}, json=spaet)
    assert alt.status_code == 200 and alt.json()["pfad"] is None
