"""Gerätename aus dem Kopf `X-Klartext-Geraet`: einzeilig und gekürzt, für Ereignisse und Protokolle."""

from __future__ import annotations

from typing import Annotated

from fastapi import Depends, Header

GERAET_HOECHSTLAENGE = 80


def geraet_sauber(roh: str | None) -> str | None:
    """Gerätename einzeilig und gekürzt."""
    if not roh:
        return None
    return " ".join(roh.split())[:GERAET_HOECHSTLAENGE] or None


def geraet(x_klartext_geraet: Annotated[str | None, Header()] = None) -> str | None:
    return geraet_sauber(x_klartext_geraet)


GeraetDep = Annotated[str | None, Depends(geraet)]
