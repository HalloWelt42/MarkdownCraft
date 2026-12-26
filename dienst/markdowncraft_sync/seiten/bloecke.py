"""Blöcke einer Seite für Kommentare an ganzen Blöcken.

Zwilling von `src/kern/kommentare/bloecke.ts`, gemeinsame Probe `dienst/tests/gleich_bloecke.json`. Ein Block ist ein
oberster Block der Seite, der keinen eigenen Fließtext hat, an dem ein Zitat hängen könnte: Diagramm, SVG, Code,
Formel, Tabelle, Hinweisbox und Medien (Bild, Ton, Video, PDF, Zeichnung, Handschrift, Einbettung). Seine Art und sein
Auszug ergeben sich aus seinem Markdown, wie es in der Datei steht; der Fingerabdruck ist FNV-1a über dessen UTF-8.
Gezählt wird je Art ab 1 in der Reihenfolge der Seite. Die App nimmt dieselben Regeln, bekommt das Markdown eines
Blocks aber aus dem Editor (ein Block der obersten Ebene je Knoten), der Dienst zerlegt die Datei Zeile für Zeile.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

from .text import einheitlich, vorspann_laenge

AUSZUG_HOECHSTENS = 60
"""Zeichen eines Auszugs (Codepunkte); längere enden auf " ..."."""

_ZAUN = re.compile(r"^(`{3,}|~{3,})(.*)$")
_BILD = re.compile(r'^!\[(.*?)\]\((<[^>]*>|[^\s)]+)(?:\s+"[^"]*")?\)$')
_EINBETTUNG = re.compile(r'^\[(.*?)\]\((<[^>]*>|[^\s)]+)\s+"embed[^"]*"\)$')
_HINWEIS = re.compile(r"^> ?\[!([A-Za-z]+)\][ \t]*(.*)$")
_TON = (".mp3", ".m4a", ".ogg", ".opus", ".wav", ".flac", ".aac")
_VIDEO = (".mp4", ".webm", ".mov", ".m4v", ".ogv")


@dataclass(frozen=True)
class Block:
    art: str
    nr: int
    auszug: str
    abdruck: str


def _sauber(markdown: str) -> str:
    """Zeilenenden vereinheitlicht, Leerraum am Zeilenende und um den Block weg."""
    zeilen = markdown.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    return "\n".join(z.rstrip() for z in zeilen).strip()


def abdruck(markdown: str) -> str:
    """FNV-1a (32 Bit) über das bereinigte Markdown in UTF-8, als 8 Hexziffern."""
    h = 0x811C9DC5
    for byte in _sauber(markdown).encode("utf-8"):
        h ^= byte
        h = (h * 0x01000193) & 0xFFFFFFFF
    return f"{h:08x}"


def _ziel(roh: str) -> str:
    return roh[1:-1] if roh.startswith("<") and roh.endswith(">") else roh


def _medienart(ziel: str) -> str:
    klein = ziel.split("?", 1)[0].split("#", 1)[0].lower()
    if klein.endswith((".excalidraw.svg", ".drawio.svg", ".drawio.png")):
        return "zeichnung"
    if klein.endswith(".handschrift.svg"):
        return "handschrift"
    if klein.endswith(_TON):
        return "ton"
    if klein.endswith(_VIDEO):
        return "video"
    if klein.endswith(".pdf"):
        return "pdf"
    return "bild"


def block_art(markdown: str) -> str | None:
    """Art eines obersten Blocks aus seinem Markdown; None für Fließtext, Listen und Überschriften."""
    md = _sauber(markdown)
    if not md:
        return None
    erste = md.split("\n", 1)[0]
    zaun = _ZAUN.match(erste)
    if zaun:
        sprache = zaun.group(2).strip().split(" ", 1)[0].lower() if zaun.group(2).strip() else ""
        return "diagramm" if sprache == "mermaid" else "svg" if sprache == "svg" else "code"
    if erste.startswith("$$"):
        return "formel"
    if _HINWEIS.match(erste):
        return "hinweis"
    if erste.startswith("|") or erste.lower().startswith("<table"):
        return "tabelle"
    if "\n" in md:
        return None
    if (b := _BILD.match(md)) is not None:
        return _medienart(_ziel(b.group(2)))
    if _EINBETTUNG.match(md):
        return "einbettung"
    return None


def _kurz(text: str) -> str:
    text = re.sub(r"\s+", " ", text).strip()
    return text if len(text) <= AUSZUG_HOECHSTENS else text[: AUSZUG_HOECHSTENS - 4].rstrip() + " ..."


def _zaun_inhalt(md: str) -> list[str]:
    zeilen = md.split("\n")[1:]
    if zeilen and _ZAUN.match(zeilen[-1]) and not zeilen[-1].strip("`~"):
        zeilen = zeilen[:-1]
    return zeilen


def auszug(art: str, markdown: str) -> str:
    """Kurzer lesbarer Auszug für die Spalte und für Programme."""
    md = _sauber(markdown)
    erste = md.split("\n", 1)[0]
    if art in ("diagramm", "code"):
        zeilen = [z.strip() for z in _zaun_inhalt(md) if z.strip() and not z.strip().startswith("%%")]
        return _kurz(" ".join(zeilen))
    if art == "svg":
        titel = re.search(r"<title[^>]*>(.*?)</title>", md, re.S)
        return _kurz(titel.group(1)) if titel else ""
    if art == "formel":
        innen = md[2:]
        if innen.rstrip().endswith("$$"):
            innen = innen.rstrip()[:-2]
        return _kurz(innen)
    if art == "hinweis":
        kopf = _HINWEIS.match(erste)
        titel = kopf.group(2) if kopf else ""
        if titel:
            return _kurz(titel)
        rest = [z.lstrip(">").strip() for z in md.split("\n")[1:]]
        return _kurz(" ".join(z for z in rest if z))
    if art == "tabelle":
        zellen = [z.strip() for z in erste.strip().strip("|").split("|")]
        return _kurz(", ".join(z for z in zellen if z))
    b = _BILD.match(md) or _EINBETTUNG.match(md)
    if not b:
        return ""
    if b.group(1).strip():
        return _kurz(b.group(1))
    return _kurz(_ziel(b.group(2)).rstrip("/").rsplit("/", 1)[-1])


def block_angabe(markdown: str, nr: int) -> Block | None:
    art = block_art(markdown)
    return None if art is None else Block(art=art, nr=nr, auszug=auszug(art, markdown), abdruck=abdruck(markdown))


def nummerieren(texte: list[str]) -> list[Block]:
    """Blöcke aus dem Markdown der obersten Blöcke einer Seite, je Art ab 1 gezählt."""
    zaehler: dict[str, int] = {}
    ergebnis: list[Block] = []
    for md in texte:
        art = block_art(md)
        if art is None:
            continue
        zaehler[art] = zaehler.get(art, 0) + 1
        ergebnis.append(Block(art=art, nr=zaehler[art], auszug=auszug(art, md), abdruck=abdruck(md)))
    return ergebnis


# ---- Datei zerlegen ----


def _oberste_bloecke(roh: str) -> list[str]:
    """Markdown der obersten Blöcke, soweit sie Blöcke sein können; Behälter (`:::`) und Eingerücktes zählen nicht."""
    text = einheitlich(roh)
    zeilen = text[vorspann_laenge(text) :].split("\n")
    bloecke: list[str] = []
    i = 0
    while i < len(zeilen):
        z = zeilen[i]
        if not z.strip() or z[0] in " \t":
            i += 1
            continue
        zaun = _ZAUN.match(z)
        if zaun:
            zeichen, laenge = zaun.group(1)[0], len(zaun.group(1))
            j = i + 1
            while j < len(zeilen):
                ende = zeilen[j].strip()
                if ende and set(ende) == {zeichen} and len(ende) >= laenge and not zeilen[j].startswith((" " * 4, "\t")):
                    break
                j += 1
            bloecke.append("\n".join(zeilen[i : j + 1]))
            i = j + 1
            continue
        if z.startswith(":::"):
            doppel = len(z) - len(z.lstrip(":"))
            j = i + 1
            while j < len(zeilen) and zeilen[j].rstrip() != ":" * doppel:
                j += 1
            i = j + 1
            continue
        if z.startswith("$$"):
            j = i
            if not (len(z.rstrip()) > 2 and z.rstrip().endswith("$$")):
                j = i + 1
                while j < len(zeilen) and not zeilen[j].rstrip().endswith("$$"):
                    j += 1
            bloecke.append("\n".join(zeilen[i : j + 1]))
            i = j + 1
            continue
        if z.startswith(">") or z.startswith("|"):
            zeichen = z[0]
            j = i
            while j + 1 < len(zeilen) and zeilen[j + 1].startswith(zeichen):
                j += 1
            bloecke.append("\n".join(zeilen[i : j + 1]))
            i = j + 1
            continue
        if z.startswith("<!-- kt:unterseiten"):
            j = i
            while j < len(zeilen) and not zeilen[j].startswith("<!-- /kt:unterseiten"):
                j += 1
            i = j + 1
            continue
        # Absatz und alles andere: bis zur nächsten Leerzeile; nur eine Zeile allein kann ein Medium sein.
        j = i
        while j + 1 < len(zeilen) and zeilen[j + 1].strip():
            j += 1
        bloecke.append("\n".join(zeilen[i : j + 1]))
        i = j + 1
    return bloecke


def bloecke(roh: str) -> list[Block]:
    """Die Blöcke einer Markdown-Seite in ihrer Reihenfolge."""
    return nummerieren(_oberste_bloecke(roh))
