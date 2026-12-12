"""Wege `/api/v1/anbindungen`: Liste mit Zustand, Prüfen auf Wunsch und die eigenen Wege jeder Anbindung."""

from __future__ import annotations

from fastapi import APIRouter

from .basis import AnbindungInfo, Anbindungen


def anbindungs_wege(anbindungen: Anbindungen) -> APIRouter:
    r = APIRouter(prefix="/api/v1/anbindungen", tags=["anbindungen"])

    @r.get("", response_model=list[AnbindungInfo])
    async def auflisten() -> list[AnbindungInfo]:
        """Alle Anbindungen; ein Zustand, der älter ist als MARKDOWNCRAFT_ZUSTAND_MERKEN_S, wird neu geprüft."""
        return await anbindungen.zustaende()

    @r.post("/{kennung}/pruefen", response_model=AnbindungInfo)
    async def pruefen(kennung: str) -> AnbindungInfo:
        """Zustand sofort neu prüfen (Knopf "Prüfen" der Einrichtungskarte)."""
        return await anbindungen.nach(kennung).pruefen()

    for a in anbindungen.liste:
        eigene = a.wege()
        if eigene is not None:
            r.include_router(eigene, prefix=f"/{a.kennung}")
    return r
