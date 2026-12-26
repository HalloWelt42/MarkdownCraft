"""Attrappe von BücherFreunde: die Wege unter /api/v1/schreiben, die MarkdownCraft nutzt, über httpx.MockTransport.
Genutzt von test_buecherfreunde.py; Buch und Seiten sind erfunden."""

from __future__ import annotations

import hashlib
import io
from dataclasses import dataclass, field

import httpx
from PIL import Image, ImageDraw

SCHLUESSEL = "kw_app_attrappe"
ADRESSE = "https://buecher.attrappe"
WEG = "/api/v1/schreiben/"


def fassung(inhalt: bytes) -> str:
    return hashlib.sha256(inhalt).hexdigest()[:32]


def seitenbild(breite: int) -> bytes:
    """Eine erfundene Übungsseite, hochkant."""
    hoehe, f = round(breite * 1.415), breite / 800
    bild = Image.new("RGB", (breite, hoehe), "white")
    stift = ImageDraw.Draw(bild)
    for x, y in ((40, 100), (420, 100), (40, 420), (420, 420), (40, 760)):
        stift.rectangle((x * f, y * f, (x + 24) * f, (y + 24) * f), fill=(20, 90, 200))
        for zeile in range(3):
            stift.rectangle(((x + 40) * f, (y + 6 + zeile * 60) * f, (x + 300 - zeile * 40) * f, (y + 14 + zeile * 60) * f), fill=(60, 60, 60))
    ausgabe = io.BytesIO()
    bild.save(ausgabe, "WEBP", quality=80)
    return ausgabe.getvalue()


@dataclass
class Blatt:
    id: str
    pfad: str
    inhalt: bytes
    geaendert_am: str = "2026-12-24T09:00:00Z"
    geloescht_am: str | None = None


def _stelle(nr: int, text: str, ort: str, weg: str, buch: str = "Wolken über dem Deich", farbe: str = "#ffee58", notiz: str = "") -> dict[str, object]:
    return {"id": nr, "text": text, "buch": buch, "autor": "Ina Behrend", "ort": ort, "weg": weg, "farbe": farbe, "name": "", "notiz": notiz}


TEXTSTELLEN = [
    _stelle(4, "Ein Deich ist nur so stark wie die Grasnarbe, die ihn zusammenhält.", "Seite 47", "/book/12/read?page=47", notiz="Für den Vortrag"),
    _stelle(3, "Wer den Deich im Frühjahr schont, spart sich im Herbst die Hälfte der Arbeit.", "Seite 52", "/book/12/read?page=52", farbe="#66bb6a"),
    _stelle(2, "Schafe treten den Boden fest, ohne die Wurzeln zu verletzen.\n\nKein Gerät kann * das so gut wie eine Herde, die langsam über die Böschung zieht.",
            "", "/book/15/read?cfi=epubcfi%28%2F6%2F4%21%2F4%2F2%29", buch="Das Haus am Kanal"),
]


@dataclass
class BuecherFreundeAttrappe:
    blaetter: dict[str, Blatt] = field(default_factory=dict)
    nimmt_an: bool = True
    erreichbar: bool = True
    anfragen: list[str] = field(default_factory=list)

    def legen(self, nr: str, pfad: str, inhalt: bytes) -> Blatt:
        self.blaetter[nr] = Blatt(nr, pfad, inhalt)
        return self.blaetter[nr]

    def transport(self) -> httpx.MockTransport:
        return httpx.MockTransport(self.antwort)

    def antwort(self, a: httpx.Request) -> httpx.Response:
        self.anfragen.append(f"{a.method} {a.url.path}")
        if not self.erreichbar:
            raise httpx.ConnectError("keine Verbindung", request=a)
        if not self.nimmt_an or a.headers.get("authorization") != f"Bearer {SCHLUESSEL}":
            return httpx.Response(403, json={"detail": "Die App MarkdownCraft darf keine Buchseiten beschreiben"})
        teile = a.url.path.removeprefix(WEG).split("/")
        if teile[0] == "textstellen":
            woerter = a.url.params.get("q", "").casefold().split()
            passend = [t for t in TEXTSTELLEN if all(w in " ".join(map(str, t.values())).casefold() for w in woerter)]
            return httpx.Response(200, json=passend[: int(a.url.params["anzahl"])])
        if teile[0] == "seite":
            return self._seite(a, int(teile[1]), int(teile[2]))
        return self._liste(a) if len(teile) == 1 else self._blatt(a, teile[1], teile[2:])

    def _liste(self, a: httpx.Request) -> httpx.Response:
        weg = a.url.params.get("geloescht") == "true"
        liste = [
            {"id": b.id, "pfad": b.pfad, "fassung": fassung(b.inhalt), "groesse": len(b.inhalt), "angelegt_am": b.geaendert_am,
             "geaendert_am": b.geaendert_am, "geloescht_am": b.geloescht_am}
            for b in self.blaetter.values() if (b.geloescht_am is not None) == weg
        ]
        marke = f'"{fassung(repr(liste).encode())}"'
        if a.headers.get("if-none-match") == marke:
            return httpx.Response(304, headers={"ETag": marke})
        return httpx.Response(200, json=liste, headers={"ETag": marke})

    def _blatt(self, a: httpx.Request, nr: str, rest: list[str]) -> httpx.Response:
        b = self.blaetter.get(nr)
        if b is None or (b.geloescht_am is not None and rest != ["zurueck"]):
            return httpx.Response(404, json={"detail": "Diese Eintragung gibt es nicht"})
        if rest == ["zurueck"]:
            b.geloescht_am = None
            return httpx.Response(204)
        if a.method == "DELETE":
            b.geloescht_am = "2026-12-24T10:00:00Z"
            return httpx.Response(204)
        if a.method == "PUT":
            if a.headers.get("if-match", "").strip('"') != fassung(b.inhalt):
                return httpx.Response(412, json={"detail": "Das Blatt wurde inzwischen geändert"})
            b.inhalt = a.content
            return httpx.Response(200, json={"fassung": fassung(b.inhalt)})
        return httpx.Response(200, content=b.inhalt, headers={"ETag": f'"{fassung(b.inhalt)}"', "Content-Type": "image/svg+xml"})

    def _seite(self, a: httpx.Request, buch: int, seite: int) -> httpx.Response:
        if seite > 200:
            return httpx.Response(404, json={"detail": "Diese Seite gibt es im Buch nicht"})
        breite = next((b for b in (800, 1600, 3200) if int(a.url.params["breite"]) <= b), 3200)
        marke = f'"{buch}-{seite}-{breite}"'
        if a.headers.get("if-none-match") == marke:
            return httpx.Response(304, headers={"ETag": marke})
        return httpx.Response(200, content=seitenbild(breite), headers={"ETag": marke, "Content-Type": "image/webp"})
