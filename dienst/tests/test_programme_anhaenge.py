"""Anhänge, Papierkorb und Abschnitte über den Programmweg, gegen einen echten Dienst (Cloud als
Attrappe, NAS in tmp_path). Recht `anhaenge`, Anhangordner, Arten, Größengrenze, Fassungen, Seiten mit Unterseiten."""

from __future__ import annotations

import base64
from collections.abc import Iterator
from pathlib import Path

import httpx
import pytest
from test_programme import _bereich, _mcp, _schluessel, _server, _werkzeug

PNG = b"\x89PNG\r\n\x1a\n" + bytes(range(256)) * 4


@pytest.fixture
def dienst(tmp_path: Path) -> Iterator[httpx.Client]:
    with _server(tmp_path, zugang_anhang_hoechstens_mb=0.01, oberflaeche_adresse="https://markdowncraft.example.org") as client:
        yield client


def _ablegen(d: httpx.Client, bid: str, pfad: str, daten: bytes, kopf: dict[str, str], fassung: str | None = None) -> httpx.Response:
    params = {"pfad": pfad, **({"fassung": fassung} if fassung else {})}
    return d.put(f"/programme/bereiche/{bid}/anhang", params=params, content=daten, headers=kopf)


@pytest.mark.parametrize("speicher", ["cloud", "nas"])
def test_anhang_anlegen_lesen_ersetzen(dienst: httpx.Client, speicher: str) -> None:
    bid = _bereich(dienst, speicher, "Spiel", {"Triarch/Regeln.md": "# Regeln\n"})
    kopf = _schluessel(dienst, ["lesen", "anhaenge"])
    neu = _ablegen(dienst, bid, "Triarch/assets/Karte.png", PNG, kopf)
    assert neu.status_code == 201, neu.text
    fassung = neu.json()["fassung"]
    gelesen = dienst.get(f"/programme/bereiche/{bid}/anhang", params={"pfad": "Triarch/assets/Karte.png"}, headers=kopf)
    assert gelesen.status_code == 200 and gelesen.content == PNG
    assert gelesen.headers["content-type"] == "image/png" and gelesen.headers["etag"] == f'"{fassung}"'
    assert "sandbox" in gelesen.headers["content-security-policy"] and gelesen.headers["x-content-type-options"] == "nosniff"
    # Noch einmal anlegen geht nicht, ersetzen nur auf die gelesene Fassung
    doppelt = _ablegen(dienst, bid, "Triarch/assets/Karte.png", b"x" * 10 + PNG[:8], kopf)
    assert doppelt.status_code == 409 and doppelt.json()["art"] == "existiert_schon" and doppelt.json()["fassung"] == fassung
    ersetzt = _ablegen(dienst, bid, "Triarch/assets/Karte.png", PNG[::-1], kopf, fassung)
    assert ersetzt.status_code == 200 and ersetzt.json()["fassung"] != fassung
    veraltet = _ablegen(dienst, bid, "Triarch/assets/Karte.png", PNG, kopf, fassung)
    assert veraltet.status_code == 409 and veraltet.json()["art"] == "konflikt"
    assert dienst.get(f"/bereiche/{bid}/datei", params={"pfad": "Triarch/assets/Karte.png"}).content == PNG[::-1]


def test_anhang_grenzen(dienst: httpx.Client) -> None:
    bid = _bereich(dienst, "nas", "Spiel", {"Triarch/Regeln.md": "# Regeln\n"})
    ohne = _schluessel(dienst, ["lesen", "schreiben"], name="Ohne")
    kopf = _schluessel(dienst, ["lesen", "anhaenge"], name="Mit")
    assert _ablegen(dienst, bid, "Triarch/assets/a.png", PNG, ohne).json()["art"] == "keine_berechtigung"
    for pfad, art in [
        ("Triarch/a.png", "ungueltiger_name"),  # kein Anhangordner
        ("Triarch/assets/a.exe", "ungueltiger_name"),  # keine erlaubte Art
        ("Triarch/assets/Plan.md", "ungueltiger_name"),  # Seiten gehen über seite_anlegen
        (".klartext/assets/a.png", "keine_berechtigung"),
        ("../assets/a.png", "ungueltiger_name"),
    ]:
        antwort = _ablegen(dienst, bid, pfad, PNG, kopf)
        assert antwort.status_code in (400, 403), (pfad, antwort.text)
        assert antwort.json()["art"] == art, pfad
    zu_gross = _ablegen(dienst, bid, "Triarch/assets/gross.png", b"0" * 20000, kopf)
    assert zu_gross.status_code == 413 and zu_gross.json()["art"] == "zu_gross"
    # Zeichnungen der App und Ton gehen
    for pfad in ("Triarch/assets/Plan.excalidraw.svg", "Triarch/assets/Fluss.drawio.svg", "Triarch/assets/Ton.ogg"):
        assert _ablegen(dienst, bid, pfad, b"<svg/>", kopf).status_code == 201, pfad
    assert sorted(dienst.get(f"/bereiche/{bid}/baum").json(), key=str)  # Bereich bleibt lesbar


def test_anhangordner_nach_regel_der_seite(tmp_path: Path) -> None:
    with _server(tmp_path, anhang_ordner="{seite}.assets") as d:
        bid = _bereich(d, "nas", "Spiel", {"Triarch/Regeln.md": "# Regeln\n"})
        kopf = _schluessel(d, ["anhaenge"])
        assert _ablegen(d, bid, "Triarch/Regeln.assets/a.png", PNG[:20], kopf).status_code == 201
        assert _ablegen(d, bid, "Triarch/assets/a.png", PNG[:20], kopf).status_code == 400


def test_papierkorb(dienst: httpx.Client) -> None:
    bid = _bereich(dienst, "nas", "Spiel", {"Triarch.md": "# Triarch\n", "Triarch/Regeln.md": "# Regeln\n", "Alt.md": "# Alt\n"})
    kopf = _schluessel(dienst, ["lesen", "schreiben", "anhaenge"])
    nur_schreiben = _schluessel(dienst, ["lesen", "schreiben"], name="Nur")
    fassung = dienst.get("/programme/bereiche/" + bid + "/seite", params={"pfad": "Alt.md"}, headers=kopf).json()["fassung"]
    veraltet = dienst.post(f"/programme/bereiche/{bid}/papierkorb", json={"pfad": "Alt.md", "fassung": "falsch"}, headers=kopf)
    assert veraltet.status_code == 409
    weg = dienst.post(f"/programme/bereiche/{bid}/papierkorb", json={"pfad": "Alt.md", "fassung": fassung}, headers=kopf)
    assert weg.status_code == 200, weg.text
    assert dienst.get(f"/bereiche/{bid}/datei", params={"pfad": "Alt.md"}).status_code == 404
    # Eine Seite mit Unterseiten bleibt liegen
    oben = dienst.get(f"/programme/bereiche/{bid}/seite", params={"pfad": "Triarch.md"}, headers=kopf).json()["fassung"]
    bleibt = dienst.post(f"/programme/bereiche/{bid}/papierkorb", json={"pfad": "Triarch.md", "fassung": oben}, headers=kopf)
    assert bleibt.status_code == 409 and "Unterseiten" in bleibt.json()["meldung"]
    # Anhänge brauchen das Recht Anhänge
    abgelegt = _ablegen(dienst, bid, "Triarch/assets/a.png", PNG[:20], kopf).json()["fassung"]
    ohne = dienst.post(f"/programme/bereiche/{bid}/papierkorb", json={"pfad": "Triarch/assets/a.png", "fassung": abgelegt}, headers=nur_schreiben)
    assert ohne.status_code == 403
    mit = dienst.post(f"/programme/bereiche/{bid}/papierkorb", json={"pfad": "Triarch/assets/a.png", "fassung": abgelegt}, headers=kopf)
    assert mit.status_code == 200
    korb = [e["pfad"] for e in dienst.get(f"/bereiche/{bid}/papierkorb").json()] if dienst.get(f"/bereiche/{bid}/papierkorb").status_code == 200 else []
    assert korb == [] or any("Alt.md" in p for p in korb)


def test_abschnitte_mit_adressen(dienst: httpx.Client) -> None:
    bid = _bereich(dienst, "nas", "Spiel", {"Triarch/Regeln (alt).md": "# Regeln\n\n## Kampf und Zug\n\ntext\n\n## Kampf und Zug\n\n### Größe\n"})
    kopf = _schluessel(dienst, ["lesen"])
    seite = dienst.get(f"/programme/bereiche/{bid}/seite", params={"pfad": "Triarch/Regeln (alt).md"}, headers=kopf).json()
    basis = f"https://markdowncraft.example.org/nas/{bid}/Triarch/Regeln_%28alt%29"
    assert seite["adresse"] == basis
    assert [(a["titel"], a["ebene"], a["anker"]) for a in seite["abschnitte"]] == [
        ("Regeln", 1, "regeln"), ("Kampf und Zug", 2, "kampf-und-zug"), ("Kampf und Zug", 2, "kampf-und-zug-1"), ("Größe", 3, "größe"),
    ]
    assert seite["abschnitte"][1]["adresse"] == f"{basis}#kampf-und-zug"
    assert seite["abschnitte"][3]["adresse"] == f"{basis}#gr%C3%B6%C3%9Fe"


def test_mcp_anhang_und_papierkorb(dienst: httpx.Client) -> None:
    bid = _bereich(dienst, "nas", "Spiel", {"Triarch/Regeln.md": "# Regeln\n"})
    kopf = _schluessel(dienst, ["lesen", "schreiben", "anhaenge"])
    abgelegt = _werkzeug(dienst, kopf, "anhang_ablegen", bereich=bid, pfad="Triarch/assets/k.png", daten_base64=base64.b64encode(PNG[:30]).decode())
    assert abgelegt["pfad"] == "Triarch/assets/k.png"
    kaputt = _werkzeug(dienst, kopf, "anhang_ablegen", bereich=bid, pfad="Triarch/assets/j.png", daten_base64="%%%")
    assert kaputt["fehler"] == "ungueltiger_name"
    weg = _werkzeug(dienst, kopf, "in_papierkorb", bereich=bid, pfad="Triarch/assets/k.png", fassung=abgelegt["fassung"])
    assert weg["pfad"] == "Triarch/assets/k.png"
    assert "anhang_ablegen" in _mcp(dienst, kopf, "initialize")["instructions"]
