"""Anbindung PDF-Satz: Satzpaket lesen, in eigenem Prozess setzen (beide Normen in einem Lauf), Fehler
des Satzes mit ihrer Datei, Grenzen und Gegenproben. Gesetzt wird echt, mit einer Schrift aus dem Projekt."""

from __future__ import annotations

import json
import struct
import subprocess
import sys
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

import httpx
import pytest
from conftest import einstellungen_fuer

from markdowncraft_sync.anbindungen import PdfSatz, anbindungen_aus
from markdowncraft_sync.api import erzeuge_app
from markdowncraft_sync.pdfsatz.lauf import meldungen_aus
from markdowncraft_sync.pdfsatz.paket import PaketFehler, paket_lesen, pfad_pruefen

PROJEKT = Path(__file__).resolve().parents[2]
SCHRIFT = PROJEKT / "node_modules/@expo-google-fonts/barlow/400Regular/Barlow_400Regular.ttf"
WEG = "/api/v1/anbindungen/pdfsatz/setzen"
TEXT = '#set document(title: [Prüfung])\n#set text(lang: "de", font: "Barlow")\n= Überschrift\nÄrger mit Öl.'


def paket(normen: list[str], dateien: dict[str, bytes], schriften: list[bytes]) -> bytes:
    """Baut ein Paket wie `paketBauen` in `src/pdf/paketformat.ts`."""
    kopf = json.dumps(
        {
            "fassung": 1,
            "normen": normen,
            "dateien": [{"pfad": p, "laenge": len(d)} for p, d in dateien.items()],
            "schriften": [len(s) for s in schriften],
        }
    ).encode()
    return b"KTSP" + struct.pack("<I", len(kopf)) + kopf + b"".join(dateien.values()) + b"".join(schriften)


@pytest.fixture(scope="module")
def schrift() -> bytes:
    if not SCHRIFT.exists():
        pytest.skip("Schrift aus node_modules fehlt (npm ci im Projekt)")
    return SCHRIFT.read_bytes()


@asynccontextmanager
async def _client(tmp_path: Path, **einstellungen: object) -> AsyncIterator[httpx.AsyncClient]:
    e = einstellungen_fuer(tmp_path, **einstellungen)
    app = erzeuge_app(e, fabrik=lambda _: [], anbindungs_fabrik=anbindungen_aus)
    async with app.router.lifespan_context(app):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app), base_url="http://markdowncraft.test", timeout=60) as client:
            yield client


# ---- Paket ----


def test_paket_lesen_und_kaputte_ablehnen() -> None:
    roh = paket(["ua-1"], {"/main.typ": b"Hallo", "/bilder/1.svg": b"<svg/>"}, [b"xyz"])
    p = paket_lesen(roh)
    assert p.normen == ["ua-1"]
    assert p.dateien == [("/main.typ", b"Hallo"), ("/bilder/1.svg", b"<svg/>")]
    assert p.schriften == [b"xyz"]
    with pytest.raises(PaketFehler):
        paket_lesen(b"XXXX")
    with pytest.raises(PaketFehler):
        paket_lesen(roh[:-1])
    with pytest.raises(PaketFehler, match="Hauptdatei"):
        paket_lesen(paket([], {"/a.typ": b""}, []))
    with pytest.raises(PaketFehler, match="Normen"):
        paket_lesen(paket(["a-4f"], {"/main.typ": b""}, []))


@pytest.mark.parametrize("pfad", ["main.typ", "/../x", "/a/../../x", "/a//b", "/", "/a\\b"])
def test_pfade_ausserhalb_werden_abgelehnt(pfad: str) -> None:
    with pytest.raises(PaketFehler):
        pfad_pruefen(pfad)
    with pytest.raises(PaketFehler):
        paket_lesen(paket([], {"/main.typ": b"", pfad: b"x"}, []))


def test_pfad_innerhalb() -> None:
    assert pfad_pruefen("/formeln/1.typ") == "formeln/1.typ"


def test_meldungen_mit_datei() -> None:
    diagnose = (
        "error: expected expression\n  ┌─ formeln/1.typ:1:3\n  │\n\n"
        "error: unknown variable: x\n  ┌─ /main.typ:4:1\n"
        "error: PDF/UA-1 error: missing alt text\n"
    )
    assert meldungen_aus(diagnose, "x") == [
        {"pfad": "/formeln/1.typ", "meldung": "expected expression"},
        {"pfad": "/main.typ", "meldung": "unknown variable: x"},
        {"pfad": "", "meldung": "PDF/UA-1 error: missing alt text"},
    ]
    assert meldungen_aus("", "Ersatz") == [{"pfad": "", "meldung": "Ersatz"}]


# ---- Satz über den Weg ----


async def test_setzt_mit_beiden_normen_in_einem_lauf(tmp_path: Path, schrift: bytes) -> None:
    async with _client(tmp_path) as c:
        zustand = {a["id"]: a for a in (await c.get("/api/v1/anbindungen")).json()}["pdfsatz"]
        assert zustand["bereit"] and not zustand["extern"]
        antwort = await c.post(WEG, content=paket(["ua-1", "a-2a"], {"/main.typ": TEXT.encode()}, [schrift]))
    assert antwort.status_code == 200
    assert antwort.headers["content-type"] == "application/pdf"
    pdf = antwort.content
    assert pdf.startswith(b"%PDF-")
    assert b"pdfuaid:part" in pdf
    assert b"pdfaid:part" in pdf
    assert b"/StructTreeRoot" in pdf


async def test_fehler_des_satzes_mit_ihrer_datei(tmp_path: Path, schrift: bytes) -> None:
    dateien = {"/main.typ": b'#include "/formeln/1.typ"', "/formeln/1.typ": b"$x^ $ #let"}
    async with _client(tmp_path) as c:
        antwort = await c.post(WEG, content=paket([], dateien, [schrift]))
    assert antwort.status_code == 200
    fehler = antwort.json()["fehler"]
    assert fehler[0]["pfad"] == "/formeln/1.typ"
    assert fehler[0]["meldung"]


async def test_norm_scheitert_ohne_alternativtext_gegenprobe_ohne_norm(tmp_path: Path, schrift: bytes) -> None:
    svg = b'<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>'
    haupt = b'#set document(title: [T])\n#set text(lang: "de", font: "Barlow")\n#image("/b.svg")'
    async with _client(tmp_path) as c:
        mit = await c.post(WEG, content=paket(["ua-1"], {"/main.typ": haupt, "/b.svg": svg}, [schrift]))
        ohne = await c.post(WEG, content=paket([], {"/main.typ": haupt, "/b.svg": svg}, [schrift]))
    assert any("PDF/UA-1" in f["meldung"] for f in mit.json()["fehler"])
    assert ohne.headers["content-type"] == "application/pdf"


async def test_sieht_keine_schriften_des_systems(tmp_path: Path) -> None:
    """Ohne mitgeschickte Schrift gibt es keinen Text (die Vorgabeschriften des Satzes ausgenommen), nie eine des Rechners."""
    haupt = b'#set text(font: "Helvetica", fallback: false)\nHallo'
    async with _client(tmp_path) as c:
        antwort = await c.post(WEG, content=paket([], {"/main.typ": haupt}, []))
    assert b"Helvetica" not in antwort.content


async def test_kaputtes_paket_zu_gross_und_aus(tmp_path: Path, schrift: bytes) -> None:
    async with _client(tmp_path, pdf_hoechstens_mb=0.001) as c:
        kaputt = await c.post(WEG, content=b"kein Paket")
        gross = await c.post(WEG, content=paket([], {"/main.typ": TEXT.encode()}, [schrift]))
    assert kaputt.status_code == 422 and "lassen sich nicht lesen" in kaputt.json()["meldung"]
    assert gross.status_code == 413 and gross.json()["art"] == "zu_gross" and "kein PDF" in gross.json()["meldung"]
    async with _client(tmp_path, pdf_satz=False) as c:
        zustand = {a["id"]: a for a in (await c.get("/api/v1/anbindungen")).json()}["pdfsatz"]
        aus = await c.post(WEG, content=paket([], {"/main.typ": TEXT.encode()}, [schrift]))
    assert not zustand["eingerichtet"] and "MARKDOWNCRAFT_PDF_SATZ" in zustand["meldung"]
    assert aus.status_code == 404


async def test_zeitgrenze_beendet_den_satz(tmp_path: Path, schrift: bytes) -> None:
    async with _client(tmp_path, pdf_zeitgrenze_s=0.01) as c:
        antwort = await c.post(WEG, content=paket([], {"/main.typ": TEXT.encode()}, [schrift]))
    assert antwort.status_code == 503
    assert "länger als" in antwort.json()["meldung"]


def test_ohne_installation_nicht_eingerichtet() -> None:
    a = PdfSatz(True, hoechstens=1, zeitgrenze_s=1, gleichzeitig=1, installiert=False)
    assert not a.eingerichtet
    assert "fehlt" in a.info().meldung


# ---- Angriffe: ein Satzpaket kommt vom Gerät und ist nicht vertrauenswürdig ----


#: Rechnet ohne Ende mit wenig Speicher (`range` legt seine Liste an, darum zwei kleine geschachtelt).
ENDLOS = "#for i in range(100000) { for j in range(100000) { } }\nA"


async def _satz(c: httpx.AsyncClient, haupt: str, **dateien: bytes) -> httpx.Response:
    return await c.post(WEG, content=paket([], {"/main.typ": haupt.encode(), **dateien}, []))


async def test_liest_keine_dateien_des_servers(tmp_path: Path) -> None:
    """`read`, `image` und `include` sehen nur das Paket: absolute Pfade zeigen in den Satzordner, `..` endet an
    seiner Wurzel, weder Schriften noch Auftrag daneben sind lesbar. Meldungen nennen nie den Ordner auf dem Server."""
    geheim = Path("/etc/hosts").read_text(errors="replace")
    versuche = {
        '#read("/etc/hosts")': "file not found",
        '#image("/etc/hosts")': "file not found",
        '#include "/etc/hosts"': "file not found",
        '#read("../auftrag.json")': "escape the project root",
        '#read("../schriften/0.ttf")': "escape the project root",
        '#read("/../../../../etc/hosts")': "escape the project root",
    }
    async with _client(tmp_path) as c:
        for quelle, erwartet in versuche.items():
            antwort = await _satz(c, quelle)
            assert antwort.headers["content-type"].startswith("application/json"), quelle
            meldung = " ".join(f["meldung"] for f in antwort.json()["fehler"])
            assert erwartet in meldung, (quelle, meldung)
            assert "markdowncraft-pdf-" not in meldung and str(tmp_path) not in meldung, meldung
            assert geheim.strip()[:40] not in antwort.text


async def test_laedt_keine_pakete_weder_aus_dem_netz_noch_von_der_platte(tmp_path: Path) -> None:
    """Der Satzkern lädt `@preview`-Pakete sonst selbst aus dem Netz und `@local`-Pakete aus dem Heimordner. Hier
    scheitert beides, auch wenn das Paket im Zwischenspeicher des Rechners läge (der Prozess hat einen eigenen)."""
    async with _client(tmp_path) as c:
        netz = await _satz(c, '#import "@preview/example:0.1.0": *\nHallo')
        platte = await _satz(c, '#import "@local/beispiel:0.1.0": *\nHallo')
        berechnet = await _satz(c, '#import ("@pre" + "view/example:0.1.0"): *\nHallo')
    assert "failed to download package" in netz.json()["fehler"][0]["meldung"]
    assert "package not found" in platte.json()["fehler"][0]["meldung"]
    assert "failed to download package" in berechnet.json()["fehler"][0]["meldung"]


async def test_netzsperre_faengt_jeden_abruf(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """Gegenprobe: Der Satzkern nimmt den Vermittler der Umgebung. Zeigt die Sperre auf einen eigenen Lauscher, kommt
    der Abruf des Pakets dort an (und nur dort); die echte Sperre zeigt auf einen Port, an dem nichts annimmt."""
    import asyncio

    from markdowncraft_sync.pdfsatz import auftrag

    angekommen: list[bytes] = []

    async def lauschen(leser: asyncio.StreamReader, schreiber: asyncio.StreamWriter) -> None:
        angekommen.append(await leser.readline())
        schreiber.close()

    lauscher = await asyncio.start_server(lauschen, "127.0.0.1", 0)
    port = lauscher.sockets[0].getsockname()[1]
    monkeypatch.setattr(auftrag, "NETZSPERRE", f"http://127.0.0.1:{port}")
    try:
        async with _client(tmp_path) as c:
            antwort = await _satz(c, '#import "@preview/example:0.1.0": *\nHallo')
    finally:
        lauscher.close()
    assert "failed to download package" in antwort.json()["fehler"][0]["meldung"]
    assert angekommen and b"packages.typst.org" in angekommen[0]


def test_umgebung_ohne_geheimnisse_des_dienstes(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    from markdowncraft_sync.pdfsatz.auftrag import NETZSPERRE, umgebung

    monkeypatch.setenv("MARKDOWNCRAFT_CLOUD_SCHLUESSEL", "geheim")
    monkeypatch.setenv("NO_PROXY", "*")
    u = umgebung(tmp_path)
    assert "MARKDOWNCRAFT_CLOUD_SCHLUESSEL" not in u
    assert u["NO_PROXY"] == "" and u["HTTPS_PROXY"] == NETZSPERRE and u["HOME"] == str(tmp_path)


async def test_endlose_arbeit_endet_an_der_zeitgrenze(tmp_path: Path) -> None:
    import time

    async with _client(tmp_path, pdf_zeitgrenze_s=1.5) as c:
        anfang = time.monotonic()
        antwort = await _satz(c, ENDLOS)
        dauer = time.monotonic() - anfang
    assert antwort.status_code == 503 and "länger als 1.5 s" in antwort.json()["meldung"]
    assert dauer < 5


@pytest.mark.skipif(not sys.platform.startswith("linux"), reason="Speichergrenze (RLIMIT_AS) hält nur Linux ein")
async def test_speicher_frisst_nicht_den_rechner(tmp_path: Path) -> None:
    async with _client(tmp_path, pdf_speicher_mb=768) as c:
        antwort = await _satz(c, "#let a = range(80000000).map(x => x * 2)\n#a.len()")
        danach = await _satz(c, "Hallo")
    assert antwort.status_code == 200
    assert antwort.json()["fehler"] == [{"pfad": "", "meldung": "Das PDF hätte mehr als 768 MB Speicher gebraucht, deshalb hat der Sync-Dienst abgebrochen."}]
    assert danach.headers["content-type"] == "application/pdf", "der nächste Satz läuft wieder"


def test_speichergrenze_wird_gesetzt() -> None:
    """Im Satzprozess gilt die Grenze (Linux); macOS kennt sie nicht und meldet das."""
    from markdowncraft_sync.pdfsatz.lauf import speicher_begrenzen

    gesetzt = subprocess.run(
        [sys.executable, "-c", "import resource,sys;from markdowncraft_sync.pdfsatz.lauf import speicher_begrenzen as s;"
         "print(s(3<<30), resource.getrlimit(resource.RLIMIT_AS)[0])"],
        capture_output=True, text=True, cwd=PROJEKT / "dienst", check=True,
    ).stdout.split()
    if sys.platform.startswith("linux"):
        assert gesetzt == ["True", str(3 << 30)]
    else:
        assert gesetzt[0] in ("True", "False")
    assert not speicher_begrenzen(None)


@pytest.mark.parametrize(
    "kopf",
    [
        {"fassung": 1, "normen": [], "dateien": 5, "schriften": []},
        {"fassung": 1, "normen": "ua-1", "dateien": [], "schriften": []},
        {"fassung": 1, "normen": [], "dateien": [{"pfad": 5, "laenge": 0}], "schriften": []},
        {"fassung": 1, "normen": [], "dateien": [{"pfad": "/main.typ", "laenge": True}], "schriften": {}},
        {"fassung": 1, "normen": [[]], "dateien": [], "schriften": []},
    ],
)
async def test_kaputter_kopf_ist_422_nie_500(tmp_path: Path, kopf: dict[str, object]) -> None:
    roh = json.dumps(kopf).encode()
    async with _client(tmp_path) as c:
        antwort = await c.post(WEG, content=b"KTSP" + struct.pack("<I", len(roh)) + roh + b"x")
    assert antwort.status_code == 422, antwort.text


async def test_tief_verschachtelter_kopf_und_datei_unter_datei(tmp_path: Path) -> None:
    tief = b"[" * 100_000 + b"]" * 100_000
    async with _client(tmp_path) as c:
        verschachtelt = await c.post(WEG, content=b"KTSP" + struct.pack("<I", len(tief)) + tief)
        ueberschneidung = await c.post(WEG, content=paket([], {"/main.typ": b"x", "/a": b"1", "/a/b": b"2"}, []))
    assert verschachtelt.status_code == 422
    assert ueberschneidung.status_code == 422 and "unter einer Datei" in ueberschneidung.json()["meldung"]


async def test_wartende_auftraege_lesen_ihren_rumpf_erst_mit_freiem_platz(tmp_path: Path) -> None:
    """Mit `gleichzeitig` = 1 liegt höchstens ein Paket im Speicher; ein zweiter Auftrag liest erst danach."""
    import asyncio

    gelesen: list[str] = []

    async with _client(tmp_path, pdf_zeitgrenze_s=2) as c:

        async def rumpf(name: str, quelle: bytes) -> AsyncIterator[bytes]:
            gelesen.append(f"{name} beginnt")
            yield paket([], {"/main.typ": quelle}, [])

        erster = asyncio.create_task(c.post(WEG, content=rumpf("erster", ENDLOS.encode())))
        await asyncio.sleep(0.3)
        zweiter = asyncio.create_task(c.post(WEG, content=rumpf("zweiter", b"B")))
        await asyncio.sleep(0.3)
        stand = list(gelesen)
        antworten = await asyncio.gather(erster, zweiter)
    assert stand == ["erster beginnt"], stand
    assert gelesen == ["erster beginnt", "zweiter beginnt"]
    assert [a.status_code for a in antworten] == [503, 200]
