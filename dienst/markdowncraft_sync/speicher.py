"""Schnittstelle eines Speichers, in dem Bereiche liegen (Cloud, Ordner auf dem NAS).

Ein Speicher kennt nur Dateien, Ordner und Fassungen. Sperren, Zusammenführen und Ereignisse an die Geräte
liegen darüber in bereiche.py und gelten für jeden Speicher gleich.

Änderungen von außen laufen in zwei Schritten: `aenderungen_folgen` liefert Anstöße (Journal-Einträge,
Abfragetakte) ohne den Speicher zu verändern; `abgleichen` läuft unter der Sperre des Bereichs, vergleicht mit
dem bekannten Stand und gibt nur zurück, was nicht vom Dienst selbst stammt. Eigene Schreibvorgänge stehen dann
schon im bekannten Stand und werden so nie doppelt gemeldet.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from collections.abc import AsyncIterator
from typing import Literal

from pydantic import BaseModel, Field

from .ereignisse import EreignisArt

PapierkorbArt = Literal["cloud", "ordner"]
"""Wohin ein gelöschter Bereich geht: Papierkorb der Cloud oder `<wurzel>/.klartext/papierkorb` im Ordner."""


class SpeicherInfo(BaseModel):
    id: str
    name: str
    erreichbar: bool
    meldung: str
    fremd: bool = False
    """Gehört einer anderen App: Geräte bieten ihn nirgends an, geöffnet wird er nur über eine Adresse von dort."""


class BereichInfo(BaseModel):
    id: str
    """Kennung im Speicher (ohne Vorsilbe des Speichers)."""
    name: str


class Eintrag(BaseModel):
    pfad: str
    name: str
    art: Literal["datei", "ordner"]
    groesse: int
    geaendert: int
    """Millisekunden seit 1970."""
    fassung: str | None = None


class Gelesen(BaseModel):
    daten: bytes
    fassung: str


class GelesenesStueck(Gelesen):
    """Ein Stück einer Datei ( Kopf einer Handschrift-Notiz, große Dateien) samt Größe der ganzen."""

    groesse: int


class AenderungVonAussen(BaseModel):
    art: EreignisArt
    pfad: str
    nach: str | None = None


class Mitnahme(BaseModel):
    """Was das Löschen eines Bereichs außerhalb des Bereichs mitnimmt (Links anderer Apps, Begleitdateien)."""

    pfad: str
    art: Literal["verweis", "begleiter"]


class BereichFolgen(BaseModel):
    """Was nur der Speicher über das Löschen eines Bereichs weiß; den Inhalt liefert `baum`."""

    ort: str
    """Wo der Bereich liegt, etwa `Apps/MarkdownCraft/Notizen` oder der Ordner auf dem NAS."""
    papierkorb_art: PapierkorbArt
    papierkorb_ort: str | None = None
    """Ordner des Papierkorbs, wenn er ein Ort im Dateisystem ist."""
    mitgenommen: list[Mitnahme] = Field(default_factory=list)
    verborgen: int = 0
    """So viele Mitnahmen mehr, die MarkdownCraft nicht sehen darf."""


class BereichImPapierkorb(BaseModel):
    id: str
    """Kennung im Speicher (ohne Vorsilbe des Speichers); bleibt beim Wiederherstellen gleich."""
    name: str
    geloescht: int
    """Millisekunden seit 1970."""
    ort: str


class StandVeraltet(Exception):
    """Die Datei hat nicht mehr die erwartete Fassung (oder gibt es schon, obwohl sie neu sein sollte)."""


class Speicher(ABC):
    kennung: str
    """Kurzname in Bereichskennungen und in GET /speicher, etwa "cloud" oder "nas"."""
    name: str

    async def starten(self) -> None:
        return None

    async def schliessen(self) -> None:
        return None

    @abstractmethod
    async def zustand(self) -> SpeicherInfo: ...

    # ---- Bereiche ----

    @abstractmethod
    async def bereiche(self) -> list[BereichInfo]: ...

    @abstractmethod
    async def bereich_anlegen(self, name: str) -> BereichInfo: ...

    @abstractmethod
    async def bereich_umbenennen(self, bereich: str, name: str) -> BereichInfo: ...

    @abstractmethod
    async def bereich_da(self, bereich: str) -> bool:
        """Gibt es den Bereich noch? Ist der Speicher gerade nicht erreichbar, scheitert es (MarkdownCraftFehler)."""

    @abstractmethod
    async def bereich_folgen(self, bereich: str) -> BereichFolgen: ...

    @abstractmethod
    async def bereich_in_papierkorb(self, bereich: str) -> BereichImPapierkorb:
        """Den ganzen Bereich in den Papierkorb des Speichers; endgültig gelöscht wird nie."""

    @abstractmethod
    async def bereiche_im_papierkorb(self) -> list[BereichImPapierkorb]: ...

    @abstractmethod
    async def bereich_wiederherstellen(self, bereich: str) -> BereichInfo:
        """Zurück an den alten Ort mit derselben Kennung; ist der Name vergeben, mit Zusatz."""

    # ---- Inhalte ----

    @abstractmethod
    async def baum(self, bereich: str) -> list[Eintrag]:
        """Alle Einträge ohne den Ordner .klartext."""

    @abstractmethod
    async def art(self, bereich: str, pfad: str) -> Literal["datei", "ordner"] | None:
        """Was unter `pfad` liegt, None wenn nichts; auch unter `.klartext/`, das der Baum nicht zeigt."""

    @abstractmethod
    async def fassung(self, bereich: str, pfad: str) -> str | None:
        """Bekannte Fassung einer Datei, None wenn es sie nicht gibt. Darf veraltet sein; Schreiben prüft genau."""

    @abstractmethod
    async def lesen(self, bereich: str, pfad: str) -> Gelesen | None:
        """Inhalt und Fassung frisch aus dem Speicher; None, wenn es die Datei nicht gibt."""

    async def lesen_stueck(self, bereich: str, pfad: str, laenge: int, start: int = 0) -> GelesenesStueck | None:
        """Höchstens `laenge` Bytes ab `start`, Fassung und Größe der ganzen Datei; None, wenn es die Datei nicht gibt.

        Ein Speicher, der Teile lesen kann, überschreibt das, damit nicht die ganze Datei durchs Netz geht."""
        gelesen = await self.lesen(bereich, pfad)
        if gelesen is None:
            return None
        return GelesenesStueck(daten=gelesen.daten[start : start + laenge], fassung=gelesen.fassung, groesse=len(gelesen.daten))

    @abstractmethod
    async def schreiben(self, bereich: str, pfad: str, daten: bytes, erwartet: str | None) -> str:
        """Schreibt nur, wenn die Datei die Fassung `erwartet` hat (None: sie darf noch nicht existieren).

        Fehlende Ordner entstehen mit. Gibt die neue Fassung zurück; sonst `StandVeraltet`."""

    @abstractmethod
    async def ordner_anlegen(self, bereich: str, pfad: str) -> None: ...

    @abstractmethod
    async def verschieben(self, bereich: str, von: str, nach: str) -> None: ...

    @abstractmethod
    async def kopieren(self, bereich: str, von: str, nach: str) -> None: ...

    @abstractmethod
    async def papierkorb(self, bereich: str, pfad: str) -> None:
        """In den Papierkorb des Speichers; endgültig gelöscht wird nie."""

    @abstractmethod
    async def verdraengt_ablegen(self, bereich: str, pfad: str, daten: bytes) -> str:
        """Legt einen beim Zusammenführen verdrängten Stand von `pfad` in den Papierkorb des Speichers.

        Ausnahme von "nur der aktuelle Stand": Nach langer Zeit ohne Netz gingen überlappende Zeilen anderer Geräte
        sonst verloren. Gibt den Ort zurück, unter dem der Stand im Papierkorb liegt (zum Anzeigen)."""

    # ---- Änderungen von außen ----

    @abstractmethod
    def aenderungen_folgen(self, bereich: str) -> AsyncIterator[object]:
        """Anstöße, solange der Bereich besteht. Endet oder scheitert er, beginnt der Bereich neu."""

    @abstractmethod
    async def abgleichen(self, bereich: str, anstoss: object) -> list[AenderungVonAussen]:
        """Läuft unter der Sperre des Bereichs: bekannten Stand nachführen und fremde Änderungen liefern."""
