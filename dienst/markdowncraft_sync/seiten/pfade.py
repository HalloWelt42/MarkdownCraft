"""Pfadregeln der Seiten wie in der App (src/kern/pfade.ts): welche Dateien Seiten sind, ihre Endung, ihr Stamm und die
natürliche Sortierung (Intl.Collator 'de' mit Zahlen, ohne Unterschied von Groß, Klein und Akzenten)."""

from __future__ import annotations

import unicodedata

MARKDOWN_ENDUNGEN = (".md", ".markdown")
HANDSCHRIFT_ENDUNG = ".handschrift.svg"
SEITEN_ENDUNGEN = (".md", ".markdown", ".txt", HANDSCHRIFT_ENDUNG)
TEXT_SEITEN_ENDUNGEN = (".md", ".markdown", ".txt")
"""Seiten mit Text (Handschrift-Notizen haben keinen)."""
ORDNERSEITEN_NAMEN = ("index", "readme")
HEFT_DATEI = "heft.json"
REIHENFOLGE_DATEI = ".klartext/reihenfolge.json"
BEGRIFFE_DATEI = ".klartext/begriffe.md"
ANHANG_ORDNER = "assets"
"""Vorgabe der App für die Regel der Anhangordner (Einstellung `anhangOrdner`), im Dienst `MARKDOWNCRAFT_ANHANG_ORDNER`."""


def datei_name(pfad: str) -> str:
    return pfad.rpartition("/")[2]


def eltern_pfad(pfad: str) -> str:
    return pfad.rpartition("/")[0]


def ist_handschrift(name: str) -> bool:
    basis = datei_name(name).lower()
    return len(basis) > len(HANDSCHRIFT_ENDUNG) and basis.endswith(HANDSCHRIFT_ENDUNG)


def _endungs_stelle(basis: str) -> int:
    if ist_handschrift(basis):
        return len(basis) - len(HANDSCHRIFT_ENDUNG)
    i = basis.rfind(".")
    return -1 if i <= 0 else i


def endung(name: str) -> str:
    """Endung klein mit Punkt, etwa ".md" oder ".handschrift.svg"; "" ohne Endung."""
    basis = datei_name(name)
    i = _endungs_stelle(basis)
    return "" if i < 0 else basis[i:].lower()


def ohne_endung(name: str) -> str:
    basis = datei_name(name)
    i = _endungs_stelle(basis)
    return basis if i < 0 else basis[:i]


def ist_seiten_datei(name: str) -> bool:
    return endung(name) in SEITEN_ENDUNGEN


def ist_markdown(name: str) -> bool:
    return endung(name) in MARKDOWN_ENDUNGEN


def ist_text_seite(name: str) -> bool:
    return endung(name) in TEXT_SEITEN_ENDUNGEN


def ist_ordner_seiten_name(name: str) -> bool:
    return ist_seiten_datei(name) and not ist_handschrift(name) and ohne_endung(name).lower() in ORDNERSEITEN_NAMEN


def ist_verborgen(pfad: str) -> bool:
    """Ein Teil des Pfads beginnt mit einem Punkt (`.klartext/` und andere Punktordner)."""
    return any(teil.startswith(".") for teil in pfad.split("/"))


def anhang_ordner_name(regel: str, seiten_stamm: str) -> str:
    """Erster Pfadteil der Anhangregel für eine Seite, etwa `assets` oder `Seite.assets`."""
    return (regel.split("/")[0] or ANHANG_ORDNER).replace("{seite}", seiten_stamm)


def ist_anhang_ordner(name: str, regel: str, staemme: list[str]) -> bool:
    """Ist der Ordner `name` neben Seiten mit diesen Stämmen ein Anhangordner? (Wie `istAnhangOrdner` der App.)"""
    erster = regel.split("/")[0] or ANHANG_ORDNER
    if "{seite}" not in erster:
        return name.lower() == erster.lower()
    return any(anhang_ordner_name(regel, s).lower() == name.lower() for s in staemme)


_ZEICHEN_REIHE = (
    "\t", " \u00a0", "_", "-", "\u2010\u2011", "\u2012", "\u2013", "\u2014", "\u2015", ",", ";", ":", "!", "\u00a1",
    "?", "\u00bf", ".", "\u00b7", "'\u2018\u2019\u201a\u201b", "\u2039", "\u203a", '"\u201c\u201d\u201e\u201f',
    "\u00ab", "\u00bb", "(", ")", "[", "]", "{", "}", "\u00a7", "\u00b6", "@", "*", "/", "\\", "&", "#", "%", "\u2030",
    "\u2020", "\u2021", "\u2022", "`", "\u00b4", "^", "\u00af", "\u00a8", "\u00b8", "\u00b0", "\u00a9", "\u00ae", "+",
    "\u00b1", "\u00f7", "\u00d7", "<", "=", ">", "\u00ac", "|", "\u00a6", "~", "\u00a4", "\u00a2", "$", "\u00a3",
    "\u00a5", "\u20ac",
)
"""Leerraum, Satzzeichen, Symbole und Währungen aus ASCII, Latin-1 und der üblichen Typografie in der Reihenfolge des
Collators der App (ICU, abgelesen mit Node); Zeichen in einem String gelten gleich. Alle stehen vor Zahlen und
Buchstaben. Die Auslassungspunkte fehlen, der Collator liest sie wie drei Punkte."""
_RANG = {z: i for i, gleiche in enumerate(_ZEICHEN_REIHE) for z in gleiche}
_ERSTES_SYMBOL = _RANG["`"]
_ERSTE_WAEHRUNG = _RANG["\u00a4"]
_HINTER_RANG = 1 << 21
"""Platz hinter einem Rang für Zeichen, die die Reihe nicht kennt (geordnet nach Codepunkt)."""
_EIGENE_BUCHSTABEN = str.maketrans(
    {
        "\u00e6": "ae",  # æ
        "\u0153": "oe",  # œ
        "\u00f8": "o",  # ø
        "\u0142": "l",  # ł
        "\u0111": "d",  # đ
        "\u00f0": "d",  # ð
        "\u0127": "h",  # ħ
        "\u0140": "l",  # ŀ
    }
)
"""Buchstaben ohne Zerlegung, die der Collator auf der Basis-Stufe wie ihre Grundform liest."""

_ZEICHEN, _ZAHL, _ANDERE_ZAHL, _BUCHSTABE = range(4)
Sortierteil = tuple[int, int | str]


def _grundform(z: str) -> str:
    """Ein Zeichen in der Grundform des Collators: ohne Groß, Klein und Akzente, ß wie ss, Ligaturen zerlegt."""
    if z in _RANG or unicodedata.category(z) in ("Nd", "No"):
        return z
    zerlegt = unicodedata.normalize("NFKD", z).casefold()
    return "".join(t for t in zerlegt if not unicodedata.category(t).startswith("M")).translate(_EIGENE_BUCHSTABEN)


def _zeichen_rang(z: str, art: str) -> int:
    """Rang eines Leer-, Satz- oder Symbolzeichens; was die Reihe nicht kennt, steht am Ende seiner Gruppe."""
    if z in _RANG:
        return _RANG[z] * _HINTER_RANG
    if art.startswith("Z"):
        return _RANG[" "] * _HINTER_RANG
    folgt = _ERSTES_SYMBOL if art.startswith("P") else len(_ZEICHEN_REIHE) if art == "Sc" else _ERSTE_WAEHRUNG
    return (folgt - 1) * _HINTER_RANG + 1 + ord(z)


def natuerlich(text: str) -> tuple[Sortierteil, ...]:
    """Schlüssel wie `Intl.Collator('de', {numeric: true, sensitivity: 'base'})` der App: zuerst Leerraum,
    Satzzeichen und Symbole, dann Zahlen nach ihrem Wert, dann Brüche und Hochzahlen, dann Buchstaben in der Grundform.
    Steuer- und Formatzeichen wie das weiche Trennzeichen zählen nicht."""
    teile: list[Sortierteil] = []
    zahl: int | None = None
    for z in "".join(_grundform(z) for z in text):
        if z.isdecimal():
            zahl = (zahl or 0) * 10 + unicodedata.decimal(z)
            continue
        if zahl is not None:
            teile.append((_ZAHL, zahl))
            zahl = None
        art = unicodedata.category(z)
        if z in _RANG or art[0] in "ZPS":
            teile.append((_ZEICHEN, _zeichen_rang(z, art)))
        elif art == "No":
            teile.append((_ANDERE_ZAHL, ord(z)))
        elif art not in ("Cc", "Cf"):
            teile.append((_BUCHSTABE, z))
    if zahl is not None:
        teile.append((_ZAHL, zahl))
    return tuple(teile)
