"""Text einer Seite für Suche, Titel und Gliederung, nach den Regeln der App (src/kern/suche.ts `seiteAnalysieren`,
src/markdown/vorspann.ts, src/markdown/anker.ts): Vorspann mit `title`, `icon`, `tags`, lesbarer Text ohne
Markdown-Zeichen und die Überschriften mit ihren Ankern. Wörtlicher Text (`.txt`) zählt ganz, Handschrift ohne Text.

Titel, Symbol und Schlagwörter liest der Dienst nach derselben Regel wie die App (`vorspann.py`)."""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass, field

from .pfade import datei_name, eltern_pfad, ist_handschrift, ist_markdown, ist_ordner_seiten_name, ohne_endung
from .vorspann import seiten_felder


@dataclass(frozen=True)
class Ueberschrift:
    ebene: int
    text: str
    anker: str
    pos: int
    """Stelle im lesbaren Text."""


@dataclass(frozen=True)
class SeitenAnalyse:
    titel: str | None = None
    """`title` im Vorspann (nur Markdown)."""
    symbol: str | None = None
    schlagwoerter: list[str] = field(default_factory=list)
    klartext: str = ""
    """Lesbarer Text ohne Markdown-Zeichen (Suche und Ausschnitte)."""
    ueberschriften: list[Ueberschrift] = field(default_factory=list)


# ---- Vorspann ----

_VORSPANN = re.compile(r"^---[ \t]*\n(?:(?![ \t]*\n)[^\n]*\n(?:[^\n]*\n)*?)?(?:---|\.\.\.)[ \t]*(?:\n|$)")
_YAML_ZEILE = re.compile(r"^(?:$|[ \t]|#|-(?:[ \t]|$)|[^\s:#][^:]*:(?:[ \t]|$))")
_YAML_EINTRAG = re.compile(r"^(?:-(?:[ \t]|$)|[^\s:#][^:]*:(?:[ \t]|$))")


def einheitlich(text: str) -> str:
    """Ohne BOM, Zeilenenden nur `\\n` (wie `zerlegeText` der App)."""
    return text.removeprefix("﻿").replace("\r\n", "\n").replace("\r", "\n")


def vorspann_laenge(text: str) -> int:
    """Länge des Vorspanns im einheitlichen Text samt Zeilenumbruch nach der Schlusszeile; 0 ohne Vorspann."""
    treffer = _VORSPANN.match(text)
    if not treffer:
        return 0
    zeilen = treffer.group(0).removesuffix("\n").split("\n")[1:-1]
    gueltig = all(_YAML_ZEILE.match(z) for z in zeilen) and (not zeilen or any(_YAML_EINTRAG.match(z) for z in zeilen))
    return len(treffer.group(0)) if gueltig else 0


def seiten_meta(text: str) -> SeitenAnalyse:
    """`title` (oder `titel`), `icon` und `tags` aus dem Vorspann, nach der Regel der App (`vorspann.seiten_felder`)."""
    roh = einheitlich(text)
    laenge = vorspann_laenge(roh)
    if not laenge:
        return SeitenAnalyse()
    felder = seiten_felder(roh[:laenge].removesuffix("\n").split("\n")[1:-1])
    return SeitenAnalyse(titel=felder.titel, symbol=felder.symbol, schlagwoerter=felder.schlagwoerter)


# ---- Anker ----


def anker_aus_text(text: str) -> str:
    """GitHub-Regel: klein, nur Buchstaben, Zeichen, Ziffern, `_`, `-` und Leerzeichen (die zu `-` werden)."""
    klein = text.strip().lower()
    erlaubt = "".join(z for z in klein if z in " -" or unicodedata.category(z)[0] in "LMN" or unicodedata.category(z) == "Pc")
    return erlaubt.replace(" ", "-")


class AnkerVergabe:
    """Vergibt Anker in Dokumentreihenfolge; Doppelte bekommen `-1`, `-2` usw."""

    def __init__(self) -> None:
        self._vergeben: dict[str, int] = {}

    def anker(self, text: str) -> str:
        grund = anker_aus_text(text)
        ergebnis = grund
        while ergebnis in self._vergeben:
            zaehler = self._vergeben.get(grund, 0) + 1
            self._vergeben[grund] = zaehler
            ergebnis = f"{grund}-{zaehler}"
        self._vergeben[ergebnis] = 0
        return ergebnis


# ---- Lesbarer Text ----

# Formen nach CommonMark und marked, wie src/markdown/htmlzeichen.ts (HTML_IM_TEXT); \w dort nur ASCII.
_TAGNAME = r"[A-Za-z][A-Za-z0-9_-]*"
_ATTRIBUTNAME = r"[A-Za-z_:][A-Za-z0-9_.:-]*"
_WERT = r"""(?:[^\s"'=<>`]+|'[^']*'|"[^"]*")"""
_ATTRIBUT = rf"\s+{_ATTRIBUTNAME}(?:\s*=\s*{_WERT})?"
_SCHEMA = r"[A-Za-z][A-Za-z0-9+.-]{1,31}"
_ADRESSZEICHEN = r"[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]"
_DOMAINTEIL = r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?"
_HTML_IM_TEXT = re.compile(
    "|".join(
        [
            rf"<{_TAGNAME}(?:{_ATTRIBUT})*\s*/?>",
            r"</[A-Za-z][A-Za-z0-9_:-]*\s*>",
            r"<!--(?:-?>|[\s\S]*?-->)",
            r"<\?[\s\S]*?\?>",
            r"<![A-Za-z][^>]*>",
            r"<!\[CDATA\[[\s\S]*?\]\]>",
            rf"<{_SCHEMA}:[^\x00-\x20<>]*>",
            rf"<{_ADRESSZEICHEN}+@{_DOMAINTEIL}(?:\.{_DOMAINTEIL})*>",
        ]
    )
)
_TRENNENDE_AUSZEICHNUNG = re.compile(r"^</?(?:td|th|tr|br|p|div|li|dt|dd|h[1-6]|caption|blockquote)\b", re.I)
_HTML_ZEICHEN = {"amp": "&", "lt": "<", "gt": ">", "quot": '"', "apos": "'", "nbsp": " "}


_ERSATZZEICHEN = "\ufffd"


def _zeichen_lesen(treffer: re.Match[str]) -> str:
    """Wie `htmlZeichenLesen` der App; nur ein halbes Ersatzpaar (U+D800 bis U+DFFF) wird U+FFFD. Die App behält es als
    einzelne Hälfte, UTF-8 kann sie nicht tragen: Die ganze Antwort mit diesem Ausschnitt ließe sich nicht schreiben."""
    dez, hexa, name = treffer.group(1), treffer.group(2), treffer.group(3)
    if name:
        return _HTML_ZEICHEN.get(name.lower(), treffer.group(0))
    code = int(dez) if dez else int(hexa, 16)
    if not 0 < code <= 0x10FFFF:
        return treffer.group(0)
    return _ERSATZZEICHEN if 0xD800 <= code <= 0xDFFF else chr(code)


def html_zeichen_lesen(text: str) -> str:
    return re.sub(r"&(?:#(\d+)|#x([\da-f]+)|([a-z]+));", _zeichen_lesen, text, flags=re.I)


def _wiki(treffer: re.Match[str]) -> str:
    return treffer.group(2) if treffer.group(2) is not None else treffer.group(1)


def inline_klartext(zeile: str) -> str:
    """Entfernt Inline-Markdown, damit Ausschnitte lesbar sind (`inlineKlartext` der App)."""
    zeile = re.sub(r"!\[([^\]]*)\]\([^)]*\)", r"\1", zeile)
    zeile = re.sub(r"\[\[([^\]|]+)(?:\|([^\]]+))?\]\]", _wiki, zeile)
    zeile = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", zeile)
    zeile = _HTML_IM_TEXT.sub(lambda m: " " if _TRENNENDE_AUSZEICHNUNG.match(m.group(0)) else "", zeile)
    zeile = re.sub(r"\*{1,3}|~~|==|`+", "", zeile)
    zeile = re.sub(r"(^|[\s(])[_~^]+|[_~^]+(?=[\s).,;:!?]|$)", lambda m: m.group(1) or "", zeile)
    return re.sub(r"&[#A-Za-z0-9_]+;", lambda m: html_zeichen_lesen(m.group(0)), zeile)


_ZAUN = re.compile(r"^ {0,3}(:{3,})[ \t]*(.*?)[ \t]*$")
_AUFKLAPPER = "details"
_OFFEN_AM_ENDE = re.compile(r"(?:^|[ \t]+)<!--[ \t]*kt:offen[ \t]*-->[ \t]*$")


def _zaunzeile(zeile: str) -> tuple[str, str] | None:
    """Name und Angabe eines Behälterzauns (`:::details Titel`), sonst None (`findeZaunzeile`)."""
    treffer = _ZAUN.match(zeile)
    if not treffer:
        return None
    rest = treffer.group(2)
    if rest == "":
        return "", ""
    if rest.startswith(":"):
        return None
    name = re.fullmatch(r"([A-Za-z][\w-]*)(?:[ \t]+([\s\S]*))?", rest, re.A)
    if not name:
        return "", rest
    return name.group(1).lower(), (name.group(2) or "").strip()


def _aufklapper_titel(angabe: str) -> tuple[int | None, str]:
    titel = _OFFEN_AM_ENDE.sub("", angabe).strip()
    kopf = re.fullmatch(r"(#{1,6})(?:[ \t]+([\s\S]*))?", titel)
    if not kopf:
        return None, titel
    return len(kopf.group(1)), re.sub(r"(?:^|[ \t]+)#+[ \t]*$", "", kopf.group(2) or "")


def _ueberschrift(zeile: str) -> tuple[int, str] | None:
    atx = re.match(r"^\s{0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$", zeile)
    if atx:
        return len(atx.group(1)), atx.group(2)
    zaun = _zaunzeile(zeile)
    if zaun and zaun[0] == _AUFKLAPPER:
        ebene, inhalt = _aufklapper_titel(zaun[1])
        return (ebene, inhalt.strip()) if ebene else None
    titel = re.match(r"^\s*<summary>\s*<h([1-6])>(.*?)</h\1>\s*</summary>\s*$", zeile, re.I)
    return (int(titel.group(1)), re.sub(r"</?[a-zA-Z][^>]*>", "", titel.group(2)).strip()) if titel else None


def _zaun_text(zeile: str) -> str | None:
    zaun = _zaunzeile(zeile)
    if zaun is None:
        return None
    return _aufklapper_titel(zaun[1])[1] if zaun[0] == _AUFKLAPPER else ""


def _block_zeile(zeile: str) -> str:
    zeile = re.sub(r"^\s*>\s?(\[![^\]]+\][-+]?\s*)?", "", zeile, count=1)
    zeile = re.sub(r"^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?", "", zeile, count=1)
    zeile = re.sub(r"^\s*\|", "", zeile, count=1)
    return re.sub(r"\|(?![^\[]*\]\])", " ", zeile)


_CODEZAUN = re.compile(r"^ {0,3}(`{3,}|~{3,})")


def seite_analysieren(roh: str) -> SeitenAnalyse:
    """Markdown: Vorspann, lesbarer Text (Code-Zäune mit ihrem Inhalt) und Überschriften."""
    meta = seiten_meta(roh)
    text = einheitlich(roh)
    anker = AnkerVergabe()
    ueberschriften: list[Ueberschrift] = []
    zeilen: list[str] = []
    laenge = 0
    im_zaun: str | None = None
    for zeile in text[vorspann_laenge(text) :].split("\n"):
        zaun = _CODEZAUN.match(zeile)
        if zaun and (im_zaun is None or zaun.group(1).startswith(im_zaun)):
            im_zaun = zaun.group(1) if im_zaun is None else None
            continue
        ue = _ueberschrift(zeile) if im_zaun is None else None
        if im_zaun is not None:
            lesbar = zeile
        elif ue:
            lesbar = inline_klartext(ue[1])
        else:
            zaun_text = _zaun_text(zeile)
            lesbar = inline_klartext(zaun_text if zaun_text is not None else _block_zeile(zeile))
        if ue:
            ueberschriften.append(Ueberschrift(ebene=ue[0], text=lesbar, anker=anker.anker(lesbar), pos=laenge))
        zeilen.append(lesbar)
        laenge += len(lesbar) + 1
    return SeitenAnalyse(
        titel=meta.titel, symbol=meta.symbol, schlagwoerter=meta.schlagwoerter, klartext="\n".join(zeilen), ueberschriften=ueberschriften
    )


def text_analysieren(roh: str) -> SeitenAnalyse:
    """Wörtlicher Text: der ganze Inhalt, ohne Vorspann, Überschriften und Links."""
    return SeitenAnalyse(klartext=einheitlich(roh))


def datei_analysieren(pfad: str, roh: str) -> SeitenAnalyse:
    if ist_handschrift(pfad):
        return SeitenAnalyse()
    return seite_analysieren(roh) if ist_markdown(pfad) else text_analysieren(roh)


def seiten_titel(pfad: str, analyse: SeitenAnalyse | None = None) -> str:
    """`title` im Vorspann, sonst der Dateiname ohne Endung; bei `index.md` und `README.md` der Name des Ordners."""
    if analyse is not None and analyse.titel:
        return analyse.titel
    name = datei_name(pfad)
    if ist_ordner_seiten_name(name) and eltern_pfad(pfad):
        return datei_name(eltern_pfad(pfad))
    return ohne_endung(name)
