"""Anbindung Bildarchiv: Bilder aus der eigenen Bildersammlung, in voller Größe für die Seite oder als
Karte mit Titel, Bild, Maßen und Format.

Bildarchiv nimmt den App-Schlüssel der Cloud an (Bearer), wenn das Konto des Schlüssels das Konto ist, dem
Bildarchiv gehört (oder dort als weiteres Konto steht). Für die Karten werden nur lesende Wege genutzt:
- `GET /api/v1/app`: `{kennung: "bildarchiv", fassung, einrichtung_noetig, ...}` (Prüfung, ohne Anmeldung),
- `GET /api/v1/bilder?q=&ordnung=passung&je_seite=`: Suche, ohne geschützte Bilder; `je_seite=1` prüft den Schlüssel,
- `GET /api/v1/bilder/{id}`: Angaben zu einem Bild,
- `GET /api/v1/inhalt/vorschau/{id}`: Vorschaubild (WebP, 480 Pixel breit; geschützte nur verdeckt),
- `GET /api/v1/inhalt/bild/{id}`: die Bilddatei selbst; geschützte bekommt eine andere App nie.

Links führen auf das Bild in der Suche von Bildarchiv (`/suche/<uuid>`); `/zeitleiste/<uuid>` und `/aehnliche/<uuid>`
werden auch erkannt. Sammlungen und Ablegen fürs Malen stehen in `bildarchiv_sammlungen`.
"""

from __future__ import annotations

from typing import Any

import httpx
from fastapi import APIRouter

from ..fehler import MarkdownCraftFehler
from ..vorschau.ablage import KartenAngaben
from .basis import AnbindungInfo
from .dienstkarten import UUID_MUSTER, Eintrag, HttpDienstkarten, Treffer, einzeilig, format_aus, pfad_nach, ursache, zahl
from .bildarchiv_sammlungen import Sammlungen


class Bildarchiv(HttpDienstkarten):
    kennung = "bildarchiv"
    name = "Bildarchiv"
    pfade = ("/suche/", "/zeitleiste/", "/aehnliche/")
    dieser_eintrag = "Dieses Bild"
    im_dienst = "in Bildarchiv"
    adress_einstellung = "MARKDOWNCRAFT_BILDARCHIV_ADRESSE"
    liefert_bilder = True

    def __init__(self, adresse: str, schluessel: str, *, sammlung: str, original_hoechstens: int, original_zeitgrenze_s: float, **weiter: Any) -> None:
        super().__init__(adresse, schluessel, **weiter)
        self._sammlungen = Sammlungen(self, eigene=sammlung, hoechstens=original_hoechstens, zeitgrenze_s=original_zeitgrenze_s)

    def wege(self) -> APIRouter:
        r = super().wege()
        self._sammlungen.wege(r)
        return r

    def _nicht_eingerichtet(self) -> str:
        if not self.adresse:
            return "Nicht eingerichtet. Setz im Sync-Dienst MARKDOWNCRAFT_BILDARCHIV_ADRESSE, dann kannst du Bilder aus Bildarchiv einfügen."
        return self._ohne_schluessel()

    def _abgewiesen(self) -> str:
        return (
            "Bildarchiv nimmt den App-Schlüssel von MarkdownCraft nicht an. "
            "Er muss zum Konto gehören, dem Bildarchiv gehört, oder dort als weiteres Konto stehen."
        )

    def _sagt_eintrag_fehlt(self, detail: str) -> bool:
        # So antwortet Bildarchiv auf ein Bild, das es nicht gibt, und auf ein geschütztes für eine andere App.
        return detail.startswith("Kein Bild")

    def _eintrag_weg(self) -> str:
        return "Dieses Bild gibt es in Bildarchiv nicht mehr, oder es ist dort geschützt."

    def eintrag_aus(self, adresse: str) -> str | None:
        rest = pfad_nach(adresse, self.oberflaeche, self.pfade)
        if rest is None or "/" in rest:
            return None
        return rest.lower() if UUID_MUSTER.fullmatch(rest) else None

    def bild_gueltig(self, kennung: str) -> bool:
        return UUID_MUSTER.fullmatch(kennung) is not None

    def _link(self, kennung: str) -> str:
        return f"{self.oberflaeche}/suche/{kennung}"

    async def _pruefen(self) -> AnbindungInfo:
        stand = await self._pruefen_mit(
            "/api/v1/app", lambda d: str(d.get("fassung") or "") if d.get("kennung") == "bildarchiv" else None
        )
        if isinstance(stand, AnbindungInfo):
            return stand
        version = f" {stand}" if stand else ""
        try:
            antwort = await self._anfrage("/api/v1/bilder", {"je_seite": 1}, pruefung=True)
        except httpx.HTTPError as f:
            return self._stand(False, False, f"Bildarchiv antwortet nicht ({ursache(f)}). Bis dahin gibt es keine Karten aus Bildarchiv.")
        if antwort.status_code in (401, 403) or antwort.is_redirect:
            return self._stand(True, False, self._abgewiesen())
        if antwort.status_code != 200:
            # Etwa Bildarchiv ohne Cloud (503) oder noch nicht eingerichtet
            return self._stand(
                True, False, f"Bildarchiv{version} meldet einen Fehler ({antwort.status_code}). Bis dahin gibt es keine Karten aus Bildarchiv."
            )
        return self._stand(True, True, f"Bildarchiv{version} ist bereit. Bilder fügst du über / ein.")

    @staticmethod
    def _angaben(roh: dict[str, object]) -> KartenAngaben:
        datei = einzeilig(roh.get("datei"))
        inhaltstyp = roh.get("inhaltstyp")
        return KartenAngaben(
            breite=zahl(roh.get("breite")),
            hoehe=zahl(roh.get("hoehe")),
            format=format_aus(datei, inhaltstyp if isinstance(inhaltstyp, str) else None),
        )

    @staticmethod
    def _titel(roh: dict[str, object], kennung: str) -> str:
        return einzeilig(roh.get("titel")) or einzeilig(roh.get("datei")) or kennung

    async def _suchen(self, text: str, anzahl: int) -> list[Treffer]:
        antwort = await self._anfrage("/api/v1/bilder", {"q": text, "ordnung": "passung", "je_seite": anzahl})
        if antwort.status_code != 200:
            raise self._ablehnung(antwort, "suche")
        eintraege = self._json(antwort).get("eintraege")
        treffer: list[Treffer] = []
        for roh in eintraege if isinstance(eintraege, list) else []:
            kennung = roh.get("id") if isinstance(roh, dict) else None
            if not isinstance(kennung, str) or not self.bild_gueltig(kennung):
                continue
            kennung = kennung.lower()
            treffer.append(Treffer(adresse=self._link(kennung), titel=self._titel(roh, kennung), angaben=self._angaben(roh), bild=kennung))
        return treffer

    async def _eintrag(self, kennung: str) -> Eintrag:
        antwort = await self._anfrage(f"/api/v1/bilder/{kennung}")
        if antwort.status_code != 200:
            raise self._ablehnung(antwort, "angaben")
        angaben = self._json(antwort).get("angaben")
        if not isinstance(angaben, dict) or str(angaben.get("id", "")).lower() != kennung:
            raise MarkdownCraftFehler("unbekannt", "Bildarchiv hat ein anderes Bild geliefert. Es wurde nichts geholt.", status=502)
        return Eintrag(titel=self._titel(angaben, kennung), angaben=self._angaben(angaben), bild=kennung)

    async def _bild(self, kennung: str, hoechstens: int) -> bytes | None:
        return await self._bilddaten(f"/api/v1/inhalt/vorschau/{kennung}", hoechstens)

    async def _original(self, kennung: str, hoechstens: int) -> bytes:
        return await self._originaldaten(f"/api/v1/inhalt/bild/{kennung}", hoechstens)
