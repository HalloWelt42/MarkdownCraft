"""Anbindung Texterkennung (Stufe E): den Text einer gescannten Seite lesen.

Weg: Das Gerät schickt das Bild einer Seite an `POST /api/v1/anbindungen/texterkennung/erkennen` (Rumpf: die
Bilddatei, Sprachen als Abfrage `sprachen=de-DE,en-US`). Der Dienst reicht es mit dem Schlüssel der App MarkdownCraft an
die KiZentrale (`POST <kizentrale>/v1/dienste/bild-erkennen/erkennen`, Fähigkeit `bild_erkennen`; Schnittstelle im
Appkern, `appkern/bilderkennung`) und gibt die gelesenen Zeilen geprüft zurück: Text, Rahmen in Anteilen der Seite
(Ursprung oben links), Sicherheit und die nächstbesten Lesarten. Absätze und fragliche Wörter bildet das Gerät daraus
(`src/scan/text.ts`), hier wird nichts umgeschrieben.

Erreichbar heißt: `GET <kizentrale>/v1/dienste` antwortet mit dem Schlüssel; bereit heißt zusätzlich, dass der Dienst
bild-erkennen dort steht und MarkdownCraft ihn aufrufen darf. Dass er gerade aus ist, stört nicht: Die KiZentrale startet
ihn beim ersten Auftrag.

Grenzen und Fehler: Der Rumpf wird nur bis `hoechstens` Bytes gelesen (413 darüber); was kein Bild ist, wird
abgewiesen, bevor es die KiZentrale erreicht. Meldungen der KiZentrale gehen nur ins Protokoll; das Gerät bekommt
eigene Sätze je Grund.
"""

from __future__ import annotations

import asyncio
import json
import logging
from urllib.parse import quote

import httpx
from fastapi import APIRouter, Query, Request
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from ..einstellungen import sprachen_aus
from ..fehler import MarkdownCraftFehler
from ..rumpf import koerper_lesen
from ..vorschau.bildtyp import bildtyp_von
from .basis import Anbindung, AnbindungInfo
from .kizentrale import grund, ursache

log = logging.getLogger(__name__)

#: Kennung des Dienstes in der KiZentrale
DIENST = "bild-erkennen"
#: Titel des Auftrags in der KiZentrale (Kopf X-KiZentrale-Titel, prozentkodiert)
TITEL = "MarkdownCraft: Text einer Seite lesen"
#: Bildarten, die Apple Vision liest und die eine Scanmappe ablegt
BILDARTEN = ("image/jpeg", "image/png", "image/webp")
ZU_GROSS = "Das Bild der Seite ist größer als {mb} MB. Verkleiner die Seite mit Qualität und Größe, dann lies sie noch einmal."
KEIN_BILD = "Das ist kein Bild, das sich lesen lässt (JPEG, PNG oder WebP). Die Seite bleibt, wie sie ist."

#: Eigene Sätze je Grund (`error.code`) der KiZentrale und des Dienstes; ihre Meldungen gehen nie zum Gerät.
GRUENDE = {
    "unbekannter_schluessel": "Die KiZentrale kennt den Schlüssel von MarkdownCraft nicht. Prüf MARKDOWNCRAFT_KIZENTRALE_SCHLUESSEL.",
    "faehigkeit_nicht_erlaubt": "MarkdownCraft darf den Dienst bild-erkennen nicht aufrufen (Fähigkeit bild_erkennen in der KiZentrale).",
    "dienst_gesperrt": "Der Dienst bild-erkennen ist in der KiZentrale gesperrt.",
    "gesperrt": "Die KiZentrale nimmt gerade keine Aufträge an.",
    "rechner_schlaeft": "Der Rechner für die Texterkennung schläft.",
    "speicher": "Auf dem Rechner für die Texterkennung ist gerade kein Speicher frei.",
    "dienst_nicht_erreichbar": "Die Texterkennung ist gerade nicht erreichbar.",
    "kein_dienst": "Die KiZentrale kennt den Dienst bild-erkennen nicht.",
    "bild_fehler": "Die Texterkennung kann dieses Bild nicht lesen.",
    "auftrag": "Die Texterkennung nimmt diesen Auftrag nicht an.",
}
FOLGE = "Die Seite bleibt, wie sie ist."


class _Offen(BaseModel):
    """Antworten des Dienstes: neue Felder stören nicht; NaN und Unendlich gibt es in JSON nicht."""

    model_config = ConfigDict(extra="ignore", allow_inf_nan=False)


class Rahmen(_Offen):
    """In Anteilen der Seite, Ursprung oben links."""

    x: float = Field(ge=0, le=1)
    y: float = Field(ge=0, le=1)
    b: float = Field(ge=0, le=1)
    h: float = Field(ge=0, le=1)


class Zeile(_Offen):
    text: str
    rahmen: Rahmen
    sicherheit: float = Field(ge=0, le=1)
    #: die nächstbesten Lesarten derselben Zeile; wo sie abweichen, war die Erkennung unsicher
    alternativen: list[str] = Field(default_factory=list, max_length=8)


class _Erkannt(_Offen):
    """Antwort des Dienstes bild-erkennen (nur, was MarkdownCraft braucht)."""

    breite: int = Field(ge=0)
    hoehe: int = Field(ge=0)
    texte: list[Zeile] = Field(default_factory=list)
    ms: float = Field(ge=0)


class Gelesen(BaseModel):
    """Antwort an das Gerät: die Zeilen einer Seite in Lesereihenfolge des Dienstes."""

    breite: int
    hoehe: int
    zeilen: list[Zeile]
    ms: float


def _sprachen(roh: str) -> list[str]:
    sprachen = sprachen_aus(roh)
    if sprachen is None:
        raise MarkdownCraftFehler("unbekannt", "Die Sprachen der Texterkennung passen nicht (etwa de-DE,en-US).", status=422)
    return sprachen


class Texterkennung(Anbindung):
    kennung = "texterkennung"
    name = "Text in Bildern erkennen"

    def __init__(
        self,
        adresse: str,
        schluessel: str,
        *,
        zeitgrenze_s: float,
        pruefen_s: float,
        hoechstens: int,
        sprachen: str,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        super().__init__()
        self._adresse = adresse.strip().rstrip("/")
        self._schluessel = schluessel
        self._zeitgrenze_s = zeitgrenze_s
        self._pruefzeit = httpx.Timeout(pruefen_s)
        self._hoechstens = hoechstens
        self.sprachen = sprachen_aus(sprachen) or ["de-DE", "en-US"]
        self._transport = transport
        self._client: httpx.AsyncClient | None = None

    # ---- Zustand ----

    @property
    def adresse(self) -> str:
        return self._adresse

    @property
    def eingerichtet(self) -> bool:
        return bool(self._adresse and self._schluessel)

    def _nicht_eingerichtet(self) -> str:
        if not self._adresse:
            return "Nicht eingerichtet. Setz im Sync-Dienst MARKDOWNCRAFT_KIZENTRALE_ADRESSE, dann liest MarkdownCraft den Text gescannter Seiten."
        return "Der Schlüssel der App MarkdownCraft in der KiZentrale fehlt (MARKDOWNCRAFT_KIZENTRALE_SCHLUESSEL). Ohne ihn wird kein Text gelesen."

    def client(self) -> httpx.AsyncClient:
        if self._client is None:
            self._client = httpx.AsyncClient(
                base_url=f"{self._adresse}/v1",
                headers={"Authorization": f"Bearer {self._schluessel}", "X-KiZentrale-Titel": quote(TITEL)},
                timeout=self._pruefzeit,
                transport=self._transport,
            )
        return self._client

    async def schliessen(self) -> None:
        if self._client is not None:
            await self._client.aclose()
            self._client = None

    async def _pruefen(self) -> AnbindungInfo:
        try:
            antwort = await self.client().get("/dienste")
        except httpx.HTTPError as f:
            return self._stand(False, False, f"Die KiZentrale antwortet nicht ({ursache(f)}). Bis sie wieder da ist, wird kein Text gelesen.")
        if antwort.status_code in (401, 403):
            code = self._protokollieren("KiZentrale (Prüfung)", antwort)
            return self._stand(True, False, GRUENDE.get(code, GRUENDE["unbekannter_schluessel"]))
        if antwort.status_code != 200:
            code = self._protokollieren("KiZentrale (Prüfung)", antwort)
            satz = GRUENDE.get(code, f"Die KiZentrale meldet einen Fehler (Status {antwort.status_code}).")
            return self._stand(False, False, f"{satz} Bis dahin wird kein Text gelesen.")
        try:
            dienste = antwort.json().get("data", [])
            eintrag = next((d for d in dienste if isinstance(d, dict) and d.get("kennung") == DIENST), None)
        except (ValueError, AttributeError):
            return self._stand(False, False, "Unter dieser Adresse antwortet keine KiZentrale. Prüf MARKDOWNCRAFT_KIZENTRALE_ADRESSE.")
        if eintrag is None:
            return self._stand(True, False, "Die KiZentrale kennt den Dienst bild-erkennen nicht. Bis dahin wird kein Text gelesen.")
        if eintrag.get("aufruf_erlaubt") is False:
            return self._stand(True, False, "MarkdownCraft darf den Dienst bild-erkennen nicht aufrufen. Gib der Anwendung MarkdownCraft in der KiZentrale die Fähigkeit bild_erkennen.")
        zustand = str(eintrag.get("zustand") or "").strip()
        rechner = ", ".join(str(r) for r in eintrag.get("rechner") or [])
        angabe = ", ".join(t for t in (f"Dienst {zustand}" if zustand else "", rechner) if t)
        return self._stand(True, True, "Bereit. Gescannte Seiten werden über die KiZentrale gelesen" + (f" ({angabe})." if angabe else "."))

    @staticmethod
    def _protokollieren(was: str, antwort: httpx.Response) -> str:
        code, meldung = grund(antwort)
        log.warning("Texterkennung: %s antwortet %s (%s): %s", was, antwort.status_code, code or "ohne Grund", meldung)
        return code

    # ---- Lesen ----

    async def lesen(self, bild: bytes, sprachen: list[str] | None = None) -> Gelesen:
        if not self.eingerichtet:
            raise MarkdownCraftFehler("nicht_gefunden", self._nicht_eingerichtet(), status=404)
        art = bildtyp_von(bild)
        if art not in BILDARTEN:
            raise MarkdownCraftFehler("unbekannt", KEIN_BILD, status=422)
        auftrag = {"sprachen": sprachen or self.sprachen, "texte": True, "gesichter": False, "codes": False, "genau": True}
        try:
            # Die Frist gilt für den ganzen Auftrag; httpx misst je Schritt (Verbinden, Senden, jedes Lesen).
            async with asyncio.timeout(self._zeitgrenze_s):
                antwort = await self.client().post(
                    f"/dienste/{DIENST}/erkennen",
                    data={"auftrag": json.dumps(auftrag)},
                    files=[("bild", ("seite", bild, art))],
                    timeout=httpx.Timeout(self._zeitgrenze_s, connect=self._pruefzeit.connect),
                )
        except (httpx.TimeoutException, TimeoutError) as f:
            raise MarkdownCraftFehler(
                "unbekannt", f"Die Texterkennung hat nach {self._zeitgrenze_s:g} s nicht geantwortet. {FOLGE}", status=503
            ) from f
        except httpx.HTTPError as f:
            self._merken(self._stand(False, False, f"Die KiZentrale antwortet nicht ({ursache(f)})."))
            raise MarkdownCraftFehler("unbekannt", f"Die KiZentrale ist gerade nicht erreichbar ({ursache(f)}). {FOLGE}", status=503) from f
        if antwort.status_code != 200:
            raise self._ablehnung(antwort)
        try:
            erkannt = _Erkannt.model_validate(antwort.json())
        except (ValueError, ValidationError) as f:
            log.warning("Texterkennung: Antwort des Dienstes nicht lesbar: %s", f)
            raise MarkdownCraftFehler("unbekannt", f"Die Antwort der Texterkennung lässt sich nicht lesen. {FOLGE}", status=502) from f
        return Gelesen(breite=erkannt.breite, hoehe=erkannt.hoehe, zeilen=erkannt.texte, ms=erkannt.ms)

    def _ablehnung(self, antwort: httpx.Response) -> MarkdownCraftFehler:
        status = antwort.status_code
        code = self._protokollieren("KiZentrale (Lesen)", antwort)
        if status in (401, 403):
            satz = GRUENDE.get(code, "Die KiZentrale lehnt MarkdownCraft ab.")
            self._merken(self._stand(True, False, satz))
            return MarkdownCraftFehler("keine_berechtigung", f"{satz} {FOLGE}", status=403)
        if status in (400, 413, 422):
            return MarkdownCraftFehler("unbekannt", f"{GRUENDE.get(code, GRUENDE['auftrag'])} {FOLGE}", status=422)
        return MarkdownCraftFehler("unbekannt", f"{GRUENDE.get(code, 'Die Texterkennung kann gerade nicht lesen.')} {FOLGE}", status=503)

    def wege(self) -> APIRouter:
        r = APIRouter(tags=["anbindungen"])
        anbindung = self

        @r.post(
            "/erkennen",
            response_model=Gelesen,
            openapi_extra={"requestBody": {"required": True, "content": {a: {"schema": {"type": "string", "format": "binary"}} for a in BILDARTEN}}},
        )
        async def erkennen(request: Request, sprachen: str = Query("", max_length=80)) -> Gelesen:
            """Text einer Seite lesen; der Rumpf ist das Bild (JPEG, PNG oder WebP), gelesen nur bis zur Grenze
            `MARKDOWNCRAFT_TEXTERKENNUNG_HOECHSTENS_MB`. Antwort: Zeilen mit Rahmen, Sicherheit und Lesarten."""
            bild = await koerper_lesen(request, anbindung._hoechstens, ZU_GROSS)
            return await anbindung.lesen(bild, _sprachen(sprachen) if sprachen else None)

        return r
