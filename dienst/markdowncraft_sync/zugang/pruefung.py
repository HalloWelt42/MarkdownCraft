"""Prüfung einer Anfrage mit Schlüssel und die Grenze zwischen den Wegen.

Ein Programm schickt seinen Schlüssel als `Authorization: Bearer kt_...`; der Proxy lässt das auf den Wegen für
Programme ohne Anmeldung durch. Braucht es `Authorization` für etwas anderes (etwa den App-Schlüssel der
Cloud), schickt es den Schlüssel im Kopf `X-Klartext-Schluessel`, der dann vorgeht.

Harte Grenzen:
- Die Wege für Programme (`/api/v1/programme`, `/api/v1/mcp`) gehen nur mit gültigem Schlüssel (sonst 401).
- Mit einem Schlüssel geht nichts anderes unter `/api` (403), auch nicht die Verwaltung der Schlüssel (`Torwache`).
- Rechte und Bereiche prüft jeder Vorgang selbst (`programme/dienst.py`), mit dem Schlüssel aus `schluessel_pflicht`.
- Lassen sich die Schlüssel nicht lesen, antworten die Wege für Programme mit 503; der übrige Dienst läuft weiter.
"""

from __future__ import annotations

from contextvars import ContextVar
from typing import Annotated

from fastapi import Depends, Request
from starlette.datastructures import Headers
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

from ..einstellungen import Einstellungen
from ..fehler import MarkdownCraftFehler
from .bremse import Fenster
from .protokoll import Zugriff, Zugriffsprotokoll
from .schluessel import PRAEFIX, Schluessel, Schluesselbund

KOPF = "X-Klartext-Schluessel"
PROGRAMM_WEGE = ("/api/v1/programme", "/api/v1/mcp")
FEHLVERSUCHE_FENSTER_S = 600.0
ALLE = "*"
ANMELDEN = {"WWW-Authenticate": 'Bearer realm="MarkdownCraft"'}

SCHLUESSEL_DER_ANFRAGE: ContextVar[Schluessel | None] = ContextVar("markdowncraft_schluessel", default=None)
"""Schlüssel der laufenden Anfrage, gesetzt von `schluessel_pflicht`; die MCP-Werkzeuge lesen ihn hier, weil der
MCP-Weg des Appkerns ihnen nur die Eingabe reicht."""


def schluessel_aus(koepfe: Headers) -> str | None:
    """Der Schlüssel einer Anfrage, oder None, wenn sie keinen trägt (ein App-Schlüssel der Cloud zählt nicht)."""
    eigener = koepfe.get(KOPF, "").strip()
    if eigener:
        return eigener
    art, _, wert = koepfe.get("authorization", "").partition(" ")
    wert = wert.strip()
    return wert if art.lower() == "bearer" and wert.startswith(PRAEFIX) else None


def ist_programm_weg(pfad: str) -> bool:
    return any(pfad == weg or pfad.startswith(f"{weg}/") for weg in PROGRAMM_WEGE)


class Zugang:
    """Schlüssel, Bremsen und Protokoll des Dienstes."""

    def __init__(self, e: Einstellungen) -> None:
        ordner = e.daten_ordner / "zugang"
        self.bund = Schluesselbund(ordner / "schluessel.json")
        self.protokoll = Zugriffsprotokoll(ordner / "protokoll")
        self.je_schluessel = Fenster(e.zugang_je_minute, 60.0)
        self.fehlversuche = Fenster(e.zugang_fehlversuche, FEHLVERSUCHE_FENSTER_S)

    def pruefen(self, wert: str | None) -> Schluessel:
        """Der gültige Schlüssel zum Wert; sonst MarkdownCraftFehler mit 401 oder 429 (und Retry-After), oder 503, solange
        sich die Schlüssel nicht lesen lassen (wo die Datei liegt, sagt nur die Verwaltung)."""
        if self.bund.gesperrt():
            # Ohne Eintrag im Protokoll: Hier zählt keine Bremse, ein drängelndes Programm schriebe es sonst voll.
            raise MarkdownCraftFehler(
                "unbekannt",
                "MarkdownCraft kann seine Schlüssel für Programme gerade nicht lesen und lässt deshalb keine Programme herein. "
                "Wer MarkdownCraft betreut, sieht in den Einstellungen unter Anbindungen, Zugang für andere Programme, was zu "
                "tun ist. Es hat sich nichts geändert.",
                status=503,
            )
        if not wert:
            raise MarkdownCraftFehler(
                "keine_berechtigung",
                f"Dieser Weg braucht einen Schlüssel im Header {KOPF}. Du legst ihn in MarkdownCraft an, unter Einstellungen, "
                "Anbindungen, Zugang für andere Programme.",
                status=401,
                koepfe=ANMELDEN,
            )
        s = self.bund.finden(wert)
        if s is None or s.widerrufen is not None:
            if (warten := self.fehlversuche.warten_s(ALLE)) > 0:
                raise _zu_viele("Zu viele Anfragen mit ungültigem Schlüssel.", warten)
            self.fehlversuche.zaehlen(ALLE)
            grund = "Dieser Schlüssel ist widerrufen." if s is not None else "Diesen Schlüssel kennt MarkdownCraft nicht."
            self.protokoll.eintragen(
                Zugriff(schluessel=s.id if s else None, name=s.name if s else None, vorgang="abgewiesen", status=401)
            )
            raise MarkdownCraftFehler("keine_berechtigung", f"{grund} Es hat sich nichts geändert.", status=401, koepfe=ANMELDEN)
        if (warten := self.je_schluessel.nehmen(s.id)) > 0:
            self.protokoll.eintragen(Zugriff(schluessel=s.id, name=s.name, vorgang="gebremst", status=429))
            raise _zu_viele(f"Mehr als {self.je_schluessel.grenze} Anfragen in einer Minute mit diesem Schlüssel.", warten)
        self.bund.benutzt(s.id)
        return s

    def schliessen(self) -> None:
        self.bund.schliessen()


def _zu_viele(grund: str, warten: float) -> MarkdownCraftFehler:
    sekunden = max(1, int(warten + 0.999))
    return MarkdownCraftFehler(
        "abgebrochen",
        f"{grund} Versuch es in {sekunden} Sekunden noch einmal. Es hat sich nichts geändert.",
        status=429,
        koepfe={"Retry-After": str(sekunden)},
    )


def zugang_von(request: Request) -> Zugang:
    return request.app.state.zugang


async def schluessel_pflicht(request: Request) -> Schluessel:
    """Abhängigkeit der Wege für Programme: der gültige Schlüssel der Anfrage (auch für die MCP-Werkzeuge)."""
    s = zugang_von(request).pruefen(schluessel_aus(request.headers))
    SCHLUESSEL_DER_ANFRAGE.set(s)
    return s


SchluesselDep = Annotated[Schluessel, Depends(schluessel_pflicht)]


class Torwache:
    """ASGI-Schicht: Mit einem Schlüssel gehen unter `/api` nur die Wege für Programme."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http":
            pfad: str = scope.get("path", "")
            if pfad.startswith("/api/") and not ist_programm_weg(pfad) and schluessel_aus(Headers(scope=scope)) is not None:
                antwort = JSONResponse(
                    {
                        "art": "keine_berechtigung",
                        "meldung": "Ein Schlüssel für Programme öffnet nur die Wege unter /api/v1/programme und /api/v1/mcp. "
                        "Es hat sich nichts geändert.",
                    },
                    status_code=403,
                )
                await antwort(scope, receive, send)
                return
        await self.app(scope, receive, send)
