"""Ein Satzauftrag im Dienst: Paket in einen eigenen Ordner legen, `lauf` als eigenen Prozess starten, auf ihn warten
(mit Zeitgrenze und Abbruch), Ergebnis lesen. Der Ordner wird danach entfernt; er enthält nur die Kopie des Pakets.

Der Prozess bekommt eine knappe Umgebung (`umgebung`): keine Einstellungen und Schlüssel des Dienstes, Heim- und
Zwischenablageordner im Auftragsordner und einen Netzzugang über einen Vermittler, den es nicht gibt. Der Satzkern lädt
Pakete (`#import "@preview/..."`) sonst selbst aus dem Netz; so scheitert jeder solche Versuch, bevor er das Haus
verlässt. Seine Speichergrenze setzt `lauf` selbst.
"""

from __future__ import annotations

import asyncio
import json
import os
import sys
import tempfile
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from pathlib import Path

from .paket import Paket, pfad_pruefen


@dataclass
class Satzergebnis:
    pdf: bytes | None
    fehler: list[dict[str, str]]


#: Vermittler für jeden Netzzugang des Satzprozesses: Port 9 (discard) auf der eigenen Schleife, dort nimmt nichts an.
NETZSPERRE = "http://127.0.0.1:9"
#: Ordner der Pakete des Satzkerns im Auftragsordner; bleibt leer.
PAKETORDNER = "pakete"


def umgebung(ordner: Path) -> dict[str, str]:
    """Umgebung des Satzprozesses: nur was Python braucht, alles Weitere im Auftragsordner, Netz über `NETZSPERRE`."""
    eigen = {k: v for k in ("PATH", "PYTHONPATH", "SYSTEMROOT") if (v := os.environ.get(k))}
    netz = {k: NETZSPERRE for k in ("HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy", "ALL_PROXY", "all_proxy")}
    heim = str(ordner)
    return {
        **eigen,
        **netz,
        "NO_PROXY": "",
        "no_proxy": "",
        "HOME": heim,
        "XDG_CACHE_HOME": str(ordner / PAKETORDNER),
        "XDG_DATA_HOME": str(ordner / PAKETORDNER),
        "LANG": "C.UTF-8",
        "PYTHONDONTWRITEBYTECODE": "1",
    }


class SatzAbgebrochen(Exception):
    """Zeitgrenze überschritten oder die Anfrage ist weg; der Prozess ist beendet."""

    def __init__(self, zeitgrenze: bool) -> None:
        self.zeitgrenze = zeitgrenze
        super().__init__("Zeitgrenze" if zeitgrenze else "abgebrochen")


def _schrift_endung(daten: bytes) -> str:
    return ".otf" if daten[:4] == b"OTTO" else ".ttc" if daten[:4] == b"ttcf" else ".ttf"


def ablegen(paket: Paket, ordner: Path, speicher_bytes: int | None = None) -> None:
    satz = ordner / "satz"
    schriften = ordner / "schriften"
    schriften.mkdir(parents=True)
    satz.mkdir()
    (ordner / PAKETORDNER).mkdir()
    for pfad, daten in paket.dateien:
        ziel = satz / pfad_pruefen(pfad)
        ziel.parent.mkdir(parents=True, exist_ok=True)
        ziel.write_bytes(daten)
    for i, daten in enumerate(paket.schriften):
        (schriften / f"{i}{_schrift_endung(daten)}").write_bytes(daten)
    auftrag = {"normen": paket.normen, "speicher": speicher_bytes, "pakete": PAKETORDNER}
    (ordner / "auftrag.json").write_text(json.dumps(auftrag), "utf-8")


async def setzen(
    paket: Paket,
    zeitgrenze_s: float,
    weg: Callable[[], Awaitable[bool]] | None = None,
    pruefen_s: float = 0.5,
    speicher_bytes: int | None = None,
) -> Satzergebnis:
    """Setzt das Paket in einem eigenen Prozess. `weg` meldet, ob die Anfrage nicht mehr wartet (dann Abbruch);
    `speicher_bytes` begrenzt den Adressraum des Prozesses (None: ohne Grenze)."""
    with tempfile.TemporaryDirectory(prefix="markdowncraft-pdf-") as roh:
        ordner = Path(roh)
        await asyncio.to_thread(ablegen, paket, ordner, speicher_bytes)
        prozess = await asyncio.create_subprocess_exec(
            sys.executable, "-m", "markdowncraft_sync.pdfsatz.lauf", str(ordner),
            stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.PIPE,
            cwd=str(Path(__file__).resolve().parents[2]),
            env=umgebung(ordner),
        )
        warten = asyncio.ensure_future(prozess.communicate())
        uhr = asyncio.get_running_loop()
        frist = uhr.time() + zeitgrenze_s
        try:
            while not warten.done():
                await asyncio.wait({warten}, timeout=max(0.0, min(pruefen_s, frist - uhr.time())))
                if warten.done():
                    break
                if uhr.time() >= frist:
                    raise SatzAbgebrochen(zeitgrenze=True)
                if weg is not None and await weg():
                    raise SatzAbgebrochen(zeitgrenze=False)
        except BaseException:
            if prozess.returncode is None:
                prozess.kill()
            await asyncio.gather(warten, return_exceptions=True)
            raise
        _, fehlerausgabe = warten.result()
        pdf = ordner / "ergebnis.pdf"
        if pdf.exists():
            return Satzergebnis(pdf=pdf.read_bytes(), fehler=[])
        fehler = ordner / "fehler.json"
        if fehler.exists():
            return Satzergebnis(pdf=None, fehler=json.loads(fehler.read_text("utf-8")))
        return Satzergebnis(pdf=None, fehler=[{"pfad": "", "meldung": abbruch_meldung(fehlerausgabe or b"", speicher_bytes)}])


def abbruch_meldung(fehlerausgabe: bytes, speicher_bytes: int | None) -> str:
    """Meldung für einen Satz, der ohne Ergebnis endete: Speichergrenze erreicht oder die erste Zeile seines Fehlers."""
    zeilen = [z.strip() for z in fehlerausgabe.decode("utf-8", "replace").splitlines() if z.strip()]
    if speicher_bytes and any(z.startswith("memory allocation of") for z in zeilen):
        return f"Das PDF hätte mehr als {speicher_bytes / 1024 / 1024:g} MB Speicher gebraucht, deshalb hat der Sync-Dienst abgebrochen."
    hinweis = next((z for z in reversed(zeilen) if not z.startswith("note:")), "ohne Ergebnis beendet")
    return f"Abgebrochen ({hinweis})."
