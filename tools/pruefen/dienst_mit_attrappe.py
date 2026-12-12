"""Sync-Dienst für Prüfungen mit der Cloud-Attrappe aus dienst/tests als Speicher "cloud".

    dienst/.venv/bin/python tools/pruefen/dienst_mit_attrappe.py

Alles Weitere wie beim echten Dienst aus den Umgebungsvariablen MARKDOWNCRAFT_* (Adresse, Port, Datenordner, CORS); eine .env
wird nie gelesen. Die Attrappe lebt nur im Arbeitsspeicher dieses Prozesses: Keine Anfrage erreicht eine echte
Cloud, mit dem Ende des Prozesses ist alles weg. Genutzt von tests/schriftproben-ablage.test.ts und
tools/pruefen/schriftproben.mjs.

Mit `MARKDOWNCRAFT_PRUEF_MIT_NAS=true` kommen die eingerichteten Speicher dazu, etwa der NAS-Ordner aus
`MARKDOWNCRAFT_NAS_ORDNER` (tools/pruefen/ohne-netz.mjs,: ein Bereich auf dem NAS, einer in der Attrappe).
"""

from __future__ import annotations

import logging
import sys
from pathlib import Path

WURZEL = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(WURZEL / "dienst"), str(WURZEL / "dienst" / "tests")]

import os  # noqa: E402

import uvicorn  # noqa: E402
from attrappe import CloudAttrappe  # noqa: E402

from markdowncraft_sync.api import erzeuge_app, speicher_aus  # noqa: E402
from markdowncraft_sync.einstellungen import Einstellungen  # noqa: E402
from markdowncraft_sync.cloud_speicher import CloudSpeicher  # noqa: E402
from markdowncraft_sync.speicher import Speicher  # noqa: E402


def main() -> None:
    logging.basicConfig(level=logging.WARNING, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    einstellungen = Einstellungen(_env_file=None)  # type: ignore[call-arg]
    attrappe = CloudAttrappe()
    mit_nas = os.environ.get("MARKDOWNCRAFT_PRUEF_MIT_NAS", "").lower() == "true"

    def fabrik(e: Einstellungen) -> list[Speicher]:
        weitere = [s for s in speicher_aus(e) if s.kennung != "cloud"] if mit_nas else []
        return [CloudSpeicher("cloud", "Cloud", attrappe), *weitere]

    app = erzeuge_app(einstellungen, fabrik=fabrik)
    uvicorn.run(app, host=einstellungen.adresse, port=einstellungen.port, log_level="warning", timeout_graceful_shutdown=0)


if __name__ == "__main__":
    main()
