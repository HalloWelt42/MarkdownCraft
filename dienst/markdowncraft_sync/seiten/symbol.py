"""Symbole, die nicht im Text einer Seite stehen, wie in der App (src/kern/seitensymbol.ts): Eine
Handschrift-Notiz trägt ihr Symbol als `symbol` im Kopf `<kt:kopf>`, ein Heft als `symbol` in `heft.json`. Von einer
Notiz genügt der Anfang mit dem Kopf (`KOPF_BYTES`). Seiten eines Hefts tragen keins, für sie steht ihr Heft."""

from __future__ import annotations

import re
from collections.abc import Callable, Iterable

from ..speicher import Eintrag
from .json_wie_app import json_objekt
from .pfade import HEFT_DATEI, datei_name, eltern_pfad, ist_handschrift

KOPF_BYTES = 4096
"""So viel liest die App vom Anfang einer Notiz für das Symbol (src/handschrift/format/svg.ts `KOPF_BYTES`)."""
SYMBOL_HOECHSTENS = 16
"""Höchstens so viele Zeichen hat ein Symbol (src/handschrift/modell.ts `SYMBOL_LAENGE`)."""

_KOPF = re.compile(r"<kt:kopf>([^<]*)</kt:kopf>")
"""Kopf, wie MarkdownCraft ihn schreibt: Inhalt von `<kt:kopf>` am Stück (src/handschrift/format/svg.ts `KOPF_TEXT`)."""
_JS_LEERRAUM = "\t\n\v\f\r                  　﻿"
"""Was `String.prototype.trim` der App abschneidet (Pythons `strip` nimmt andere Zeichen)."""


def ist_heft_datei(name: str) -> bool:
    return datei_name(name).lower() == HEFT_DATEI


def ist_symbol_quelle(name: str) -> bool:
    """Handschrift-Notizen und `heft.json`: Ihr Symbol steht nicht im Text einer Seite."""
    return ist_handschrift(name) or ist_heft_datei(name)


def heft_seiten_regel(eintraege: Iterable[Eintrag]) -> Callable[[str], bool]:
    """Liegt ein Pfad als Seite in einem Heft (Handschrift in einem Ordner mit `heft.json`)?"""
    hefte = {eltern_pfad(e.pfad) for e in eintraege if e.art == "datei" and ist_heft_datei(e.name)}
    return lambda pfad: ist_handschrift(pfad) and eltern_pfad(pfad) in hefte


def symbol_aus(wert: object) -> str | None:
    """Ein Symbol ist ein kurzer Text ohne Zeilenende (src/handschrift/modell.ts `symbolAus`)."""
    if not isinstance(wert, str):
        return None
    s = wert.strip(_JS_LEERRAUM)
    return s if s and len(s) <= SYMBOL_HOECHSTENS and "\r" not in s and "\n" not in s else None


def symbol_aus_datei(pfad: str, text: str) -> str | None:
    """Symbol aus `heft.json` oder dem Kopf einer Notiz (bei ihr genügt der Anfang der Datei); sonst None."""
    if ist_heft_datei(pfad):
        heft = json_objekt(text)
        return symbol_aus(heft.get("symbol")) if heft else None
    if ist_handschrift(pfad):
        treffer = _KOPF.search(text)
        if not treffer:
            return None
        kopf = json_objekt(treffer.group(1).replace("&lt;", "<").replace("&gt;", ">").replace("&amp;", "&"))
        return symbol_aus(kopf.get("symbol")) if kopf else None
    return None
