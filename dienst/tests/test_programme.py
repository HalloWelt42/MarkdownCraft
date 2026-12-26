"""Wege für andere Programme und MCP gegen einen echten uvicorn-Server (Cloud als Attrappe, NAS in
tmp_path): Schlüssel, Rechte, Bereichsgrenzen, Widerruf, Konflikt, Ratenbremse, Torwache und Protokoll."""

from __future__ import annotations

import asyncio
import json
import threading
import time
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

import httpx
import pytest
import uvicorn
from attrappe import CloudAttrappe
from conftest import einstellungen_fuer

from markdowncraft_sync.api import erzeuge_app
from markdowncraft_sync.einstellungen import Einstellungen
from markdowncraft_sync.cloud_speicher import CloudSpeicher
from markdowncraft_sync.ordner_speicher import OrdnerSpeicher
from markdowncraft_sync.seiten.suche import SuchIndex
from markdowncraft_sync.speicher import Speicher

@contextmanager
def _server(tmp_path: Path, **weiter: object) -> Iterator[httpx.Client]:
    (tmp_path / "nas").mkdir(exist_ok=True)

    def fabrik(e: Einstellungen) -> list[Speicher]:
        return [
            CloudSpeicher("cloud", "Cloud", CloudAttrappe()),
            OrdnerSpeicher("nas", "NAS", tmp_path / "nas", e.nas_abfrage_s, e.nas_muss_eingehaengt_sein),
        ]

    app = erzeuge_app(einstellungen_fuer(tmp_path, **weiter), fabrik)
    server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=0, log_level="warning", timeout_graceful_shutdown=1))
    faden = threading.Thread(target=server.run, daemon=True)
    faden.start()
    ende = time.monotonic() + 5
    while not server.started:
        assert time.monotonic() < ende, "Dienst startet nicht"
        time.sleep(0.02)
    port = server.servers[0].sockets[0].getsockname()[1]
    with httpx.Client(base_url=f"http://127.0.0.1:{port}/api/v1", timeout=10) as client:
        yield client
    server.should_exit = True
    faden.join(5)


@pytest.fixture
def dienst(tmp_path: Path) -> Iterator[httpx.Client]:
    with _server(tmp_path) as client:
        yield client


def _bereich(d: httpx.Client, speicher: str, name: str, seiten: dict[str, str]) -> str:
    bid = d.post("/bereiche", json={"speicher": speicher, "name": name}).json()["id"]
    for pfad, text in seiten.items():
        assert d.put(f"/bereiche/{bid}/text", params={"pfad": pfad}, json={"text": text}).status_code == 200
    return bid


def _schluessel(d: httpx.Client, rechte: list[str], bereiche: list[str] | None = None, name: str = "Skript") -> dict[str, str]:
    antwort = d.post("/zugaenge", json={"name": name, "rechte": rechte, "bereiche": bereiche})
    assert antwort.status_code == 201, antwort.text
    assert antwort.headers["cache-control"] == "no-store"
    return {"X-Klartext-Schluessel": antwort.json()["wert"]}


SEITEN = {
    "Projekte.md": "---\ntitle: Projekte\nicon: fa-folder\n---\n# Überblick\n\nAlle laufenden Vorhaben.\n",
    "Projekte/Garten.md": "# Garten\n\n## Beete\n\nTomaten und Zucchini im Hochbeet.\n",
    "Projekte/assets/Bild.md": "Anhang, keine Seite\n",
    "Rezepte/index.md": "# Rezepte\n\nApfelkuchen nach Oma.\n",
    "Rezepte/Brot.txt": "Sauerteig füttern, dann backen.\n",
    ".klartext/reihenfolge.json": json.dumps({"": ["Rezepte", "Projekte.md"]}),
    ".klartext/begriffe.md": "| Begriff | Ziel | Varianten | Beschreibung |\n|---|---|---|---|\n| Hochbeet | Projekte/Garten#beete | Beet, Hochbeete | Erhöhtes Beet |\n",
}


# ---- Schlüssel und Torwache ----


def test_ohne_oder_mit_falschem_schluessel(dienst: httpx.Client) -> None:
    ohne = dienst.get("/programme/bereiche")
    assert ohne.status_code == 401 and ohne.json()["art"] == "keine_berechtigung"
    assert ohne.headers["www-authenticate"].startswith("Bearer")
    assert dienst.get("/programme/bereiche", headers={"X-Klartext-Schluessel": "kt_falsch"}).status_code == 401
    assert dienst.post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"}).status_code == 401
    # Ein App-Schlüssel der Cloud zählt hier nicht als Schlüssel
    assert dienst.get("/programme/bereiche", headers={"Authorization": "Bearer kw_app_abc"}).status_code == 401


def test_schluessel_als_bearer_und_im_eigenen_kopf(dienst: httpx.Client) -> None:
    wert = _schluessel(dienst, ["lesen"])["X-Klartext-Schluessel"]
    assert dienst.get("/programme/bereiche", headers={"Authorization": f"Bearer {wert}"}).status_code == 200
    # Proxy braucht Authorization für seinen eigenen Zugang: dann zählt der eigene Kopf
    beide = {"Authorization": "Bearer kw_app_abc", "X-Klartext-Schluessel": wert}
    assert dienst.get("/programme/bereiche", headers=beide).status_code == 200


def test_verwaltung_zeigt_den_wert_nie_wieder(dienst: httpx.Client, tmp_path: Path) -> None:
    wert = _schluessel(dienst, ["lesen", "suchen"], name="Notizbuch")["X-Klartext-Schluessel"]
    liste = dienst.get("/zugaenge").json()
    assert [s["name"] for s in liste] == ["Notizbuch"]
    assert liste[0]["anfang"] == wert[:8] and "wert" not in liste[0] and "pruefsumme" not in liste[0]
    assert wert not in (tmp_path / "daten" / "zugang" / "schluessel.json").read_text()
    kennung = liste[0]["id"]
    assert dienst.post(f"/zugaenge/{kennung}/umbenennen", json={"name": "Abgleich"}).json()["name"] == "Abgleich"


def test_bereiche_beim_anlegen_muessen_existieren(dienst: httpx.Client) -> None:
    antwort = dienst.post("/zugaenge", json={"name": "Skript", "rechte": ["lesen"], "bereiche": ["nas:gibt-es-nicht"]})
    assert antwort.status_code == 400 and antwort.json()["art"] == "ungueltiger_name"
    assert dienst.get("/zugaenge").json() == []


def test_torwache_laesst_schluessel_nur_auf_programmwege(dienst: httpx.Client) -> None:
    kopf = _schluessel(dienst, ["lesen", "suchen", "schreiben"])
    for weg in ("/bereiche", "/zugaenge", "/zustand"):
        antwort = dienst.get(weg, headers=kopf)
        assert antwort.status_code == 403, weg
        assert antwort.json()["art"] == "keine_berechtigung"
    bearer = {"Authorization": f"Bearer {kopf['X-Klartext-Schluessel']}"}
    assert dienst.post("/zugaenge", headers=bearer, json={"name": "x", "rechte": ["lesen"]}).status_code == 403
    assert len(dienst.get("/zugaenge").json()) == 1
    # Ohne Schlüssel von MarkdownCraft geht die App wie bisher
    assert dienst.get("/bereiche", headers={"Authorization": "Bearer kw_app_abc"}).status_code == 200


def test_unlesbare_schluessel_sperren_nur_die_programmwege(tmp_path: Path) -> None:
    """Der Dienst startet, Programme bekommen 503 ohne Pfad, die Verwaltung sagt, wo die Datei liegt."""
    datei = tmp_path / "daten" / "zugang" / "schluessel.json"
    datei.parent.mkdir(parents=True)
    datei.write_text("{kaputt")
    with _server(tmp_path) as d:
        assert d.get("/zustand").status_code == 200 and d.get("/bereiche").status_code == 200
        zustand = d.get("/zugaenge/zustand").json()
        assert zustand["bereit"] is False and str(datei.absolute()) in zustand["meldung"]
        for antwort in (
            d.get("/programme/bereiche", headers={"X-Klartext-Schluessel": "kt_irgendwas"}),
            d.get("/programme/bereiche"),
            d.post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"}),
        ):
            assert antwort.status_code == 503
            assert "Programme" in antwort.json()["meldung"] and str(datei) not in antwort.json()["meldung"]
        for antwort in (d.get("/zugaenge"), d.post("/zugaenge", json={"name": "Neu", "rechte": ["lesen"]})):
            assert antwort.status_code == 503 and str(datei.absolute()) in antwort.json()["meldung"]
        assert datei.read_text() == "{kaputt"
        assert d.get("/zugaenge/protokoll").json() == []
        # In Ordnung gebracht: gilt ohne Neustart
        datei.write_text('{"schluessel": []}')
        assert d.get("/zugaenge/zustand").json() == {"bereit": True}
        kopf = _schluessel(d, ["lesen"])
        assert d.get("/programme/bereiche", headers=kopf).status_code == 200


def test_suche_liest_den_rumpf_erst_nach_dem_schluessel(dienst: httpx.Client) -> None:
    # Ohne gültigen Schlüssel liest der Dienst den Rumpf gar nicht: kaputtes JSON ändert an 401 nichts
    json_kopf = {"Content-Type": "application/json"}
    assert dienst.post("/programme/suche", content=b"{kaputt", headers=json_kopf).status_code == 401
    falsch = {**json_kopf, "X-Klartext-Schluessel": "kt_falsch"}
    assert dienst.post("/programme/suche", content=b"{kaputt", headers=falsch).status_code == 401
    # Mit Schlüssel nur bis zu einer Grenze, nie beliebig viel
    kopf = {**json_kopf, **_schluessel(dienst, ["suchen"])}
    gross = dienst.post("/programme/suche", content=b'{"anfrage": "' + b"x" * 200_000 + b'"}', headers=kopf)
    assert gross.status_code == 413 and gross.json()["art"] == "zu_gross" and "Es hat sich nichts geändert" in gross.json()["meldung"]


def test_widerrufen_gilt_sofort(dienst: httpx.Client) -> None:
    kopf = _schluessel(dienst, ["lesen"])
    assert dienst.get("/programme/bereiche", headers=kopf).status_code == 200
    kennung = dienst.get("/zugaenge").json()[0]["id"]
    assert dienst.post(f"/zugaenge/{kennung}/widerrufen").json()["widerrufen"]
    antwort = dienst.get("/programme/bereiche", headers=kopf)
    assert antwort.status_code == 401 and "widerrufen" in antwort.json()["meldung"]
    assert dienst.get("/zugaenge").json()[0]["widerrufen"]  # bleibt sichtbar


# ---- Rechte und Bereichsgrenzen ----


def test_rechte_werden_hart_geprueft(dienst: httpx.Client) -> None:
    bid = _bereich(dienst, "nas", "Notizen", SEITEN)
    lesen = _schluessel(dienst, ["lesen"])
    suchen = _schluessel(dienst, ["suchen"])
    assert dienst.get(f"/programme/bereiche/{bid}/seite", params={"pfad": "Projekte.md"}, headers=lesen).status_code == 200
    assert dienst.post("/programme/suche", json={"anfrage": "Garten"}, headers=lesen).status_code == 403
    anlegen = dienst.post(f"/programme/bereiche/{bid}/seiten", json={"pfad": "Neu.md", "text": "x"}, headers=lesen)
    assert anlegen.status_code == 403 and "Schreiben" in anlegen.json()["meldung"]
    assert dienst.post("/programme/suche", json={"anfrage": "Garten"}, headers=suchen).status_code == 200
    assert dienst.get(f"/programme/bereiche/{bid}/seite", params={"pfad": "Projekte.md"}, headers=suchen).status_code == 403
    assert dienst.get(f"/programme/bereiche/{bid}/seiten", headers=suchen).status_code == 403
    assert dienst.get(f"/programme/bereiche/{bid}/begriffe", headers=suchen).status_code == 403
    assert dienst.get(f"/bereiche/{bid}/datei", params={"pfad": "Neu.md"}).status_code == 404


def test_bereichsgrenzen(dienst: httpx.Client) -> None:
    a = _bereich(dienst, "nas", "Arbeit", {"Plan.md": "# Plan\n\nGemeinsames Stichwort Leuchtturm.\n"})
    b = _bereich(dienst, "cloud", "Privat", {"Tagebuch.md": "# Tagebuch\n\nAuch hier Leuchtturm.\n"})
    kopf = _schluessel(dienst, ["lesen", "suchen", "schreiben"], [a])
    assert [x["id"] for x in dienst.get("/programme/bereiche", headers=kopf).json()] == [a]
    for antwort in (
        dienst.get(f"/programme/bereiche/{b}/seite", params={"pfad": "Tagebuch.md"}, headers=kopf),
        dienst.get(f"/programme/bereiche/{b}/seiten", headers=kopf),
        dienst.post(f"/programme/bereiche/{b}/seiten", json={"pfad": "X.md", "text": "x"}, headers=kopf),
        dienst.post("/programme/suche", json={"anfrage": "Leuchtturm", "bereich": b}, headers=kopf),
    ):
        assert antwort.status_code == 403 and antwort.json()["art"] == "keine_berechtigung"
    treffer = dienst.post("/programme/suche", json={"anfrage": "Leuchtturm"}, headers=kopf).json()["treffer"]
    assert [(t["bereich"], t["pfad"]) for t in treffer] == [(a, "Plan.md")]
    # Ein Schlüssel für alle Bereiche findet beide
    alle = _schluessel(dienst, ["suchen"])
    treffer = dienst.post("/programme/suche", json={"anfrage": "Leuchtturm"}, headers=alle).json()["treffer"]
    assert sorted(t["bereich"] for t in treffer) == sorted([a, b])


# ---- Lesen, Baum, Begriffe, Suche ----


def test_seitenbaum_wie_in_der_app(dienst: httpx.Client) -> None:
    bid = _bereich(dienst, "nas", "Notizen", SEITEN)
    kopf = _schluessel(dienst, ["lesen"])
    baum = dienst.get(f"/programme/bereiche/{bid}/seiten", headers=kopf).json()
    assert [(k["titel"], k.get("datei"), k.get("ordner")) for k in baum] == [
        ("Rezepte", "Rezepte/index.md", "Rezepte"),
        ("Projekte", "Projekte.md", "Projekte"),
    ]
    assert baum[1]["symbol"] == "fa-folder"
    assert [k["titel"] for k in baum[1]["kinder"]] == ["Garten"]  # assets bleibt verborgen
    assert [k["datei"] for k in baum[0]["kinder"]] == ["Rezepte/Brot.txt"]


def test_seite_lesen_und_grenzen_des_pfads(dienst: httpx.Client) -> None:
    bid = _bereich(dienst, "nas", "Notizen", SEITEN)
    kopf = _schluessel(dienst, ["lesen"])
    seite = dienst.get(f"/programme/bereiche/{bid}/seite", params={"pfad": "Projekte/Garten.md"}, headers=kopf)
    assert seite.status_code == 200
    daten = seite.json()
    assert daten["titel"] == "Garten" and daten["text"] == SEITEN["Projekte/Garten.md"]
    assert seite.headers["etag"] == f'"{daten["fassung"]}"'
    for pfad, status in (
        (".klartext/begriffe.md", 403),
        ("Projekte/assets/Bild.md", 200),  # wie in der App: nicht im Baum, aber auffindbar
        ("Bild.png", 400),
        ("../geheim.md", 400),
        ("Fehlt.md", 404),
    ):
        assert dienst.get(f"/programme/bereiche/{bid}/seite", params={"pfad": pfad}, headers=kopf).status_code == status, pfad


def test_begriffe(dienst: httpx.Client) -> None:
    bid = _bereich(dienst, "nas", "Notizen", SEITEN)
    leer = _bereich(dienst, "nas", "Leer", {})
    kopf = _schluessel(dienst, ["lesen"])
    assert dienst.get(f"/programme/bereiche/{bid}/begriffe", headers=kopf).json() == [
        {"name": "Hochbeet", "ziel": "Projekte/Garten#beete", "varianten": ["Beet", "Hochbeete"], "beschreibung": "Erhöhtes Beet", "mappe": ""}
    ]
    assert dienst.get(f"/programme/bereiche/{leer}/begriffe", headers=kopf).json() == []


def test_begriffe_je_mappe(dienst: httpx.Client) -> None:
    """Mappe je Begriff, mit `pfad` nur die dort geltenden in Suchreihenfolge, `begriff_links` in seite_lesen."""
    bid = _bereich(dienst, "nas", "Spiele", {
        ".klartext/begriffe.md": (
            "| Begriff | Ziel | Varianten | Beschreibung | Mappe |\n|---|---|---|---|---|\n"
            "| Runde | Regeln#Runde | | | |\n| Materie | Astrax/Wirtschaft#Materie | Materien | | Astrax |\n"
            "| Materie | Nebelreich/Rohstoffe | | | Nebelreich |\n"
        ),
        "Regeln.md": "# Runde\n",
        "Astrax/Wirtschaft.md": "# Materie\n",
        "Astrax/Handelsrouten.md": "Routen bringen [[Materie]] und [[Materien|Materie]], eine [[Runde]], `[[Materie]]` nicht, [[Regeln]].\n",
        "Nebelreich/Rohstoffe.md": "",
    })
    kopf = _schluessel(dienst, ["lesen"])
    alle = dienst.get(f"/programme/bereiche/{bid}/begriffe", headers=kopf).json()
    assert [(b["name"], b["mappe"]) for b in alle] == [("Runde", ""), ("Materie", "Astrax"), ("Materie", "Nebelreich")]
    hier = dienst.get(f"/programme/bereiche/{bid}/begriffe", params={"pfad": "Astrax/Handelsrouten.md"}, headers=kopf).json()
    assert [(b["name"], b["mappe"]) for b in hier] == [("Materie", "Astrax"), ("Runde", "")]
    falsch = dienst.get(f"/programme/bereiche/{bid}/begriffe", params={"pfad": "../aussen.md"}, headers=kopf)
    assert falsch.status_code == 400
    seite = dienst.get(f"/programme/bereiche/{bid}/seite", params={"pfad": "Astrax/Handelsrouten.md"}, headers=kopf).json()
    assert seite["begriff_links"] == [
        {"ziel": "Materie", "begriff": "Materie", "mappe": "Astrax"},
        {"ziel": "Materien", "begriff": "Materie", "mappe": "Astrax"},
        {"ziel": "Runde", "begriff": "Runde", "mappe": ""},
    ]


def test_suche_mit_ausschnitt_anker_und_nachfuehrung(dienst: httpx.Client) -> None:
    bid = _bereich(dienst, "nas", "Notizen", SEITEN)
    kopf = _schluessel(dienst, ["suchen"])
    treffer = dienst.post("/programme/suche", json={"anfrage": "zucchini"}, headers=kopf).json()["treffer"]
    assert [(t["pfad"], t.get("anker")) for t in treffer] == [("Projekte/Garten.md", "beete")]
    assert "Zucchini" in treffer[0]["ausschnitt"]
    # Unscharf und mit Wortanfang wie in der App
    assert dienst.post("/programme/suche", json={"anfrage": "Sauertieg"}, headers=kopf).json()["treffer"][0]["pfad"] == "Rezepte/Brot.txt"
    assert dienst.post("/programme/suche", json={"anfrage": "Apfelk"}, headers=kopf).json()["treffer"][0]["pfad"] == "Rezepte/index.md"
    # Änderungen kommen beim nächsten Suchen mit
    basis = dienst.get(f"/bereiche/{bid}/datei", params={"pfad": "Projekte/Garten.md"}).headers["x-klartext-fassung"]
    neu = {"text": "# Garten\n\nNur noch Kartoffeln.\n", "basis": basis}
    assert dienst.put(f"/bereiche/{bid}/text", params={"pfad": "Projekte/Garten.md"}, json=neu).json()["zusammengefuehrt"] is False
    assert dienst.post("/programme/suche", json={"anfrage": "zucchini"}, headers=kopf).json()["treffer"] == []
    assert dienst.post("/programme/suche", json={"anfrage": "kartoffeln"}, headers=kopf).json()["treffer"][0]["pfad"] == "Projekte/Garten.md"
    # Verborgenes ist nie Treffer
    assert dienst.post("/programme/suche", json={"anfrage": "Hochbeete Erhöhtes"}, headers=kopf).json()["treffer"] == []


def test_suche_rechnet_neben_der_ereignisschleife(dienst: httpx.Client, monkeypatch: pytest.MonkeyPatch) -> None:
    # Eine lange Anfrage über viele Seiten rechnet Sekunden (unscharf über alle Wörter). In der Ereignisschleife stünde
    # so lange der ganze Dienst still, auch der Abgleich aller Geräte; darum rechnet sie in einem eigenen Faden.
    in_der_schleife: list[bool] = []
    rechnen = SuchIndex.suchen

    def beobachtet(self: SuchIndex, anfrage: str, grenze: int = 20) -> list[Any]:
        try:
            asyncio.get_running_loop()
            in_der_schleife.append(True)
        except RuntimeError:
            in_der_schleife.append(False)
        return rechnen(self, anfrage, grenze)

    monkeypatch.setattr(SuchIndex, "suchen", beobachtet)
    _bereich(dienst, "nas", "Notizen", SEITEN)
    kopf = _schluessel(dienst, ["suchen"])
    assert dienst.post("/programme/suche", json={"anfrage": "Zucchini"}, headers=kopf).json()["treffer"]
    assert in_der_schleife == [False]


def test_suche_mit_zeichenreferenz_auf_ein_halbes_zeichen(dienst: httpx.Client) -> None:
    # &#xD800; ist kein Zeichen (halbes Ersatzpaar). Im Ausschnitt steht dafür U+FFFD, sonst ließe sich die ganze Antwort
    # nicht als UTF-8 schreiben und jede Suche mit dieser Seite unter den Treffern scheiterte.
    bid = _bereich(dienst, "nas", "Notizen", {"Plan.md": "Text &#xD800; und &#57343; mit Leuchtturm.\n"})
    kopf = _schluessel(dienst, ["suchen"])
    antwort = dienst.post("/programme/suche", json={"anfrage": "Leuchtturm", "bereich": bid}, headers=kopf)
    assert antwort.status_code == 200, antwort.text
    assert antwort.json()["treffer"][0]["ausschnitt"] == "Text \ufffd und \ufffd mit Leuchtturm."
    mcp = _werkzeug(dienst, kopf, "seiten_suchen", anfrage="Leuchtturm")
    assert mcp["treffer"][0]["pfad"] == "Plan.md"


# ---- Schreiben ----


@pytest.mark.parametrize("speicher", ["cloud", "nas"])
def test_schreiben_mit_fassung_und_konflikt(dienst: httpx.Client, speicher: str) -> None:
    bid = _bereich(dienst, speicher, "Notizen", {"Plan.md": "eins\n"})
    kopf = _schluessel(dienst, ["lesen", "schreiben"], name="Assistent")
    alt = dienst.get(f"/programme/bereiche/{bid}/seite", params={"pfad": "Plan.md"}, headers=kopf).json()["fassung"]
    geschrieben = dienst.put(f"/programme/bereiche/{bid}/seite", params={"pfad": "Plan.md"}, json={"text": "zwei\n", "fassung": alt}, headers=kopf)
    assert geschrieben.status_code == 200, geschrieben.text
    neu = geschrieben.json()["fassung"]
    assert neu != alt
    konflikt = dienst.put(f"/programme/bereiche/{bid}/seite", params={"pfad": "Plan.md"}, json={"text": "drei\n", "fassung": alt}, headers=kopf)
    assert konflikt.status_code == 409
    assert konflikt.json()["art"] == "konflikt" and konflikt.json()["fassung"] == neu
    assert dienst.get(f"/bereiche/{bid}/datei", params={"pfad": "Plan.md"}).content == b"zwei\n"
    fehlt = dienst.put(f"/programme/bereiche/{bid}/seite", params={"pfad": "Fehlt.md"}, json={"text": "x", "fassung": alt}, headers=kopf)
    assert fehlt.status_code == 404


def test_meldungen_sagen_version_wie_die_hilfe(dienst: httpx.Client) -> None:
    """Wortliste und Sprachtest der App: Version statt Fassung; nur das Feld heißt weiter `fassung`."""
    bid = _bereich(dienst, "nas", "Notizen", {"Plan.md": "eins\n"})
    kopf = _schluessel(dienst, ["lesen", "schreiben"])
    alt = dienst.get(f"/programme/bereiche/{bid}/seite", params={"pfad": "Plan.md"}, headers=kopf).json()["fassung"]
    dienst.put(f"/programme/bereiche/{bid}/seite", params={"pfad": "Plan.md"}, json={"text": "zwei\n", "fassung": alt}, headers=kopf)
    konflikt = dienst.put(f"/programme/bereiche/{bid}/seite", params={"pfad": "Plan.md"}, json={"text": "drei\n", "fassung": alt}, headers=kopf)
    leer = dienst.put(f"/programme/bereiche/{bid}/seite", params={"pfad": "Plan.md"}, json={"text": "drei\n", "fassung": " "}, headers=kopf)
    start = _mcp(dienst, kopf, "initialize")
    werkzeuge = _mcp(dienst, kopf, "tools/list")["tools"]
    beschreibungen = [w["description"] for w in werkzeuge] + [
        f.get("description", "") for w in werkzeuge for f in w["inputSchema"]["properties"].values()
    ]
    texte = [konflikt.json()["meldung"], leer.json()["meldung"], start["instructions"], *beschreibungen]
    assert "neue Version" in konflikt.json()["meldung"]
    assert [t for t in texte if "Fassung" in t] == []


@pytest.mark.parametrize("speicher", ["cloud", "nas"])
def test_anlegen(dienst: httpx.Client, speicher: str) -> None:
    bid = _bereich(dienst, speicher, "Notizen", {"Projekte.md": "# Projekte\n"})
    kopf = _schluessel(dienst, ["schreiben"])
    angelegt = dienst.post(f"/programme/bereiche/{bid}/seiten", json={"pfad": "Projekte/Neu.md", "text": "# Neu\n"}, headers=kopf)
    assert angelegt.status_code == 201, angelegt.text
    doppelt = dienst.post(f"/programme/bereiche/{bid}/seiten", json={"pfad": "Projekte/Neu.md", "text": "anders"}, headers=kopf)
    assert doppelt.status_code == 409
    assert doppelt.json()["art"] == "existiert_schon" and doppelt.json()["fassung"] == angelegt.json()["fassung"]
    assert dienst.get(f"/bereiche/{bid}/datei", params={"pfad": "Projekte/Neu.md"}).content == b"# Neu\n"
    for pfad, status in ((".klartext/begriffe.md", 403), (".obsidian/x.md", 403), ("x.svg", 400), ("/x.md", 400)):
        antwort = dienst.post(f"/programme/bereiche/{bid}/seiten", json={"pfad": pfad, "text": "x"}, headers=kopf)
        assert antwort.status_code == status, pfad


# ---- Bremsen und Protokoll ----


def test_ratenbremse_je_schluessel(tmp_path: Path) -> None:
    with _server(tmp_path, zugang_je_minute=3) as d:
        a, b = _schluessel(d, ["lesen"], name="A"), _schluessel(d, ["lesen"], name="B")
        assert [d.get("/programme/bereiche", headers=a).status_code for _ in range(3)] == [200, 200, 200]
        gebremst = d.get("/programme/bereiche", headers=a)
        assert gebremst.status_code == 429
        assert 1 <= int(gebremst.headers["retry-after"]) <= 60
        assert "Es hat sich nichts geändert" in gebremst.json()["meldung"]
        assert d.get("/programme/bereiche", headers=b).status_code == 200  # andere Schlüssel laufen weiter
        assert d.get("/bereiche").status_code == 200  # die App selbst bremst nichts


def test_bremse_fuer_falsche_schluessel(tmp_path: Path) -> None:
    with _server(tmp_path, zugang_fehlversuche=2) as d:
        gut = _schluessel(d, ["lesen"])
        falsch = {"X-Klartext-Schluessel": "kt_rate_mal"}
        assert [d.get("/programme/bereiche", headers=falsch).status_code for _ in range(3)] == [401, 401, 429]
        assert d.get("/programme/bereiche", headers=gut).status_code == 200


def test_protokoll_ohne_inhalte(dienst: httpx.Client, tmp_path: Path) -> None:
    bid = _bereich(dienst, "nas", "Notizen", {"Geheim.md": "Kennwort Pustekuchen\n"})
    kopf = _schluessel(dienst, ["lesen", "suchen", "schreiben"], name="Assistent")
    wert = kopf["X-Klartext-Schluessel"]
    fassung = dienst.get(f"/programme/bereiche/{bid}/seite", params={"pfad": "Geheim.md"}, headers=kopf).json()["fassung"]
    dienst.post("/programme/suche", json={"anfrage": "Pustekuchen"}, headers=kopf)
    dienst.put(f"/programme/bereiche/{bid}/seite", params={"pfad": "Geheim.md"}, json={"text": "Neues Wort Zitronenfalter\n", "fassung": fassung}, headers=kopf)
    dienst.get("/programme/bereiche", headers={"X-Klartext-Schluessel": "kt_unbekannt"})
    eintraege = dienst.get("/zugaenge/protokoll").json()
    assert [(e["vorgang"], e["status"]) for e in eintraege] == [
        ("abgewiesen", 401),
        ("seite_schreiben", 200),
        ("suchen", 200),
        ("seite_lesen", 200),
    ]
    assert eintraege[1]["name"] == "Assistent" and eintraege[1]["pfad"] == "Geheim.md" and eintraege[1]["bereich"] == bid
    roh = "".join(p.read_text() for p in (tmp_path / "daten" / "zugang" / "protokoll").glob("*.jsonl"))
    for inhalt in ("Pustekuchen", "Zitronenfalter", "Kennwort", wert, "kt_unbekannt"):
        assert inhalt not in roh
    zuletzt = dienst.get("/zugaenge").json()[0]
    assert zuletzt["zugriffe"] == 3 and zuletzt["zuletzt"]


# ---- MCP ----


def _mcp(d: httpx.Client, kopf: dict[str, str], methode: str, params: dict[str, Any] | None = None) -> Any:
    antwort = d.post("/mcp", headers=kopf, json={"jsonrpc": "2.0", "id": 7, "method": methode, "params": params or {}})
    assert antwort.status_code == 200, antwort.text
    return antwort.json()["result"]


def _werkzeug(d: httpx.Client, kopf: dict[str, str], name: str, **argumente: Any) -> Any:
    ergebnis = _mcp(d, kopf, "tools/call", {"name": name, "arguments": argumente})
    return json.loads(ergebnis["content"][0]["text"])


def test_mcp_werkzeuge(dienst: httpx.Client) -> None:
    bid = _bereich(dienst, "nas", "Notizen", SEITEN)
    kopf = _schluessel(dienst, ["lesen", "suchen", "schreiben"])
    start = _mcp(dienst, kopf, "initialize")
    assert start["serverInfo"]["name"] == "markdowncraft" and "seite_lesen" in start["instructions"]
    namen = [w["name"] for w in _mcp(dienst, kopf, "tools/list")["tools"]]
    assert namen == [
        "bereiche", "seiten_suchen", "seite_lesen", "seite_schreiben", "seite_anlegen", "anhang_ablegen", "in_papierkorb",
        "seite_umbenennen", "seite_verschieben",
        "begriffe",
        "kommentare_lesen", "kommentar_anlegen", "kommentar_antworten", "kommentar_bearbeiten", "kommentar_erledigen",
    ]

    assert [b["id"] for b in _werkzeug(dienst, kopf, "bereiche")] == [bid]
    assert [k["titel"] for k in _werkzeug(dienst, kopf, "bereiche", bereich=bid)] == ["Rezepte", "Projekte"]
    treffer = _werkzeug(dienst, kopf, "seiten_suchen", anfrage="Hochbeet")["treffer"]
    assert treffer[0]["pfad"] == "Projekte/Garten.md"
    seite = _werkzeug(dienst, kopf, "seite_lesen", bereich=bid, pfad="Projekte/Garten.md")
    assert seite["text"] == SEITEN["Projekte/Garten.md"]
    neu = _werkzeug(dienst, kopf, "seite_schreiben", bereich=bid, pfad="Projekte/Garten.md", text="# Garten\n", fassung=seite["fassung"])
    konflikt = _werkzeug(dienst, kopf, "seite_schreiben", bereich=bid, pfad="Projekte/Garten.md", text="x", fassung=seite["fassung"])
    assert konflikt["fehler"] == "konflikt" and konflikt["fassung"] == neu["fassung"]
    angelegt = _werkzeug(dienst, kopf, "seite_anlegen", bereich=bid, pfad="Projekte/Teich.md", text="# Teich\n")
    assert angelegt["pfad"] == "Projekte/Teich.md"
    assert _werkzeug(dienst, kopf, "begriffe", bereich=bid)[0]["name"] == "Hochbeet"
    falsch = _mcp(dienst, kopf, "tools/call", {"name": "seite_lesen", "arguments": {"bereich": bid}})
    assert falsch["isError"] is True


def test_mcp_mit_gleichen_rechten_wie_die_api(dienst: httpx.Client) -> None:
    a = _bereich(dienst, "nas", "Arbeit", {"Plan.md": "# Plan\n"})
    b = _bereich(dienst, "nas", "Privat", {"Tagebuch.md": "# Tagebuch\n"})
    kopf = _schluessel(dienst, ["lesen"], [a])
    fassung = _werkzeug(dienst, kopf, "seite_lesen", bereich=a, pfad="Plan.md")["fassung"]
    schreiben = _werkzeug(dienst, kopf, "seite_schreiben", bereich=a, pfad="Plan.md", text="x", fassung=fassung)
    assert schreiben["fehler"] == "keine_berechtigung"
    assert _werkzeug(dienst, kopf, "seite_lesen", bereich=b, pfad="Tagebuch.md")["fehler"] == "keine_berechtigung"
    assert _werkzeug(dienst, kopf, "seiten_suchen", anfrage="Plan")["fehler"] == "keine_berechtigung"
    assert [x["id"] for x in _werkzeug(dienst, kopf, "bereiche")] == [a]
    assert dienst.get(f"/bereiche/{a}/datei", params={"pfad": "Plan.md"}).content == b"# Plan\n"
