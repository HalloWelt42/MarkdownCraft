"""HTTP-Wege für andere Programme unter `/api/v1/programme`, jeder nur mit gültigem Schlüssel.

Suchwörter gehen im Rumpf (POST), nicht in der Adresse: Adressen landen in Zugriffsprotokollen davor. Jeder Rumpf wird
erst nach der Prüfung des Schlüssels gelesen und nur bis zu einer Grenze (`_rumpf`); ein Rumpf als Parameter des Wegs
läse FastAPI vorher und ganz."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request, Response
from pydantic import BaseModel, Field

from ..einstellungen import Einstellungen
from ..rumpf import koerper_lesen
from ..zugang.pruefung import SchluesselDep
from .dienst import BegriffAntwort, BereichKurz, Geschrieben, Programmzugriff, Seite, SeitenKnoten, Suchergebnis
from .kommentare import ZITAT_HOECHSTENS, TEXT_HOECHSTENS, KommentarGeschrieben, Kommentare


class SeiteSchreiben(BaseModel):
    text: str
    fassung: str = Field(min_length=1)
    """Fassung aus dem Lesen; gilt inzwischen eine andere, kommt 409 mit `fassung` zurück."""


class SeiteAnlegen(BaseModel):
    pfad: str = Field(min_length=1)
    text: str


class KommentarNeu(BaseModel):
    zitat: str = Field(min_length=1, max_length=ZITAT_HOECHSTENS)
    """Die Textstelle, wie sie lesbar in der Seite steht (ohne Markdown-Zeichen)."""
    text: str = Field(min_length=1, max_length=TEXT_HOECHSTENS)
    vorkommen: int = Field(1, ge=1, le=1000)
    """Steht das Zitat mehrmals in der Seite: das wievielte (ab 1)."""


class KommentarText(BaseModel):
    text: str = Field(min_length=1, max_length=TEXT_HOECHSTENS)


class KommentarErledigt(BaseModel):
    erledigt: bool = True


class Suche(BaseModel):
    anfrage: str = Field(min_length=1, max_length=500)
    bereich: str | None = None
    """Nur in diesem Bereich; sonst in allen, für die der Schlüssel gilt."""
    anzahl: int = Field(20, ge=1, le=500)


def _zugriff(request: Request) -> Programmzugriff:
    return request.app.state.programme


def _einstellungen(request: Request) -> Einstellungen:
    return request.app.state.einstellungen


ZugriffDep = Annotated[Programmzugriff, Depends(_zugriff)]
PfadQuery = Annotated[str, Query(description="Pfad der Seite im Bereich, etwa Projekte/Plan.md")]

router = APIRouter(prefix="/api/v1/programme", tags=["programme"])


SUCHE_HOECHSTENS_BYTES = 64 * 1024
"""Eine Suche hat höchstens 500 Zeichen Suchwörter; mehr Rumpf braucht sie nie."""
_ZU_GROSS = "Die Anfrage ist größer als {mb} MB. Es hat sich nichts geändert."


async def _rumpf(request: Request, e: Einstellungen) -> bytes:
    return await koerper_lesen(request, e.hoechste_dateigroesse * 2, _ZU_GROSS)


@router.get("/bereiche", response_model=list[BereichKurz])
async def bereiche(s: SchluesselDep, z: ZugriffDep) -> list[BereichKurz]:
    return await z.bereiche(s)


@router.get("/bereiche/{bereich_id}/seiten", response_model=list[SeitenKnoten], response_model_exclude_none=True)
async def seitenbaum(bereich_id: str, s: SchluesselDep, z: ZugriffDep) -> list[SeitenKnoten]:
    return await z.seitenbaum(s, bereich_id)


@router.get("/bereiche/{bereich_id}/seite", response_model=Seite)
async def seite_lesen(bereich_id: str, pfad: PfadQuery, s: SchluesselDep, z: ZugriffDep, antwort: Response) -> Seite:
    seite = await z.seite_lesen(s, bereich_id, pfad)
    antwort.headers["ETag"] = f'"{seite.fassung}"'
    antwort.headers["Cache-Control"] = "no-store"
    return seite


@router.put("/bereiche/{bereich_id}/seite", response_model=Geschrieben)
async def seite_schreiben(bereich_id: str, pfad: PfadQuery, request: Request, s: SchluesselDep, z: ZugriffDep) -> Geschrieben:
    anfrage = SeiteSchreiben.model_validate_json(await _rumpf(request, _einstellungen(request)))
    return await z.seite_schreiben(s, bereich_id, pfad, anfrage.text, anfrage.fassung)


@router.post("/bereiche/{bereich_id}/seiten", response_model=Geschrieben, status_code=201)
async def seite_anlegen(bereich_id: str, request: Request, s: SchluesselDep, z: ZugriffDep) -> Geschrieben:
    anfrage = SeiteAnlegen.model_validate_json(await _rumpf(request, _einstellungen(request)))
    return await z.seite_anlegen(s, bereich_id, anfrage.pfad, anfrage.text)


@router.get("/bereiche/{bereich_id}/begriffe", response_model=list[BegriffAntwort])
async def begriffe(bereich_id: str, s: SchluesselDep, z: ZugriffDep) -> list[BegriffAntwort]:
    return await z.begriffe(s, bereich_id)


@router.post("/suche", response_model=Suchergebnis, response_model_exclude_none=True)
async def suchen(request: Request, s: SchluesselDep, z: ZugriffDep) -> Suchergebnis:
    anfrage = Suche.model_validate_json(await koerper_lesen(request, SUCHE_HOECHSTENS_BYTES, _ZU_GROSS))
    return await z.suchen(s, anfrage.anfrage, anfrage.bereich, anfrage.anzahl)


# ---- Kommentare ----


@router.get("/bereiche/{bereich_id}/kommentare", response_model=Kommentare, response_model_exclude_none=True)
async def kommentare(bereich_id: str, pfad: PfadQuery, s: SchluesselDep, z: ZugriffDep) -> Kommentare:
    return await z.kommentare(s, bereich_id, pfad)


@router.post("/bereiche/{bereich_id}/kommentare", response_model=KommentarGeschrieben, status_code=201)
async def kommentar_anlegen(bereich_id: str, pfad: PfadQuery, request: Request, s: SchluesselDep, z: ZugriffDep) -> KommentarGeschrieben:
    anfrage = KommentarNeu.model_validate_json(await koerper_lesen(request, SUCHE_HOECHSTENS_BYTES, _ZU_GROSS))
    return await z.kommentar_anlegen(s, bereich_id, pfad, anfrage.zitat, anfrage.text, anfrage.vorkommen)


@router.post("/bereiche/{bereich_id}/kommentare/{kennung}/antworten", response_model=KommentarGeschrieben, status_code=201)
async def kommentar_antworten(
    bereich_id: str, kennung: str, pfad: PfadQuery, request: Request, s: SchluesselDep, z: ZugriffDep
) -> KommentarGeschrieben:
    anfrage = KommentarText.model_validate_json(await koerper_lesen(request, SUCHE_HOECHSTENS_BYTES, _ZU_GROSS))
    return await z.kommentar_antworten(s, bereich_id, pfad, kennung, anfrage.text)


@router.patch("/bereiche/{bereich_id}/kommentare/{kennung}", response_model=KommentarGeschrieben)
async def kommentar_bearbeiten(
    bereich_id: str, kennung: str, pfad: PfadQuery, request: Request, s: SchluesselDep, z: ZugriffDep
) -> KommentarGeschrieben:
    anfrage = KommentarText.model_validate_json(await koerper_lesen(request, SUCHE_HOECHSTENS_BYTES, _ZU_GROSS))
    return await z.kommentar_bearbeiten(s, bereich_id, pfad, kennung, anfrage.text)


@router.put("/bereiche/{bereich_id}/kommentare/{kennung}/erledigt", response_model=KommentarGeschrieben)
async def kommentar_erledigen(
    bereich_id: str, kennung: str, pfad: PfadQuery, request: Request, s: SchluesselDep, z: ZugriffDep
) -> KommentarGeschrieben:
    anfrage = KommentarErledigt.model_validate_json(await koerper_lesen(request, SUCHE_HOECHSTENS_BYTES, _ZU_GROSS) or b"{}")
    return await z.kommentar_erledigen(s, bereich_id, pfad, kennung, anfrage.erledigt)
