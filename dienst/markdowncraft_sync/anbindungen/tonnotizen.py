"""Anbindung Tonnotizen: Aufnahmen und ihr Text aus der Vertonung, abspielen, ordnen, aufnehmen.

Eine Wahrheit: Ton und Transkript liegen in der Cloud bei der Vertonung, MarkdownCraft behält keine Kopie. Der Dienst
meldet sich mit dem App-Schlüssel der Cloud an und reicht nur diese Wege durch; Löschen heißt immer Papierkorb.

Wege unter `/api/v1/anbindungen/tonnotizen`:

- `GET /liste`: neueste zuerst, mit Ordnern und Suche in Name und Text.
- `GET /notiz/{id}`: eine Notiz mit ihrem Text in Abschnitten (Zeit, Text, Sprecher).
- `POST /aufnehmen`: Ton als Rumpf; er wird abgelegt und gleich zum Transkribieren gegeben. Scheitert nur das
  Transkribieren, ist die Aufnahme trotzdem da (`hinweis`). `wiederholt` sucht vorher, ob sie schon ankam.
- `POST /notiz/{id}/weiter`: Ton hinten anhängen. `POST /notiz/{id}/transkribieren`: Text holen, wenn er fehlt.
- `PATCH`, `DELETE /notiz/{id}`: umbenennen, in einen Ordner legen, in den Papierkorb.
- `POST`, `DELETE /ordner`; `PUT /notiz/{id}/verwendung`: in welchen Seiten die Notiz steht.
- `GET /notiz/{id}/ton` (mit Bereichen zum Springen) und `/wellenform`.

Meldungen der Vertonung gehen nur ins Protokoll; das Gerät bekommt eigene Sätze.
"""

from __future__ import annotations

import logging
from collections.abc import AsyncIterator
from datetime import datetime
from typing import Any, Literal
from uuid import UUID

import httpx
from fastapi import APIRouter, Query, Request, Response
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field, ValidationError

from ..fehler import MarkdownCraftFehler, zu_gross
from .basis import Anbindung, AnbindungInfo
from .kizentrale import grund, ursache

log = logging.getLogger(__name__)

#: Köpfe, die beim Abspielen durchgehen (Springen im Ton braucht die Bereiche)
TON_KOEPFE = ("content-type", "content-length", "content-range", "accept-ranges", "etag")


class Verwendung(BaseModel):
    app: str
    kennung: str
    titel: str
    adresse: str | None = None


class Lauf(BaseModel):
    """Ein Auftrag, der gerade an der Notiz arbeitet (Transkribieren, Fortsetzen)."""

    zustand: str
    fortschritt: float | None = None


class Tonnotiz(BaseModel):
    id: UUID
    name: str
    ordner: str = ""
    art: Literal["ton", "video", "text"] = "ton"
    groesse: int | None = None
    dauer_s: float | None = None
    geaendert_am: datetime
    aufgenommen_am: datetime | None = None  # bis Vertonung 0.22 unbekannt
    transkript_id: UUID | None = None
    anfang: str = ""
    verwendet: list[Verwendung] = Field(default_factory=list)
    auftrag: Lauf | None = None


class Ordner(BaseModel):
    ordner: str
    anzahl: int


class Liste(BaseModel):
    gesamt: int
    alle: int
    ordner: list[Ordner]
    eintraege: list[Tonnotiz]


class Abschnitt(BaseModel):
    start: float
    ende: float
    text: str
    sprecher: str | None = None


class MitText(BaseModel):
    notiz: Tonnotiz
    abschnitte: list[Abschnitt] = Field(default_factory=list)


class Aufgenommen(BaseModel):
    notiz: Tonnotiz
    hinweis: str = ""


class Aenderung(BaseModel):
    name: str | None = Field(None, min_length=1, max_length=150)
    ordner: str | None = Field(None, max_length=300)


class OrdnerEingabe(BaseModel):
    ordner: str = Field(min_length=1, max_length=300)


class SeiteEingabe(BaseModel):
    kennung: str = Field(max_length=200)
    titel: str = Field(max_length=200)
    adresse: str | None = Field(None, max_length=1000)


class VerwendungEingabe(BaseModel):
    seiten: list[SeiteEingabe] = Field(max_length=200)


class Tonnotizen(Anbindung):
    kennung = "tonnotizen"
    name = "Tonnotizen"

    def __init__(
        self,
        adresse: str,
        schluessel: str,
        *,
        zeitgrenze_s: float,
        hochladen_s: float,
        pruefen_s: float,
        hoechstens: int,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        super().__init__()
        self._adresse = adresse.strip().rstrip("/")
        self._schluessel = schluessel
        self._zeit = httpx.Timeout(zeitgrenze_s, connect=pruefen_s)
        self._hochladezeit = httpx.Timeout(hochladen_s, connect=pruefen_s)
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
        if not self._adresse:
            return "Nicht eingerichtet. Setz im Sync-Dienst MARKDOWNCRAFT_VERTONUNG_ADRESSE, dann zeigt MarkdownCraft deine Tonnotizen."
        return "Der App-Schlüssel der Cloud fehlt (MARKDOWNCRAFT_CLOUD_SCHLUESSEL). Ohne ihn kennt die Vertonung MarkdownCraft nicht."

    def client(self) -> httpx.AsyncClient:
        if self._client is None:
            self._client = httpx.AsyncClient(
                base_url=f"{self._adresse}/api/v1",
                headers={"Authorization": f"Bearer {self._schluessel}"},
                timeout=self._zeit,
                transport=self._transport,
            )
        return self._client

    async def schliessen(self) -> None:
        if self._client is not None:
            await self._client.aclose()
            self._client = None

    # --- Aufrufe ----------------------------------------------------------------------------------------------------

    def _ablehnung(self, antwort: httpx.Response, was: str) -> MarkdownCraftFehler:
        code, meldung = grund(antwort)
        log.warning("Tonnotizen: Vertonung (%s) antwortet %s (%s): %s", was, antwort.status_code, code or "ohne Grund", meldung)
        if antwort.status_code in (401, 403):
            satz = "Die Vertonung kennt MarkdownCraft nicht. Prüf den App-Schlüssel der Cloud (MARKDOWNCRAFT_CLOUD_SCHLUESSEL)."
            self._merken(self._stand(True, False, satz))
            return MarkdownCraftFehler("keine_berechtigung", satz, status=403)
        if antwort.status_code == 404:
            return MarkdownCraftFehler("nicht_gefunden", "Diese Tonnotiz gibt es nicht mehr.", status=404)
        if antwort.status_code == 409:
            return MarkdownCraftFehler("konflikt", "In diesem Ordner liegt noch etwas. Es wurde nichts gelöscht.", status=409)
        if antwort.status_code in (413, 422):
            return MarkdownCraftFehler("unbekannt", "Die Vertonung nimmt das nicht an. Es wurde nichts geändert.", status=422)
        return MarkdownCraftFehler("unbekannt", "Die Vertonung meldet gerade einen Fehler. Versuch es gleich noch einmal.", status=503)

    def _stumm(self, f: httpx.HTTPError) -> MarkdownCraftFehler:
        return MarkdownCraftFehler("unbekannt", f"Die Vertonung ist gerade nicht erreichbar ({ursache(f)}).", status=503)

    async def _rufen(self, methode: str, weg: str, **mehr: Any) -> httpx.Response:
        if not self.eingerichtet:
            raise MarkdownCraftFehler("nicht_gefunden", self._nicht_eingerichtet(), status=404)
        try:
            antwort = await self.client().request(methode, weg, **mehr)
        except httpx.HTTPError as f:
            raise self._stumm(f) from f
        if antwort.status_code >= 400:
            raise self._ablehnung(antwort, f"{methode} {weg.split('/')[1]}")
        return antwort

    @staticmethod
    def _als[M: BaseModel](modell: type[M], antwort: httpx.Response) -> M:
        try:
            return modell.model_validate_json(antwort.content)
        except ValidationError as f:
            log.warning("Tonnotizen: Antwort der Vertonung unlesbar: %s Fehler", f.error_count())
            raise MarkdownCraftFehler("unbekannt", "Die Antwort der Vertonung lässt sich nicht lesen.", status=502) from f

    async def _pruefen(self) -> AnbindungInfo:
        try:
            antwort = await self.client().get("/notizen", params={"anzahl": 1}, timeout=self._pruefzeit)
        except httpx.HTTPError as f:
            return self._stand(False, False, f"Die Vertonung antwortet nicht ({ursache(f)}). Neue Aufnahmen bleiben auf dem Gerät und werden nachgereicht.")
        if antwort.status_code in (401, 403):
            return self._stand(True, False, "Die Vertonung kennt MarkdownCraft nicht. Prüf den App-Schlüssel der Cloud (MARKDOWNCRAFT_CLOUD_SCHLUESSEL).")
        if antwort.status_code == 404:
            return self._stand(True, False, "Diese Vertonung kennt noch keine Notizen. Bring sie auf den neuesten Stand.")
        if antwort.status_code != 200:
            return self._stand(False, False, f"Die Vertonung meldet einen Fehler (Status {antwort.status_code}). Neue Aufnahmen bleiben auf dem Gerät und werden nachgereicht.")
        try:
            liste = Liste.model_validate_json(antwort.content)
        except ValidationError:
            return self._stand(False, False, "Unter dieser Adresse antwortet keine Vertonung. Prüf MARKDOWNCRAFT_VERTONUNG_ADRESSE.")
        return self._stand(True, True, f"Bereit. {liste.alle} {'Notiz' if liste.alle == 1 else 'Notizen'} in der Vertonung.")

    # --- Lesen ------------------------------------------------------------------------------------------------------

    async def liste(self, ordner: str | None, suche: str, ab: int, anzahl: int) -> Liste:
        wahl: dict[str, str | int] = {"suche": suche, "ab": ab, "anzahl": anzahl}
        if ordner is not None:
            wahl["ordner"] = ordner
        return self._als(Liste, await self._rufen("GET", "/notizen", params=wahl))

    async def notiz(self, notiz_id: UUID) -> Tonnotiz:
        return self._als(Tonnotiz, await self._rufen("GET", f"/notizen/{notiz_id}"))

    async def mit_text(self, notiz_id: UUID) -> MitText:
        notiz = await self.notiz(notiz_id)
        if notiz.transkript_id is None:
            return MitText(notiz=notiz)
        antwort = await self._rufen("GET", f"/transkripte/{notiz.transkript_id}")
        try:
            t = antwort.json()["transkript"]
            namen = {s["kennung"]: s["name"] for s in t.get("sprecher", [])}
            abschnitte = [
                Abschnitt(start=s["start"], ende=s["ende"], text=s["text"], sprecher=namen.get(s.get("sprecher")))
                for s in t["segmente"]
            ]
        except (ValueError, KeyError, TypeError) as f:
            raise MarkdownCraftFehler("unbekannt", "Der Text dieser Tonnotiz lässt sich nicht lesen.", status=502) from f
        return MitText(notiz=notiz, abschnitte=abschnitte)

    async def ton(self, notiz_id: UUID, bereich: str | None) -> StreamingResponse:
        """Der Ton zum Abspielen, gestreamt und mit Bereichen."""
        if not self.eingerichtet:
            raise MarkdownCraftFehler("nicht_gefunden", self._nicht_eingerichtet(), status=404)
        client = self.client()
        # ungepackt anfordern: Längen und Bereiche gelten für die Bytes, die hier durchgehen
        kopf = {"Accept-Encoding": "identity", **({"Range": bereich} if bereich else {})}
        anfrage = client.build_request("GET", f"/inhalt/aufnahmen/{notiz_id}/ton", headers=kopf, timeout=self._hochladezeit)
        try:
            antwort = await client.send(anfrage, stream=True)
        except httpx.HTTPError as f:
            raise self._stumm(f) from f
        if antwort.status_code not in (200, 206, 416):
            await antwort.aread()
            await antwort.aclose()
            raise self._ablehnung(antwort, "Ton")

        async def stuecke() -> AsyncIterator[bytes]:
            try:
                async for stueck in antwort.aiter_bytes():
                    yield stueck
            finally:
                await antwort.aclose()

        koepfe = {k: antwort.headers[k] for k in TON_KOEPFE if k in antwort.headers}
        return StreamingResponse(stuecke(), status_code=antwort.status_code, headers={**koepfe, "cache-control": "private, no-cache"})

    async def wellenform(self, notiz_id: UUID) -> list[int]:
        werte = (await self._rufen("GET", f"/inhalt/aufnahmen/{notiz_id}/wellenform", timeout=self._hochladezeit)).json()
        return [int(w) for w in werte if isinstance(w, int | float)] if isinstance(werte, list) else []

    # --- Aufnehmen --------------------------------------------------------------------------------------------------

    async def _rumpf(self, request: Request) -> AsyncIterator[bytes]:
        gelesen = 0
        async for stueck in request.stream():
            gelesen += len(stueck)
            if gelesen > self._hoechstens:
                raise self._zu_gross()
            yield stueck

    def _zu_gross(self) -> MarkdownCraftFehler:
        return zu_gross(self._hoechstens, meldung="Die Aufnahme ist größer als {mb} MB. Sie bleibt auf dem Gerät.")

    def _vorab(self, request: Request) -> dict[str, str]:
        laenge = request.headers.get("content-length", "")
        if laenge.isdigit() and int(laenge) > self._hoechstens:
            raise self._zu_gross()
        return {"Content-Type": request.headers.get("content-type") or "application/octet-stream"}

    async def _schon_da(self, name: str, groesse: str | None) -> Tonnotiz | None:
        """Kam die Aufnahme beim ersten Versuch schon an, nur die Antwort nicht? Gleicher Name und gleiche Größe."""
        stamm = name.rpartition(".")[0] or name
        for n in (await self.liste(None, stamm, 0, 50)).eintraege:
            if groesse and n.groesse == int(groesse) and n.name == stamm:
                return n
        return None

    async def aufnehmen(self, request: Request, name: str, ordner: str, wiederholt: bool) -> Aufgenommen:
        kopf = self._vorab(request)
        laenge = request.headers.get("content-length", "")
        da = await self._schon_da(name, laenge if laenge.isdigit() else None) if wiederholt else None
        if da is None:
            antwort = await self._rufen("POST", "/aufnahmen", params={"name": name, "ordner": ordner}, content=self._rumpf(request), headers=kopf, timeout=self._hochladezeit)
            try:
                notiz_id = UUID(antwort.json()["id"])
            except (ValueError, KeyError, TypeError) as f:
                raise MarkdownCraftFehler("unbekannt", "Die Antwort der Vertonung lässt sich nicht lesen.", status=502) from f
            da = await self.notiz(notiz_id)
        if da.transkript_id is not None or da.auftrag is not None:
            return Aufgenommen(notiz=da)
        try:
            return Aufgenommen(notiz=await self.transkribieren(da.id))
        except MarkdownCraftFehler as f:
            log.warning("Tonnotizen: Transkribieren nicht bestellt: %s", f)
            return Aufgenommen(notiz=da, hinweis="Die Aufnahme ist gespeichert, der Text fehlt noch.")

    async def weiter(self, request: Request, notiz_id: UUID, name: str) -> Tonnotiz:
        kopf = self._vorab(request)
        await self._rufen("POST", f"/aufnahmen/{notiz_id}/fortsetzen", params={"name": name}, content=self._rumpf(request), headers=kopf, timeout=self._hochladezeit)
        return await self.notiz(notiz_id)

    async def transkribieren(self, notiz_id: UUID) -> Tonnotiz:
        await self._rufen("POST", "/transkribieren", json={"quelle_id": str(notiz_id)})
        return await self.notiz(notiz_id)

    # --- Verwalten --------------------------------------------------------------------------------------------------

    async def aendern(self, notiz_id: UUID, a: Aenderung) -> Tonnotiz:
        return self._als(Tonnotiz, await self._rufen("PATCH", f"/notizen/{notiz_id}", json=a.model_dump(exclude_none=True)))

    async def loeschen(self, notiz_id: UUID) -> None:
        """In den Papierkorb der Cloud, Ton und Text zusammen."""
        notiz = await self.notiz(notiz_id)
        if notiz.art == "text":
            await self._rufen("DELETE", f"/transkripte/{notiz_id}")
        else:
            await self._rufen("DELETE", f"/aufnahmen/{notiz_id}", params={"mit_transkripten": "true"})

    def wege(self) -> APIRouter:
        r = APIRouter(tags=["anbindungen"])
        t = self

        @r.get("/liste", response_model=Liste)
        async def liste(ordner: str | None = None, suche: str = Query("", max_length=200), ab: int = Query(0, ge=0), anzahl: int = Query(50, ge=1, le=200)) -> Liste:
            """Neueste zuerst; ohne `ordner` alle, mit leerem die ohne Ordner."""
            return await t.liste(ordner, suche, ab, anzahl)

        @r.get("/notiz/{notiz_id}", response_model=MitText)
        async def notiz(notiz_id: UUID) -> MitText:
            """Eine Notiz mit ihrem Text; `abschnitte` leer: noch kein Text."""
            return await t.mit_text(notiz_id)

        @r.get("/notiz/{notiz_id}/ton", response_class=StreamingResponse)
        async def ton(notiz_id: UUID, request: Request) -> StreamingResponse:
            return await t.ton(notiz_id, request.headers.get("range"))

        @r.get("/notiz/{notiz_id}/wellenform", response_model=list[int])
        async def wellenform(notiz_id: UUID) -> list[int]:
            return await t.wellenform(notiz_id)

        @r.post("/aufnehmen", status_code=201, response_model=Aufgenommen)
        async def aufnehmen(request: Request, name: str = Query(min_length=1, max_length=200), ordner: str = Query("", max_length=300), wiederholt: bool = False) -> Aufgenommen:
            """Rumpf ist der Ton; nach dem Ablegen bestellt der Dienst gleich den Text."""
            return await t.aufnehmen(request, name, ordner, wiederholt)

        @r.post("/notiz/{notiz_id}/weiter", status_code=201, response_model=Tonnotiz)
        async def weiter(notiz_id: UUID, request: Request, name: str = Query(min_length=1, max_length=200)) -> Tonnotiz:
            return await t.weiter(request, notiz_id, name)

        @r.post("/notiz/{notiz_id}/transkribieren", status_code=201, response_model=Tonnotiz)
        async def transkribieren(notiz_id: UUID) -> Tonnotiz:
            return await t.transkribieren(notiz_id)

        @r.patch("/notiz/{notiz_id}", response_model=Tonnotiz)
        async def aendern(notiz_id: UUID, a: Aenderung) -> Tonnotiz:
            return await t.aendern(notiz_id, a)

        @r.delete("/notiz/{notiz_id}", status_code=204)
        async def loeschen(notiz_id: UUID) -> Response:
            await t.loeschen(notiz_id)
            return Response(status_code=204)

        @r.put("/notiz/{notiz_id}/verwendung", response_model=list[Verwendung])
        async def verwendung(notiz_id: UUID, e: VerwendungEingabe) -> list[Verwendung]:
            """Alle Seiten in MarkdownCraft, in denen die Notiz steht; leer: keine mehr."""
            antwort = await t._rufen("PUT", f"/notizen/{notiz_id}/verwendung", json=e.model_dump())
            return [Verwendung.model_validate(v) for v in antwort.json()]

        @r.post("/ordner", status_code=201, response_model=OrdnerEingabe)
        async def ordner_anlegen(e: OrdnerEingabe) -> OrdnerEingabe:
            return t._als(OrdnerEingabe, await t._rufen("POST", "/notizen/ordner", json=e.model_dump()))

        @r.delete("/ordner", status_code=204)
        async def ordner_loeschen(ordner: str = Query(min_length=1, max_length=300)) -> Response:
            """Nur ein leerer Ordner."""
            await t._rufen("DELETE", "/notizen/ordner", params={"ordner": ordner})
            return Response(status_code=204)

        return r
