"""Anbindung Übersetzen: Texte über die KiZentrale übersetzen.

Weg: Das Gerät zerlegt, was übersetzt werden soll, in Stücke. Code, Formeln, Links und Seitenverweise darin ersetzt es durch
Platzhalter (`⟦1⟧`, `⟦2⟧`, ...), die Stücke schickt es an `POST /api/v1/anbindungen/uebersetzen/uebersetzen`. Der Dienst
fragt die KiZentrale (`POST <kizentrale>/v1/chat/completions`) mit dem gewählten Modell und dem Ersatz als Ausweichmodell
(`alternativen`) und prüft die Antwort: gleich viele Stücke, in jedem dieselben Platzhalter. Ein Stück, das die Prüfung
nicht besteht, fragt er einzeln noch einmal. Besteht es auch dann nicht, bleibt es unübersetzt und die Antwort nennt es
(`unveraendert`); das Gerät zeigt es so an.

Modelle: `GET /api/v1/anbindungen/uebersetzen/modelle` nennt die Modelle der KiZentrale mit der Fähigkeit `uebersetzen`
(Steckbriefe, PROTOKOLL 4.8), nur aus dem Heimnetz und eigenen fernen Rechnern: Texte gehen nie an externe Anbieter.

Bereit heißt: Die KiZentrale antwortet mit dem Schlüssel von MarkdownCraft und mindestens ein solches Modell darf MarkdownCraft
aufrufen. Ob es gerade geladen ist, stört nicht: Die KiZentrale lädt es beim ersten Auftrag.

Meldungen der KiZentrale gehen nur ins Protokoll; das Gerät bekommt eigene Sätze je Grund.
"""

from __future__ import annotations

import asyncio
import json
import logging
import re
import time
from collections import Counter
from typing import Literal, cast
from urllib.parse import quote

import httpx
from fastapi import APIRouter
from pydantic import BaseModel, Field, model_validator

from ..fehler import MarkdownCraftFehler
from .basis import Anbindung, AnbindungInfo
from .kizentrale import grund, ursache

log = logging.getLogger(__name__)

#: Titel der Aufträge in der KiZentrale (Kopf X-KiZentrale-Titel, prozentkodiert)
TITEL = "MarkdownCraft: Text übersetzen"
#: Fähigkeit der Modelle, die übersetzen können (Steckbrief)
FAEHIGKEIT = "uebersetzen"
#: Zonen, in die Texte gehen dürfen: das Heimnetz und eigene ferne Rechner, nie externe Anbieter
ZONEN = ("heim", "fern")

#: Sprachen, die MarkdownCraft anbietet, mit dem Namen für die Anweisung an das Modell. Dieselbe Liste kennt die App
#: (src/sprache/sprachen.ts); tests/test_uebersetzen.py prüft, dass beide gleich sind.
SPRACHEN: dict[str, str] = {
    "de": "Deutsch",
    "en": "Englisch",
    "fr": "Französisch",
    "es": "Spanisch",
    "it": "Italienisch",
    "pt": "Portugiesisch",
    "nl": "Niederländisch",
    "pl": "Polnisch",
    "cs": "Tschechisch",
    "da": "Dänisch",
    "sv": "Schwedisch",
    "tr": "Türkisch",
    "uk": "Ukrainisch",
    "ru": "Russisch",
    "el": "Griechisch",
    "ja": "Japanisch",
    "zh": "Chinesisch",
}
Sprache = Literal["de", "en", "fr", "es", "it", "pt", "nl", "pl", "cs", "da", "sv", "tr", "uk", "ru", "el", "ja", "zh"]

#: Grenzen je Auftrag; das Gerät schickt eine Seite in mehreren Aufträgen
STUECKE_HOECHSTENS = 80
STUECK_HOECHSTENS = 6000
ZEICHEN_HOECHSTENS = 12000

PLATZHALTER = re.compile(r"⟦\d{1,4}⟧")
DENKEN = re.compile(r"<think>.*?</think>", re.S)

ANWEISUNG = (
    "Du übersetzt Texte aus einem Notizbuch {von} ins {nach}. Du bekommst ein JSON-Objekt mit der Liste \"stuecke\". "
    "Übersetze jedes Stück für sich und antworte nur mit einem JSON-Objekt {{\"stuecke\": [...], \"sprache\": \"..\"}}, \"stuecke\" mit gleich vielen "
    "Einträgen in derselben Reihenfolge. Regeln: Platzhalter wie ⟦1⟧ stehen für Dinge, die nicht übersetzt werden. "
    "Übernimm jeden Platzhalter genau so und setze ihn an die passende Stelle des Satzes. Auszeichnungen wie **, *, ~~ "
    "und == bleiben um dieselben Wörter. Eigennamen, Zahlen, Einheiten und Abkürzungen bleiben, wie sie sind. Ist ein "
    "Stück schon {nach_dativ}, gib es unverändert zurück. Im Feld \"sprache\" steht das Kürzel nach ISO 639-1 der Sprache, "
    "aus der du übersetzt hast (etwa \"de\"). Keine Erklärungen, keine Anmerkungen."
)

#: Eigene Sätze je Grund (`error.code`) der KiZentrale; ihre Meldungen selbst gehen nie zum Gerät.
GRUENDE = {
    "unbekannter_schluessel": "Die KiZentrale kennt den Schlüssel von MarkdownCraft nicht. Prüf MARKDOWNCRAFT_KIZENTRALE_SCHLUESSEL.",
    "faehigkeit_nicht_erlaubt": "MarkdownCraft darf dieses Modell nicht aufrufen. Gib der Anwendung MarkdownCraft in der KiZentrale die Fähigkeiten text und uebersetzen.",
    "modell_unbekannt": "Die KiZentrale kennt das gewählte Modell nicht mehr. Wähl in den Einstellungen unter Sprache und Stimme einen anderen Übersetzer.",
    "modell_fehlt": "Es ist kein Übersetzer gewählt. Wähl einen in den Einstellungen unter Sprache und Stimme.",
    "dienst_gesperrt": "Das Modell ist in der KiZentrale gesperrt.",
    "gesperrt": "Die KiZentrale nimmt gerade keine Aufträge an.",
    "rechner_schlaeft": "Der Rechner des Übersetzers schläft.",
    "speicher": "Auf dem Rechner des Übersetzers ist gerade kein Speicher frei.",
    "dienst_nicht_erreichbar": "Der Übersetzer ist gerade nicht erreichbar.",
    "extern_nicht_erlaubt": "Das Modell läuft außerhalb des Heimnetzes. Dorthin schickt MarkdownCraft keine Texte.",
}
FOLGE = "Der Text bleibt, wie er ist."


class Uebersetzer(BaseModel):
    """Ein Modell zum Übersetzen, wie die Einstellungen es zur Wahl stellen."""

    id: str
    """Kennung in der KiZentrale; geht als `model` in den Auftrag."""
    name: str
    geladen: bool
    """Gerade geladen; sonst lädt die KiZentrale es beim ersten Auftrag."""
    erlaubt: bool
    """MarkdownCraft darf es aufrufen."""
    eignung: list[str] = Field(default_factory=list)
    """Wofür es besonders taugt (Steckbrief): schnell, gruendlich, lange_texte, denken."""
    kontext: int | None = None


class UebersetzenAnfrage(BaseModel):
    stuecke: list[str] = Field(min_length=1, max_length=STUECKE_HOECHSTENS)
    nach: Sprache
    von: Sprache | None = None
    """Ausgangssprache; ohne Angabe erkennt das Modell sie selbst."""
    modell: str = Field(min_length=1, max_length=200)
    ersatz: str | None = Field(None, max_length=200)

    @model_validator(mode="after")
    def _grenzen(self) -> UebersetzenAnfrage:
        if any(len(s) > STUECK_HOECHSTENS for s in self.stuecke) or sum(len(s) for s in self.stuecke) > ZEICHEN_HOECHSTENS:
            raise ValueError("zu lang")
        return self


class Uebersetzt(BaseModel):
    stuecke: list[str]
    """In derselben Reihenfolge wie die Anfrage; unveränderte Stücke stehen wie geschickt da."""
    unveraendert: list[int]
    """Stücke, deren Übersetzung die Platzhalter nicht behielt und die darum unübersetzt bleiben."""
    modell: str
    """Das Modell, das übersetzt hat (der Ersatz, wenn die KiZentrale ausgewichen ist)."""
    von: Sprache | None = None
    """Die Ausgangssprache, wie das Modell sie erkannt hat (oder wie angegeben)."""
    ms: float


def platzhalter(text: str) -> Counter[str]:
    return Counter(PLATZHALTER.findall(text))


def antwort_lesen(inhalt: str) -> tuple[list[str] | None, str | None]:
    """Stücke und Ausgangssprache aus der Antwort des Modells: Gedanken weg, das äußerste JSON-Objekt mit `stuecke`."""
    rein = DENKEN.sub("", inhalt or "").strip()
    anfang, ende = rein.find("{"), rein.rfind("}")
    if anfang < 0 or ende <= anfang:
        return None, None
    try:
        daten = json.loads(rein[anfang : ende + 1])
    except ValueError:
        return None, None
    if not isinstance(daten, dict):
        return None, None
    liste = daten.get("stuecke")
    sprache = str(daten.get("sprache") or "").strip().lower()[:2]
    if not isinstance(liste, list) or not all(isinstance(s, str) for s in liste):
        return None, sprache if sprache in SPRACHEN else None
    return liste, sprache if sprache in SPRACHEN else None


class Uebersetzen(Anbindung):
    kennung = "uebersetzen"
    name = "Übersetzen"

    def __init__(
        self,
        adresse: str,
        schluessel: str,
        *,
        zeitgrenze_s: float,
        pruefen_s: float,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        super().__init__()
        self._adresse = adresse.strip().rstrip("/")
        self._schluessel = schluessel
        self._zeitgrenze_s = zeitgrenze_s
        self._pruefzeit = httpx.Timeout(pruefen_s)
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
            return "Nicht eingerichtet. Setz im Sync-Dienst MARKDOWNCRAFT_KIZENTRALE_ADRESSE, dann übersetzt MarkdownCraft über die KiZentrale."
        return "Der Schlüssel der App MarkdownCraft in der KiZentrale fehlt (MARKDOWNCRAFT_KIZENTRALE_SCHLUESSEL). Ohne ihn wird nichts übersetzt."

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

    async def modelle(self) -> list[Uebersetzer]:
        """Modelle mit der Fähigkeit `uebersetzen` im Heimnetz; wirft `MarkdownCraftFehler`, wenn die KiZentrale nicht antwortet."""
        if not self.eingerichtet:
            raise MarkdownCraftFehler("nicht_gefunden", self._nicht_eingerichtet(), status=404)
        try:
            antwort = await self.client().get("/steckbriefe", params={"faehigkeit": FAEHIGKEIT})
        except httpx.HTTPError as f:
            raise MarkdownCraftFehler("unbekannt", f"Die KiZentrale antwortet nicht ({ursache(f)}).", status=503) from f
        if antwort.status_code != 200:
            raise self._ablehnung(antwort, "Steckbriefe")
        try:
            eintraege = antwort.json().get("data", [])
        except (ValueError, AttributeError) as f:
            raise MarkdownCraftFehler("unbekannt", "Unter dieser Adresse antwortet keine KiZentrale.", status=502) from f
        return [m for e in eintraege if isinstance(e, dict) and (m := _uebersetzer(e)) is not None]

    async def _pruefen(self) -> AnbindungInfo:
        try:
            liste = await self.modelle()
        except MarkdownCraftFehler as f:
            return self._stand(f.status in (401, 403, 422), False, f.meldung)
        erlaubt = [m for m in liste if m.erlaubt]
        if not liste:
            return self._stand(True, False, "Die KiZentrale kennt kein Modell, das übersetzen kann. Bis dahin wird nichts übersetzt.")
        if not erlaubt:
            return self._stand(
                True, False, "MarkdownCraft darf keinen Übersetzer aufrufen. Gib der Anwendung MarkdownCraft in der KiZentrale die Fähigkeiten text und uebersetzen."
            )
        return self._stand(True, True, f"Bereit. {len(erlaubt)} {'Modell übersetzt' if len(erlaubt) == 1 else 'Modelle übersetzen'} über die KiZentrale.")

    def _ablehnung(self, antwort: httpx.Response, was: str) -> MarkdownCraftFehler:
        status = antwort.status_code
        code, meldung = grund(antwort)
        log.warning("Übersetzen: KiZentrale (%s) antwortet %s (%s): %s", was, status, code or "ohne Grund", meldung)
        if status in (401, 403):
            satz = GRUENDE.get(code, GRUENDE["unbekannter_schluessel"])
            self._merken(self._stand(True, False, satz))
            return MarkdownCraftFehler("keine_berechtigung", f"{satz} {FOLGE}", status=403)
        if status in (400, 404, 409, 422):
            return MarkdownCraftFehler("unbekannt", f"{GRUENDE.get(code, 'Die KiZentrale nimmt diesen Auftrag nicht an.')} {FOLGE}", status=422)
        return MarkdownCraftFehler("unbekannt", f"{GRUENDE.get(code, 'Der Übersetzer kann gerade nicht.')} {FOLGE}", status=503)

    # ---- Übersetzen ----

    async def uebersetzen(self, a: UebersetzenAnfrage) -> Uebersetzt:
        if not self.eingerichtet:
            raise MarkdownCraftFehler("nicht_gefunden", self._nicht_eingerichtet(), status=404)
        beginn = time.monotonic()
        try:
            async with asyncio.timeout(self._zeitgrenze_s):
                ergebnis, modell, von = await self._fragen(a, a.stuecke)
                stuecke = list(a.stuecke)
                unveraendert: list[int] = []
                for i, quelle in enumerate(a.stuecke):
                    neu = ergebnis[i] if ergebnis is not None and i < len(ergebnis) else None
                    if neu is not None and platzhalter(neu) == platzhalter(quelle) and neu.strip():
                        stuecke[i] = neu
                        continue
                    # Einzeln noch einmal: im Namensverzeichnis verrutschen Stücke leichter als allein
                    einzeln, modell_einzeln, von_einzeln = await self._fragen(a, [quelle])
                    von = von or von_einzeln
                    if einzeln and len(einzeln) == 1 and platzhalter(einzeln[0]) == platzhalter(quelle) and einzeln[0].strip():
                        stuecke[i] = einzeln[0]
                        modell = modell_einzeln or modell
                    else:
                        unveraendert.append(i)
        except (httpx.TimeoutException, TimeoutError) as f:
            raise MarkdownCraftFehler("unbekannt", f"Der Übersetzer hat nach {self._zeitgrenze_s:g} s nicht geantwortet. {FOLGE}", status=503) from f
        return Uebersetzt(
            stuecke=stuecke, unveraendert=unveraendert, modell=modell or a.modell, von=a.von or von, ms=round((time.monotonic() - beginn) * 1000, 1)
        )

    async def _fragen(self, a: UebersetzenAnfrage, stuecke: list[str]) -> tuple[list[str] | None, str, Sprache | None]:
        """Ein Auftrag an die KiZentrale; Stücke der Antwort (None, wenn unlesbar), antwortendes Modell, Ausgangssprache."""
        nach = SPRACHEN[a.nach]
        von = f"aus dem {SPRACHEN[a.von]}en" if a.von else "aus der Sprache, in der sie geschrieben sind,"
        rumpf: dict[str, object] = {
            "model": a.modell,
            "messages": [
                # "ins Englische", "aus dem Englischen", "schon auf Englisch"
                {"role": "system", "content": ANWEISUNG.format(von=von, nach=nach + "e", nach_dativ=f"auf {nach}")},
                {"role": "user", "content": json.dumps({"stuecke": stuecke}, ensure_ascii=False)},
            ],
            "temperature": 0.2,
            "stream": False,
            "response_format": {
                "type": "json_schema",
                "json_schema": {
                    "name": "uebersetzung",
                    "strict": True,
                    "schema": {
                        "type": "object",
                        "properties": {"stuecke": {"type": "array", "items": {"type": "string"}}, "sprache": {"type": "string"}},
                        "required": ["stuecke", "sprache"],
                        "additionalProperties": False,
                    },
                },
            },
        }
        if a.ersatz and a.ersatz != a.modell:
            rumpf["alternativen"] = [a.ersatz]
        try:
            antwort = await self.client().post(
                "/chat/completions", json=rumpf, timeout=httpx.Timeout(self._zeitgrenze_s, connect=self._pruefzeit.connect)
            )
        except httpx.TimeoutException:
            raise
        except httpx.HTTPError as f:
            self._merken(self._stand(False, False, f"Die KiZentrale antwortet nicht ({ursache(f)})."))
            raise MarkdownCraftFehler("unbekannt", f"Die KiZentrale ist gerade nicht erreichbar ({ursache(f)}). {FOLGE}", status=503) from f
        if antwort.status_code != 200:
            raise self._ablehnung(antwort, "Übersetzen")
        try:
            daten = antwort.json()
            inhalt = daten["choices"][0]["message"]["content"]
            modell = str(daten.get("model") or "")
        except (ValueError, KeyError, IndexError, TypeError):
            log.warning("Übersetzen: Antwort der KiZentrale nicht lesbar")
            return None, "", None
        liste, von = antwort_lesen(inhalt if isinstance(inhalt, str) else "")
        if liste is not None and len(liste) != len(stuecke):
            log.warning("Übersetzen: %s statt %s Stücke zurück", len(liste), len(stuecke))
            return None, modell, cast(Sprache | None, von)
        return liste, modell, cast(Sprache | None, von)

    def wege(self) -> APIRouter:
        r = APIRouter(tags=["anbindungen"])
        anbindung = self

        @r.get("/modelle", response_model=list[Uebersetzer])
        async def modelle() -> list[Uebersetzer]:
            """Modelle der KiZentrale, die übersetzen können (nur Heimnetz und eigene ferne Rechner)."""
            return await anbindung.modelle()

        @r.post("/uebersetzen", response_model=Uebersetzt)
        async def uebersetzen(a: UebersetzenAnfrage) -> Uebersetzt:
            """Stücke übersetzen; Platzhalter wie ⟦1⟧ bleiben stehen, Stücke, bei denen das nicht gelingt, bleiben unübersetzt."""
            return await anbindung.uebersetzen(a)

        return r


def _uebersetzer(e: dict[str, object]) -> Uebersetzer | None:
    steckbrief = e.get("steckbrief")
    sb = steckbrief if isinstance(steckbrief, dict) else {}
    faehigkeiten = sb.get("faehigkeiten") or []
    if FAEHIGKEIT not in faehigkeiten or sb.get("zone", "heim") not in ZONEN:
        return None
    kennung = str(e.get("id") or "").strip()
    if not kennung:
        return None
    kontext = sb.get("kontext")
    return Uebersetzer(
        id=kennung,
        name=str(e.get("name") or kennung),
        geladen=e.get("geladen") is True,
        erlaubt=e.get("aufruf_erlaubt") is True,
        eignung=[str(w) for w in sb.get("eignung") or [] if isinstance(w, str)],
        kontext=kontext if isinstance(kontext, int) else None,
    )
