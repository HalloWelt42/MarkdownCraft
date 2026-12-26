"""Anbindung Bildnamen: Namen für ein gemaltes Bild vorschlagen.

Weg: Das Gerät schickt das Bild verkleinert an `POST /api/v1/anbindungen/bildnamen/vorschlagen?sprache=de` (Rumpf: die
Bilddatei). Der Dienst lässt es von einem Modell der KiZentrale mit der Fähigkeit `bild_beschreiben` ansehen
(`POST <kizentrale>/v1/chat/completions`) und gibt bis zu `HOECHSTENS` Namen zurück, die als Dateiname taugen. Benannt
wird hier nichts, das tut der Mensch am Gerät.

Modelle: Es gilt die Reihenfolge der Einstellung `MARKDOWNCRAFT_BILDNAMEN_MODELLE`; das nächste verfügbare ist der Ersatz,
wenn das erste gerade nicht kann. Gibt es keins davon, rechnet das kleinste andere. Nur Heimnetz und eigene ferne
Rechner: Bilder gehen nie an externe Anbieter.
"""

from __future__ import annotations

import asyncio
import base64
import json
import logging
import re
from typing import Literal
from urllib.parse import quote

import httpx
from fastapi import APIRouter, Query, Request
from pydantic import BaseModel

from ..fehler import MarkdownCraftFehler
from ..rumpf import koerper_lesen
from ..vorschau.bildtyp import bildtyp_von
from .basis import Anbindung, AnbindungInfo
from .kizentrale import grund, ursache

log = logging.getLogger(__name__)

TITEL = "MarkdownCraft: Bildnamen vorschlagen"
FAEHIGKEIT = "bild_beschreiben"
ZONEN = ("heim", "fern")
#: Was Bildmodelle lesen; WebP können nicht alle
BILDARTEN = ("image/jpeg", "image/png")
HOECHSTENS = 5
LAENGE = 60
SPRACHEN = {"de": "Deutsch", "en": "Englisch"}
Sprache = Literal["de", "en"]

ANWEISUNG = (
    "Du gibst Zeichnungen und gemalten Bildern Namen. Nenne {n} verschiedene Namen auf {sprache}, je ein bis vier Wörter, "
    "den treffendsten zuerst: erst sachlich, was zu sehen ist, danach auch stimmungsvollere. Nur, was wirklich zu sehen "
    "ist. Keine Dateiendung, keine Anführungszeichen, keine Nummern."
)
#: In Dateinamen nicht erlaubt, dazu Steuerzeichen
VERBOTEN = re.compile(r'[\\/:*?"<>|\x00-\x1f]+')
DENKEN = re.compile(r"<think>.*?</think>", re.S)

GRUENDE = {
    "unbekannter_schluessel": "Die KiZentrale kennt den Schlüssel von MarkdownCraft nicht. Prüf MARKDOWNCRAFT_KIZENTRALE_SCHLUESSEL.",
    "faehigkeit_nicht_erlaubt": "MarkdownCraft darf kein Bildmodell aufrufen. Gib der Anwendung MarkdownCraft in der KiZentrale die Fähigkeiten text und bild_beschreiben.",
    "gesperrt": "Die KiZentrale nimmt gerade keine Aufträge an.",
    "rechner_schlaeft": "Der Rechner mit dem Bildmodell schläft.",
    "speicher": "Auf dem Rechner mit dem Bildmodell ist gerade kein Speicher frei.",
}

ZU_GROSS = "Das Bild ist zu groß, um Namen dafür vorzuschlagen."


class Bildnamen(BaseModel):
    """Antwort an das Gerät: der treffendste Name zuerst."""

    namen: list[str]
    modell: str


def namen_lesen(inhalt: str) -> list[str]:
    """Taugliche, verschiedene Namen aus der Antwort des Modells; leer, wenn sie unlesbar ist."""
    rein = DENKEN.sub("", inhalt)
    try:
        roh = json.loads(rein[rein.find("{") : rein.rfind("}") + 1])["namen"]
    except (ValueError, KeyError, TypeError):
        return []
    namen: dict[str, str] = {}
    for n in roh if isinstance(roh, list) else []:
        name = " ".join(VERBOTEN.sub(" ", n).split()).strip(" .-") if isinstance(n, str) else ""
        if name and len(name) <= LAENGE:
            namen.setdefault(name.casefold(), name)
    return list(namen.values())[:HOECHSTENS]


class BildnamenAnbindung(Anbindung):
    kennung = "bildnamen"
    name = "Bildnamen vorschlagen"

    def __init__(
        self,
        adresse: str,
        schluessel: str,
        *,
        modelle: str,
        zeitgrenze_s: float,
        pruefen_s: float,
        hoechstens: int,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        super().__init__()
        self._adresse = adresse.strip().rstrip("/")
        self._schluessel = schluessel
        self._wunsch = [m.strip() for m in modelle.split(",") if m.strip()]
        self._zeitgrenze_s = zeitgrenze_s
        self._pruefzeit = httpx.Timeout(pruefen_s)
        self._hoechstens = hoechstens
        self._transport = transport
        self._client: httpx.AsyncClient | None = None

    @property
    def adresse(self) -> str:
        return self._adresse

    @property
    def eingerichtet(self) -> bool:
        return bool(self._adresse and self._schluessel)

    def _nicht_eingerichtet(self) -> str:
        fehlt = "MARKDOWNCRAFT_KIZENTRALE_SCHLUESSEL" if self._adresse else "MARKDOWNCRAFT_KIZENTRALE_ADRESSE"
        return f"Nicht eingerichtet. Setz im Sync-Dienst {fehlt}, dann schlägt MarkdownCraft Namen für gemalte Bilder vor."

    def client(self) -> httpx.AsyncClient:
        if self._client is None:
            self._client = httpx.AsyncClient(
                base_url=f"{self._adresse}/v1",
                headers={"Authorization": f"Bearer {self._schluessel}", "X-KiZentrale-Titel": quote(TITEL), "X-KiZentrale-Art": "einzel"},
                timeout=self._pruefzeit,
                transport=self._transport,
            )
        return self._client

    async def schliessen(self) -> None:
        if self._client is not None:
            await self._client.aclose()
            self._client = None

    async def modelle(self) -> list[str]:
        """Erlaubte Bildmodelle im eigenen Netz: die gewünschten in ihrer Reihenfolge, danach die übrigen, kleine zuerst."""
        if not self.eingerichtet:
            raise MarkdownCraftFehler("nicht_gefunden", self._nicht_eingerichtet(), status=404)
        antwort = await self._senden("GET", "/steckbriefe", params={"faehigkeit": FAEHIGKEIT})
        gefunden: dict[str, float] = {}
        try:
            for e in antwort.json()["data"]:
                s = e.get("steckbrief") or {}
                if e.get("aufruf_erlaubt") is not False and FAEHIGKEIT in s.get("faehigkeiten", []) and s.get("zone") in ZONEN:
                    gefunden[str(e["id"])] = float(e.get("gb") or 999)
        except (ValueError, KeyError, TypeError, AttributeError) as f:
            raise MarkdownCraftFehler("unbekannt", "Unter dieser Adresse antwortet keine KiZentrale.", status=502) from f
        gewollt = [m for m in self._wunsch if m in gefunden]
        return gewollt + sorted((m for m in gefunden if m not in gewollt), key=lambda m: gefunden[m])

    async def _pruefen(self) -> AnbindungInfo:
        try:
            liste = await self.modelle()
        except MarkdownCraftFehler as f:
            return self._stand(f.status in (403, 422), False, f.meldung)
        if not liste:
            return self._stand(True, False, "MarkdownCraft darf kein Modell aufrufen, das Bilder beschreibt (Fähigkeiten text und bild_beschreiben in der KiZentrale).")
        return self._stand(True, True, f"Bereit. Namen für gemalte Bilder schlägt {liste[0]} vor.")

    async def _senden(self, methode: str, weg: str, **mehr: object) -> httpx.Response:
        try:
            antwort = await self.client().request(methode, weg, **mehr)  # type: ignore[arg-type]
        except httpx.TimeoutException as f:
            raise MarkdownCraftFehler("unbekannt", "Das Bildmodell hat nicht rechtzeitig geantwortet.", status=503) from f
        except httpx.HTTPError as f:
            self._merken(self._stand(False, False, f"Die KiZentrale antwortet nicht ({ursache(f)})."))
            raise MarkdownCraftFehler("unbekannt", f"Die KiZentrale ist gerade nicht erreichbar ({ursache(f)}).", status=503) from f
        if antwort.status_code == 200:
            return antwort
        code, meldung = grund(antwort)
        log.warning("Bildnamen: KiZentrale antwortet %s (%s): %s", antwort.status_code, code or "ohne Grund", meldung)
        satz = GRUENDE.get(code, "Das Bildmodell kann gerade nicht.")
        if antwort.status_code in (401, 403):
            raise MarkdownCraftFehler("keine_berechtigung", GRUENDE.get(code, GRUENDE["unbekannter_schluessel"]), status=403)
        raise MarkdownCraftFehler("unbekannt", satz, status=422 if antwort.status_code < 500 and antwort.status_code != 429 else 503)

    async def vorschlagen(self, bild: bytes, sprache: Sprache) -> Bildnamen:
        art = bildtyp_von(bild)
        if art not in BILDARTEN:
            raise MarkdownCraftFehler("unbekannt", "Das ist kein Bild, das sich ansehen lässt (JPEG oder PNG).", status=422)
        modelle = await self.modelle()
        if not modelle:
            raise MarkdownCraftFehler("keine_berechtigung", GRUENDE["faehigkeit_nicht_erlaubt"], status=403)
        adresse = f"data:{art};base64,{base64.b64encode(bild).decode()}"
        schema = {"type": "object", "properties": {"namen": {"type": "array", "items": {"type": "string"}}}, "required": ["namen"], "additionalProperties": False}
        rumpf = {
            "model": modelle[0],
            "alternativen": modelle[1:2],
            "messages": [
                {"role": "system", "content": ANWEISUNG.format(n=HOECHSTENS, sprache=SPRACHEN[sprache])},
                {"role": "user", "content": [{"type": "text", "text": "Welche Namen passen zu diesem Bild?"}, {"type": "image_url", "image_url": {"url": adresse}}]},
            ],
            "temperature": 0.4,
            "stream": False,
            "response_format": {"type": "json_schema", "json_schema": {"name": "namen", "strict": True, "schema": schema}},
        }
        try:
            async with asyncio.timeout(self._zeitgrenze_s):
                antwort = await self._senden("POST", "/chat/completions", json=rumpf, timeout=httpx.Timeout(self._zeitgrenze_s, connect=self._pruefzeit.connect))
        except TimeoutError as f:
            raise MarkdownCraftFehler("unbekannt", f"Das Bildmodell hat nach {self._zeitgrenze_s:g} s nicht geantwortet.", status=503) from f
        try:
            daten = antwort.json()
            nachricht = daten["choices"][0]["message"]
            # Manche Modelle legen die Antwort in das Feld fürs Nachdenken.
            namen = namen_lesen(str(nachricht.get("content") or "")) or namen_lesen(str(nachricht.get("reasoning_content") or ""))
            modell = str(daten.get("model") or modelle[0])
        except (ValueError, KeyError, IndexError, TypeError, AttributeError):
            namen, modell = [], ""
        if not namen:
            raise MarkdownCraftFehler("unbekannt", "Dem Bildmodell ist zu diesem Bild nichts eingefallen.", status=503)
        return Bildnamen(namen=namen, modell=modell)

    def wege(self) -> APIRouter:
        r = APIRouter(tags=["anbindungen"])

        @r.post("/vorschlagen", response_model=Bildnamen)
        async def vorschlagen(anfrage: Request, sprache: Sprache = Query("de")) -> Bildnamen:
            """Bis zu fünf Namen für das Bild im Rumpf."""
            return await self.vorschlagen(await koerper_lesen(anfrage, self._hoechstens, ZU_GROSS), sprache)

        return r
