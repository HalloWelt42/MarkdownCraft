"""Anbindung Vorlesen: Text über die Vertonung sprechen lassen, mit den Stimmen der Vertonung.

Die Vertonung (eigene App im Heimnetz) spricht über die KiZentrale; sie schreibt Zahlen, Datum und Abkürzungen fürs
Sprechen aus und kennt die Stimmen: die festen Stimmen des Katalogs und private Stimmen, wenn sie MarkdownCraft freigegeben
sind. MarkdownCraft meldet sich mit seinem App-Schlüssel der Cloud an (Kopf Authorization), wie jede App im Namensverzeichnis.

Wege unter `/api/v1/anbindungen/vorlesen`:

- `GET /stimmen`: Katalog und, wenn freigegeben, private Stimmen (`id` ist `katalog:<name>` oder die Kennung der Stimme).
- `POST /strom`: ein Stück Text (höchstens 8000 Zeichen) als NDJSON-Strom der Vertonung, Satz für Satz (`art` satz mit
  `nr`, `text`, `von_zeichen`, `bis_zeichen`, `dauer_ms` und dem Ton als Base64-WAV in `ton`, am Ende `ende` oder
  `fehler`). Der Dienst reicht die Zeilen unverändert weiter; bricht das Gerät ab, endet auch die Anfrage an die Vertonung.
- `POST /probe`: ein kurzer Satz als WAV, zum Anhören einer Stimme in den Einstellungen.

Meldungen der Vertonung gehen nur ins Protokoll; das Gerät bekommt eigene Sätze.

Bereit heißt: Die Vertonung ist erreichbar und kennt MarkdownCraft. Die Prüfung fragt dazu ihre eigene Liste
fremder Stimmen, die sie selbst führt. Den Katalog fragt sie nicht: Ihn holt die Vertonung über die KiZentrale beim
Sprachmodell, und das dauert schon in Ruhe gut 4 s, hinter anderen Aufträgen deutlich länger. Ein beschäftigtes Modell
hieß sonst "antwortet nicht", obwohl die Aufträge nur in der Reihe warten. Die Stimmenliste hat deshalb eine eigene,
großzügige Frist (`vorlesen_stimmen_s`).
"""

from __future__ import annotations

import json
import logging
from collections.abc import AsyncIterator
from typing import Literal

import httpx
from fastapi import APIRouter, Response
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from ..fehler import MarkdownCraftFehler
from .basis import Anbindung, AnbindungInfo
from .kizentrale import grund, ursache

log = logging.getLogger(__name__)

KATALOG = "katalog:"
#: Grenzen der Vertonung je Aufruf (modell/sprechen.py)
STROM_HOECHSTENS = 8000
PROBE_HOECHSTENS = 300
FOLGE = "MarkdownCraft liest gerade nicht vor."
#: Zeile im Strom, wenn die Vertonung mittendrin aufhört
ABBRUCH = '{"art": "fehler", "meldung": "Vorlesen brach ab, die Vertonung spricht gerade nicht weiter."}\n'.encode()


class Stimme(BaseModel):
    id: str
    """`katalog:<name>` oder die Kennung einer privaten Stimme; so geht sie in den Auftrag."""
    name: str
    bereich: str
    """katalog oder privat"""


class SprechAnfrage(BaseModel):
    text: str = Field(min_length=1, max_length=STROM_HOECHSTENS)
    stimme: str = Field("", max_length=200)
    """Leer: die Stimme ab Werk der Vertonung."""
    tempo: float = Field(1.0, ge=0.5, le=2.0)
    sprache: str | None = Field(None, pattern=r"^[a-z]{2}$")


class ProbeAnfrage(SprechAnfrage):
    text: str = Field(min_length=1, max_length=PROBE_HOECHSTENS)


def stimmwahl(stimme: str) -> dict[str, str] | None:
    """Die Wahl im Format der Vertonung: `katalog:<name>` oder die Kennung einer privaten Stimme; leer: keine."""
    if not stimme:
        return None
    if stimme.startswith(KATALOG):
        return {"art": "katalog", "name": stimme.removeprefix(KATALOG)}
    return {"art": "klon", "knoten_id": stimme}


class Vorlesen(Anbindung):
    kennung = "vorlesen"
    name = "Vorlesen"

    def __init__(
        self,
        adresse: str,
        schluessel: str,
        *,
        zeitgrenze_s: float,
        pruefen_s: float,
        stimmen_s: float,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        super().__init__()
        self._adresse = adresse.strip().rstrip("/")
        self._schluessel = schluessel
        self._zeitgrenze_s = zeitgrenze_s
        self._pruefzeit = httpx.Timeout(pruefen_s)
        self._stimmenzeit = httpx.Timeout(stimmen_s, connect=pruefen_s)
        self._katalog: int | None = None  # Anzahl der Katalogstimmen aus der letzten Liste, für die Meldung
        self._transport = transport
        self._client: httpx.AsyncClient | None = None

    @property
    def adresse(self) -> str:
        return self._adresse

    @property
    def eingerichtet(self) -> bool:
        return bool(self._adresse and self._schluessel)

    def _nicht_eingerichtet(self) -> str:
        if not self._adresse:
            return "Nicht eingerichtet. Setz im Sync-Dienst MARKDOWNCRAFT_VERTONUNG_ADRESSE, dann liest MarkdownCraft mit den Stimmen der Vertonung vor."
        return "Der App-Schlüssel der Cloud fehlt (MARKDOWNCRAFT_CLOUD_SCHLUESSEL). Ohne ihn kennt die Vertonung MarkdownCraft nicht."

    def client(self) -> httpx.AsyncClient:
        if self._client is None:
            self._client = httpx.AsyncClient(
                base_url=f"{self._adresse}/api/v1",
                headers={"Authorization": f"Bearer {self._schluessel}"},
                timeout=self._pruefzeit,
                transport=self._transport,
            )
        return self._client

    async def schliessen(self) -> None:
        if self._client is not None:
            await self._client.aclose()
            self._client = None

    def _vorab(self) -> None:
        if not self.eingerichtet:
            raise MarkdownCraftFehler("nicht_gefunden", self._nicht_eingerichtet(), status=404)

    def _protokollieren(self, was: str, antwort: httpx.Response) -> None:
        code, meldung = grund(antwort)
        log.warning("Vorlesen: Vertonung (%s) antwortet %s (%s): %s", was, antwort.status_code, code or "ohne Grund", meldung)

    def _ablehnung(self, antwort: httpx.Response, was: str) -> MarkdownCraftFehler:
        self._protokollieren(was, antwort)
        if antwort.status_code in (401, 403):
            satz = "Die Vertonung kennt MarkdownCraft nicht. Prüf den App-Schlüssel der Cloud (MARKDOWNCRAFT_CLOUD_SCHLUESSEL)."
            self._merken(self._stand(True, False, satz))
            return MarkdownCraftFehler("keine_berechtigung", satz, status=403)
        if antwort.status_code in (404, 422):
            return MarkdownCraftFehler("unbekannt", f"Die Vertonung kennt diese Stimme nicht. Wähl in den Einstellungen eine andere. {FOLGE}", status=422)
        return MarkdownCraftFehler("unbekannt", f"Die Vertonung kann gerade nicht sprechen. {FOLGE}", status=503)

    async def _pruefen(self) -> AnbindungInfo:
        try:
            antwort = await self.client().get("/stimmen", params={"bereich": "fremd"})
        except httpx.HTTPError as f:
            return self._stand(False, False, f"Die Vertonung antwortet nicht ({ursache(f)}). Bis sie wieder da ist, liest MarkdownCraft nicht vor.")
        if antwort.status_code in (401, 403):
            self._protokollieren("Prüfung", antwort)
            return self._stand(True, False, "Die Vertonung kennt MarkdownCraft nicht. Prüf den App-Schlüssel der Cloud (MARKDOWNCRAFT_CLOUD_SCHLUESSEL).")
        if antwort.status_code != 200:
            self._protokollieren("Prüfung", antwort)
            return self._stand(False, False, f"Die Vertonung meldet einen Fehler (Status {antwort.status_code}). Bis dahin liest MarkdownCraft nicht vor.")
        try:
            if not isinstance(antwort.json(), list):
                raise TypeError
        except (ValueError, TypeError):
            return self._stand(False, False, "Unter dieser Adresse antwortet keine Vertonung. Prüf MARKDOWNCRAFT_VERTONUNG_ADRESSE.")
        if self._katalog is None:
            return self._stand(True, True, "Bereit. Die Vertonung ist erreichbar und liest vor.")
        return self._stand(True, True, f"Bereit. Die Vertonung liest vor, {self._katalog} Stimmen im Katalog.")

    async def stimmen(self) -> list[Stimme]:
        """Katalog, die fremden Stimmen der Vertonung und, wenn freigegeben, private; ohne Freigabe (403) nur der Katalog.

        Antwortet ein Bereich nicht (der Katalog brauchte einmal 43 s), kommen die Stimmen des anderen trotzdem;
        ein Fehler nur, wenn kein Bereich Stimmen liefert. Sonst stünde die Wahl beim Vorlesen leer da.
        """
        self._vorab()
        alle: list[Stimme] = []
        fehler: MarkdownCraftFehler | None = None
        for bereich in ("katalog", "privat", "fremd"):
            try:
                alle.extend(await self._bereich(bereich))
            except MarkdownCraftFehler as f:
                log.warning("Vorlesen: Stimmen %s fehlen: %s", bereich, f)
                fehler = fehler or f
        if not alle and fehler is not None:
            raise fehler
        return alle

    async def _bereich(self, bereich: Literal["katalog", "privat", "fremd"]) -> list[Stimme]:
        """Die Stimmen eines Bereichs; private ohne Freigabe (403) sind keine."""
        try:
            antwort = await self.client().get("/stimmen", params={"bereich": bereich}, timeout=self._stimmenzeit)
        except httpx.HTTPError as f:
            raise MarkdownCraftFehler("unbekannt", f"Die Vertonung antwortet nicht ({ursache(f)}).", status=503) from f
        if bereich == "privat" and antwort.status_code == 403:
            return []
        if antwort.status_code != 200:
            raise self._ablehnung(antwort, f"Stimmen {bereich}")
        try:
            roh = antwort.json()
        except ValueError as f:
            raise MarkdownCraftFehler("unbekannt", "Die Antwort der Vertonung lässt sich nicht lesen.", status=502) from f
        stimmen = [
            Stimme(id=s["id"], name=s["name"], bereich=bereich)
            for s in (roh if isinstance(roh, list) else [])
            if isinstance(s, dict) and isinstance(s.get("id"), str) and isinstance(s.get("name"), str)
        ]
        if bereich == "katalog":
            self._katalog = len(stimmen)
        return stimmen

    def _rumpf(self, a: SprechAnfrage) -> dict[str, object]:
        rumpf: dict[str, object] = {"text": a.text, "tempo": a.tempo, "ausschreiben": True}
        if (wahl := stimmwahl(a.stimme)) is not None:
            rumpf["stimme"] = wahl
        if a.sprache:
            rumpf["sprache"] = a.sprache
        return rumpf

    async def strom(self, a: SprechAnfrage) -> AsyncIterator[bytes]:
        """Öffnet den Strom der Vertonung; Fehler vor dem ersten Satz als `MarkdownCraftFehler`, danach als Zeile `fehler`."""
        self._vorab()
        client = self.client()
        anfrage = client.build_request(
            "POST", "/sprechen/strom", json=self._rumpf(a), timeout=httpx.Timeout(self._zeitgrenze_s, connect=self._pruefzeit.connect)
        )
        try:
            antwort = await client.send(anfrage, stream=True)
        except httpx.HTTPError as f:
            raise MarkdownCraftFehler("unbekannt", f"Die Vertonung ist gerade nicht erreichbar ({ursache(f)}). {FOLGE}", status=503) from f
        if antwort.status_code != 200:
            await antwort.aread()
            await antwort.aclose()
            raise self._ablehnung(antwort, "Strom")

        async def zeilen() -> AsyncIterator[bytes]:
            try:
                async for zeile in antwort.aiter_lines():
                    if not zeile.strip():
                        continue
                    if '"fehler"' in zeile:
                        # Die Meldung der Vertonung geht ins Protokoll, das Gerät bekommt einen eigenen Satz.
                        try:
                            daten = json.loads(zeile)
                        except ValueError:
                            daten = {}
                        if isinstance(daten, dict) and daten.get("art") == "fehler":
                            log.warning("Vorlesen: Vertonung meldet im Strom: %s", daten.get("meldung"))
                            yield ABBRUCH
                            continue
                    yield zeile.encode() + b"\n"
            except httpx.HTTPError as f:
                log.warning("Vorlesen: Strom der Vertonung brach ab: %s", ursache(f))
                yield ABBRUCH
            finally:
                await antwort.aclose()

        return zeilen()

    async def probe(self, a: ProbeAnfrage) -> bytes:
        self._vorab()
        try:
            antwort = await self.client().post(
                "/sprechen", json=self._rumpf(a), timeout=httpx.Timeout(self._zeitgrenze_s, connect=self._pruefzeit.connect)
            )
        except httpx.HTTPError as f:
            raise MarkdownCraftFehler("unbekannt", f"Die Vertonung ist gerade nicht erreichbar ({ursache(f)}). {FOLGE}", status=503) from f
        if antwort.status_code != 200:
            raise self._ablehnung(antwort, "Probe")
        return antwort.content

    def wege(self) -> APIRouter:
        r = APIRouter(tags=["anbindungen"])
        anbindung = self

        @r.get("/stimmen", response_model=list[Stimme])
        async def stimmen() -> list[Stimme]:
            """Stimmen der Vertonung: Katalog und, wenn MarkdownCraft sie nutzen darf, private Stimmen."""
            return await anbindung.stimmen()

        @r.post("/strom", response_class=StreamingResponse)
        async def strom(a: SprechAnfrage) -> StreamingResponse:
            """Ein Stück Text Satz für Satz gesprochen, als NDJSON wie die Vertonung es liefert."""
            return StreamingResponse(await anbindung.strom(a), media_type="application/x-ndjson")

        @r.post("/probe", response_class=Response)
        async def probe(a: ProbeAnfrage) -> Response:
            """Ein kurzer Satz als WAV, zum Anhören einer Stimme."""
            return Response(await anbindung.probe(a), media_type="audio/wav")

        return r
