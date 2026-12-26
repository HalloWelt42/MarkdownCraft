"""Zugang zu BücherFreunde: Buchseiten, die mit dem Stift ausgefüllt werden, mit ihren Bildern.

BücherFreunde besitzt Buch, Seite und Tinte. MarkdownCraft meldet sich mit seinem App-Schlüssel der Cloud (Bearer);
drüben muss die App in `SCHREIB_APPS` stehen. Genutzt werden die Wege unter `/api/v1/schreiben`:
- `GET blaetter?geloescht=`: alle Blätter mit Pfad, Fassung, Größe; mit ETag,
- `GET|PUT|DELETE blaetter/{nr}`, `POST blaetter/{nr}/zurueck`,
- `GET seite/{buch}/{seite}?breite=`: Bild der Buchseite (WebP) in festen Breiten,
- `GET textstellen?q=&anzahl=`: Markierungen aus Büchern, zum Einfügen als Zitat."""

from __future__ import annotations

import httpx
from pydantic import BaseModel, Field, TypeAdapter, ValidationError

from .einstellungen import Einstellungen
from .fehler import AENDERUNG_BLEIBT, MarkdownCraftFehler, nicht_erreichbar, zu_gross
from .speicher import StandVeraltet

NAME = "BücherFreunde"
NICHTS_GEHOLT = "Es wurde nichts geholt."


class Blatt(BaseModel):
    id: str
    pfad: str
    fassung: str
    groesse: int
    geaendert_am: str
    geloescht_am: str | None = None


class Seitenbild(BaseModel):
    daten: bytes
    typ: str
    marke: str


class Textstelle(BaseModel):
    """Eine Markierung in einem Buch; `adresse` öffnet das Buch an dieser Stelle."""

    id: int
    text: str
    buch: str
    autor: str
    ort: str
    adresse: str
    farbe: str
    name: str
    notiz: str


class _TextstelleRoh(BaseModel):
    id: int
    text: str
    buch: str
    autor: str = ""
    ort: str = ""
    weg: str = Field(pattern="^/")
    farbe: str = ""
    name: str = ""
    notiz: str = ""


_LISTE = TypeAdapter(list[Blatt])
_TEXTSTELLEN = TypeAdapter(list[_TextstelleRoh])


def ursache(fehler: httpx.HTTPError) -> str:
    if isinstance(fehler, httpx.TimeoutException):
        return "keine Antwort in der Zeit"
    return "keine Verbindung" if isinstance(fehler, httpx.ConnectError) else type(fehler).__name__


def _detail(antwort: httpx.Response) -> str:
    try:
        daten = antwort.json()
    except ValueError:
        return ""
    detail = daten.get("detail") if isinstance(daten, dict) else None
    return detail if isinstance(detail, str) else ""


class BuecherFreundeZugang:
    def __init__(
        self, adresse: str, schluessel: str, *, zeitgrenze_s: float, pruefen_s: float, transport: httpx.AsyncBaseTransport | None = None
    ) -> None:
        self.adresse = adresse.rstrip("/")
        self._schluessel = schluessel
        self._zeitgrenze = httpx.Timeout(zeitgrenze_s, connect=pruefen_s)
        self._transport = transport
        self._client: httpx.AsyncClient | None = None
        self._marken: dict[bool, tuple[str, list[Blatt]]] = {}

    @classmethod
    def aus(cls, e: Einstellungen, transport: httpx.AsyncBaseTransport | None = None) -> BuecherFreundeZugang:
        return cls(
            e.buecherfreunde_adresse,
            e.cloud_schluessel.get_secret_value(),
            zeitgrenze_s=e.buecherfreunde_zeitgrenze_s,
            pruefen_s=e.buecherfreunde_pruefen_s,
            transport=transport,
        )

    @property
    def eingerichtet(self) -> bool:
        return bool(self.adresse and self._schluessel)

    def _verbindung(self) -> httpx.AsyncClient:
        if self._client is None:
            # Keine Umleitungen: Sie führten zur Anmeldung, dort kommt der Schlüssel nicht weiter.
            self._client = httpx.AsyncClient(
                base_url=self.adresse,
                headers={"Authorization": f"Bearer {self._schluessel}"},
                timeout=self._zeitgrenze,
                transport=self._transport,
                follow_redirects=False,
            )
        return self._client

    async def schliessen(self) -> None:
        if self._client is not None:
            await self._client.aclose()
            self._client = None

    async def _anfrage(self, art: str, weg: str, pfad: str | None = None, folge: str = AENDERUNG_BLEIBT, **mehr: object) -> httpx.Response:
        """Die Antwort, wenn sie ein Ergebnis ist (auch 304 und 404); sonst ein Fehler mit Folge."""
        try:
            antwort = await self._verbindung().request(art, f"/api/v1/schreiben/{weg}", **mehr)  # type: ignore[arg-type]
        except httpx.HTTPError as f:
            raise nicht_erreichbar(NAME, ursache(f), folge) from f
        status = antwort.status_code
        if status in (200, 204, 304, 404):
            return antwort
        if status == 412:
            raise StandVeraltet(pfad or weg)
        if status in (401, 403) or antwort.is_redirect:
            raise MarkdownCraftFehler(
                "keine_berechtigung", f"{NAME} nimmt den Zugang von MarkdownCraft nicht an. {_detail(antwort)}".strip(), pfad
            )
        if status == 413:
            raise zu_gross(None, pfad=pfad, meldung=_detail(antwort) or None, speicher=NAME)
        if status == 422:
            raise MarkdownCraftFehler("keine_berechtigung", f"{NAME} nimmt dieses Blatt nicht an. {_detail(antwort)}".strip(), pfad)
        raise nicht_erreichbar(NAME, f"Fehler {status}", folge)

    async def blaetter(self, geloescht: bool = False) -> list[Blatt]:
        """Alle Blätter; ohne Änderung antwortet BücherFreunde mit 304, dann gilt die gemerkte Liste."""
        marke, bekannt = self._marken.get(geloescht, ("", []))
        antwort = await self._anfrage(
            "GET", "blaetter", params={"geloescht": geloescht}, headers={"If-None-Match": marke} if marke else {}
        )
        if antwort.status_code == 304:
            return bekannt
        if antwort.status_code == 404:
            raise nicht_erreichbar(NAME, "diese Fassung kennt keine Buchseiten für MarkdownCraft")
        try:
            liste = _LISTE.validate_json(antwort.content)
        except ValidationError as f:
            raise nicht_erreichbar(NAME, "die Antwort lässt sich nicht lesen") from f
        self._marken[geloescht] = (antwort.headers.get("etag", ""), liste)
        return liste

    async def lesen(self, nr: str, pfad: str) -> tuple[bytes, str] | None:
        antwort = await self._anfrage("GET", f"blaetter/{nr}", pfad)
        return None if antwort.status_code == 404 else (antwort.content, antwort.headers.get("etag", "").strip('"'))

    async def schreiben(self, nr: str, pfad: str, daten: bytes, erwartet: str) -> str:
        antwort = await self._anfrage(
            "PUT", f"blaetter/{nr}", pfad, content=daten, headers={"If-Match": f'"{erwartet}"', "Content-Type": "image/svg+xml"}
        )
        if antwort.status_code == 404:
            raise StandVeraltet(pfad)
        return str(antwort.json()["fassung"])

    async def weglegen(self, nr: str, pfad: str) -> bool:
        return (await self._anfrage("DELETE", f"blaetter/{nr}", pfad)).status_code != 404

    async def zurueckholen(self, nr: str, pfad: str) -> bool:
        return (await self._anfrage("POST", f"blaetter/{nr}/zurueck", pfad)).status_code != 404

    async def seite(self, buch: int, seite: int, breite: int, marke: str = "") -> Seitenbild | None:
        """Bild einer Buchseite; None, wenn es Buch oder Seite nicht gibt. Mit gleicher `marke` sind die Daten leer."""
        antwort = await self._anfrage(
            "GET", f"seite/{buch}/{seite}", params={"breite": breite}, headers={"If-None-Match": marke} if marke else {}
        )
        if antwort.status_code == 404:
            return None
        return Seitenbild(daten=antwort.content, typ=antwort.headers.get("content-type", "image/webp"), marke=antwort.headers.get("etag", ""))

    async def textstellen(self, q: str, anzahl: int) -> list[Textstelle]:
        """Markierungen, in denen jedes Wort vorkommt, die jüngste zuerst; ohne Suchwort die jüngsten."""
        antwort = await self._anfrage("GET", "textstellen", folge=NICHTS_GEHOLT, params={"q": q, "anzahl": anzahl})
        if antwort.status_code == 404:
            raise nicht_erreichbar(NAME, "diese Fassung kennt keine Textstellen für MarkdownCraft", NICHTS_GEHOLT)
        try:
            roh = _TEXTSTELLEN.validate_json(antwort.content)
        except ValidationError as f:
            raise nicht_erreichbar(NAME, "die Antwort lässt sich nicht lesen", NICHTS_GEHOLT) from f
        return [Textstelle(adresse=self.adresse + t.weg, **t.model_dump(exclude={"weg"})) for t in roh]
