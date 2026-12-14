"""Gemeinsames der Anbindungen über die KiZentrale (Handschrift, Texterkennung): Ursache eines Verbindungsfehlers und
Grund einer Ablehnung. Meldungen der KiZentrale gehen nur ins Protokoll, nie zum Gerät."""

from __future__ import annotations

import httpx


def ursache(fehler: httpx.HTTPError) -> str:
    """Kurze Ursache eines Verbindungsfehlers für Sätze an das Gerät (ohne Adressen)."""
    if isinstance(fehler, httpx.TimeoutException):
        return "keine Antwort in der Zeit"
    if isinstance(fehler, httpx.ConnectError):
        return "keine Verbindung"
    return type(fehler).__name__


def grund(antwort: httpx.Response) -> tuple[str, str]:
    """Grundwort (`error.code`) und Meldung einer Fehlerantwort der KiZentrale oder eines Dienstes ({error: {code,
    message}}); die Meldung nur fürs Protokoll."""
    try:
        daten = antwort.json()
    except ValueError:
        daten = None
    code, meldung = "", ""
    if isinstance(daten, dict):
        fehler = daten.get("error")
        if isinstance(fehler, dict):
            code = str(fehler.get("code") or "").strip()
            meldung = str(fehler.get("message") or "").strip()
        elif isinstance(daten.get("detail"), str):
            meldung = daten["detail"].strip()
    return code, (meldung or antwort.text.strip() or antwort.reason_phrase or "")[:300]
