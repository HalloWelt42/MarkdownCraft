"""Anbindung Videoarchiv: Videos aus der eigenen Videosammlung als Karte mit Titel, Bild, Dauer und Kanal.

Videoarchiv hat keine eigene Anmeldung, davor steht der Proxy. Der lässt Programme mit dem App-Schlüssel der Cloud
durch (Bearer), wenn das Konto des Schlüssels dort erlaubt ist. Genutzt werden nur lesende Wege:
- `GET /api/system/health`: `{status, app: "Videoarchiv", version}` (Prüfung),
- `GET /api/search/section/videos?q=&page=1&per_page=`: fertige Videos mit Titel, Kanal und Dauer (Suche),
- `GET /api/videos/{id}`: Angaben zu einem Video,
- `GET /api/player/{id}/thumbnail`: Vorschaubild; eine Umleitung (Bild nur im Netz außerhalb) holt MarkdownCraft nicht.

Links führen auf die Seite des Videos in Videoarchiv (`/watch/<id>`); auch `/m/video/<id>` (Telefon) wird erkannt.
"""

from __future__ import annotations

import re

from ..fehler import MarkdownCraftFehler
from ..vorschau.ablage import KartenAngaben
from .basis import AnbindungInfo
from .dienstkarten import Eintrag, HttpDienstkarten, Treffer, einzeilig, pfad_nach, zahl

#: Kennungen, die Videoarchiv vergibt: elf Zeichen (Videos aus dem Netz), eigene und lokale Aufnahmen
VIDEO_KENNUNG = re.compile(r"(?:[A-Za-z0-9_-]{11}|own_[0-9a-f]{12}|local_[0-9a-f]{12})")


class Videoarchiv(HttpDienstkarten):
    kennung = "videoarchiv"
    name = "Videoarchiv"
    pfade = ("/watch/", "/m/video/")
    dieser_eintrag = "Dieses Video"
    im_dienst = "in Videoarchiv"
    adress_einstellung = "MARKDOWNCRAFT_VIDEOARCHIV_ADRESSE"

    def _nicht_eingerichtet(self) -> str:
        if not self.adresse:
            return "Nicht eingerichtet. Setz im Sync-Dienst MARKDOWNCRAFT_VIDEOARCHIV_ADRESSE, dann kannst du Videos aus Videoarchiv als Karte einfügen."
        return self._ohne_schluessel()

    def _abgewiesen(self) -> str:
        return "Der Proxy vor Videoarchiv lässt MarkdownCraft nicht durch. Erlaub dort das Konto des App-Schlüssels von MarkdownCraft."

    def _sagt_eintrag_fehlt(self, detail: str) -> bool:
        return detail == "Video nicht gefunden"

    def eintrag_aus(self, adresse: str) -> str | None:
        rest = pfad_nach(adresse, self.oberflaeche, self.pfade)
        if rest is None or "/" in rest:
            return None
        return rest if VIDEO_KENNUNG.fullmatch(rest) else None

    def bild_gueltig(self, kennung: str) -> bool:
        return VIDEO_KENNUNG.fullmatch(kennung) is not None

    def _link(self, kennung: str) -> str:
        return f"{self.oberflaeche}/watch/{kennung}"

    async def _pruefen(self) -> AnbindungInfo:
        stand = await self._pruefen_mit(
            "/api/system/health", lambda d: str(d.get("version") or "") if d.get("app") == "Videoarchiv" else None
        )
        if isinstance(stand, AnbindungInfo):
            return stand
        version = f" {stand}" if stand else ""
        return self._stand(True, True, f"Videoarchiv{version} ist bereit. Videos fügst du über / ein.")

    @staticmethod
    def _angaben(roh: dict[str, object]) -> KartenAngaben:
        return KartenAngaben(dauer_s=zahl(roh.get("duration")), kanal=einzeilig(roh.get("channel_name"), 120) or None)

    async def _suchen(self, text: str, anzahl: int) -> list[Treffer]:
        antwort = await self._anfrage("/api/search/section/videos", {"q": text, "page": 1, "per_page": anzahl})
        if antwort.status_code != 200:
            raise self._ablehnung(antwort, "suche")
        eintraege = self._json(antwort).get("items")
        treffer: list[Treffer] = []
        for roh in eintraege if isinstance(eintraege, list) else []:
            kennung = roh.get("id") if isinstance(roh, dict) else None
            if not isinstance(kennung, str) or not self.bild_gueltig(kennung):
                continue
            treffer.append(
                Treffer(
                    adresse=self._link(kennung),
                    titel=einzeilig(roh.get("title")) or kennung,
                    angaben=self._angaben(roh),
                    bild=kennung,
                )
            )
        return treffer

    async def _eintrag(self, kennung: str) -> Eintrag:
        antwort = await self._anfrage(f"/api/videos/{kennung}")
        if antwort.status_code != 200:
            raise self._ablehnung(antwort, "angaben")
        roh = self._json(antwort)
        if roh.get("id") not in (None, kennung):
            raise MarkdownCraftFehler("unbekannt", "Videoarchiv hat ein anderes Video geliefert. Es wurde nichts geholt.", status=502)
        return Eintrag(titel=einzeilig(roh.get("title")) or kennung, angaben=self._angaben(roh), bild=kennung)

    async def _bild(self, kennung: str, hoechstens: int) -> bytes | None:
        return await self._bilddaten(f"/api/player/{kennung}/thumbnail", hoechstens)
