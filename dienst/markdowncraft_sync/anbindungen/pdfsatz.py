"""Anbindung PDF-Satz: der Dienst setzt PDF mit derselben Vorlage, demselben Druckdokument und denselben
Schriften wie die App und der Browser, aber mit beiden Normen in einem Lauf (PDF/UA-1 und PDF/A-2a) und ohne die
Speichergrenze eines Browsers. Für große Seiten und für iPad und iPhone.

Weg: `POST /api/v1/anbindungen/pdfsatz/setzen` mit dem Satzpaket roh im Rumpf (`pdfsatz/paket.py`). Antwort: das
PDF (`application/pdf`) oder die Fehler des Satzes als `{"fehler": [{pfad, meldung}]}` (die Oberfläche entscheidet
über Ersatzwege, etwa eine Formel als Quelltext). Der Satz läuft je Auftrag in einem eigenen Prozess (`auftrag.py`)
mit Zeit- und Speichergrenze. Nichts wird abgelegt, nichts geht ins Netz.

Höchstens `gleichzeitig` Aufträge werden zugleich angenommen, gelesen und gesetzt; weitere warten, bevor ihr Rumpf
gelesen ist. So liegen nie mehr Pakete im Speicher des Dienstes als Sätze laufen dürfen.
"""

from __future__ import annotations

import asyncio
import importlib.util
from collections.abc import Awaitable, Callable

from fastapi import APIRouter, Request, Response
from fastapi.responses import JSONResponse

from ..fehler import MarkdownCraftFehler
from ..rumpf import koerper_lesen
from ..pdfsatz.auftrag import SatzAbgebrochen, setzen
from ..pdfsatz.paket import PaketFehler, paket_lesen
from .basis import Anbindung, AnbindungInfo


ZU_GROSS = "Die Seite ist samt Bildern und Schriften größer als {mb} MB. Es wurde kein PDF erstellt."


def satz_installiert() -> bool:
    """Ist der Satz in dieser Installation (Paket `typst` aus requirements.txt)?"""
    return importlib.util.find_spec("typst") is not None


class PdfSatz(Anbindung):
    kennung = "pdfsatz"
    name = "PDF-Satz"

    def __init__(
        self,
        an: bool,
        *,
        hoechstens: int,
        zeitgrenze_s: float,
        gleichzeitig: int,
        speicher: int | None = None,
        installiert: bool | None = None,
    ) -> None:
        super().__init__()
        self._an = an
        self._installiert = satz_installiert() if installiert is None else installiert
        self._hoechstens = hoechstens
        self._zeitgrenze_s = zeitgrenze_s
        self._speicher = speicher
        self._gleichzeitig = asyncio.Semaphore(gleichzeitig)

    @property
    def adresse(self) -> str:
        return ""

    @property
    def eingerichtet(self) -> bool:
        return self._an and self._installiert

    def _nicht_eingerichtet(self) -> str:
        if not self._installiert:
            return "Der PDF-Satz fehlt in dieser Installation des Sync-Dienstes. Die Geräte setzen PDF selbst."
        return "Aus. Mit MARKDOWNCRAFT_PDF_SATZ=true setzt der Sync-Dienst PDF für große Seiten und für Tablet und Telefon."

    async def _pruefen(self) -> AnbindungInfo:
        return self._stand(
            True,
            True,
            "Bereit. Setzt PDF barrierefrei und archivtauglich (PDF/UA-1 und PDF/A-2a) für große Seiten und für Tablet "
            "und Telefon. Nichts wird abgelegt.",
        )

    async def anfrage_setzen(self, request: Request) -> Response:
        """Ein Auftrag über den Weg: erst ein freier Platz, dann den Rumpf bis zur Grenze lesen, dann setzen."""
        self._eingerichtet_pruefen()
        async with self._gleichzeitig:
            return await self._setzen(await koerper_lesen(request, self._hoechstens, ZU_GROSS), request.is_disconnected)

    def _eingerichtet_pruefen(self) -> None:
        if not self.eingerichtet:
            raise MarkdownCraftFehler("nicht_gefunden", self._nicht_eingerichtet(), status=404)

    async def _setzen(self, roh: bytes, weg: Callable[[], Awaitable[bool]]) -> Response:
        try:
            paket = paket_lesen(roh)
        except PaketFehler as f:
            raise MarkdownCraftFehler("unbekannt", f"Die Daten für das PDF lassen sich nicht lesen ({f}). Es wurde kein PDF erstellt.", status=422) from f
        del roh  # Das Paket hält eigene Kopien; der Rumpf muss während des Satzes nicht im Speicher bleiben.
        try:
            ergebnis = await setzen(paket, self._zeitgrenze_s, weg, speicher_bytes=self._speicher)
        except SatzAbgebrochen as f:
            if f.zeitgrenze:
                raise MarkdownCraftFehler(
                    "unbekannt",
                    f"Das PDF hat länger als {self._zeitgrenze_s:g} s gebraucht, deshalb hat der Sync-Dienst abgebrochen. Es gibt kein PDF.",
                    status=503,
                ) from f
            raise MarkdownCraftFehler("abgebrochen", "Abgebrochen, es wurde kein PDF erstellt.") from f
        if ergebnis.pdf is not None:
            return Response(content=ergebnis.pdf, media_type="application/pdf", headers={"Cache-Control": "no-store"})
        return JSONResponse({"fehler": ergebnis.fehler}, headers={"Cache-Control": "no-store"})

    def wege(self) -> APIRouter:
        r = APIRouter(tags=["anbindungen"])
        anbindung = self

        @r.post("/setzen", response_class=Response)
        async def setzen_weg(request: Request) -> Response:
            """Setzt ein Satzpaket (roh im Rumpf) zu einem PDF; Antwort PDF oder `{"fehler": [...]}`."""
            return await anbindung.anfrage_setzen(request)

        return r
