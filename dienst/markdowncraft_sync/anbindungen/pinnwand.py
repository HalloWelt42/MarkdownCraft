"""Anbindung Pinnwand: Kartenkennungen wie TRI-4 in Kommentaren werden in der App zum Link auf die Karte.

Der Dienst kennt dafür nur die Adresse der Pinnwand (`MARKDOWNCRAFT_PINNWAND_ADRESSE`) und prüft, ob unter ihr eine Pinnwand
antwortet. Einen Schlüssel braucht er nicht: Die Links öffnet der Browser des Geräts, angemeldet ist dort der Nutzer.
Die Adresse einer Karte bildet die App als `<adresse>/board/<kürzel klein>/<nummer>`.
"""

from __future__ import annotations

import httpx

from .basis import Anbindung, AnbindungInfo

#: Daran erkennt die Prüfung die Seite der Pinnwand.
TITEL = "<title>Pinnwand"


class Pinnwand(Anbindung):
    kennung = "pinnwand"
    name = "Pinnwand"

    def __init__(self, adresse: str, *, pruefen_s: float, transport: httpx.AsyncBaseTransport | None = None) -> None:
        super().__init__()
        self._adresse = adresse.rstrip("/")
        self._pruefen_s = pruefen_s
        self._transport = transport

    @property
    def adresse(self) -> str:
        return self._adresse

    @property
    def eingerichtet(self) -> bool:
        return bool(self._adresse)

    def _nicht_eingerichtet(self) -> str:
        return (
            "Aus. Setz im Sync-Dienst MARKDOWNCRAFT_PINNWAND_ADRESSE auf die Adresse der Pinnwand, dann werden "
            "Kartenkennungen wie TRI-4 in Kommentaren zum Link auf die Karte."
        )

    async def _pruefen(self) -> AnbindungInfo:
        try:
            async with httpx.AsyncClient(timeout=self._pruefen_s, transport=self._transport) as client:
                antwort = await client.get(f"{self._adresse}/")
        except httpx.HTTPError:
            return self._stand(False, False, "Die Pinnwand antwortet nicht. Kartenkennungen bleiben bis dahin Text.")
        if antwort.status_code != 200 or TITEL not in antwort.text:
            return self._stand(
                False, False, f"Unter {self._adresse} antwortet keine Pinnwand. Prüf die Adresse im Sync-Dienst."
            )
        return self._stand(True, True, "Bereit. Kartenkennungen wie TRI-4 in Kommentaren führen zur Karte.")
