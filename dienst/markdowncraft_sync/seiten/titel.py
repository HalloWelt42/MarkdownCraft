"""Titel im Vorspann setzen, wenn eine Seite über den Programmweg umbenannt wird. Zwilling von `titelSetzen`
in src/markdown/eigenschaften.ts für den Fall, der beim Umbenennen vorkommt: ein Feld `title` oder `titel` mit einem
Text in einer Zeile. Der Wert wird ersetzt, Abstand, Anführungszeichen und Kommentar der Zeile bleiben, alles andere
byte-genau.

Liest die App eine Zeile des Vorspanns nur geduldet (`title: A: B`), schreibt sie beim Setzen den ganzen Vorspann
streng neu. Das tut der Dienst nicht: `titel_setzen` liefert dann None, und der Programmweg lehnt das Umbenennen ab,
statt anders zu schreiben als die App. Die gemeinsame Probe steht in tests/gleich_titel.json.
"""

from __future__ import annotations

import json
import re

from .links import vorspann_ende
from .vorspann import _SCHLUESSEL, _felder_lesen, _Fehler, _schluessel_lesen, _titel_feld

_NICHT_DRUCKBAR = re.compile(r"[\x00-\x1f\x7f-\x9f  ￾￿\ud800-\udfff]")
_KEIN_TEXT = (
    re.compile(r"(?:~|null|Null|NULL|true|True|TRUE|false|False|FALSE|yes|Yes|YES|no|No|NO|on|On|ON|off|Off|OFF|y|Y|n|N|=|<<)\Z"),
    re.compile(r"[-+]?(?:\d[\d_]*(?:\.[\d_]*)?|\.\d[\d_]*)(?:[eE][-+]?\d+)?\Z"),
    re.compile(r"[-+]?\d[\d_]*(?::[0-5]?\d)+(?:\.[\d_]*)?\Z"),
    re.compile(r"[-+]?0(?:x[0-9a-fA-F_]+|o?[0-7_]+|b[01_]+)\Z"),
    re.compile(r"[-+]?\.(?:inf|Inf|INF)\Z|\.(?:nan|NaN|NAN)\Z"),
    re.compile(r"\d{4}-\d{1,2}-\d{1,2}(?:\Z|[Tt ])"),
)


def _doppelt_quoten(text: str) -> str:
    """Wie `JSON.stringify`, dazu `\\uXXXX` für Zeichen, die nicht wörtlich im Vorspann stehen dürfen."""
    roh = json.dumps(text, ensure_ascii=False)
    return re.sub(r"[\x7f-\x9f  ￾￿]", lambda m: f"\\u{ord(m.group(0)):04x}", roh)


def _braucht_anfuehrung(text: str) -> bool:
    if text == "" or re.search(r"^[ \t]|[ \t]\Z", text) or _NICHT_DRUCKBAR.search(text):
        return True
    if re.match(r"[-?:](?:[ \t]|\Z)", text) or re.match(r"[,\[\]{}#&*!|>'\"%@`]", text):
        return True
    if re.search(r":(?:[ \t]|\Z)", text) or re.search(r"[ \t]#", text):
        return True
    return any(m.match(text) for m in _KEIN_TEXT)


def text_schreiben(text: str, anfuehrung: str) -> str:
    """Text als YAML-Skalar wie `textSchreiben` der App (nicht in einer Flussliste, typtreu)."""
    if anfuehrung == "'" and not _NICHT_DRUCKBAR.search(text):
        return "'" + text.replace("'", "''") + "'"
    if anfuehrung or _braucht_anfuehrung(text):
        return _doppelt_quoten(text)
    return text


def _skalar(roh: str) -> tuple[int, int]:
    """Anfang und Ende des Werts in der Kopfzeile wie `yamlSkalar` der App."""
    von = len(roh) - len(roh.lstrip(" \t"))
    zeichen = roh[von : von + 1]
    if zeichen in ('"', "'"):
        muster = r'"((?:[^"\\]|\\.)*)"(?=[ \t]*(?:#|\Z))' if zeichen == '"' else r"'((?:[^']|'')*)'(?=[ \t]*(?:#|\Z))"
        m = re.match(muster, roh[von:], re.S)
        if m:
            return von, von + len(m.group(0))
    rest = roh[von:]
    kommentar = 0 if rest.startswith("#") else (m.start() if (m := re.search(r"[ \t]#", rest)) else -1)
    wert = (rest if kommentar < 0 else rest[:kommentar]).rstrip(" \t")
    return von, von + len(wert)


def _zeilen(text: str) -> list[tuple[str, str]]:
    """Zeilen mit ihrem Ende (`\\n`, `\\r\\n`, `\\r`, leer am Schluss) wie `zeilenTeilen` der App."""
    return [(m.group(1), m.group(2)) for m in re.finditer(r"([^\r\n]*)(\r\n|\n|\r)", text)] + (
        [(rest, "")] if (rest := re.split(r"\r\n|\n|\r", text)[-1]) else []
    )


def titel_setzen(text: str, titel: str) -> str | None:
    """Text mit dem neuen Titel im Vorspann. Ohne Feld für den Titel bleibt der Text, wie er ist. None, wenn die App
    hier den Vorspann neu schreiben würde (geduldete Zeilen, ein Titel über mehrere Zeilen)."""
    ende = vorspann_ende(text)
    if ende == 0:
        return text
    start = 1 if text.startswith("﻿") else 0
    zeilen = _zeilen(text[start:ende])
    innen = zeilen[1:-1]
    felder = _felder_lesen([z[0] for z in innen])
    if isinstance(felder, _Fehler):
        return text
    feld = _titel_feld(felder)
    if feld is None or feld.art != "text" or not feld.text:
        return text
    if feld.text == titel:
        return text
    if any(f.tolerant for f in felder) or feld.tolerant:
        return None
    if not feld.einzeilig:
        return None
    for i, (inhalt, zeilenende) in enumerate(innen):
        kopf = _SCHLUESSEL.match(inhalt)
        if kopf is None or _schluessel_lesen(kopf.group(1)) != feld.schluessel:
            continue
        vorne, roh = inhalt[: kopf.start(2)], kopf.group(2)
        von, bis = _skalar(roh)
        kommentar = roh[bis:]
        vor = roh[:von] or " "
        nach = f" {kommentar}" if kommentar.startswith("#") else kommentar
        innen[i] = (f"{vorne}{vor}{text_schreiben(titel, feld.anfuehrung)}{nach}", zeilenende)
        neu = "".join(a + b for a, b in [zeilen[0], *innen, zeilen[-1]])
        return text[:start] + neu + text[ende:]
    return None


_TITEL_ZEILE = re.compile(r"""(?:title|titel|"title"|"titel"|'title'|'titel')[ \t]*:(?:[ \t]|$)""")


def titel_gesperrt(text: str, titel: str) -> bool:
    """Steht im Vorspann eine Zeile für den Titel, die `titel_setzen` nicht auf `titel` ändern kann (über mehrere
    Zeilen, gefaltet, als Liste, geduldet)? Dann lehnt der Programmweg das Umbenennen ab, wie die App es mit
    `titelSperre` anzeigt, statt Datei und Titel auseinanderlaufen zu lassen."""
    neu = titel_setzen(text, titel)
    if neu is None:
        return True
    if neu != text:
        return False
    ende = vorspann_ende(text)
    if ende == 0:
        return False
    start = 1 if text.startswith("\ufeff") else 0
    innen = [z for z, _ in _zeilen(text[start:ende])[1:-1]]
    if not any(_TITEL_ZEILE.match(z) for z in innen):
        return False
    felder = _felder_lesen(innen)
    if isinstance(felder, _Fehler):
        return True
    feld = _titel_feld(felder)
    return feld is None or feld.art != "text" or feld.text != titel
