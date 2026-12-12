"""Attrappe der drei eigenen Dienste für Dienstkarten: Videoarchiv, Bildarchiv und die Ablage der Cloud.

Antwortet wie die echten Schnittstellen (Repos Videoarchiv, bildarchiv und Cloud, nur die lesenden Wege, die
MarkdownCraft nutzt) über einen `httpx.MockTransport`, je Rechner ein Dienst. Keine Anfrage erreicht einen echten Dienst.
Genutzt von dienst/tests/test_dienstkarten.py und tools/pruefen/dienst_mit_dienste_attrappe.py.

Schalter für die Tests: `alles_lesen` (Freigabe der Cloud), `proxy_laesst_durch` (Proxy vor Videoarchiv),
`bildarchiv_nimmt_an` (Konto des Schlüssels), `erreichbar` (je Rechner), `fehlende_wege` (Wege, die eine andere Fassung
des Dienstes nicht kennt: 404 "Not Found" wie ein unbekannter Weg in FastAPI). Jede Anfrage steht in `anfragen`.
"""

from __future__ import annotations

import io
import json
from dataclasses import dataclass, field
from datetime import UTC, datetime
from uuid import UUID

import httpx
from PIL import Image

SCHLUESSEL = "kw_app_attrappe"
VIDEOARCHIV = "https://tube.attrappe"
BILDARCHIV = "https://bilder.attrappe"
CLOUD = "https://wolke.attrappe"


def bild(format: str, breite: int, hoehe: int, farbe: tuple[int, int, int]) -> bytes:
    ausgabe = io.BytesIO()
    Image.new("RGB", (breite, hoehe), farbe).save(ausgabe, format)
    return ausgabe.getvalue()


@dataclass
class Video:
    id: str
    title: str
    channel_name: str
    duration: int
    upload_date: str | None = None
    #: Vorschaubild nur über eine Umleitung (im echten Videoarchiv: Bild aus dem Netz außerhalb)
    bild_umgeleitet: bool = False


@dataclass
class Bildeintrag:
    id: str
    datei: str
    titel: str
    breite: int
    hoehe: int
    inhaltstyp: str


@dataclass
class Datei:
    id: UUID
    pfad: str
    inhalt: bytes
    inhaltstyp: str | None
    typ: str = "datei"
    geaendert: datetime = field(default_factory=lambda: datetime(2026, 11, 20, 9, 30, tzinfo=UTC))

    @property
    def name(self) -> str:
        return self.pfad.rpartition("/")[2]


def _videos() -> list[Video]:
    return [
        Video("aB3dE5fG7hJ", "Vortrag über Gartenplanung", "Gartenkanal", 1834, "2025-04-12 00:00:00"),
        Video("own_0123456789ab", "Probeaufnahme aus der Werkstatt", "Eigene Aufnahmen", 95, "20260101"),
        Video("Zz9_-Yy8Xx7", "Der Garten im Herbst", "Gartenkanal", 622, None, bild_umgeleitet=True),
    ]


def _bilder() -> list[Bildeintrag]:
    return [
        Bildeintrag("6f1c2a4e-9b0d-4c3e-8a71-2d5f6e7a8b90", "sonnenblumen.jpg", "Sonnenblumen am Zaun", 4032, 3024, "image/jpeg"),
        Bildeintrag("0a9b8c7d-6e5f-4a3b-9c2d-1e0f9a8b7c6d", "skizze-grundriss.png", "", 1600, 900, "image/png"),
    ]


def _dateien() -> list[Datei]:
    return [
        Datei(UUID("11111111-2222-4333-8444-555555555551"), "Dokumente", b"", None, typ="ordner"),
        Datei(UUID("11111111-2222-4333-8444-555555555552"), "Dokumente/2026/Bericht Garten.pdf", b"%PDF-1.4 Garten" + bytes(2400), "application/pdf"),
        Datei(UUID("11111111-2222-4333-8444-555555555553"), "Bilder/Garten/Beet (Mai).jpg", bild("JPEG", 1200, 900, (90, 140, 60)), "image/jpeg"),
        Datei(UUID("11111111-2222-4333-8444-555555555554"), "Dokumente/Notizen.md", "Das Beet im Garten braucht Wasser.".encode(), "text/markdown"),
    ]


@dataclass
class DiensteAttrappe:
    videos: list[Video] = field(default_factory=_videos)
    bilder: list[Bildeintrag] = field(default_factory=_bilder)
    dateien: list[Datei] = field(default_factory=_dateien)
    alles_lesen: bool = True
    proxy_laesst_durch: bool = True
    bildarchiv_nimmt_an: bool = True
    erreichbar: dict[str, bool] = field(default_factory=lambda: {"tube.attrappe": True, "bilder.attrappe": True, "wolke.attrappe": True})
    fehlende_wege: set[tuple[str, str]] = field(default_factory=set)
    """(Rechner, Pfadanfang) der Wege, die der Dienst nicht kennt, etwa ("tube.attrappe", "/api/videos/")."""
    anfragen: list[tuple[str, str, str]] = field(default_factory=list)
    """(Rechner, Methode, Pfad samt Abfrage) jeder Anfrage."""

    def transport(self) -> httpx.MockTransport:
        return httpx.MockTransport(self.bearbeiten)

    def zahl(self, rechner: str) -> int:
        return sum(1 for r, _, _ in self.anfragen if r == rechner)

    async def bearbeiten(self, anfrage: httpx.Request) -> httpx.Response:
        rechner = anfrage.url.host
        self.anfragen.append((rechner, anfrage.method, anfrage.url.raw_path.decode()))
        if not self.erreichbar.get(rechner, False):
            raise httpx.ConnectError("keine Verbindung", request=anfrage)
        angemeldet = anfrage.headers.get("authorization") == f"Bearer {SCHLUESSEL}"
        if any(rechner == r and anfrage.url.path.startswith(anfang) for r, anfang in self.fehlende_wege):
            return httpx.Response(404, json={"detail": "Not Found"})
        if rechner == "tube.attrappe":
            return self._videoarchiv(anfrage, angemeldet)
        if rechner == "bilder.attrappe":
            return self._bildarchiv(anfrage, angemeldet)
        return self._cloud(anfrage, angemeldet)

    # ---- Videoarchiv (hinter dem Proxy) ----

    def _video(self, kennung: str) -> Video | None:
        return next((v for v in self.videos if v.id == kennung), None)

    def _videoarchiv(self, anfrage: httpx.Request, angemeldet: bool) -> httpx.Response:
        if anfrage.url.path == "/_proxy/anmelden":
            # Die Anmeldung des Proxys ist eine allgemeine Seite: Die Linkvorschau würde sie als Vorschau ablegen.
            return httpx.Response(200, html="<html><head><title>Anmelden</title></head><body>Anmelden im Heimnetz</body></html>")
        if not (angemeldet and self.proxy_laesst_durch):
            return httpx.Response(302, headers={"Location": f"{VIDEOARCHIV}/_proxy/anmelden"})
        pfad, p = anfrage.url.path, anfrage.url.params
        if pfad == "/api/system/health":
            return httpx.Response(200, json={"status": "ok", "app": "Videoarchiv", "version": "2.97.4"})
        if pfad == "/api/search/section/videos":
            q = p.get("q", "").casefold()
            gefunden = [v for v in self.videos if q in v.title.casefold() or q in v.channel_name.casefold()]
            je_seite = int(p.get("per_page", "20"))
            items = [
                {"id": v.id, "title": v.title, "channel_id": "k1", "channel_name": v.channel_name, "duration": v.duration,
                 "upload_date": v.upload_date, "view_count": 3}
                for v in gefunden[:je_seite]
            ]
            return httpx.Response(200, json={"section": "videos", "total": len(gefunden), "more": False, "items": items, "page": 1, "per_page": je_seite})
        if pfad.startswith("/api/videos/"):
            v = self._video(pfad.removeprefix("/api/videos/"))
            if v is None:
                return httpx.Response(404, json={"detail": "Video nicht gefunden"})
            return httpx.Response(200, json={"id": v.id, "title": v.title, "channel_name": v.channel_name, "duration": v.duration,
                                             "upload_date": v.upload_date, "status": "ready", "file_size": 123456})
        if pfad.startswith("/api/player/") and pfad.endswith("/thumbnail"):
            v = self._video(pfad.split("/")[3])
            if v is None:
                return httpx.Response(404, json={"detail": "Video nicht gefunden"})
            if v.bild_umgeleitet:
                return httpx.Response(307, headers={"Location": f"/api/player/{v.id}/rss-thumb"})
            return httpx.Response(200, content=bild("JPEG", 1280, 720, (200, 80, 40)), headers={"Content-Type": "image/jpeg"})
        return httpx.Response(404, json={"detail": "Not Found"})

    # ---- Bildarchiv ----

    def _bild(self, kennung: str) -> Bildeintrag | None:
        return next((b for b in self.bilder if b.id == kennung), None)

    def _bildarchiv(self, anfrage: httpx.Request, angemeldet: bool) -> httpx.Response:
        pfad, p = anfrage.url.path, anfrage.url.params
        if pfad == "/api/v1/app":
            return httpx.Response(200, json={"kennung": "bildarchiv", "fassung": "0.5.0", "einrichtung_noetig": False, "besitzer": "admin"})
        if not (angemeldet and self.bildarchiv_nimmt_an):
            return httpx.Response(401, json={"detail": "Nicht angemeldet"}, headers={"WWW-Authenticate": "Cloud-Sitzung"})
        if pfad == "/api/v1/bilder":
            q = p.get("q", "").casefold()
            gefunden = [b for b in self.bilder if q in b.titel.casefold() or q in b.datei.casefold()]
            je_seite = int(p.get("je_seite", "60"))
            eintraege = [
                {"id": b.id, "datei": b.datei, "pfad": f"Bilder/{b.datei}", "stufe": "gut", "frei": True, "breite": b.breite, "hoehe": b.hoehe,
                 "titel": b.titel, "beschreibung": "", "favorit": False, "geschuetzt": False, "erstellt_am": "2026-05-01T10:00:00Z"}
                for b in gefunden[:je_seite]
            ]
            return httpx.Response(200, json={"eintraege": eintraege, "gesamt": len(gefunden), "seite": 1, "je_seite": je_seite})
        if pfad.startswith("/api/v1/bilder/"):
            b = self._bild(pfad.removeprefix("/api/v1/bilder/"))
            if b is None:
                return httpx.Response(404, json={"detail": f"Kein Bild {pfad.rpartition('/')[2]}"})
            angaben = {"id": b.id, "datei": b.datei, "bytes": 2_400_000, "inhaltstyp": b.inhaltstyp, "breite": b.breite, "hoehe": b.hoehe,
                       "titel": b.titel, "beschreibung": "", "erstellt_am": "2026-05-01T10:00:00Z"}
            return httpx.Response(200, json={"angaben": angaben, "knoten_id": str(UUID(int=1)), "pfad": f"Bilder/{b.datei}", "begleitdatei": None, "frei": True})
        if pfad.startswith("/api/v1/inhalt/vorschau/"):
            b = self._bild(pfad.rpartition("/")[2])
            if b is None:
                return httpx.Response(404, json={"detail": "Kein Bild"})
            return httpx.Response(200, content=bild("WEBP", 480, round(480 * b.hoehe / b.breite), (230, 190, 40)), headers={"Content-Type": "image/webp"})
        return httpx.Response(404, json={"detail": "Not Found"})

    # ---- Cloud, Ablage für Apps ----

    def _knoten(self, d: Datei, im_namen: bool | None = None) -> dict[str, object]:
        knoten: dict[str, object] = {
            "id": str(d.id), "parent_id": None, "name": d.name, "typ": d.typ, "pfad": d.pfad, "recht": "lesen", "etag": "e1",
            "groesse": len(d.inhalt) if d.typ == "datei" else None, "inhaltstyp": d.inhaltstyp,
            "erstellt_am": d.geaendert.isoformat(), "geaendert_am": d.geaendert.isoformat(),
        }
        if im_namen is not None:
            knoten["im_namen"] = im_namen
        return knoten

    def _cloud(self, anfrage: httpx.Request, angemeldet: bool) -> httpx.Response:
        if not angemeldet:
            return httpx.Response(401, json={"detail": "Unbekannter App-Schlüssel"})
        pfad, p = anfrage.url.path.removeprefix("/api/v1/ablage"), anfrage.url.params
        ohne_freigabe = httpx.Response(403, json={"detail": 'Nur mit der Freigabe "Alles lesen" (Cloud, Einstellungen, Zugänge)'})
        if pfad == "/ich":
            return httpx.Response(200, json={"app": "MarkdownCraft", "konto": "probe", "rechte": [{"knoten_id": str(UUID(int=7)), "pfad": "Apps", "recht": "lesen"}]})
        if pfad == "/wurzel/kinder":
            if not self.alles_lesen:
                return ohne_freigabe
            return httpx.Response(200, json=[self._knoten(d) for d in self.dateien if "/" not in d.pfad][: int(p.get("anzahl", "200"))])
        if pfad == "/volltext" and anfrage.method == "POST":
            if not self.alles_lesen:
                return ohne_freigabe
            frage = json.loads(anfrage.content)
            q = frage["q"].casefold()
            treffer = []
            for d in self.dateien:
                if q in d.name.casefold():
                    treffer.append(self._knoten(d, im_namen=True))
                elif d.inhaltstyp and d.inhaltstyp.startswith("text/") and q in d.inhalt.decode().casefold():
                    treffer.append(self._knoten(d, im_namen=False))
            # Wie die echte Suche: nach Passung, nicht nach Art; der Inhalt kann vor dem Namen kommen
            treffer.sort(key=lambda t: bool(t["im_namen"]))
            return httpx.Response(200, json=treffer[: frage.get("anzahl", 30)])
        if pfad == "/pfad":
            d = next((d for d in self.dateien if d.pfad == p["pfad"]), None)
            if d is None or not self.alles_lesen:
                # Wie die echte Cloud: Fehlt die Datei oder darf die App sie nicht sehen, lautet die Antwort gleich.
                return httpx.Response(404, json={"detail": "Nicht gefunden"})
            return httpx.Response(200, json=self._knoten(d))
        if pfad.startswith("/knoten/"):
            teile = pfad.split("/")
            d = next((d for d in self.dateien if str(d.id) == teile[2]), None)
            if d is None:
                return httpx.Response(404, json={"detail": "Nicht gefunden"})
            if not self.alles_lesen:
                return httpx.Response(403, json={"detail": "Kein Recht"})
            if len(teile) == 3:
                return httpx.Response(200, json=self._knoten(d))
            if teile[3] == "inhalt":
                return httpx.Response(200, content=d.inhalt, headers={"Content-Type": d.inhaltstyp or "application/octet-stream"})
        return httpx.Response(404, json={"detail": "Not Found"})
