"""Anbindungen an andere Dienste im Heimnetz: je Dienst eine Klasse hinter derselben Schnittstelle.

Eine Anbindung kennt ihren Zustand (eingerichtet, erreichbar, bereit), prüft ihn auf Anfrage und bringt bei Bedarf
eigene Wege unter `/api/v1/anbindungen/<kennung>/...` mit. Die Geräte sehen nur diesen Dienst; Schlüssel bleiben hier.
"""

from __future__ import annotations

import asyncio
import time
from abc import ABC, abstractmethod
from datetime import datetime

from fastapi import APIRouter
from pydantic import BaseModel

from ..fehler import MarkdownCraftFehler


class KartenAngebot(BaseModel):
    """Woran die Geräte eine Adresse eines eigenen Dienstes erkennen (Dienstkarten). Genau prüft der Dienst."""

    oberflaeche: str
    """Ursprung der Oberfläche des Dienstes, etwa https://tube.example.org."""
    pfade: list[str]
    """Pfadanfänge, die zu einem Eintrag führen, etwa /watch/."""
    bilder: bool = False
    """Die Einträge sind Bilder, und der Dienst liefert das Original (`POST .../original`)."""


class AnbindungInfo(BaseModel):
    id: str
    name: str
    eingerichtet: bool
    """Adresse und Zugang sind gesetzt."""
    erreichbar: bool
    """Der Dienst antwortet und ist der erwartete."""
    bereit: bool
    """Erreichbar und für MarkdownCraft freigegeben: die Anbindung ist nutzbar."""
    adresse: str
    letzte_pruefung: datetime | None = None
    meldung: str
    """Zustand in Klartext, mit Folge oder nächstem Schritt."""
    extern: bool = False
    """Spricht Dienste außerhalb des Heimnetzes an; die Karte kennzeichnet das."""
    karten: KartenAngebot | None = None
    """Liefert Einträge eines eigenen Dienstes als Karte; sonst None."""


class Anbindung(ABC):
    """Eine Anbindung. `pruefen` fragt den Dienst, `info` nennt den zuletzt geprüften Stand."""

    kennung: str
    name: str
    extern: bool = False
    """Fremddienst außerhalb des Heimnetzes, den nur dieser Dienst anspricht (nie die Geräte, nie eingebettet)."""

    def __init__(self) -> None:
        self._info: AnbindungInfo | None = None
        self._geprueft: float | None = None
        self._sperre = asyncio.Lock()

    @property
    @abstractmethod
    def adresse(self) -> str: ...

    @property
    @abstractmethod
    def eingerichtet(self) -> bool: ...

    @abstractmethod
    async def _pruefen(self) -> AnbindungInfo:
        """Fragt den Dienst; nur aufgerufen, wenn die Anbindung eingerichtet ist."""

    @abstractmethod
    def _nicht_eingerichtet(self) -> str:
        """Meldung, wenn Adresse oder Zugang fehlen: was einzurichten ist."""

    def wege(self) -> APIRouter | None:
        """Eigene Wege unter `/api/v1/anbindungen/<kennung>`; ohne Angabe keine."""
        return None

    def karten_angebot(self) -> KartenAngebot | None:
        """Adressen, aus denen diese Anbindung Karten macht (Dienstkarten); ohne Angabe keine."""
        return None

    async def schliessen(self) -> None:
        """Offene Verbindungen beenden."""

    def info(self) -> AnbindungInfo:
        if self._info is not None:
            return self._info
        if not self.eingerichtet:
            return self._stand(False, False, self._nicht_eingerichtet(), geprueft=False)
        return self._stand(False, False, "Noch nicht geprüft.", geprueft=False)

    def veraltet(self, merken_s: float) -> bool:
        return self._geprueft is None or time.monotonic() - self._geprueft > merken_s

    async def pruefen(self) -> AnbindungInfo:
        """Prüft den Zustand jetzt; gleichzeitige Prüfungen warten auf dieselbe."""
        async with self._sperre:
            info = await self._pruefen() if self.eingerichtet else self.info()
            self._merken(info)
            return info

    def _merken(self, info: AnbindungInfo) -> None:
        self._info = info
        self._geprueft = time.monotonic()

    def _stand(self, erreichbar: bool, bereit: bool, meldung: str, geprueft: bool = True) -> AnbindungInfo:
        return AnbindungInfo(
            id=self.kennung,
            name=self.name,
            eingerichtet=self.eingerichtet,
            erreichbar=erreichbar,
            bereit=bereit,
            adresse=self.adresse,
            letzte_pruefung=datetime.now().astimezone() if geprueft else None,
            meldung=meldung,
            extern=self.extern,
            karten=self.karten_angebot(),
        )


class Anbindungen:
    """Alle Anbindungen des Dienstes; jede erscheint, auch wenn sie nicht eingerichtet ist (Karte zum Einrichten)."""

    def __init__(self, liste: list[Anbindung], merken_s: float) -> None:
        self.liste = liste
        self.merken_s = merken_s

    def nach(self, kennung: str) -> Anbindung:
        for a in self.liste:
            if a.kennung == kennung:
                return a
        raise MarkdownCraftFehler("nicht_gefunden", f"Eine Anbindung {kennung!r} gibt es nicht. Es wurde nichts geändert.")

    async def zustaende(self) -> list[AnbindungInfo]:
        """Zustand aller Anbindungen; was älter ist als `merken_s`, wird neu geprüft."""
        return list(
            await asyncio.gather(*(a.pruefen() if a.veraltet(self.merken_s) else _sofort(a.info()) for a in self.liste))
        )

    async def schliessen(self) -> None:
        for a in self.liste:
            await a.schliessen()


async def _sofort(info: AnbindungInfo) -> AnbindungInfo:
    return info
