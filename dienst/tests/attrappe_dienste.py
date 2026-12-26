"""Attrappe der drei eigenen Dienste für Dienstkarten: Videoarchiv, Bildarchiv und die Ablage der Cloud.

Antwortet wie die echten Schnittstellen (Repos Videoarchiv, bildarchiv und Cloud, nur die Wege, die
MarkdownCraft nutzt; abgelegt wird im Speicher) über einen `httpx.MockTransport`, je Rechner ein Dienst. Keine Anfrage erreicht einen echten Dienst.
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
from email import message_from_bytes
from uuid import UUID, uuid4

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
    frei: bool = True
    sammlungen: list[str] = field(default_factory=list)
    inhalt: bytes | None = None
    stufe: str = "eigenes-foto"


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
        Bildeintrag("6f1c2a4e-9b0d-4c3e-8a71-2d5f6e7a8b90", "sonnenblumen.jpg", "Sonnenblumen am Zaun", 4032, 3024, "image/jpeg", sammlungen=["Garten"]),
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
    sammlungen: list[dict[str, object]] = field(default_factory=lambda: [
        {"name": "Garten", "art": "eigen", "schutz": False}, {"name": "Geheim", "art": "eigen", "schutz": True},
    ])
    originale: dict[str, bytes] = field(default_factory=dict)
    """Inhalt der Bilddatei je Kennung in Bildarchiv, wenn er nicht aus Maßen und Art entstehen soll."""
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

    @staticmethod
    def _ganzes(b: Bildeintrag) -> dict[str, object]:
        angaben = {"id": b.id, "datei": b.datei, "bytes": 2_400_000, "inhaltstyp": b.inhaltstyp, "breite": b.breite, "hoehe": b.hoehe,
                   "titel": b.titel, "beschreibung": "", "erstellt_am": "2026-05-01T10:00:00Z", "sammlungen": b.sammlungen}
        return {"angaben": angaben, "knoten_id": str(UUID(int=1)), "pfad": f"Bilder/{b.datei}", "begleitdatei": None, "frei": b.frei}

    def _hochladen(self, anfrage: httpx.Request) -> httpx.Response:
        """Nimmt ein Bild wie Bildarchiv an: denselben Inhalt nur einmal (200 statt 201)."""
        kopf = f"Content-Type: {anfrage.headers['content-type']}\r\n\r\n".encode()
        teile = {t.get_param("name", header="content-disposition"): t for t in message_from_bytes(kopf + anfrage.content).get_payload()}  # type: ignore[union-attr]
        inhalt = teile["datei"].get_payload(decode=True)
        da = next((b for b in self.bilder if b.inhalt == inhalt), None)
        if da is not None:
            return httpx.Response(200, json=self._ganzes(da))
        stufe = json.loads(teile["herkunft"].get_payload(decode=True))["stufe"]
        with Image.open(io.BytesIO(inhalt)) as gelesen:
            breite, hoehe = gelesen.size
        name = teile["datei"].get_filename() or "bild"
        neu = Bildeintrag(str(uuid4()), name, name.rpartition(".")[0], breite, hoehe, teile["datei"].get_content_type(), stufe != "ungeklaert", [], inhalt, stufe)
        self.bilder.insert(0, neu)
        return httpx.Response(201, json=self._ganzes(neu))

    def _bildarchiv(self, anfrage: httpx.Request, angemeldet: bool) -> httpx.Response:
        pfad, p = anfrage.url.path, anfrage.url.params
        if pfad == "/api/v1/app":
            return httpx.Response(200, json={"kennung": "bildarchiv", "fassung": "0.5.0", "einrichtung_noetig": False, "besitzer": "admin"})
        if not (angemeldet and self.bildarchiv_nimmt_an):
            return httpx.Response(401, json={"detail": "Nicht angemeldet"}, headers={"WWW-Authenticate": "Cloud-Sitzung"})
        if pfad == "/api/v1/sammlungen" and anfrage.method == "POST":
            neu = {"art": "eigen", "schutz": False, **json.loads(anfrage.content)}
            self.sammlungen.append(neu)
            return httpx.Response(201, json=neu)
        if pfad == "/api/v1/sammlungen":
            return httpx.Response(200, json=[{**s, "anzahl": sum(s["name"] in b.sammlungen for b in self.bilder), "vorschau": []} for s in self.sammlungen])
        if pfad == "/api/v1/bilder" and anfrage.method == "POST":
            return self._hochladen(anfrage)
        if pfad.startswith("/api/v1/bilder/") and pfad.endswith("/sammlungen"):
            b, e = self._bild(pfad.split("/")[4]), json.loads(anfrage.content)
            if b is None or not any(s["name"] == e["name"] for s in self.sammlungen):
                return httpx.Response(404, json={"detail": f"Keine Sammlung \"{e['name']}\""})
            b.sammlungen = [*{*b.sammlungen, e["name"]}]
            return httpx.Response(200, json=self._ganzes(b))
        if pfad.startswith(("/api/v1/einfuegen/", "/api/v1/inhalt/bild/")):
            b = self._bild(pfad.removesuffix("/datei").rpartition("/")[2])
            if b is None:
                return httpx.Response(404, json={"detail": f"Kein Bild {pfad.removesuffix('/datei').rpartition('/')[2]}"})
            if pfad.startswith("/api/v1/einfuegen/") and not b.frei:
                return httpx.Response(403, json={"detail": "Gesperrt (Fremd ohne Freigabe): Nur zum Ansehen und als Anregung."})
            inhalt = b.inhalt or self.originale.get(b.id) or bild("PNG" if b.inhaltstyp == "image/png" else "JPEG", b.breite, b.hoehe, (60, 130, 90))
            return httpx.Response(200, content=inhalt, headers={"Content-Type": b.inhaltstyp})
        if pfad == "/api/v1/bilder":
            q = p.get("q", "").casefold()
            sammlung = p.get("sammlung", "")
            gefunden = [b for b in self.bilder if (q in b.titel.casefold() or q in b.datei.casefold()) and (not sammlung or sammlung in b.sammlungen)]
            je_seite = int(p.get("je_seite", "60"))
            ab = (int(p.get("seite", "1")) - 1) * je_seite
            eintraege = [
                {"id": b.id, "datei": b.datei, "pfad": f"Bilder/{b.datei}", "stufe": b.stufe, "frei": b.frei, "breite": b.breite, "hoehe": b.hoehe,
                 "titel": b.titel, "beschreibung": "", "favorit": False, "geschuetzt": False, "erstellt_am": "2026-05-01T10:00:00Z"}
                for b in gefunden[ab : ab + je_seite]
            ]
            return httpx.Response(200, json={"eintraege": eintraege, "gesamt": len(gefunden), "seite": ab // je_seite + 1, "je_seite": je_seite})
        if pfad.startswith("/api/v1/bilder/"):
            b = self._bild(pfad.removeprefix("/api/v1/bilder/"))
            if b is None:
                return httpx.Response(404, json={"detail": f"Kein Bild {pfad.rpartition('/')[2]}"})
            return httpx.Response(200, json=self._ganzes(b))
        if pfad.startswith("/api/v1/inhalt/vorschau/"):
            b = self._bild(pfad.rpartition("/")[2])
            if b is None:
                return httpx.Response(404, json={"detail": "Kein Bild"})
            klein = io.BytesIO()
            with Image.open(io.BytesIO(b.inhalt or bild("PNG", 480, round(480 * b.hoehe / b.breite), (230, 190, 40)))) as ganz:
                ganz.convert("RGB").resize((480, round(480 * b.hoehe / b.breite))).save(klein, "WEBP")
            return httpx.Response(200, content=klein.getvalue(), headers={"Content-Type": "image/webp"})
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
