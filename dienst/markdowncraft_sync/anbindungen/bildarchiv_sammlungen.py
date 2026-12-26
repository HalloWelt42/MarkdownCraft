"""Sammlungen von Bildarchiv für das Malen: eigene Sammlung zum Hineinlegen, alle anderen zum Herausholen.

Wege unter `/api/v1/anbindungen/bildarchiv`, zusätzlich zu denen der Dienstkarten:
- `GET /sammlungen`: die eigene zuerst (auch wenn es sie noch nicht gibt), dann alle anderen ohne die geschützten,
- `GET /bilder?sammlung=&q=&seite=`: Bilder einer Sammlung oder aus allen, die neuesten zuerst, mit Suchwort nach Passung,
- `GET /original/{id}?zweck=einsetzen|ansehen`: die Datei in voller Größe,
- `POST /ablegen?name=&eigenes=`: legt das Bild im Rumpf in die eigene Sammlung und legt sie beim ersten Mal an.

Welche Bilder in ein anderes Bild dürfen, entscheidet Bildarchiv selbst: `einsetzen` fragt den Weg für andere Apps, der
fremde Bilder ohne Freigabe ablehnt. `ansehen` (Referenz neben der Leinwand) geht mit jedem Bild. Geschützte Bilder
liefert Bildarchiv anderen Apps nie. Denselben Inhalt legt Bildarchiv nur einmal ab, ein zweiter Versuch schadet also nicht.
"""

from __future__ import annotations

import json
from typing import TYPE_CHECKING, Annotated, Literal

import httpx
from fastapi import APIRouter, Query, Request, Response
from pydantic import BaseModel

from ..fehler import MarkdownCraftFehler, zu_gross
from ..rumpf import koerper_lesen
from .dienstkarten import detail_aus, einzeilig, format_aus, json_oder_none, ursache, zahl

if TYPE_CHECKING:
    from .bildarchiv import Bildarchiv

JE_SEITE = 40
NAME_HOECHSTENS = 120
SAMMLUNG_HOECHSTENS = 80
BILDARTEN = ("image/png", "image/jpeg", "image/webp", "image/svg+xml")
BESCHREIBUNG = "Bilder aus der Malerei von MarkdownCraft"
NICHTS_ABGELEGT = "Es wurde nichts abgelegt."
ZU_GROSS_ABLEGEN = f"Das Bild ist größer als {{mb}} MB. {NICHTS_ABGELEGT}"
ZU_GROSS_HOLEN = "Das Bild ist größer als {mb} MB. Es wurde nichts eingesetzt."
Zweck = Literal["einsetzen", "ansehen"]


class Sammlung(BaseModel):
    name: str
    anzahl: int
    eigen: bool = False
    """Die Sammlung, in die MarkdownCraft Bilder legt."""


class SammlungsBild(BaseModel):
    id: str
    titel: str
    breite: int | None = None
    hoehe: int | None = None
    format: str | None = None
    frei: bool
    """Darf in ein anderes Bild; sonst nur zum Ansehen."""


class BilderSeite(BaseModel):
    eintraege: list[SammlungsBild]
    gesamt: int
    seite: int
    je_seite: int


def sammlungsbild(roh: object) -> SammlungsBild | None:
    if not isinstance(roh, dict) or not isinstance(roh.get("id"), str):
        return None
    datei = einzeilig(roh.get("datei"))
    return SammlungsBild(
        id=roh["id"].lower(),
        titel=einzeilig(roh.get("titel")) or datei or roh["id"],
        breite=zahl(roh.get("breite")),
        hoehe=zahl(roh.get("hoehe")),
        format=format_aus(datei),
        frei=roh.get("frei") is True,
    )


class Sammlungen:
    """Lesen und Ablegen in Sammlungen; Anmeldung, Zustand und Meldungen kommen von der Anbindung."""

    def __init__(self, vault: Bildarchiv, *, eigene: str, hoechstens: int, zeitgrenze_s: float) -> None:
        self._vault = vault
        self.eigene = eigene
        self.hoechstens = hoechstens
        self._zeit = httpx.Timeout(zeitgrenze_s)

    async def _fragen(self, methode: str, pfad: str, folge: str, **weiter: object) -> httpx.Response:
        await self._vault._bereit()
        try:
            return await self._vault.client().request(methode, pfad, timeout=self._zeit, **weiter)  # type: ignore[arg-type]
        except httpx.HTTPError as f:
            raise MarkdownCraftFehler("abgebrochen", f"Bildarchiv ist gerade nicht erreichbar ({ursache(f)}). {folge}", status=503) from f

    def _fehler(self, antwort: httpx.Response, folge: str) -> MarkdownCraftFehler:
        if antwort.status_code == 401 or antwort.is_redirect:
            meldung = self._vault._abgewiesen()
            self._vault.nicht_bereit(meldung)
            return MarkdownCraftFehler("keine_berechtigung", meldung, status=403)
        grund = einzeilig(detail_aus(antwort)) or f"Fehler {antwort.status_code}"
        meldung = f"Bildarchiv meldet: {grund.rstrip('.')}. {folge}"
        if antwort.status_code == 403:
            return MarkdownCraftFehler("keine_berechtigung", meldung, status=403)
        if antwort.status_code == 404:
            return MarkdownCraftFehler("nicht_gefunden", meldung, status=404)
        return MarkdownCraftFehler("unbekannt", meldung, status=502)

    async def _alle(self, folge: str) -> list[dict[str, object]]:
        antwort = await self._fragen("GET", "/api/v1/sammlungen", folge)
        daten = json_oder_none(antwort)
        if antwort.status_code != 200 or not isinstance(daten, list):
            raise self._fehler(antwort, folge)
        return [s for s in daten if isinstance(s, dict) and isinstance(s.get("name"), str)]

    def _ist_eigene(self, name: object) -> bool:
        return isinstance(name, str) and name.casefold() == self.eigene.casefold()

    async def liste(self) -> list[Sammlung]:
        offen = [s for s in await self._alle("Die Sammlungen fehlen deshalb.") if not s.get("schutz")]
        alle = [Sammlung(name=str(s["name"]), anzahl=zahl(s.get("anzahl")) or 0, eigen=self._ist_eigene(s["name"])) for s in offen]
        if not any(s.eigen for s in alle):
            alle.append(Sammlung(name=self.eigene, anzahl=0, eigen=True))
        return sorted(alle, key=lambda s: (not s.eigen, s.name.casefold()))

    async def bilder(self, sammlung: str, text: str, seite: int) -> BilderSeite:
        params: dict[str, object] = {"seite": seite, "je_seite": JE_SEITE, "ordnung": "passung" if text else "neu"}
        if text:
            params["q"] = text
        if sammlung:
            params["sammlung"] = sammlung
        folge = "Die Bilder fehlen deshalb."
        antwort = await self._fragen("GET", "/api/v1/bilder", folge, params=params)
        daten = json_oder_none(antwort)
        if antwort.status_code != 200 or not isinstance(daten, dict):
            raise self._fehler(antwort, folge)
        eintraege = daten.get("eintraege")
        gelesen = [b for b in map(sammlungsbild, eintraege if isinstance(eintraege, list) else []) if b]
        return BilderSeite(eintraege=gelesen, gesamt=zahl(daten.get("gesamt")) or 0, seite=seite, je_seite=JE_SEITE)

    async def original(self, kennung: str, zweck: Zweck) -> tuple[bytes, str]:
        folge = "Es wurde nichts eingesetzt."
        pfad = f"/api/v1/einfuegen/{kennung}/datei" if zweck == "einsetzen" else f"/api/v1/inhalt/bild/{kennung}"
        await self._vault._bereit()
        try:
            async with self._vault.client().stream("GET", pfad, headers={"Accept": "image/*"}, timeout=self._zeit) as antwort:
                art = antwort.headers.get("content-type", "").split(";")[0].strip()
                if antwort.status_code != 200 or not art.startswith("image/"):
                    await antwort.aread()
                    raise self._fehler(antwort, folge)
                teile, gelesen = [], 0
                async for teil in antwort.aiter_bytes():
                    gelesen += len(teil)
                    if gelesen > self.hoechstens:
                        raise zu_gross(self.hoechstens, meldung=ZU_GROSS_HOLEN)
                    teile.append(teil)
                return b"".join(teile), art
        except httpx.HTTPError as f:
            raise MarkdownCraftFehler("abgebrochen", f"Bildarchiv ist gerade nicht erreichbar ({ursache(f)}). {folge}", status=503) from f

    async def ablegen(self, inhalt: bytes, art: str, name: str, eigenes: bool) -> SammlungsBild:
        if not inhalt or art not in BILDARTEN:
            raise MarkdownCraftFehler("ungueltiger_name", f"Das ist kein Bild, das Bildarchiv annimmt. {NICHTS_ABGELEGT}", status=422)
        # Erst die Sammlung, dann das Bild: Fehlt sie, soll kein Bild ohne Zuordnung liegen bleiben.
        sammlung = await self._eigene_sicher()
        herkunft = {"stufe": "eigenes-foto" if eigenes else "ungeklaert"}
        antwort = await self._fragen(
            "POST", "/api/v1/bilder", NICHTS_ABGELEGT, files={"datei": (name, inhalt, art)}, data={"herkunft": json.dumps(herkunft)}
        )
        daten = json_oder_none(antwort)
        angaben = daten.get("angaben") if isinstance(daten, dict) else None
        bild = sammlungsbild({**angaben, "frei": daten.get("frei")}) if isinstance(angaben, dict) and isinstance(daten, dict) else None
        if antwort.status_code not in (200, 201) or bild is None:
            raise self._fehler(antwort, NICHTS_ABGELEGT)
        folge = f"Das Bild liegt in Bildarchiv, aber noch nicht in der Sammlung {sammlung}."
        zuordnung = await self._fragen("POST", f"/api/v1/bilder/{bild.id}/sammlungen", folge, json={"name": sammlung, "drin": True})
        if zuordnung.status_code != 200:
            raise self._fehler(zuordnung, folge)
        return bild

    async def _eigene_sicher(self) -> str:
        """Name der eigenen Sammlung, so wie Bildarchiv ihn schreibt; legt sie an, wenn es sie noch nicht gibt."""
        da = next((s for s in await self._alle(NICHTS_ABGELEGT) if self._ist_eigene(s["name"])), None)
        if da is None:
            antwort = await self._fragen("POST", "/api/v1/sammlungen", NICHTS_ABGELEGT, json={"name": self.eigene, "beschreibung": BESCHREIBUNG})
            if antwort.status_code != 201:
                raise self._fehler(antwort, NICHTS_ABGELEGT)
            return self.eigene
        if da.get("art") == "suche":
            raise MarkdownCraftFehler(
                "unbekannt", f"{da['name']} ist in Bildarchiv eine gespeicherte Suche, dort lässt sich nichts hineinlegen. {NICHTS_ABGELEGT}", status=409
            )
        return str(da["name"])

    def wege(self, r: APIRouter) -> None:
        sammlungen = self

        @r.get("/sammlungen", response_model=list[Sammlung])
        async def liste() -> list[Sammlung]:
            """Alle offenen Sammlungen, die eigene zuerst."""
            return await sammlungen.liste()

        @r.get("/bilder", response_model=BilderSeite)
        async def bilder(
            sammlung: Annotated[str, Query(max_length=SAMMLUNG_HOECHSTENS)] = "",
            q: Annotated[str, Query(max_length=200)] = "",
            seite: Annotated[int, Query(ge=1, le=1000)] = 1,
        ) -> BilderSeite:
            """Bilder einer Sammlung; ohne Namen aus allen."""
            return await sammlungen.bilder(sammlung.strip(), " ".join(q.split()), seite)

        @r.get("/original/{kennung}", response_class=Response, responses={200: {"content": {"image/*": {}}}})
        async def original(kennung: str, zweck: Zweck = "einsetzen") -> Response:
            """Die Bilddatei in voller Größe."""
            if not sammlungen._vault.bild_gueltig(kennung):
                raise MarkdownCraftFehler("ungueltiger_name", "Zu dieser Kennung gibt es kein Bild.", status=422)
            daten, art = await sammlungen.original(kennung.lower(), zweck)
            # Als Datei, nie als Seite: Ein SVG aus fremder Quelle darf unter dieser Adresse nichts ausführen.
            kopf = {"Cache-Control": "private, no-store", "Content-Security-Policy": "sandbox; default-src 'none'", "X-Content-Type-Options": "nosniff"}
            return Response(daten, media_type=art, headers=kopf)

        @r.post(
            "/ablegen",
            response_model=SammlungsBild,
            openapi_extra={"requestBody": {"required": True, "content": {a: {"schema": {"type": "string", "format": "binary"}} for a in BILDARTEN}}},
        )
        async def ablegen(
            request: Request, name: Annotated[str, Query(min_length=1, max_length=NAME_HOECHSTENS)], eigenes: bool = False
        ) -> SammlungsBild:
            """Legt das Bild im Rumpf in die eigene Sammlung; `eigenes` ordnet es als eigenes, frei nutzbares Bild ein."""
            inhalt = await koerper_lesen(request, sammlungen.hoechstens, ZU_GROSS_ABLEGEN)
            art = request.headers.get("content-type", "").split(";")[0].strip().lower()
            return await sammlungen.ablegen(inhalt, art, einzeilig(name, NAME_HOECHSTENS) or "bild", eigenes)
