"""Verwaltung der Schlüssel unter `/api/v1/zugaenge`, für die Oberfläche von MarkdownCraft (Einstellungen, Anbindungen).

Die Wege gelten wie alle übrigen der App (der Proxy lässt nur angemeldete Geräte durch); ein Schlüssel für Programme
kommt hier nie hinein (`Torwache`). Der Wert eines Schlüssels steht nur in der Antwort auf das Anlegen. Lassen sich die
Schlüssel nicht lesen, antworten Liste, Anlegen, Umbenennen und Widerrufen mit 503 und sagen, wo die Datei liegt;
`/zustand` meldet dasselbe ohne Fehler."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request, Response
from pydantic import BaseModel, Field

from ..bereiche import Bereichsverwaltung
from ..fehler import MarkdownCraftFehler
from .protokoll import Zugriff
from .pruefung import Zugang, zugang_von
from .schluessel import NAME_HOECHSTENS, Recht, Schluessel, ZugangZustand

PROTOKOLL_HOECHSTENS = 500


class SchluesselAnlegen(BaseModel):
    name: str = Field(min_length=1, max_length=NAME_HOECHSTENS)
    rechte: list[Recht] = Field(min_length=1)
    bereiche: list[str] | None = None
    """Erlaubte Bereiche; None heißt alle, auch später angelegte."""


class SchluesselUmbenennen(BaseModel):
    name: str = Field(min_length=1, max_length=NAME_HOECHSTENS)


class NeuerSchluessel(BaseModel):
    schluessel: Schluessel
    wert: str
    """Der Wert des Schlüssels; nur in dieser Antwort, danach kennt ihn der Dienst nicht mehr."""


ZugangDep = Annotated[Zugang, Depends(zugang_von)]


def _verwaltung(request: Request) -> Bereichsverwaltung:
    return request.app.state.verwaltung


VerwaltungDep = Annotated[Bereichsverwaltung, Depends(_verwaltung)]

router = APIRouter(prefix="/api/v1/zugaenge", tags=["zugang"])


@router.get("/zustand", response_model=ZugangZustand, response_model_exclude_none=True)
async def zustand(z: ZugangDep) -> ZugangZustand:
    """Ob die Schlüssel gelten; sonst die Meldung mit dem Ort der Datei. Die Karte zeigt das als Lampe."""
    return z.bund.zustand()


@router.get("", response_model=list[Schluessel])
async def schluessel_auflisten(z: ZugangDep) -> list[Schluessel]:
    return z.bund.liste()


@router.post("", response_model=NeuerSchluessel, status_code=201)
async def schluessel_anlegen(anfrage: SchluesselAnlegen, z: ZugangDep, v: VerwaltungDep, antwort: Response) -> NeuerSchluessel:
    if anfrage.bereiche is not None:
        bekannt = {b.id for b in await v.alle()}
        fremd = sorted(set(anfrage.bereiche) - bekannt)
        if fremd:
            raise MarkdownCraftFehler(
                "ungueltiger_name",
                f"Diese Bereiche gibt es nicht: {', '.join(fremd)}. Es ist kein Schlüssel entstanden.",
            )
    schluessel, wert = z.bund.anlegen(anfrage.name, anfrage.rechte, anfrage.bereiche)
    antwort.headers["Cache-Control"] = "no-store"
    return NeuerSchluessel(schluessel=schluessel, wert=wert)


@router.post("/{kennung}/umbenennen", response_model=Schluessel)
async def schluessel_umbenennen(kennung: str, anfrage: SchluesselUmbenennen, z: ZugangDep) -> Schluessel:
    return z.bund.umbenennen(kennung, anfrage.name)


@router.post("/{kennung}/widerrufen", response_model=Schluessel)
async def schluessel_widerrufen(kennung: str, z: ZugangDep) -> Schluessel:
    return z.bund.widerrufen(kennung)


@router.get("/protokoll", response_model=list[Zugriff], response_model_exclude_none=True)
async def protokoll(z: ZugangDep, anzahl: Annotated[int, Query(ge=1, le=PROTOKOLL_HOECHSTENS)] = 100) -> list[Zugriff]:
    return z.protokoll.letzte(anzahl)
