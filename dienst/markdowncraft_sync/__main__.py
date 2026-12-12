"""Start mit `python -m markdowncraft_sync`: Adresse, Port und alles Weitere aus den Einstellungen."""

import logging

import uvicorn

from .api import erzeuge_app
from .einstellungen import Einstellungen


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    einstellungen = Einstellungen()
    uvicorn.run(
        erzeuge_app(einstellungen),
        host=einstellungen.adresse,
        port=einstellungen.port,
        timeout_graceful_shutdown=einstellungen.abschalten_s,
        proxy_headers=True,
    )


if __name__ == "__main__":
    main()
