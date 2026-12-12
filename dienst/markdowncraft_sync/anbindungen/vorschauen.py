"""Anbindungen Linkvorschau und Kartenbilder: Material zur Anzeige holt der Dienst und legt es im Bereich ab.

Beide sprechen Dienste außerhalb des Heimnetzes an und tun das nur auf ausdrücklichen Wunsch (Link als Vorschau
zeigen, Karte zum ersten Mal zeigen, Taste "Aktualisieren"). Die Prüfung ihres Zustands geht nie ins Netz: Sie nennt
die Einstellung und das Ergebnis des letzten Abrufs, damit keine Abfrage der Oberfläche fremde Rechner belastet.

Wege: `POST /api/v1/anbindungen/linkvorschau/holen` und `POST /api/v1/anbindungen/karte/holen`, je mit
`{bereich, adresse}`; die Antwort ist der Inhalt der abgelegten JSON-Datei.

Eine abgelegte Karte aus einem eigenen Dienst (`art: "dienst"`) frischt nur die Anbindung ihres Dienstes auf, nie die
Linkvorschau: Sonst ersetzte eine allgemeine Seite (etwa die Anmeldung des Proxys) die Karte.
"""

from __future__ import annotations

import asyncio
import logging
from datetime import UTC, datetime
from typing import TYPE_CHECKING
from urllib.parse import urlsplit

from fastapi import APIRouter, Request
from pydantic import BaseModel, Field

from ..fehler import MarkdownCraftFehler
from ..geraet import GeraetDep
from ..vorschau.abruf import HOECHSTE_ADRESSLAENGE, Abruf, adresse_pruefen
from ..vorschau.ablage import Kartenbild, KartenOrt, Seitenvorschau, abgelegt, ablegen, bild_name, schluessel
from ..vorschau.bild import als_webp, verkleinern
from ..vorschau.karte import Kachel, Kartenort, kachel_adresse, kartenort_aus, vorlage_gueltig, zusammensetzen
from ..vorschau.seite import HTML_TYPEN, Metadaten, dateiname_von, metadaten_aus_html, wirt_von
from .basis import Anbindung, AnbindungInfo

if TYPE_CHECKING:
    from PIL import Image

    from ..bereiche import Bereich, Bereichsverwaltung

log = logging.getLogger(__name__)

SEITE_ANNEHMEN = "text/html,application/xhtml+xml;q=0.9,image/*;q=0.8,*/*;q=0.5"
BILD_ANNEHMEN = "image/webp,image/png,image/jpeg,image/gif,image/*;q=0.8"
KACHEL_HOECHSTENS = 1024 * 1024
#: so viele Abrufe einer Anbindung laufen höchstens gleichzeitig
GLEICHZEITIG = 2


class VorschauAnfrage(BaseModel):
    bereich: str = Field(min_length=1, max_length=200)
    adresse: str = Field(min_length=1, max_length=HOECHSTE_ADRESSLAENGE)


async def bereich_von(request: Request, kennung: str) -> Bereich:
    """Der Bereich einer Anfrage, in dem eine Vorschau abgelegt wird."""
    verwaltung: Bereichsverwaltung = request.app.state.verwaltung
    return await verwaltung.hole(kennung)


def _jetzt() -> datetime:
    return datetime.now(UTC).replace(microsecond=0)


def _dienstkarte_bleibt(dienst: object) -> MarkdownCraftFehler:
    """Die Linkvorschau ersetzt keine Dienstkarte; `dienst` ist der Name aus der abgelegten Datei."""
    name = " ".join(dienst.split())[:64] if isinstance(dienst, str) else ""
    herkunft = f"aus {name}" if name else "aus einem eigenen Dienst"
    return MarkdownCraftFehler(
        "konflikt",
        f"Diese Karte kommt {herkunft}, deshalb holt die Linkvorschau sie nicht neu. Die Karte bleibt, wie sie war.",
        status=409,
    )


class Linkvorschau(Anbindung):
    kennung = "linkvorschau"
    name = "Linkvorschau"
    extern = True

    def __init__(self, an: bool, abruf: Abruf, *, seite_hoechstens: int, bild_hoechstens: int, bildbreite: int) -> None:
        super().__init__()
        self._an = an
        self._abruf = abruf
        self._seite_hoechstens = seite_hoechstens
        self._bild_hoechstens = bild_hoechstens
        self._bildbreite = bildbreite
        self._gleichzeitig = asyncio.Semaphore(GLEICHZEITIG)

    @property
    def adresse(self) -> str:
        return ""

    @property
    def eingerichtet(self) -> bool:
        return self._an

    def _nicht_eingerichtet(self) -> str:
        return "Aus. Setz im Sync-Dienst MARKDOWNCRAFT_LINKVORSCHAU=true, dann holt MarkdownCraft Titel, Beschreibung und Bild verlinkter Seiten."

    async def _pruefen(self) -> AnbindungInfo:
        return self._stand(
            True,
            True,
            "Bereit. MarkdownCraft holt Titel, Beschreibung und Bild einer verlinkten Seite, wenn du einen Link als Vorschau zeigst oder "
            "aktualisierst. Die Seiten liegen meist außerhalb des Heimnetzes.",
        )

    async def holen(self, bereich: Bereich, adresse: str, geraet: str | None) -> Seitenvorschau:
        if not self.eingerichtet:
            raise MarkdownCraftFehler("nicht_gefunden", self._nicht_eingerichtet(), status=404)
        adresse = adresse_pruefen(adresse)
        bisher = await abgelegt(bereich, "seite", adresse)
        if bisher is not None and bisher.get("art") == "dienst":
            raise _dienstkarte_bleibt(bisher.get("dienst"))
        async with self._gleichzeitig:
            seite = await self._abruf.holen(adresse, hoechstens=self._seite_hoechstens, annehmen=SEITE_ANNEHMEN)
            if seite.inhaltstyp in HTML_TYPEN:
                meta = metadaten_aus_html(seite.daten, seite.zeichensatz, seite.endadresse)
            else:
                meta = Metadaten(dateiname_von(seite.endadresse), "", "", seite.endadresse if seite.inhaltstyp.startswith("image/") else None)
            bild = await self._bild(meta.bild) if meta.bild else None
        s = schluessel("seite", adresse)
        daten = Seitenvorschau(
            adresse=adresse,
            endadresse=seite.endadresse,
            titel=meta.titel,
            beschreibung=meta.beschreibung,
            seitenname=meta.seitenname,
            wirt=wirt_von(seite.endadresse),
            bild=bild_name(s) if bild else None,
            bild_breite=bild[1] if bild else None,
            bild_hoehe=bild[2] if bild else None,
            geholt=_jetzt(),
        )
        await ablegen(bereich, "seite", daten, bild[0] if bild else None, geraet)
        return daten

    async def _bild(self, adresse: str) -> tuple[bytes, int, int] | None:
        """Vorschaubild verkleinert; fehlt es oder ist es kein Bild, bleibt die Vorschau ohne."""
        try:
            roh = await self._abruf.holen(adresse, hoechstens=self._bild_hoechstens, annehmen=BILD_ANNEHMEN)
        except MarkdownCraftFehler as f:
            log.info("Vorschaubild %s nicht geholt: %s", adresse, f.meldung)
            return None
        if roh.gekuerzt or not roh.inhaltstyp.startswith("image/") or roh.inhaltstyp == "image/svg+xml":
            return None
        return await asyncio.to_thread(verkleinern, roh.daten, self._bildbreite)

    def wege(self) -> APIRouter:
        r = APIRouter(tags=["anbindungen"])
        anbindung = self

        @r.post("/holen", response_model=Seitenvorschau)
        async def holen(anfrage: VorschauAnfrage, request: Request, g: GeraetDep) -> Seitenvorschau:
            """Holt die Vorschau einer Adresse neu und legt sie im Bereich ab."""
            return await anbindung.holen(await bereich_von(request, anfrage.bereich), anfrage.adresse, g)

        return r


class Kartenbilder(Anbindung):
    kennung = "karte"
    name = "Kartenbilder"
    extern = True

    def __init__(self, vorlage: str, vermerk: str, *, breite: int, hoehe: int, zeitgrenze_s: float, abruf: Abruf) -> None:
        super().__init__()
        self._vorlage = vorlage
        self._vermerk = vermerk
        self._breite = breite
        self._hoehe = hoehe
        self._zeitgrenze_s = zeitgrenze_s
        self._abruf = abruf
        self._sperre_holen = asyncio.Lock()
        self._letzter_fehler: str | None = None

    @property
    def adresse(self) -> str:
        return self._vorlage

    @property
    def eingerichtet(self) -> bool:
        return bool(self._vorlage)

    @property
    def quelle(self) -> str:
        return urlsplit(self._vorlage).hostname or self._vorlage

    def _nicht_eingerichtet(self) -> str:
        return "Aus. Trag im Sync-Dienst unter MARKDOWNCRAFT_KARTE_KACHELN eine Kachelquelle ein, dann zeigt MarkdownCraft Karten als Bild. Bis dahin steht dort ein Link."

    async def _pruefen(self) -> AnbindungInfo:
        return self._zustand()

    def _zustand(self) -> AnbindungInfo:
        if not vorlage_gueltig(self._vorlage):
            return self._stand(
                False, False, "Die Kachelquelle ist ungültig. Sie braucht http oder https und die Platzhalter {z}, {x} und {y}."
            )
        if self._letzter_fehler:
            # Rot, aber weiter bereit: Nur ein neuer Abruf ("Aktualisieren", nächste Karte) zeigt, ob die Kachelquelle
            # wieder antwortet. Gesperrt bliebe das Kartenbild sonst bis zum Neustart des Dienstes.
            return self._stand(
                False, True, f"Der letzte Abruf von {self.quelle} hat nicht geklappt. {self._letzter_fehler} MarkdownCraft versucht es beim nächsten Abruf noch einmal."
            )
        return self._stand(
            True,
            True,
            f"Bereit. Die Kacheln kommen von {self.quelle}, außerhalb des Heimnetzes. MarkdownCraft holt sie, wenn du eine Karte zum ersten Mal "
            "siehst oder aktualisierst. Danach zeigt MarkdownCraft das gespeicherte Bild.",
        )

    async def holen(self, bereich: Bereich, adresse: str, geraet: str | None) -> Kartenbild:
        if not self.eingerichtet:
            raise MarkdownCraftFehler("nicht_gefunden", self._nicht_eingerichtet(), status=404)
        if not vorlage_gueltig(self._vorlage):
            raise MarkdownCraftFehler("abgebrochen", self._zustand().meldung, status=503)
        adresse = adresse_pruefen(adresse)
        ort = kartenort_aus(adresse, self._breite)
        # Eine Karte nach der anderen, die Kacheln nacheinander: so bleibt die Last bei der Kachelquelle gering.
        # Die Zeitgrenze gilt für das ganze Bild, damit die Antwort vor der Frist der Geräte kommt.
        async with self._sperre_holen:
            try:
                bild = await self._zusammensetzen(ort)
            except MarkdownCraftFehler as f:
                self._letzter_fehler = f.meldung
                self._merken(self._zustand())
                raise
        self._letzter_fehler = None
        self._merken(self._zustand())
        s = schluessel("karte", adresse)
        daten = Kartenbild(
            adresse=adresse,
            zoom=ort.zoom,
            breite=ort.mitte.breite,
            laenge=ort.mitte.laenge,
            markierung=KartenOrt(breite=ort.markierung.breite, laenge=ort.markierung.laenge) if ort.markierung else None,
            bild=bild_name(s),
            bild_breite=self._breite,
            bild_hoehe=self._hoehe,
            quelle=self.quelle,
            vermerk=self._vermerk,
            geholt=_jetzt(),
        )
        await ablegen(bereich, "karte", daten, await asyncio.to_thread(als_webp, bild.convert("RGB"), 88), geraet)
        return daten

    async def _zusammensetzen(self, ort: Kartenort) -> Image.Image:
        try:
            async with asyncio.timeout(self._zeitgrenze_s):
                return await zusammensetzen(ort, self._breite, self._hoehe, self._kachel)
        except TimeoutError as f:
            raise MarkdownCraftFehler(
                "abgebrochen",
                f"Die Kachelquelle hat das Bild der Karte nicht innerhalb von {self._zeitgrenze_s:g} s geliefert. "
                "Es bleibt, wie es war.",
                status=504,
            ) from f

    async def _kachel(self, k: Kachel) -> bytes:
        roh = await self._abruf.holen(
            kachel_adresse(self._vorlage, k), hoechstens=KACHEL_HOECHSTENS, annehmen="image/png,image/*;q=0.8", wer="Die Kachelquelle"
        )
        if roh.gekuerzt or not roh.inhaltstyp.startswith("image/"):
            raise MarkdownCraftFehler("abgebrochen", "Die Kachelquelle liefert kein Bild. Das Bild der Karte bleibt, wie es war.", status=502)
        return roh.daten

    def wege(self) -> APIRouter:
        r = APIRouter(tags=["anbindungen"])
        anbindung = self

        @r.post("/holen", response_model=Kartenbild)
        async def holen(anfrage: VorschauAnfrage, request: Request, g: GeraetDep) -> Kartenbild:
            """Setzt das Kartenbild einer Adresse von openstreetmap.org neu zusammen und legt es im Bereich ab."""
            return await anbindung.holen(await bereich_von(request, anfrage.bereich), anfrage.adresse, g)

        return r
