"""Gemeinsame Vorrichtungen: beide Speicher (Cloud als Attrappe, Ordner in tmp_path) hinter derselben Prüfung."""

from __future__ import annotations

import asyncio
import os
import shutil
import time
from collections.abc import AsyncIterator, Awaitable, Callable
from dataclasses import dataclass
from pathlib import Path

import pytest
from attrappe import CloudAttrappe

from markdowncraft_sync.bereiche import Bereich, Bereichsverwaltung
from markdowncraft_sync.einstellungen import Einstellungen
from markdowncraft_sync.ereignisse import Ereignis
from markdowncraft_sync.cloud_speicher import CloudSpeicher
from markdowncraft_sync.ordner_speicher import OrdnerSpeicher
from markdowncraft_sync.speicher import Speicher


def einstellungen_fuer(tmp_path: Path, **weiter: object) -> Einstellungen:
    werte: dict[str, object] = {
        "daten_ordner": tmp_path / "daten",
        "nas_abfrage_s": 0.05,
        "nas_muss_eingehaengt_sein": False,
        "folgen_wiederholen_s": 0.1,
        "herzschlag_s": 0.3,
        "zustand_merken_s": 0,
    }
    werte.update(weiter)
    return Einstellungen(_env_file=None, **werte)  # type: ignore[arg-type]


@pytest.fixture
def einstellungen(tmp_path: Path) -> Einstellungen:
    return einstellungen_fuer(tmp_path)


async def warte_bis(bedingung: Callable[[], bool], zeit_s: float = 3.0) -> None:
    ende = time.monotonic() + zeit_s
    while not bedingung():
        if time.monotonic() > ende:
            raise AssertionError("Bedingung nicht rechtzeitig erfüllt")
        await asyncio.sleep(0.02)


@dataclass
class Umgebung:
    """Ein Bereich in einem Speicher und Wege, ihn von außen zu ändern (wie die Cloud-Oberfläche oder das NAS)."""

    art: str
    speicher: Speicher
    verwaltung: Bereichsverwaltung
    bereich: Bereich
    fremd_schreiben: Callable[[str, bytes], Awaitable[None]]
    fremd_lesen: Callable[[str], Awaitable[bytes | None]]
    papierkorb_inhalt: Callable[[], list[str]]
    fremd_bereich_loeschen: Callable[[], Awaitable[None]]
    """Löscht den ganzen Bereich am Dienst vorbei (Oberfläche der Cloud, Dateien auf dem NAS)."""
    fremd_bereich_anlegen: Callable[[str], Awaitable[None]]
    """Legt einen Ordner dieses Namens am Dienst vorbei an (belegt den Namen)."""

    def ereignisse(self, seit: int = 0) -> list[Ereignis]:
        return self.bereich.protokoll.seit(seit) or []

    def fremde(self) -> list[Ereignis]:
        return [e for e in self.ereignisse() if e.von_aussen and e.art != "neu_laden"]


def _cloud(tmp_path: Path) -> tuple[CloudSpeicher, CloudAttrappe]:
    attrappe = CloudAttrappe()
    return CloudSpeicher("cloud", "Cloud", attrappe), attrappe


@pytest.fixture(params=["cloud", "nas"])
async def umgebung(request: pytest.FixtureRequest, tmp_path: Path) -> AsyncIterator[Umgebung]:
    e = einstellungen_fuer(tmp_path)
    if request.param == "cloud":
        speicher, attrappe = _cloud(tmp_path)
        verwaltung = Bereichsverwaltung(e, [speicher])
        await verwaltung.starten()
        bereich = await verwaltung.anlegen("cloud", "Notizen")

        async def fremd_schreiben(pfad: str, daten: bytes) -> None:
            await attrappe.fremd_schreiben(f"Apps/MarkdownCraft/{bereich.name}/{pfad}", daten)

        async def fremd_lesen(pfad: str) -> bytes | None:
            k = await attrappe.finden(f"Apps/MarkdownCraft/{bereich.name}/{pfad}")
            return None if k is None else await attrappe.lesen_ganz(k.id)

        def papierkorb_inhalt() -> list[str]:
            return [p.removeprefix(f"Apps/MarkdownCraft/{bereich.name}/") for p in attrappe.im_papierkorb()]

        async def fremd_bereich_loeschen() -> None:
            await attrappe.loeschen(bereich.lokal)

        async def fremd_bereich_anlegen(name: str) -> None:
            await attrappe.ordner(f"Apps/MarkdownCraft/{name}")

    else:
        wurzel = tmp_path / "nas"
        wurzel.mkdir()
        speicher = OrdnerSpeicher("nas", "NAS", wurzel, e.nas_abfrage_s, muss_eingehaengt_sein=False)
        verwaltung = Bereichsverwaltung(e, [speicher])
        await verwaltung.starten()
        bereich = await verwaltung.anlegen("nas", "Notizen")

        async def fremd_schreiben(pfad: str, daten: bytes) -> None:
            ziel = wurzel / bereich.name / pfad
            ziel.parent.mkdir(parents=True, exist_ok=True)
            vorher = ziel.stat().st_mtime_ns if ziel.exists() else 0
            ziel.write_bytes(daten)
            if ziel.stat().st_mtime_ns == vorher:  # grobe Zeitauflösung des Dateisystems ausgleichen
                os.utime(ziel, ns=(vorher + 1000, vorher + 1000))

        async def fremd_lesen(pfad: str) -> bytes | None:
            ziel = wurzel / bereich.name / pfad
            return ziel.read_bytes() if ziel.exists() else None

        def papierkorb_inhalt() -> list[str]:
            korb = wurzel / bereich.name / ".klartext" / "papierkorb"
            if not korb.exists():
                return []
            return sorted(str(p.relative_to(korb)).split("/", 1)[1] for p in korb.rglob("*") if p.is_file())

        async def fremd_bereich_loeschen() -> None:
            shutil.rmtree(wurzel / bereich.name)

        async def fremd_bereich_anlegen(name: str) -> None:
            (wurzel / name).mkdir()

    await asyncio.wait_for(bereich.folgt.wait(), 3)
    try:
        yield Umgebung(
            request.param,
            speicher,
            verwaltung,
            bereich,
            fremd_schreiben,
            fremd_lesen,
            papierkorb_inhalt,
            fremd_bereich_loeschen,
            fremd_bereich_anlegen,
        )
    finally:
        await verwaltung.anhalten()
