"""Metadaten einer Seite für die Linkvorschau: nur Text aus `<title>`, Open-Graph und den üblichen Meta-Angaben.

Kein Skript läuft, kein Stil und kein Markup gelangen in das Ergebnis: Titel und Beschreibung sind bereinigter Text,
das Bild ist nur eine Adresse, die der Abruf wie jede andere prüft.
"""

from __future__ import annotations

import codecs
import re
from dataclasses import dataclass
from html.parser import HTMLParser
from urllib.parse import unquote, urljoin, urlsplit

TITEL_HOECHSTENS = 300
BESCHREIBUNG_HOECHSTENS = 600
SEITENNAME_HOECHSTENS = 120
HTML_TYPEN = frozenset({"text/html", "application/xhtml+xml"})

_META_ZEICHENSATZ = re.compile(rb"""<meta[^>]+charset\s*=\s*["']?\s*([A-Za-z0-9_.:-]+)""", re.IGNORECASE)
_STEUERZEICHEN = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f​-‏ -‮⁦-⁩﻿]")


@dataclass(frozen=True)
class Metadaten:
    titel: str
    beschreibung: str
    seitenname: str
    bild: str | None
    """Absolute Adresse des Vorschaubilds, noch ungeprüft."""


def text_sauber(roh: str | None, hoechstens: int) -> str:
    """Einzeiliger Text ohne Steuerzeichen, an einer Wortgrenze gekürzt."""
    if not roh:
        return ""
    text = " ".join(_STEUERZEICHEN.sub("", roh).split())
    if len(text) <= hoechstens:
        return text
    gekuerzt = text[: hoechstens - 3]
    leer = gekuerzt.rfind(" ")
    return (gekuerzt[:leer] if leer > hoechstens // 2 else gekuerzt).rstrip(" ,.;:") + "..."


def zeichensatz_von(daten: bytes, aus_kopf: str | None) -> str:
    """Zeichensatz aus dem Kopf der Antwort, sonst aus `<meta charset>`, sonst UTF-8."""
    kandidaten = [aus_kopf]
    treffer = _META_ZEICHENSATZ.search(daten[:4096])
    if treffer:
        kandidaten.append(treffer.group(1).decode("ascii", "ignore"))
    for name in kandidaten:
        if not name:
            continue
        try:
            return codecs.lookup(name).name
        except LookupError:
            continue
    return "utf-8"


class _Kopfleser(HTMLParser):
    """Sammelt `<title>` und `<meta>`; alles andere wird überlesen."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.metas: dict[str, str] = {}
        self.titel: str | None = None
        self._titel_teile: list[str] | None = None

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag == "meta":
            a = {k.lower(): (v or "") for k, v in attrs}
            schluessel = (a.get("property") or a.get("name") or "").strip().lower()
            if schluessel and "content" in a and schluessel not in self.metas:
                self.metas[schluessel] = a["content"]
        elif tag == "title" and self.titel is None and self._titel_teile is None:
            self._titel_teile = []

    def handle_data(self, data: str) -> None:
        if self._titel_teile is not None:
            self._titel_teile.append(data)

    def handle_endtag(self, tag: str) -> None:
        if tag == "title" and self._titel_teile is not None:
            self.titel = "".join(self._titel_teile)
            self._titel_teile = None


def _erstes(metas: dict[str, str], *namen: str) -> str | None:
    for name in namen:
        wert = metas.get(name, "").strip()
        if wert:
            return wert
    return None


def metadaten_aus_html(daten: bytes, zeichensatz: str | None, endadresse: str) -> Metadaten:
    """Liest Titel, Beschreibung, Seitenname und Bild; Open-Graph vor Twitter-Angaben vor `<title>` und `description`."""
    leser = _Kopfleser()
    try:
        leser.feed(daten.decode(zeichensatz_von(daten, zeichensatz), errors="replace"))
        leser.close()
    except (AssertionError, ValueError):
        pass  # Kaputtes HTML: es gilt, was bis dahin gelesen ist
    m = leser.metas
    bild = _erstes(m, "og:image:secure_url", "og:image", "og:image:url", "twitter:image", "twitter:image:src")
    return Metadaten(
        titel=text_sauber(_erstes(m, "og:title", "twitter:title") or leser.titel, TITEL_HOECHSTENS),
        beschreibung=text_sauber(_erstes(m, "og:description", "twitter:description", "description"), BESCHREIBUNG_HOECHSTENS),
        seitenname=text_sauber(_erstes(m, "og:site_name", "application-name"), SEITENNAME_HOECHSTENS),
        bild=urljoin(endadresse, bild) if bild else None,
    )


def wirt_von(adresse: str) -> str:
    """Rechner einer Adresse ohne `www.`."""
    rechner = (urlsplit(adresse).hostname or "").lower()
    return rechner.removeprefix("www.")


def dateiname_von(adresse: str) -> str:
    """Letzter Pfadteil einer Adresse (für Bilder und Dateien ohne HTML), sonst der Rechner."""
    teil = unquote(urlsplit(adresse).path.rstrip("/").rpartition("/")[2])
    return text_sauber(teil, TITEL_HOECHSTENS) or wirt_von(adresse)
