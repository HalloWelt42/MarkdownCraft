"""Anbindung CodeSandbox: Code aus Codeblöcken in deren Sandbox ausführen.

Die CodeSandbox bietet Apps `GET /api/v1/sandbox/sprachen` und `POST /api/v1/sandbox/ausfuehren`, angemeldet mit
dem App-Schlüssel der Cloud (Bearer). MarkdownCraft muss dort in der Einstellung "Sandbox für Apps" stehen; je App
läuft höchstens ein Lauf zugleich (429). Erreichbar heißt: `GET /api/v1/app` antwortet mit der Kennung der
CodeSandbox; bereit heißt zusätzlich, dass die Sprachen mit dem Schlüssel abrufbar sind (MarkdownCraft ist freigegeben).
"""

from __future__ import annotations

from typing import Literal

import httpx
from fastapi import APIRouter
from pydantic import BaseModel, Field, ValidationError

from ..fehler import MarkdownCraftFehler
from .basis import Anbindung, AnbindungInfo

#: Sprachen in der Schreibweise der Code-Zäune, die die Sandbox kennt
SPRACHEN: tuple[str, ...] = ("python", "javascript", "php")
#: so lang darf Code sein (Grenze der CodeSandbox)
HOECHSTENS_ZEICHEN = 20_000

FREIGEBEN = "Gib MarkdownCraft in der CodeSandbox unter Sandbox für Apps frei."


class Sprachangebot(BaseModel):
    sprache: str
    fassungen: list[str] = Field(default_factory=list, description="wählbare Fassungen, neueste zuerst; leer: eine")


class CodeAnfrage(BaseModel):
    code: str = Field(min_length=1, description=f"höchstens {HOECHSTENS_ZEICHEN} Zeichen (Prüfung mit Klartext-Meldung)")
    sprache: Literal["python", "javascript", "php"]
    fassung: str = Field("", max_length=10, description="PHP-Fassung, etwa 8.3; leer: die neueste")


def _zahl(n: int) -> str:
    return f"{n:,}".replace(",", ".")


def _zu_lang(zeichen: int) -> MarkdownCraftFehler:
    return MarkdownCraftFehler(
        "unbekannt",
        f"Der Code ist zu lang ({_zahl(zeichen)} Zeichen, die CodeSandbox nimmt höchstens {_zahl(HOECHSTENS_ZEICHEN)}). "
        "Er ist nicht gelaufen.",
        status=422,
    )


class CodeLauf(BaseModel):
    ausgabe: str = ""
    hinweise: str = ""
    fehler: str | None = None
    fehlerzeile: int | None = None
    gekuerzt: bool = False
    zeitueberschreitung: bool = False
    laufzeit_ms: float = 0


def _detail(antwort: httpx.Response) -> str:
    """Begründung aus einer Fehlerantwort der CodeSandbox ({detail}), sonst der Anfang des Textes."""
    try:
        detail = antwort.json().get("detail")
    except (ValueError, AttributeError):
        detail = None
    if isinstance(detail, str) and detail.strip():
        return detail.strip()
    if isinstance(detail, list) and detail:
        return "; ".join(str(d.get("msg", d)) for d in detail if isinstance(d, dict))[:300]
    return antwort.text.strip()[:300] or antwort.reason_phrase or f"Status {antwort.status_code}"


def _ursache(fehler: httpx.HTTPError) -> str:
    if isinstance(fehler, httpx.TimeoutException):
        return "keine Antwort in der Zeit"
    if isinstance(fehler, httpx.ConnectError):
        return "keine Verbindung"
    return type(fehler).__name__


class CodeSandbox(Anbindung):
    kennung = "codesandbox"
    name = "CodeSandbox"

    def __init__(
        self,
        adresse: str,
        schluessel: str,
        *,
        zeitgrenze_s: float,
        pruefen_s: float,
        merken_s: float,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        super().__init__()
        self._adresse = adresse.strip().rstrip("/")
        self._schluessel = schluessel
        self._zeitgrenze = httpx.Timeout(zeitgrenze_s, connect=pruefen_s)
        self._zeitgrenze_s = zeitgrenze_s
        self._pruefzeit = httpx.Timeout(pruefen_s)
        self._merken_s = merken_s
        self._transport = transport
        self._client: httpx.AsyncClient | None = None
        self._sprachen: list[Sprachangebot] = []
        self._abgelehnt: MarkdownCraftFehler | None = None
        """Antwort der CodeSandbox bei der letzten Prüfung, wenn sie MarkdownCraft abgewiesen hat (Schlüssel, Freigabe)."""

    # ---- Zustand ----

    @property
    def adresse(self) -> str:
        return self._adresse

    @property
    def eingerichtet(self) -> bool:
        return bool(self._adresse and self._schluessel)

    def _nicht_eingerichtet(self) -> str:
        if not self._adresse:
            return "Nicht eingerichtet. Setz im Sync-Dienst MARKDOWNCRAFT_CODESANDBOX_ADRESSE, dann kannst du Code ausführen."
        return (
            "Der App-Schlüssel der Cloud fehlt (MARKDOWNCRAFT_CLOUD_SCHLUESSEL). "
            "Ohne ihn kannst du keinen Code ausführen."
        )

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

    async def _pruefen(self) -> AnbindungInfo:
        self._sprachen = []
        self._abgelehnt = None
        try:
            app = await self.client().get("/app")
        except httpx.HTTPError as f:
            return self._stand(False, False, f"Die CodeSandbox antwortet nicht ({_ursache(f)}). Bis dahin kannst du keinen Code ausführen.")
        if app.status_code != 200:
            return self._stand(
                False, False, f"Die CodeSandbox meldet einen Fehler ({_detail(app)}). Bis dahin kannst du keinen Code ausführen."
            )
        try:
            daten = app.json()
        except ValueError:
            daten = None
        if not isinstance(daten, dict) or daten.get("kennung") != "codesandbox":
            return self._stand(
                False,
                False,
                "Unter dieser Adresse antwortet keine CodeSandbox. Prüf MARKDOWNCRAFT_CODESANDBOX_ADRESSE.",
            )
        if daten.get("einrichtung_noetig") is True:
            return self._stand(
                True, False, "Die CodeSandbox ist selbst noch nicht eingerichtet. Erst danach kannst du Code ausführen."
            )
        try:
            antwort = await self.client().get("/sandbox/sprachen")
        except httpx.HTTPError as f:
            return self._stand(True, False, f"Die Sandbox antwortet nicht ({_ursache(f)}). Bis dahin kannst du keinen Code ausführen.")
        if antwort.status_code != 200:
            fehler = self._ablehnung(antwort)
            if antwort.status_code in (401, 403):
                self._abgelehnt = fehler
            return self._stand(True, False, fehler.meldung)
        try:
            angebot = [Sprachangebot.model_validate(s) for s in antwort.json()]
        except (ValueError, TypeError, ValidationError):
            return self._stand(True, False, "Die CodeSandbox schickt eine Liste der Sprachen, die sich nicht lesen lässt. Bis dahin kannst du keinen Code ausführen.")
        self._sprachen = [s for s in angebot if s.sprache in SPRACHEN]
        if not self._sprachen:
            return self._stand(True, False, "Die Sandbox bietet keine Sprache an, die MarkdownCraft ausführen kann.")
        fassung = str(daten.get("fassung") or "").strip()
        namen = ", ".join(s.sprache for s in self._sprachen)
        return self._stand(True, True, f"Bereit für {namen}" + (f" (CodeSandbox {fassung})." if fassung else "."))

    # ---- Fehler ----

    def _ablehnung(self, antwort: httpx.Response) -> MarkdownCraftFehler:
        """Verständlicher Fehler zu einer Antwort der CodeSandbox, die kein Ergebnis ist."""
        status = antwort.status_code
        if status == 401:
            return MarkdownCraftFehler(
                "keine_berechtigung",
                "Die CodeSandbox nimmt den Schlüssel von MarkdownCraft nicht an. Prüf den App-Schlüssel der Cloud "
                "(MARKDOWNCRAFT_CLOUD_SCHLUESSEL). Dein Code ist nicht gelaufen.",
                status=403,
            )
        if status == 403:
            return MarkdownCraftFehler(
                "keine_berechtigung", f"MarkdownCraft darf die Sandbox noch nicht nutzen. {FREIGEBEN}", status=403
            )
        if status == 429:
            return MarkdownCraftFehler(
                "konflikt",
                "Es läuft schon Code von MarkdownCraft. Warte, bis er fertig ist, und führ deinen Code dann noch einmal aus.",
                status=429,
            )
        if status == 422:
            return MarkdownCraftFehler(
                "unbekannt", f"Die CodeSandbox lehnt den Code ab ({_detail(antwort)}). Er ist nicht gelaufen.", status=422
            )
        if status == 503:
            return MarkdownCraftFehler(
                "abgebrochen",
                f"Die Sandbox der CodeSandbox läuft gerade nicht ({_detail(antwort)}). Dein Code ist nicht gelaufen.",
                status=503,
            )
        return MarkdownCraftFehler(
            "unbekannt",
            f"Die CodeSandbox meldet einen Fehler ({_detail(antwort)}). Vielleicht ist dein Code nicht gelaufen.",
            status=502,
        )

    def _nicht_bereit(self) -> MarkdownCraftFehler:
        info = self.info()
        if not info.eingerichtet:
            return MarkdownCraftFehler("nicht_gefunden", info.meldung, status=404)
        if self._abgelehnt is not None:
            return self._abgelehnt
        return MarkdownCraftFehler("abgebrochen", info.meldung, status=503)

    def _nicht_erreichbar(self, fehler: httpx.HTTPError) -> MarkdownCraftFehler:
        self._sprachen = []
        self._merken(
            self._stand(False, False, f"Die CodeSandbox antwortet nicht ({_ursache(fehler)}). Bis dahin kannst du keinen Code ausführen.")
        )
        return MarkdownCraftFehler(
            "abgebrochen",
            f"Die CodeSandbox ist gerade nicht erreichbar ({_ursache(fehler)}). Dein Code ist nicht gelaufen.",
            status=503,
        )

    # ---- Nutzen ----

    async def sprachen(self) -> list[Sprachangebot]:
        """Sprachen der Sandbox (aus der letzten Prüfung, frisch, wenn sie älter ist als `merken_s`)."""
        if self.veraltet(self._merken_s):
            await self.pruefen()
        if not self.info().bereit:
            raise self._nicht_bereit()
        return list(self._sprachen)

    async def ausfuehren(self, anfrage: CodeAnfrage) -> CodeLauf:
        if not self.eingerichtet:
            raise MarkdownCraftFehler("nicht_gefunden", self._nicht_eingerichtet(), status=404)
        if len(anfrage.code) > HOECHSTENS_ZEICHEN:
            raise _zu_lang(len(anfrage.code))
        try:
            antwort = await self.client().post(
                "/sandbox/ausfuehren", json=anfrage.model_dump(), timeout=self._zeitgrenze
            )
        except httpx.TimeoutException as f:
            if isinstance(f, httpx.ConnectTimeout):
                raise self._nicht_erreichbar(f) from f
            raise MarkdownCraftFehler(
                "abgebrochen",
                f"Die CodeSandbox hat {self._zeitgrenze_s:g} s lang nicht geantwortet, deshalb hat MarkdownCraft abgebrochen. "
                "Versuch es noch einmal.",
                status=504,
            ) from f
        except httpx.HTTPError as f:
            raise self._nicht_erreichbar(f) from f
        if antwort.status_code != 200:
            fehler = self._ablehnung(antwort)
            if antwort.status_code in (401, 403):
                self._abgelehnt = fehler
                self._sprachen = []
                self._merken(self._stand(True, False, fehler.meldung))
            raise fehler
        try:
            return CodeLauf.model_validate(antwort.json())
        except (ValueError, ValidationError) as f:
            raise MarkdownCraftFehler(
                "unbekannt", "Die Antwort der CodeSandbox lässt sich nicht lesen, deshalb fehlt das Ergebnis.", status=502
            ) from f

    def wege(self) -> APIRouter:
        r = APIRouter(tags=["anbindungen"])
        anbindung = self

        @r.get("/sprachen", response_model=list[Sprachangebot])
        async def sprachen() -> list[Sprachangebot]:
            return await anbindung.sprachen()

        @r.post("/ausfuehren", response_model=CodeLauf)
        async def ausfuehren(anfrage: CodeAnfrage) -> CodeLauf:
            return await anbindung.ausfuehren(anfrage)

        return r
