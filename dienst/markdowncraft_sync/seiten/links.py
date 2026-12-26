"""Links in Markdown finden und nach Umbenennen oder Verschieben anpassen, Zwilling von src/kern/links.ts.

Erkannt werden `[t](ziel)`, `![a](ziel)`, Linkdefinitionen `[id]: ziel`, `src`/`href` in HTML und `[[Wiki]]`, nie in
Vorspann, Code-Zäunen oder Inline-Code. Anpassen betrifft nur Links mit Pfad (relative Markdown- und HTML-Links, dazu
Wiki-Links auf Handschrift `[[~handschrift/...]]`); andere Wiki-Links lösen über Titel und Begriffe auf und bleiben, wie
sie sind. Anpassen ersetzt nur den Zielteil, alles andere bleibt byte-genau. Die gemeinsame Probe mit der App steht in
tests/gleich_links.json.
"""

from __future__ import annotations

import re
from collections.abc import Callable
from dataclasses import dataclass
from urllib.parse import unquote

from .pfade import datei_name, eltern_pfad, ist_seiten_datei
from .text import vorspann_laenge

Umzug = Callable[[str], "str | None"]
"""Neuer Pfad eines Ziels nach dem Umzug, oder None, wenn es bleibt."""

HANDSCHRIFT_ORDNER = "Handschrift"
HANDSCHRIFT_ENDUNG = ".handschrift.svg"
HANDSCHRIFT_VORSILBE = "~handschrift/"
#: Verweis auf eine Tonnotiz (FORMAT.md): eine Kennung, kein Pfad im Bereich
TONNOTIZ_VORSILBE = "~tonnotizen/"


@dataclass
class LinkFund:
    art: str
    """markdown, bild, definition, html oder wiki."""
    start: int
    ende: int
    ziel: str


@dataclass
class Anpassung:
    text: str
    anzahl: int


# ---- Pfade (wie src/kern/pfade.ts) ----


def _teile(pfad: str) -> list[str]:
    return [] if pfad == "" else pfad.split("/")


def verbinden(*stuecke: str | None) -> str:
    return re.sub(r"^/|/$", "", re.sub(r"/+", "/", "/".join(s for s in stuecke if s)))


def normalisieren(pfad: str) -> str | None:
    teile: list[str] = []
    for teil in pfad.replace("\\", "/").split("/"):
        if teil in ("", "."):
            continue
        if teil == "..":
            if not teile:
                return None
            teile.pop()
            continue
        teile.append(teil)
    return "/".join(teile)


def aufloesen(basis: str, verweis: str) -> str | None:
    """Löst einen relativen Verweis der Datei `basis` auf; None, wenn er die Wurzel verlässt."""
    if verweis.startswith("/"):
        return normalisieren(verweis)
    return normalisieren(verbinden(eltern_pfad(basis), verweis))


def relativer_pfad(von: str, nach: str) -> str:
    """Relativer Weg von der Datei `von` zum Ziel `nach`, etwa `../Ordner/Seite.md`."""
    basis = _teile(eltern_pfad(von))
    ziel = _teile(nach)
    gemeinsam = 0
    while gemeinsam < len(basis) and gemeinsam < len(ziel) - 1 and basis[gemeinsam] == ziel[gemeinsam]:
        gemeinsam += 1
    return "/".join([".."] * (len(basis) - gemeinsam) + ziel[gemeinsam:]) or datei_name(nach)


def praefix_tauschen(pfad: str, alt: str, neu: str) -> str | None:
    if pfad == alt:
        return neu
    if alt != "" and pfad.startswith(f"{alt}/"):
        return verbinden(neu, pfad[len(alt) + 1 :])
    return None


@dataclass(frozen=True)
class Schritt:
    """Ein Umzug `alt` nach `neu` (Datei oder Ordner) wie `Umzug` der App. `seite_mit_datei`: Der Ordner einer Seite mit
    eigener Datei; deren künftige Seite `Ordner.md` zieht dann nicht mit dem Ordner um (src/kern/seitenpfade.ts)."""

    alt: str
    neu: str
    seite_mit_datei: bool = False


def _kuenftige_seite(ordner: str) -> str:
    return f"{ordner}.md"


def pfad_nach_umzug(pfad: str, u: Schritt) -> str | None:
    darin = praefix_tauschen(pfad, u.alt, u.neu)
    if darin is not None:
        return darin
    if not u.seite_mit_datei and u.alt != "" and not ist_seiten_datei(u.alt) and pfad == _kuenftige_seite(u.alt):
        return _kuenftige_seite(u.neu)
    return None


def umzug_funktion(schritte: list[Schritt]) -> Umzug:
    """Neuer Pfad nach den Schritten einer Handlung (sie treffen nie denselben Pfad), wie `pfadNachHandlung` der App."""

    def umzug(pfad: str) -> str | None:
        for u in schritte:
            neu = pfad_nach_umzug(pfad, u)
            if neu is not None:
                return neu
        return None

    return umzug


# ---- Code-Bereiche ausnehmen ----


def vorspann_ende(text: str) -> int:
    """Ende des Vorspanns im Originaltext (mit BOM und `\\r\\n`), wie `vorspannFinden` der App; 0 ohne Vorspann."""
    bom = text.startswith("﻿")
    original = text[1:] if bom else text
    einheitlich: list[str] = []
    entfernt: list[int] = []
    i = 0
    while i < len(original):
        z = original[i]
        if z == "\r":
            if original[i + 1 : i + 2] == "\n":
                entfernt.append(len(einheitlich))
                i += 1
                continue
            einheitlich.append("\n")
            i += 1
            continue
        einheitlich.append(z)
        i += 1
    laenge = vorspann_laenge("".join(einheitlich))
    if laenge == 0:
        return 0
    return (1 if bom else 0) + laenge + sum(1 for e in entfernt if e < laenge)


_ZAUN = re.compile(r"^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^ {0,3}\1[`~]*[ \t]*$|(?![\s\S]))", re.M)


def code_bereiche(text: str) -> list[tuple[int, int]]:
    bereiche: list[tuple[int, int]] = []
    vorspann = vorspann_ende(text)
    if vorspann:
        bereiche.append((0, vorspann))
    for m in _ZAUN.finditer(text):
        if m.start() < vorspann:
            continue
        bereiche.append((m.start(), m.end()))
    bereiche.extend(_inline_code(text, list(bereiche)))
    return sorted(bereiche)


def _inline_code(text: str, ausgenommen: list[tuple[int, int]]) -> list[tuple[int, int]]:
    ergebnis: list[tuple[int, int]] = []
    lauf = re.compile(r"`+")
    pos = 0
    while (m := lauf.search(text, pos)) is not None:
        if liegt_in_bereich(m.start(), ausgenommen):
            pos = m.end()
            continue
        zaun = m.group(0)
        ende = re.compile(rf"(?<!`){zaun}(?!`)").search(text, m.end())
        if ende is None:
            pos = m.end()
            continue
        ergebnis.append((m.start(), ende.start() + len(zaun)))
        pos = ende.start() + len(zaun)
    return ergebnis


def liegt_in_bereich(pos: int, bereiche: list[tuple[int, int]]) -> bool:
    return any(a <= pos < b for a, b in bereiche)


# ---- Finden ----


def finde_links(text: str) -> list[LinkFund]:
    code = code_bereiche(text)
    funde = [*_inline_links(text), *_definitionen(text), *_html_links(text), *_wiki_links(text)]
    return sorted((f for f in funde if not liegt_in_bereich(f.start, code)), key=lambda f: f.start)


def _inline_links(text: str) -> list[LinkFund]:
    funde: list[LinkFund] = []
    i = text.find("](")
    while i >= 0:
        if not (i > 0 and text[i - 1] == "\\"):
            auf = _oeffnende_klammer(text, i)
            if auf >= 0 and not (auf > 0 and text[auf - 1] == "["):
                ziel = _ziel_teil(text, i + 2)
                if ziel is not None:
                    art = "bild" if auf > 0 and text[auf - 1] == "!" else "markdown"
                    funde.append(LinkFund(art, *ziel))
        i = text.find("](", i + 2)
    return funde


def _oeffnende_klammer(text: str, zu: int) -> int:
    tiefe = 0
    for i in range(zu - 1, -1, -1):
        z = text[i]
        if z == "\n" and i > 0 and text[i - 1] == "\n":
            return -1
        if i > 0 and text[i - 1] == "\\":
            continue
        if z == "]":
            tiefe += 1
        elif z == "[":
            if tiefe == 0:
                return i
            tiefe -= 1
    return -1


def _ziel_teil(text: str, start: int) -> tuple[int, int, str] | None:
    i = start
    while i < len(text) and text[i] in " \t":
        i += 1
    if i < len(text) and text[i] == "<":
        ende = text.find(">", i)
        if ende < 0 or "\n" in text[i:ende]:
            return None
        return (i, ende + 1, text[i : ende + 1])
    tiefe = 0
    j = i
    while j < len(text):
        z = text[j]
        if z == "\\":
            j += 2
            continue
        if z.isspace():
            break
        if z == "(":
            tiefe += 1
        if z == ")":
            if tiefe == 0:
                break
            tiefe -= 1
        j += 1
    j = min(j, len(text))
    if j == i:
        return None
    return (i, j, text[i:j])


_DEFINITION = re.compile(r"^ {0,3}\[(?!\^)[^\]\n]+\]:[ \t]*(<[^>\n]*>|\S+)", re.M)
_HTML = re.compile(
    r"""<(?:img|a|source|video|audio|iframe|embed|object)\b[^>]*?\s(?:src|href|data)\s*=\s*(?:"([^"]*)"|'([^']*)')""", re.I
)


def _definitionen(text: str) -> list[LinkFund]:
    funde: list[LinkFund] = []
    for m in _DEFINITION.finditer(text):
        start = m.end() - len(m.group(1))
        funde.append(LinkFund("definition", start, start + len(m.group(1)), m.group(1)))
    return funde


def _html_links(text: str) -> list[LinkFund]:
    funde: list[LinkFund] = []
    for m in _HTML.finditer(text):
        wert = m.group(1) if m.group(1) is not None else (m.group(2) or "")
        start = m.end() - len(wert) - 1
        funde.append(LinkFund("html", start, start + len(wert), wert))
    return funde


_WIKI = re.compile(r"\[\[((?:\\.|[^\[\]\n|\\])+?)(?:\|((?:\\.|[^\[\]\n\\])+?))?\]\]")
_WIKI_TABELLE = re.compile(r"\[\[((?:\\[^|]|[^\[\]\n|\\])+?)(?:\\\|((?:\\.|[^\[\]\n|\\])+?))?\]\]")
_TABELLEN_TRENNER = re.compile(r"^ {0,3}\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$")


def tabellen_bereiche(text: str) -> list[tuple[int, int]]:
    bereiche: list[tuple[int, int]] = []
    zeilen = text.split("\n")
    anfang: list[int] = []
    pos = 0
    for z in zeilen:
        anfang.append(pos)
        pos += len(z) + 1
    i = 0
    while i + 1 < len(zeilen):
        kopf = zeilen[i].removesuffix("\r")
        trenner = zeilen[i + 1].removesuffix("\r")
        if "|" not in kopf or not re.match(r"^ {0,3}\S", kopf) or "|" not in trenner or not _TABELLEN_TRENNER.match(trenner):
            i += 1
            continue
        bis = i + 2
        while bis < len(zeilen) and zeilen[bis].strip() != "":
            bis += 1
        bereiche.append((anfang[i], anfang[bis - 1] + len(zeilen[bis - 1])))
        i = bis
    return bereiche


def _maskiert_bei(text: str, stelle: int) -> bool:
    anzahl = 0
    i = stelle - 1
    while i >= 0 and text[i] == "\\":
        anzahl += 1
        i -= 1
    return anzahl % 2 == 1


def _wiki_links(text: str) -> list[LinkFund]:
    """Wiki-Links wie `wikiLinks` der App: ab jedem `[[` der erste passende Link, in Tabellen mit `\\|` als Trenner."""
    funde: list[LinkFund] = []
    tabellen = tabellen_bereiche(text)
    i = text.find("[[")
    while i >= 0:
        in_tabelle = liegt_in_bereich(i, tabellen)
        m = None if _maskiert_bei(text, i) else (_WIKI_TABELLE if in_tabelle else _WIKI).match(text, i)
        roh = m.group(1) if m else ""
        if not m or not roh.strip():
            i = text.find("[[", i + 1)
            continue
        vorne = len(roh) - len(roh.lstrip())
        ziel_roh = roh.strip()
        start = i + 2 + vorne
        funde.append(LinkFund("wiki", start, start + len(ziel_roh), re.sub(r"\\(.)", r"\1", ziel_roh)))
        i = text.find("[[", m.end())
    return funde


# ---- Auflösen ----


def ist_extern(ziel: str) -> bool:
    return bool(re.match(r"^[a-z][a-z0-9+.-]*:", ziel, re.I)) or ziel.startswith("//") or ziel.startswith("#") or ziel == ""


def _ohne_spitzklammern(ziel: str) -> str:
    return ziel[1:-1] if ziel.startswith("<") and ziel.endswith(">") else ziel


def _entschluesseln(teil: str) -> str:
    """Wie `decodeURIComponent` nach Entfernen der Rückstriche; bei kaputter Kodierung bleibt `teil`, wie er ist."""
    ohne = re.sub(r"\\(.)", r"\1", teil)
    if re.search(r"%(?![0-9A-Fa-f]{2})", ohne):
        return teil
    try:
        return unquote(ohne, errors="strict")
    except UnicodeDecodeError:
        return teil


def _zerlege(ziel: str) -> tuple[str, str | None]:
    i = ziel.find("#")
    return (ziel, None) if i < 0 else (ziel[:i], ziel[i + 1 :])


def ziel_aufloesen(basis: str, roh: str) -> tuple[str, str | None] | None:
    """Pfad und Anker eines Markdown-, Bild-, Definitions- oder HTML-Links von der Datei `basis` aus."""
    ziel = _ohne_spitzklammern(roh)
    if ist_extern(ziel) or ziel.startswith(TONNOTIZ_VORSILBE):
        return None
    pfad, anker = _zerlege(ziel)
    aufgeloest = aufloesen(basis, _entschluesseln(pfad.split("?")[0]))
    if not aufgeloest:
        return None
    return (aufgeloest, None if anker is None else _entschluesseln(anker))


# ---- Handschrift ----


def ist_handschrift_ziel(ziel: str) -> bool:
    return ziel.strip().lower().startswith(HANDSCHRIFT_VORSILBE)


def handschrift_ziel_nach_umzug(ziel: str, umzug: Umzug) -> str | None:
    t = ziel.strip()
    if not ist_handschrift_ziel(t):
        return None
    raute = t.find("#")
    teil = t if raute < 0 else t[:raute]
    anker = "" if raute < 0 else t[raute:]
    vorsilbe = teil[: len(HANDSCHRIFT_VORSILBE)]
    rest = re.sub(r"^/+|/+$", "", teil[len(HANDSCHRIFT_VORSILBE) :].strip())
    if not rest:
        return None
    basis = f"{HANDSCHRIFT_ORDNER}/{rest}"
    innen = f"{HANDSCHRIFT_ORDNER}/"
    blatt = umzug(basis + HANDSCHRIFT_ENDUNG)
    if blatt is not None:
        if not blatt.lower().endswith(HANDSCHRIFT_ENDUNG):
            return None
        ohne = blatt[: -len(HANDSCHRIFT_ENDUNG)]
        return f"{vorsilbe}{ohne[len(innen):]}{anker}" if ohne.startswith(innen) else f"{ohne}{anker}"
    ordner = umzug(basis)
    if ordner is None or not ordner.startswith(innen):
        return None
    return f"{vorsilbe}{ordner[len(innen):]}{anker}"


# ---- Anpassen ----


def pfad_kodieren(pfad: str) -> str:
    """Nur was in einem Markdown-Ziel stört: Leerzeichen, Klammern, Prozent, Raute. Umlaute bleiben lesbar."""
    return pfad.replace("%", "%25").replace("#", "%23").replace(" ", "%20").replace("(", "%28").replace(")", "%29")


def ersetzen(text: str, ersetzungen: list[tuple[int, int, str]]) -> str:
    ergebnis = text
    for start, ende, neu in sorted(ersetzungen, key=lambda e: e[0], reverse=True):
        ergebnis = ergebnis[:start] + neu + ergebnis[ende:]
    return ergebnis


def _neues_relatives_ziel(roh: str, alt_basis: str, neu_basis: str, umzug: Umzug) -> str | None:
    alt = ziel_aufloesen(alt_basis, roh)
    if alt is None:
        return None
    ziel_neu = umzug(alt[0]) or alt[0]
    innen = _ohne_spitzklammern(roh)
    pfad_teil, anker = _zerlege(innen)
    if aufloesen(neu_basis, _entschluesseln(pfad_teil)) == ziel_neu:
        return None
    spitz = roh != innen
    relativ = relativer_pfad(neu_basis, ziel_neu)
    kodiert = relativ if spitz else pfad_kodieren(relativ)
    mit_anker = kodiert if anker is None else f"{kodiert}#{anker}"
    return f"<{mit_anker}>" if spitz else mit_anker


def links_anpassen(text: str, alt_basis: str, neu_basis: str, umzug: Umzug) -> Anpassung:
    """Passt Links mit Pfad an einen Umzug an; Wiki-Links nur, wenn sie auf Handschrift zeigen."""
    ersetzungen: list[tuple[int, int, str]] = []
    for f in finde_links(text):
        if f.art == "wiki":
            if text[f.start : f.ende] != f.ziel:
                continue
            neu = handschrift_ziel_nach_umzug(f.ziel, umzug)
            if neu is not None and not re.search(r"[\[\]|\\]", neu) and neu != f.ziel:
                ersetzungen.append((f.start, f.ende, neu))
            continue
        neu = _neues_relatives_ziel(f.ziel, alt_basis, neu_basis, umzug)
        if neu is not None and neu != f.ziel:
            ersetzungen.append((f.start, f.ende, neu))
    return Anpassung(text=ersetzen(text, ersetzungen), anzahl=len(ersetzungen))
