"""Vertrauen beim Abruf fremder Adressen: dieselbe Einstellung wie die übrigen Clients des Dienstes
(`SSL_CERT_FILE`, im Betrieb die Zertifizierungsstelle) und dazu die üblichen Stellen, ohne Proxys aus der Umgebung.

Der TLS-Server läuft im Test, mit der Prüfstelle der App (`src-tauri/src/netz/pruefstelle`, Blatt für localhost und
127.0.0.1)."""

from __future__ import annotations

import ssl
import threading
from collections.abc import Iterator
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import certifi
import httpx
import pytest

from markdowncraft_sync.fehler import MarkdownCraftFehler
from markdowncraft_sync.vertrauen import fuer_fremde_adressen
from markdowncraft_sync.vorschau.abruf import Abruf

PRUEFSTELLE = Path(__file__).resolve().parents[2] / "src-tauri/src/netz/pruefstelle"
STELLE = PRUEFSTELLE / "stelle.pem"
SEITE = b"<title>Eigener Dienst</title>"


class _Seite(BaseHTTPRequestHandler):
    def do_GET(self) -> None:  # noqa: N802 - Name aus http.server
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(SEITE)))
        self.end_headers()
        self.wfile.write(SEITE)

    def log_message(self, *_: object) -> None:
        pass


@pytest.fixture
def eigener_dienst() -> Iterator[str]:
    """https-Server mit einem Zertifikat der Prüfstelle; liefert die Adresse."""
    kontext = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    kontext.load_cert_chain(PRUEFSTELLE / "blatt.pem", PRUEFSTELLE / "blatt-schluessel.pem")
    server = ThreadingHTTPServer(("127.0.0.1", 0), _Seite)
    server.socket = kontext.wrap_socket(server.socket, server_side=True)
    faden = threading.Thread(target=server.serve_forever, daemon=True)
    faden.start()
    try:
        yield f"https://127.0.0.1:{server.server_address[1]}/"
    finally:
        server.shutdown()
        server.server_close()


def _abruf() -> Abruf:
    return Abruf(kennung="Test", zeitgrenze_s=5, umleitungen=0)


@pytest.fixture(autouse=True)
def ohne_fremde_umgebung(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in ("SSL_CERT_FILE", "SSL_CERT_DIR", "HTTPS_PROXY", "https_proxy", "ALL_PROXY", "all_proxy", "NO_PROXY", "no_proxy"):
        monkeypatch.delenv(name, raising=False)


async def test_eigener_dienst_mit_der_stelle_der_uebrigen_clients(monkeypatch: pytest.MonkeyPatch, eigener_dienst: str) -> None:
    monkeypatch.setenv("SSL_CERT_FILE", str(STELLE))
    # Die übrigen Clients des Dienstes (httpx mit den Vorgaben) vertrauen dem Server über diese Einstellung ...
    async with httpx.AsyncClient() as client:
        assert (await client.get(eigener_dienst)).content == SEITE
    # ... und der Abruf fremder Adressen genauso.
    ergebnis = await _abruf().holen(eigener_dienst, hoechstens=1024, annehmen="text/html")
    assert ergebnis.daten == SEITE


async def test_ohne_die_einstellung_gilt_der_eigene_dienst_nicht(eigener_dienst: str) -> None:
    with pytest.raises(MarkdownCraftFehler, match="nicht erreichbar"):
        await _abruf().holen(eigener_dienst, hoechstens=1024, annehmen="text/html")


async def test_proxys_aus_der_umgebung_bleiben_aus(monkeypatch: pytest.MonkeyPatch, eigener_dienst: str) -> None:
    monkeypatch.setenv("SSL_CERT_FILE", str(STELLE))
    # Ein Proxy, den es nicht gibt: Würde der Abruf ihn lesen, käme keine Verbindung zustande.
    monkeypatch.setenv("HTTPS_PROXY", "http://127.0.0.1:9")
    monkeypatch.setenv("ALL_PROXY", "http://127.0.0.1:9")
    ergebnis = await _abruf().holen(eigener_dienst, hoechstens=1024, annehmen="text/html")
    assert ergebnis.daten == SEITE


def _stellen(kontext: ssl.SSLContext) -> set[str]:
    return {str(z["subject"]) + str(z["serialNumber"]) for z in kontext.get_ca_certs()}


def test_oeffentliche_stellen_bleiben_neben_der_zertifizierungsstelle(monkeypatch: pytest.MonkeyPatch) -> None:
    ueblich = ssl.create_default_context(cafile=certifi.where())
    zertifizierungsstelle = ssl.create_default_context(cafile=STELLE)
    monkeypatch.setenv("SSL_CERT_FILE", str(STELLE))
    stellen = _stellen(fuer_fremde_adressen())
    assert _stellen(ueblich) <= stellen
    assert _stellen(zertifizierungsstelle) <= stellen
