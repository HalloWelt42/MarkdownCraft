"""Anbindung Handschrift: Striche aus dem Schreibfeld der Textseite in Text umsetzen.

Weg: Das Gerät schickt die Striche an `POST /api/v1/anbindungen/handschrift/erkennen`; der Dienst reicht sie mit dem
Schlüssel der App MarkdownCraft an die KiZentrale (`POST <kizentrale>/v1/dienste/handschrift-erkennen/erkennen`, Fähigkeit
`handschrift_erkennen`) und gibt die Antwort des Dienstes handschrift-erkennen geprüft zurück. Schnittstelle des
Dienstes: Repo Handschrift, docs/SCHNITTSTELLE.md (Datentypen dort in handschrift/modelle.py); die Typen hier bilden
davon nur ab, was MarkdownCraft braucht, und lassen Neues durch.

Erreichbar heißt: `GET <kizentrale>/v1/dienste` antwortet mit dem Schlüssel; bereit heißt zusätzlich, dass der Dienst
handschrift-erkennen dort steht und MarkdownCraft ihn aufrufen darf (`aufruf_erlaubt`). Dass der Dienst gerade aus ist,
stört nicht: Die KiZentrale startet ihn beim ersten Auftrag.

Frist: Die Geräte warten höchstens 60 s auf eine Antwort. Braucht ein Auftrag mit dem Bildmodell länger als
`zeitgrenze_s`, liest der Dienst dieselben Striche noch einmal nur mit der Strich-Erkennung des Systems (rund 0,1 s,
Frist `nachlesen_s`) und sagt das im Hinweis; beide Fristen zusammen bleiben unter der Frist der Geräte. So kommt
Text zurück, solange einer der Erkenner liest. Beide Fristen gelten für den ganzen Auftrag samt Verbindungsaufbau.

Eingabefelder: Ein Auftrag kann Bereiche der Art `zeichen` tragen, je Feld der Formel-Werkstatt einen
(Schnittstelle, Abschnitt "Eingabefelder: Art `zeichen`"). Ihre Striche liest der Dienst nur mit dem Zeichenvorrat des
Felds und gibt je Feld Text und Kandidaten mit Zuverlässigkeit zurück (`zeichen`); MarkdownCraft prüft, dass jedes Feld genau
einmal zurückkommt. Nach einem Fehler bleiben die Striche eines Eingabefelds zum Nachschreiben stehen, das Gerät sendet
sie nicht von selbst noch einmal; die Sätze sagen das (`Folge`).

Grenzen und Fehler: Der Rumpf eines Auftrags wird nur bis `hoechstens` Bytes gelesen (413 darüber). Meldungen der
KiZentrale und des Dienstes gehen nur ins Protokoll des Dienstes; das Gerät bekommt eigene Sätze je Grund (sie können
Rechnernamen, Adressen und Pfade enthalten). Die Antwort des Dienstes wird geprüft (`Erkannt`), bevor sie zum Gerät geht.
"""

from __future__ import annotations

import asyncio
import logging
from collections import Counter
from dataclasses import dataclass
from typing import Annotated, Literal
from urllib.parse import quote

import httpx
from fastapi import APIRouter, Request
from fastapi.exceptions import RequestValidationError
from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator

from ..fehler import MarkdownCraftFehler
from ..rumpf import koerper_lesen
from .basis import Anbindung, AnbindungInfo

log = logging.getLogger(__name__)

#: Kennung des Dienstes in der KiZentrale
DIENST = "handschrift-erkennen"
#: Grenzen des Dienstes je Auftrag (handschrift/modelle.py); MarkdownCraft schickt einen Abschnitt des Schreibfelds
STRICHE_HOECHSTENS = 20_000
PUNKTE_HOECHSTENS = 200_000
#: Eingabefelder (Bereiche der Art zeichen) je Auftrag; MarkdownCraft schickt eins, sobald der Stift ein Feld verlässt
BEREICHE_HOECHSTENS = 64
#: Längste Kennung eines Strichs oder Felds (handschrift/modelle.py)
KENNUNG_HOECHSTENS = 64
#: Titel des Auftrags in der KiZentrale (Kopf X-KiZentrale-Titel, prozentkodiert)
TITEL = "MarkdownCraft: Handschrift in Text umsetzen"

Erkennerwahl = Literal["system", "bildmodell", "beide"]
#: Zeichenvorräte des Dienstes (handschrift/zeichenvorrat.toml), die MarkdownCraft anbietet
Zeichenvorrat = Literal["ziffern", "formelzeichen"]
NACHGELESEN = "Das Bildmodell brauchte länger als {s} s. Gelesen hat deshalb nur die Erkennung des Systems."
ZU_GROSS = "Du hast auf einmal mehr als {mb} MB geschrieben. Schreib in kleineren Stücken, die Striche bleiben im Feld."

#: Eigene Sätze je Grund (`error.code`) der KiZentrale und des Dienstes handschrift-erkennen; ihre Meldungen selbst gehen
#: nie zum Gerät. Unbekannte Gründe bekommen den Satz ihres Status (`_ablehnung`).
GRUENDE = {
    "unbekannter_schluessel": "Die KiZentrale kennt den Schlüssel von MarkdownCraft nicht. Prüf MARKDOWNCRAFT_KIZENTRALE_SCHLUESSEL.",
    "faehigkeit_nicht_erlaubt": "MarkdownCraft darf den Dienst handschrift-erkennen nicht aufrufen (Fähigkeit handschrift_erkennen in der KiZentrale).",
    "dienst_gesperrt": "Der Dienst handschrift-erkennen ist in der KiZentrale gesperrt.",
    "gesperrt": "Die KiZentrale nimmt gerade keine Aufträge an.",
    "rechner_schlaeft": "Der Rechner für die Handschrift-Erkennung schläft.",
    "speicher": "Auf dem Rechner für die Handschrift-Erkennung ist gerade kein Speicher frei.",
    "dienst_nicht_erreichbar": "Die Handschrift-Erkennung ist gerade nicht erreichbar.",
    "kein_dienst": "Die KiZentrale kennt den Dienst handschrift-erkennen nicht.",
    "kein_erkenner": "Diese Striche konnte kein Erkenner lesen.",
    "eingabe": "Die Handschrift-Erkennung nimmt diese Striche nicht an.",
    "auftrag": "Die Handschrift-Erkennung nimmt diese Striche nicht an.",
}


@dataclass(frozen=True)
class Folge:
    """Was nach einem Fehler mit den Strichen geschieht, als Satz für das Gerät; je Art des Auftrags verschieden."""

    #: nichts geht von selbst noch einmal raus
    bleibt: str
    #: das Gerät sendet dieselben Striche von selbst noch einmal
    nochmal: str
    #: ohne Verbindung: später noch einmal
    spaeter: str
    #: der Dienst nimmt die Striche nicht an (400, 413, 422)
    abgelehnt: str


#: Schreibfeld der Textseite: Es sendet nach einem vorläufigen Fehler von selbst noch einmal.
FOLGE_SCHREIBFELD = Folge(
    bleibt="Was du geschrieben hast, bleibt im Feld.",
    nochmal="Was du geschrieben hast, bleibt im Feld und wird noch einmal umgewandelt.",
    spaeter="Was du geschrieben hast, bleibt im Feld und wird später umgewandelt.",
    abgelehnt="Die Striche bleiben im Feld.",
)
#: Eingabefelder: Die Striche bleiben zum Nachschreiben stehen, nichts geht von selbst noch einmal raus.
FOLGE_EINGABEFELD = Folge(
    bleibt="Die Striche bleiben im Feld.",
    nochmal="Die Striche bleiben im Feld. Versuch es gleich noch einmal.",
    spaeter="Die Striche bleiben im Feld. Versuch es gleich noch einmal.",
    abgelehnt="Die Striche bleiben im Feld.",
)


class _Offen(BaseModel):
    """Antworten des Dienstes: neue Felder stören nicht; NaN und Unendlich gibt es in JSON nicht."""

    model_config = ConfigDict(extra="ignore", allow_inf_nan=False)


Kennung = Annotated[str, Field(min_length=1, max_length=KENNUNG_HOECHSTENS)]


class Strich(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    id: Kennung
    punkte: list[list[float]] = Field(min_length=1, description="[x, y, t, f, azimut, hoehe] je Punkt, ab f optional")

    @model_validator(mode="after")
    def _punkte_pruefen(self) -> Strich:
        if any(not 3 <= len(p) <= 6 for p in self.punkte):
            raise ValueError(f"Punkt in Strich {self.id} braucht 3 bis 6 Werte (x, y, t, f, azimut, hoehe)")
        return self


class Feldrahmen(BaseModel):
    """Rahmen eines Eingabefelds in Koordinaten der Striche; an seiner Höhe misst der Dienst die Schriftgröße."""

    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    x: float
    y: float
    breite: float = Field(gt=0)
    hoehe: float = Field(gt=0)


class ZeichenBereich(BaseModel):
    """Ein Eingabefeld: seine Striche, nur mit dem Zeichenvorrat gelesen; die Kennung kommt in `zeichen` zurück."""

    model_config = ConfigDict(extra="forbid")
    art: Literal["zeichen"]
    id: Kennung
    striche: list[Kennung] = Field(min_length=1, max_length=STRICHE_HOECHSTENS)
    zeichenvorrat: Zeichenvorrat
    hoechstens: int | None = Field(default=None, ge=1, le=64, description="höchstens so viele Zeichen; längere Lesarten fallen weg")
    feld: Feldrahmen | None = Field(default=None, description="Rahmen des Felds; ohne ihn werden Punkt und Minus im Bild zu groß")


class ErkennenAnfrage(BaseModel):
    """Auftrag des Geräts: Striche in Schreibreihenfolge, Koordinaten in CSS-Pixeln des Schreibfelds. Striche in einem
    Eingabefeld (`bereiche`) werden als Zeichen gelesen, alle anderen als Text."""

    model_config = ConfigDict(extra="forbid")
    striche: list[Strich] = Field(min_length=1, max_length=STRICHE_HOECHSTENS)
    bereiche: list[ZeichenBereich] = Field(default_factory=list, max_length=BEREICHE_HOECHSTENS)
    erkenner: Erkennerwahl = "beide"
    sprachen: list[Annotated[str, Field(min_length=2, max_length=16, pattern=r"^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$")]] = Field(
        default_factory=lambda: ["de", "en"], min_length=1, max_length=4
    )

    @model_validator(mode="after")
    def _umfang_pruefen(self) -> ErkennenAnfrage:
        if sum(len(s.punkte) for s in self.striche) > PUNKTE_HOECHSTENS:
            raise ValueError(f"Mehr als {PUNKTE_HOECHSTENS} Punkte in einem Auftrag")
        if len({b.id for b in self.bereiche}) != len(self.bereiche):
            raise ValueError("Kennungen der Eingabefelder sind nicht eindeutig")
        bekannt = {s.id for s in self.striche}
        zugeordnet = [k for b in self.bereiche for k in b.striche]
        if any(k not in bekannt for k in zugeordnet):
            raise ValueError("Ein Eingabefeld nennt einen Strich, den es im Auftrag nicht gibt")
        if len(set(zugeordnet)) != len(zugeordnet):
            raise ValueError("Ein Strich steht in mehr als einem Eingabefeld")
        return self

    @property
    def folge(self) -> Folge:
        return FOLGE_EINGABEFELD if self.bereiche else FOLGE_SCHREIBFELD


class Rahmen(_Offen):
    x: float
    y: float
    breite: float
    hoehe: float


class Lesarten(_Offen):
    system: str | None = None
    bildmodell: str | None = None


class Wort(_Offen):
    text: str
    rahmen: Rahmen
    striche: list[str]
    zuverlaessigkeit: float | None = None
    lesarten: Lesarten = Field(default_factory=Lesarten)


class Zeile(_Offen):
    text: str
    rahmen: Rahmen
    striche: list[str]
    woerter: list[Wort]
    lesarten: Lesarten = Field(default_factory=Lesarten)
    woerter_zugeordnet: bool = True


class Kandidat(_Offen):
    text: str
    zuverlaessigkeit: float = Field(ge=0, le=1)


class Zeichenfeld(_Offen):
    """Antwort je Eingabefeld: `text` ist der beste Kandidat, leer heißt nicht erkannt."""

    id: str
    text: str
    kandidaten: list[Kandidat] = Field(default_factory=list)
    rahmen: Rahmen | None = None
    striche: list[str] = Field(default_factory=list)
    lesarten: Lesarten = Field(default_factory=Lesarten)


class Erkannt(_Offen):
    text: str
    zeilen: list[Zeile]
    zeichen: list[Zeichenfeld] = Field(default_factory=list)
    erkenner: list[str] = Field(default_factory=list)
    vorrang: str | None = None
    hinweise: list[str] = Field(default_factory=list)
    ms: int = 0


def _felder_pruefen(anfrage: ErkennenAnfrage, erkannt: Erkannt) -> None:
    """Jedes Eingabefeld des Auftrags kommt genau einmal zurück, und kein fremdes (sonst landet Text im falschen Feld)."""
    gefragt = Counter(b.id for b in anfrage.bereiche)
    zurueck = Counter(z.id for z in erkannt.zeichen)
    if gefragt != zurueck:
        raise ValueError(f"Eingabefelder der Antwort passen nicht zum Auftrag: gefragt {sorted(gefragt)}, zurück {sorted(zurueck.elements())}")


def _ursache(fehler: httpx.HTTPError) -> str:
    if isinstance(fehler, httpx.TimeoutException):
        return "keine Antwort in der Zeit"
    if isinstance(fehler, httpx.ConnectError):
        return "keine Verbindung"
    return type(fehler).__name__


def _grund(antwort: httpx.Response) -> tuple[str, str]:
    """Grundwort (`error.code`) und Meldung einer Fehlerantwort der KiZentrale oder des Dienstes ({error: {code,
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


def _protokollieren(was: str, antwort: httpx.Response) -> str:
    """Schreibt Status, Grund und Meldung einer Ablehnung ins Protokoll; liefert das Grundwort."""
    code, meldung = _grund(antwort)
    log.warning("Handschrift: %s antwortet %s (%s): %s", was, antwort.status_code, code or "ohne Grund", meldung)
    return code


class Handschrift(Anbindung):
    kennung = "handschrift"
    name = "Handschrift erkennen"

    def __init__(
        self,
        adresse: str,
        schluessel: str,
        *,
        zeitgrenze_s: float,
        nachlesen_s: float,
        pruefen_s: float,
        hoechstens: int,
        vorrang: str = "",
        bildmodell: str = "",
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        super().__init__()
        self._adresse = adresse.strip().rstrip("/")
        self._schluessel = schluessel
        self._zeitgrenze_s = zeitgrenze_s
        self._nachlesen_s = nachlesen_s
        self._hoechstens = hoechstens
        self._pruefzeit = httpx.Timeout(pruefen_s)
        self._vorrang = vorrang.strip()
        self._bildmodell = bildmodell.strip()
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
            return "Nicht eingerichtet. Setz im Sync-Dienst MARKDOWNCRAFT_KIZENTRALE_ADRESSE, dann kannst du mit dem Stift schreiben."
        return (
            "Der Schlüssel der App MarkdownCraft in der KiZentrale fehlt (MARKDOWNCRAFT_KIZENTRALE_SCHLUESSEL). "
            "Ohne ihn wird nichts in Text umgewandelt."
        )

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
            return self._stand(False, False, f"Die KiZentrale antwortet nicht ({_ursache(f)}). Was du schreibst, bleibt im Feld, bis sie wieder da ist.")
        if antwort.status_code in (401, 403):
            code = _protokollieren("KiZentrale (Prüfung)", antwort)
            return self._stand(True, False, GRUENDE.get(code, GRUENDE["unbekannter_schluessel"]))
        if antwort.status_code != 200:
            code = _protokollieren("KiZentrale (Prüfung)", antwort)
            grund = GRUENDE.get(code, f"Die KiZentrale meldet einen Fehler (Status {antwort.status_code}).")
            return self._stand(False, False, f"{grund} Bis dahin wird nichts in Text umgewandelt.")
        try:
            dienste = antwort.json().get("data", [])
            eintrag = next((d for d in dienste if isinstance(d, dict) and d.get("kennung") == DIENST), None)
        except (ValueError, AttributeError):
            return self._stand(False, False, "Unter dieser Adresse antwortet keine KiZentrale. Prüf MARKDOWNCRAFT_KIZENTRALE_ADRESSE.")
        if eintrag is None:
            return self._stand(True, False, "Die KiZentrale kennt den Dienst handschrift-erkennen nicht. Bis dahin wird nichts in Text umgewandelt.")
        if eintrag.get("aufruf_erlaubt") is False:
            return self._stand(True, False, "MarkdownCraft darf den Dienst handschrift-erkennen nicht aufrufen. Gib der Anwendung MarkdownCraft in der KiZentrale die Fähigkeit handschrift_erkennen.")
        zustand = str(eintrag.get("zustand") or "").strip()
        rechner = ", ".join(str(r) for r in eintrag.get("rechner") or [])
        angabe = ", ".join(t for t in (f"Dienst {zustand}" if zustand else "", rechner) if t)
        return self._stand(True, True, "Bereit. Was du schreibst, wird über die KiZentrale in Text umgewandelt" + (f" ({angabe})." if angabe else "."))

    # ---- Erkennen ----

    async def erkennen(self, anfrage: ErkennenAnfrage) -> Erkannt:
        if not self.eingerichtet:
            raise MarkdownCraftFehler("nicht_gefunden", self._nicht_eingerichtet(), status=404)
        try:
            return await self._auftrag(anfrage, anfrage.erkenner, self._zeitgrenze_s)
        except (httpx.TimeoutException, TimeoutError) as f:
            if isinstance(f, httpx.ConnectTimeout) or anfrage.erkenner == "system":
                raise self._zu_langsam(anfrage.folge) from f
        # Das Bildmodell war zu langsam: dieselben Striche nur mit der Strich-Erkennung des Systems.
        try:
            erkannt = await self._auftrag(anfrage, "system", self._nachlesen_s)
        except (httpx.TimeoutException, TimeoutError) as f:
            raise self._zu_langsam(anfrage.folge) from f
        erkannt.hinweise.append(NACHGELESEN.format(s=f"{self._zeitgrenze_s:g}"))
        return erkannt

    async def _auftrag(self, anfrage: ErkennenAnfrage, erkenner: Erkennerwahl, frist_s: float) -> Erkannt:
        koerper: dict[str, object] = {
            "striche": [s.model_dump() for s in anfrage.striche],
            "erkenner": erkenner,
            "sprachen": anfrage.sprachen,
        }
        if anfrage.bereiche:
            koerper["bereiche"] = [b.model_dump(exclude_none=True) for b in anfrage.bereiche]
        if erkenner == "beide" and self._vorrang:
            koerper["vorrang"] = self._vorrang
        if erkenner != "system" and self._bildmodell:
            koerper["bildmodell"] = self._bildmodell
        try:
            # Die Frist gilt für den ganzen Auftrag; httpx misst je Schritt (Verbinden, Senden, jedes Lesen).
            async with asyncio.timeout(frist_s):
                antwort = await self.client().post(
                    f"/dienste/{DIENST}/erkennen", json=koerper, timeout=httpx.Timeout(frist_s, connect=self._pruefzeit.connect)
                )
        except (httpx.TimeoutException, TimeoutError):
            raise  # entscheidet `erkennen`: nachlesen oder melden
        except httpx.HTTPError as f:
            self._merken(self._stand(False, False, f"Die KiZentrale antwortet nicht ({_ursache(f)})."))
            raise MarkdownCraftFehler(
                "unbekannt", f"Die KiZentrale ist gerade nicht erreichbar ({_ursache(f)}). {anfrage.folge.spaeter}", status=503
            ) from f
        if antwort.status_code != 200:
            raise self._ablehnung(antwort, anfrage.folge)
        try:
            erkannt = Erkannt.model_validate(antwort.json())
            _felder_pruefen(anfrage, erkannt)
        except (ValueError, ValidationError) as f:
            log.warning("Handschrift: Antwort des Dienstes nicht lesbar: %s", f)
            raise MarkdownCraftFehler(
                "unbekannt", f"Die Antwort der Handschrift-Erkennung lässt sich nicht lesen. {anfrage.folge.bleibt}", status=502
            ) from f
        return erkannt

    def _zu_langsam(self, folge: Folge) -> MarkdownCraftFehler:
        return MarkdownCraftFehler(
            "unbekannt", f"Die Handschrift-Erkennung hat nach {self._zeitgrenze_s:g} s nicht geantwortet. {folge.nochmal}", status=503
        )

    def _ablehnung(self, antwort: httpx.Response, folge: Folge) -> MarkdownCraftFehler:
        status = antwort.status_code
        code = _protokollieren("KiZentrale (Erkennen)", antwort)
        if status in (401, 403):
            grund = GRUENDE.get(code, "Die KiZentrale lehnt MarkdownCraft ab.")
            self._merken(self._stand(True, False, grund))
            return MarkdownCraftFehler("keine_berechtigung", f"{grund} {folge.bleibt}", status=403)
        if status in (400, 413, 422):
            grund = GRUENDE.get(code, GRUENDE["auftrag"])
            return MarkdownCraftFehler("unbekannt", f"{grund} {folge.abgelehnt}", status=422)
        grund = GRUENDE.get(code, "Die Handschrift-Erkennung kann gerade nicht lesen.")
        return MarkdownCraftFehler("unbekannt", f"{grund} {folge.nochmal}", status=503)

    def wege(self) -> APIRouter:
        r = APIRouter(tags=["anbindungen"])
        anbindung = self

        @r.post(
            "/erkennen",
            response_model=Erkannt,
            openapi_extra={"requestBody": {"required": True, "content": {"application/json": {"schema": ErkennenAnfrage.model_json_schema()}}}},
        )
        async def erkennen(request: Request) -> Erkannt:
            """Striche des Schreibfelds in Text umsetzen; Antwort mit Zeilen, Wörtern, Lesarten und Zuverlässigkeit.
            Der Rumpf wird nur bis zur Grenze `MARKDOWNCRAFT_HANDSCHRIFT_HOECHSTENS_MB` gelesen."""
            roh = await koerper_lesen(request, anbindung._hoechstens, ZU_GROSS)
            try:
                anfrage = ErkennenAnfrage.model_validate_json(roh)
            except ValidationError as f:
                raise RequestValidationError(f.errors(include_url=False)) from f
            return await anbindung.erkennen(anfrage)

        return r
