"""Anbindung Bilder aus dem Netz: Ein Bild, das in einer Seite nur als Adresse steht, holt der Dienst für den
Browser, der es wegen CORS nicht selbst lesen darf. Gespeichert wird es im Gerät über die Ablage des Bereichs, wie jede
abgelegte Datei; der Dienst legt nichts ab und merkt sich nichts.

Weg: `POST /api/v1/anbindungen/netzbild/holen` mit `{adresse}`; die Antwort ist das Bild selbst mit seinem Medientyp.
Der Abruf ist derselbe wie bei der Linkvorschau (`vorschau/abruf.py`): nur http und https, ohne Zugangsdaten in der
Adresse, nur GET ohne Kekse, Umleitungen mit derselben Prüfung (nie auf ein anderes Schema), Zeit- und Größengrenze.
Dazu kommt, was ein Bild ausmacht: Der Kopf der Antwort muss ein Bild oder unbestimmte Daten ankündigen, und der Inhalt
muss an seinen ersten Bytes als PNG, JPEG, GIF, WebP, AVIF oder BMP erkennbar sein (`vorschau/bildtyp.py`). SVG nimmt der
Dienst nie an. Adressen im Heimnetz sind erlaubt, wie bei der Linkvorschau.
"""

from __future__ import annotations

import asyncio
from dataclasses import dataclass

from fastapi import APIRouter, Response
from pydantic import BaseModel, Field

from ..fehler import MarkdownCraftFehler
from ..vorschau.abruf import HOECHSTE_ADRESSLAENGE, Abruf, adresse_pruefen
from ..vorschau.bildtyp import Medientyp, bildtyp_von, ist_svg
from .basis import Anbindung, AnbindungInfo

#: Gegenstelle in den Meldungen des Abrufs
WER = "Der Server des Bildes"
ANNEHMEN = "image/avif,image/webp,image/png,image/jpeg,image/gif,image/bmp;q=0.9,image/*;q=0.5"
#: Unbestimmte Daten: Ob es ein Bild ist, zeigt erst der Inhalt.
UNBESTIMMT = frozenset({"", "application/octet-stream", "binary/octet-stream"})
#: so viele Bilder holt der Dienst höchstens gleichzeitig
GLEICHZEITIG = 2
NICHTS_GEHOLT = "Es wurde nichts geholt."


class NetzbildAnfrage(BaseModel):
    adresse: str = Field(min_length=1, max_length=HOECHSTE_ADRESSLAENGE)


@dataclass(frozen=True)
class Netzbild:
    """Ein geholtes Bild: Medientyp nach dem Inhalt (nie nach dem Kopf der Antwort) und die Daten, wie sie kamen."""

    medientyp: Medientyp
    daten: bytes


def _kein_bild(grund: str) -> MarkdownCraftFehler:
    return MarkdownCraftFehler("abgebrochen", f"{grund} {NICHTS_GEHOLT}", status=502)


SVG_ABGELEHNT = "Unter dieser Adresse liegt eine SVG-Grafik. Die holt MarkdownCraft nicht aus dem Netz, weil sie Skripte enthalten kann."
KEIN_BILD = "Unter dieser Adresse liegt kein Bild als PNG, JPEG, GIF, WebP, AVIF oder BMP."


def _typ_pruefen(typ: str) -> None:
    """Der Kopf der Antwort muss ein Bild oder unbestimmte Daten ankündigen; eine Seite wird gar nicht erst gelesen."""
    if typ == "image/svg+xml":
        raise _kein_bild(SVG_ABGELEHNT)
    if not typ.startswith("image/") and typ not in UNBESTIMMT:
        raise _kein_bild(KEIN_BILD)


class Netzbilder(Anbindung):
    kennung = "netzbild"
    name = "Bilder aus dem Netz"
    extern = True

    def __init__(self, an: bool, abruf: Abruf, *, hoechstens: int) -> None:
        super().__init__()
        self._an = an
        self._abruf = abruf
        self._hoechstens = hoechstens
        self._gleichzeitig = asyncio.Semaphore(GLEICHZEITIG)

    @property
    def adresse(self) -> str:
        return ""

    @property
    def eingerichtet(self) -> bool:
        return self._an

    @property
    def megabyte(self) -> str:
        """Die Grenze in MB, wie man sie schreibt ("25", "0,5")."""
        return f"{round(self._hoechstens / (1024 * 1024), 2):g}".replace(".", ",")

    def _nicht_eingerichtet(self) -> str:
        return (
            "Aus. Setz im Sync-Dienst MARKDOWNCRAFT_NETZBILD=true, dann speichert MarkdownCraft im Browser Bilder aus dem Netz "
            "bei der Seite."
        )

    async def _pruefen(self) -> AnbindungInfo:
        return self._stand(
            True,
            True,
            "Bereit. MarkdownCraft holt ein Bild aus dem Netz, wenn du es im Browser über die Bildleiste bei der Seite speicherst, "
            f"höchstens {self.megabyte} MB. Die Bilder liegen meist außerhalb des Heimnetzes.",
        )

    async def holen(self, adresse: str) -> Netzbild:
        if not self.eingerichtet:
            raise MarkdownCraftFehler("nicht_gefunden", self._nicht_eingerichtet(), status=404)
        adresse = adresse_pruefen(adresse)
        async with self._gleichzeitig:
            roh = await self._abruf.holen(
                adresse, hoechstens=self._hoechstens, annehmen=ANNEHMEN, wer=WER, typ_pruefen=_typ_pruefen
            )
        if roh.gekuerzt:
            raise _kein_bild(f"Das Bild ist größer als {self.megabyte} MB.")
        medientyp = bildtyp_von(roh.daten)
        if medientyp is None:
            raise _kein_bild(SVG_ABGELEHNT if ist_svg(roh.daten) else KEIN_BILD)
        return Netzbild(medientyp, roh.daten)

    def wege(self) -> APIRouter:
        r = APIRouter(tags=["anbindungen"])
        anbindung = self

        @r.post("/holen", response_class=Response, responses={200: {"content": {"image/png": {}, "image/jpeg": {}}}})
        async def holen(anfrage: NetzbildAnfrage) -> Response:
            """Holt das Bild einer Adresse und liefert es mit dem Medientyp nach seinem Inhalt; nichts wird abgelegt."""
            bild = await anbindung.holen(anfrage.adresse)
            return Response(
                bild.daten,
                media_type=bild.medientyp,
                headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"},
            )

        return r
