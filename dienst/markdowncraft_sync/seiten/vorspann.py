"""Titel, Symbol und Schlagwörter aus dem Vorspann, nach derselben Regel wie die App (src/markdown/eigenschaften.ts,
`seitenFelderLesen`). Beide prüft dieselbe Falldatei (tests/gleich_vorspann.json).

Gelesen wird die Teilmenge von YAML, die die App liest: die Felder auf oberster Ebene mit Text, Ja/Nein, Listen
einfacher Werte (`[a, b]`, auch über mehrere Zeilen, oder Zeilen mit `- a`) und Rohwerten, die nur der Quelltext ändert.
Ist der Vorspann kein gültiges YAML, steht nichts fest. Tolerant gelesen wird eine einzelne Zeile `schlüssel: wert`, deren
Wert YAML ablehnt (`title: A: B`): Sie gilt als Text, so wie die App sie immer las (docs/FORMAT.md). Geschrieben wird hier
nichts."""

from __future__ import annotations

import re
from collections.abc import Callable
from dataclasses import dataclass, field, replace

# Leerraum, wie JavaScript ihn mit `\s` und `trim()` kennt (Python zählt U+FEFF nicht dazu, dafür U+001C bis U+001F).
_JS_LEERZEICHEN = "\t\n\v\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff"

_LEER = re.compile(r"[ \t]*\Z")
_KOMMENTAR = re.compile(r"[ \t]*#")
_EINGERUECKT = re.compile(r"[ \t]")
_SCHLUESSEL = re.compile(rf"(?!-(?:[ \t]|\Z))([^{_JS_LEERZEICHEN}:#][^:]*?)[ \t]*:(?=[ \t]|\Z)(.*)\Z", re.S)
_EINTRAG = re.compile(r"([ \t]*)-(?:([ \t]+)(.*))?\Z", re.S)
_NULL = re.compile(r"(?:~|null|Null|NULL)?\Z")
_JANEIN = re.compile(r"(?:true|True|TRUE|false|False|FALSE)\Z")

_TITEL_SCHLUESSEL = ("title", "titel")
_SYMBOL_SCHLUESSEL = "icon"
_SCHLAGWORT_SCHLUESSEL = "tags"

# Fehler, die eine einzelne Zeile tolerant als Text lesen lassen: Der Wert selbst ist kein YAML.
_TOLERIERBAR = frozenset({"anfuehrung", "klammer", "nachWert", "doppelpunkt", "zeichen"})

_ESCAPES = {
    "0": "\0", "a": "\x07", "b": "\b", "t": "\t", "\t": "\t", "n": "\n", "v": "\v", "f": "\f", "r": "\r", "e": "\x1b",
    " ": " ", '"': '"', "/": "/", "\\": "\\", "N": "\u0085", "_": "\u00a0", "L": "\u2028", "P": "\u2029",
}


@dataclass(frozen=True)
class SeitenFelder:
    titel: str | None = None
    symbol: str | None = None
    schlagwoerter: list[str] = field(default_factory=list)


@dataclass(frozen=True)
class _Feld:
    schluessel: str
    art: str
    """`text` (auch Zahl, Datum, Link), `janein`, `liste` oder `roh`."""
    rest: str
    text: str = ""
    eintraege: tuple[str, ...] = ()
    anfuehrung: str = ""
    tolerant: bool = False
    einzeilig: bool = False
    """Unter der Kopfzeile stehen höchstens Leerzeilen und Kommentare."""


@dataclass(frozen=True)
class _Fehler:
    art: str
    index: int


def _js_trim(text: str) -> str:
    return text.strip(_JS_LEERZEICHEN)


def _leer_oder_kommentar(zeile: str) -> bool:
    return bool(_LEER.match(zeile) or _KOMMENTAR.match(zeile))


# ---- Bausteine ----


def _anfuehrung_ende(text: str, zeichen: str) -> int:
    """Stelle direkt hinter dem schließenden Anführungszeichen; -1, wenn es fehlt."""
    k = 1
    while k < len(text):
        if zeichen == '"' and text[k] == "\\":
            k += 1
        elif text[k] == zeichen:
            if zeichen == "'" and text[k + 1 : k + 2] == "'":
                k += 1
            else:
                return k + 1
        k += 1
    return -1


def _fluss_durchgehen(text: str, melden: Callable[[str, int], bool]) -> bool:
    """Wie `flussDurchgehen` der App: meldet Klammern und Kommas außerhalb von Anführungszeichen und Kommentaren; false,
    wenn ein Anführungszeichen offen bleibt oder etwas steht, wo YAML es nicht erlaubt: ein Zeichen, mit dem kein Wert
    beginnen darf, Text direkt nach einem Wert in Anführungszeichen oder einer Klammer zu, ein leerer Eintrag vor einem
    Komma."""

    def leer(z: str | None) -> bool:
        return z is not None and z in (" ", "\t", "\n", "\r")

    wert_anfang = True
    nach_knoten = False
    teil_leer = True
    k = 0
    while k < len(text):
        zeichen = text[k]
        if leer(zeichen):
            k += 1
            continue
        if zeichen == "#" and k > 0 and leer(text[k - 1]):
            zeilenende = text.find("\n", k)
            if zeilenende < 0:
                return True
            k = zeilenende + 1
            continue
        if nach_knoten and zeichen not in ",]}:":
            return False
        if zeichen == "," and teil_leer:
            return False
        teil_leer = zeichen in "[{,"
        if zeichen in ('"', "'") and wert_anfang:
            ende = _anfuehrung_ende(text[k:], zeichen)
            if ende < 0:
                return False
            k += ende
            wert_anfang, nach_knoten = False, True
            continue
        if wert_anfang and zeichen in "@`%|>#":
            return False
        struktur = zeichen in "[]{},"
        if struktur and melden(zeichen, k):
            return True
        if zeichen in (":", "?"):
            naechstes = text[k + 1] if k + 1 < len(text) else None
            wert_anfang = nach_knoten or naechstes is None or leer(naechstes) or naechstes in "[]{},"
        else:
            wert_anfang = struktur and zeichen not in "]}"
        nach_knoten = zeichen in "]}"
        k += 1
    return True


def _klammer_ende(text: str) -> int:
    """Stelle direkt hinter der Klammer, die die erste schließt; sonst -1."""
    tiefe = 0
    ende = -1

    def melden(zeichen: str, k: int) -> bool:
        nonlocal tiefe, ende
        if zeichen in "[{":
            tiefe += 1
        elif zeichen in "]}":
            tiefe -= 1
            if tiefe == 0:
                ende = k + 1
            return tiefe <= 0
        return False

    return ende if _fluss_durchgehen(text, melden) else -1


def _fluss_teile(innen: str) -> list[str]:
    """Teile einer Flussliste an Kommas auf oberster Ebene, wörtlich mit dem Leerraum drumherum."""
    teile: list[str] = []
    anfang = 0
    tiefe = 0

    def melden(zeichen: str, k: int) -> bool:
        nonlocal anfang, tiefe
        if zeichen in "[{":
            tiefe += 1
        elif zeichen in "]}":
            tiefe -= 1
        elif zeichen == "," and tiefe == 0:
            teile.append(innen[anfang:k])
            anfang = k + 1
        return False

    _fluss_durchgehen(innen, melden)
    teile.append(innen[anfang:])
    return teile


def _ohne_kommentar(roh: str) -> str:
    """Text vor einem Kommentar, ohne Leerraum am Rand; in Anführungszeichen und Klammern beginnt keiner."""
    getrimmt = roh.lstrip(" \t")
    if getrimmt.startswith("#"):
        return ""
    zeichen = getrimmt[:1]
    if zeichen in ('"', "'"):
        ende = _anfuehrung_ende(getrimmt, zeichen)
    elif zeichen in ("[", "{"):
        ende = _klammer_ende(getrimmt)
    else:
        ende = 0
    ab = max(0, ende)
    kommentar = re.search(r"[ \t]#", getrimmt[ab:])
    return (getrimmt if kommentar is None else getrimmt[: ab + kommentar.start()]).rstrip(" \t")


def _nur_kommentar_danach(rest: str) -> bool:
    return re.fullmatch(r"(?:[ \t]+(?:#.*)?)?", rest, re.S) is not None


def _entquoten(wert: str) -> str:
    if wert.startswith("'"):
        return wert[1:-1].replace("''", "'")

    def ersetzen(treffer: re.Match[str]) -> str:
        folge = treffer.group(1)
        if len(folge) == 1:
            return _ESCAPES.get(folge, treffer.group(0))
        stelle = int(folge[1:], 16)
        return chr(stelle) if stelle <= 0x10FFFF else treffer.group(0)

    text = re.sub(r"\\(x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4}|U[0-9a-fA-F]{8}|[\s\S])", ersetzen, wert[1:-1])
    # `\ud83d\ude00` sind in JavaScript ein Zeichen; hier werden die beiden Hälften zusammengesetzt.
    return text.encode("utf-16-le", "surrogatepass").decode("utf-16-le", "surrogatepass")


def _schluessel_lesen(roh: str) -> str:
    zeichen = roh[:1]
    if zeichen in ('"', "'") and _anfuehrung_ende(roh, zeichen) == len(roh):
        return _entquoten(roh)
    return _js_trim(roh)


def _einfacher_wert(eintrag: str) -> str | None:
    """Wert eines Listeneintrags, wenn er einzeilig und einfach ist; sonst None."""
    wert = _ohne_kommentar(eintrag)
    if wert == "":
        return None
    zeichen = wert[0]
    if zeichen in ('"', "'"):
        return _entquoten(wert) if _anfuehrung_ende(wert, zeichen) == len(wert) else None
    if re.match(r"[\[{&*!|>@`%,\]}]", wert) or re.match(r"[-?:](?:[ \t]|\Z)", wert) or re.search(r":(?:[ \t]|\Z)", wert):
        return None
    if re.search(r"[\r\n]", wert):
        return None
    return wert


def _toleranter_text(rest: str) -> str:
    """Der Rest der Zeile ohne Leerraum am Rand; steht er ganz in gleichen Anführungszeichen, ohne diese."""
    text = rest.strip(" \t")
    treffer = re.fullmatch(r"([\"'])(.*)\1", text, re.S)
    return treffer.group(2) if treffer else text


# ---- Felder ----


def _feld_ende(inhalte: list[str], i: int, offen: bool) -> int:
    letzte = i
    for j in range(i + 1, len(inhalte)):
        zeile = inhalte[j]
        if _EINGERUECKT.match(zeile) and not _LEER.match(zeile):
            letzte = j
        elif offen and re.match(r"-(?:[ \t]|\Z)", zeile):
            letzte = j
        elif not _leer_oder_kommentar(zeile):
            break
    return letzte


def _roh(schluessel: str, rest: str) -> _Feld:
    return _Feld(schluessel, "roh", rest)


def _anfuehrung_im_block_pruefen(folge: list[str], i: int) -> _Fehler | None:
    """Einträge einer Blockliste in Anführungszeichen: dahinter nur ein Kommentar oder ein Doppelpunkt (`anfuehrungImBlockPruefen` der App)."""
    einzug: str | None = None
    k = 0
    while k < len(folge):
        zeile = folge[k]
        if _leer_oder_kommentar(zeile):
            k += 1
            continue
        eintrag = _EINTRAG.match(zeile)
        if einzug is None:
            einzug = eintrag.group(1) if eintrag else ""
        if eintrag is None or eintrag.group(1) != einzug:
            k += 1
            continue
        wert = eintrag.group(3) or ""
        zeichen = wert[:1]
        if zeichen not in ('"', "'"):
            k += 1
            continue
        zusammen = "\n".join([wert, *folge[k + 1 :]])
        ende = _anfuehrung_ende(zusammen, zeichen)
        if ende < 0:
            return _Fehler("anfuehrung", i + 1 + k)
        zeilen = zusammen[:ende].count("\n")
        danach = zusammen[ende:].split("\n")[0]
        if not _nur_kommentar_danach(danach) and not re.match(r"[ \t]*:(?:[ \t]|\Z)", danach):
            return _Fehler("nachWert", i + 1 + k + zeilen)
        k += zeilen + 1
    return None


def _block_lesen(schluessel: str, rest: str, folge: list[str], i: int) -> _Feld | _Fehler:
    for k, zeile in enumerate(folge):
        if re.match(r" *\t", zeile) and not _LEER.match(zeile):
            return _Fehler("tabulator", i + 1 + k)
    inhalt = [z for z in folge if not _leer_oder_kommentar(z)]
    if not inhalt:
        return _Feld(schluessel, "text", rest, text="")
    anfuehrung = _anfuehrung_im_block_pruefen(folge, i)
    if anfuehrung is not None:
        return anfuehrung
    eintraege = [_EINTRAG.match(z) for z in inhalt]
    erster = eintraege[0]
    if erster is None:
        return _roh(schluessel, rest)
    werte: list[str] = []
    for treffer in eintraege:
        wert = _einfacher_wert(treffer.group(3) or "") if treffer and treffer.group(1) == erster.group(1) else None
        if wert is None:
            return _roh(schluessel, rest)
        werte.append(wert)
    return _Feld(schluessel, "liste", rest, eintraege=tuple(werte))


def _gequotet_lesen(schluessel: str, rest: str, wert: str, folge: list[str], i: int) -> _Feld | _Fehler:
    zeichen = wert[0]
    ende = _anfuehrung_ende(wert, zeichen)
    if ende < 0:
        zusammen = "\n".join([wert, *folge])
        return _Fehler("anfuehrung", i) if _anfuehrung_ende(zusammen, zeichen) < 0 else _roh(schluessel, rest)
    if not _nur_kommentar_danach(wert[ende:]):
        return _Fehler("nachWert", i)
    for k, zeile in enumerate(folge):
        if not _leer_oder_kommentar(zeile):
            return _Fehler("einzug", i + 1 + k)
    return _Feld(schluessel, "text", rest, text=_entquoten(wert[:ende]), anfuehrung=zeichen)


_FLUSS_RAND = re.compile(r"(?:[ \t\r\n]+|#[^\n]*)*")


def _teil_kern(teil: str) -> str | None:
    """Wert eines Teils einer Flussliste ohne Leerraum und Kommentare drumherum; None, wenn danach noch etwas steht."""
    vor = _FLUSS_RAND.match(teil)
    rest = teil[vor.end() if vor else 0 :]
    kern = re.sub(r"[ \t\r\n]+\Z", "", _ohne_kommentar(rest))
    nach = rest[len(kern) :]
    return kern if _FLUSS_RAND.fullmatch(nach) else None


def _fluss_zerlegen(innen: str) -> list[str] | None:
    kerne = [_teil_kern(t) for t in _fluss_teile(innen)]
    if any(k is None for k in kerne):
        return None
    if len(kerne) == 1 and kerne[0] == "":
        return []
    komma_am_ende = len(kerne) > 1 and kerne[-1] == ""
    werte: list[str] = []
    for kern in kerne[:-1] if komma_am_ende else kerne:
        wert = _einfacher_wert(kern or "")
        if wert is None:
            return None
        werte.append(wert)
    return werte


def _fluss_lesen(schluessel: str, rest: str, wert: str, folge: list[str], i: int) -> _Feld | _Fehler:
    zusammen = "\n".join([wert, *folge])
    ende = _klammer_ende(zusammen)
    if ende < 0:
        return _Fehler("klammer", i)
    end_zeile = zusammen[:ende].count("\n")
    if not _nur_kommentar_danach(zusammen[ende:].split("\n")[0]):
        return _Fehler("nachWert", i + end_zeile)
    for k, zeile in enumerate(folge[end_zeile:]):
        if not _leer_oder_kommentar(zeile):
            return _Fehler("einzug", i + 1 + end_zeile + k)
    werte = _fluss_zerlegen(zusammen[1 : ende - 1])
    return _roh(schluessel, rest) if werte is None else _Feld(schluessel, "liste", rest, eintraege=tuple(werte))


def _klammer_roh(schluessel: str, rest: str, wert: str, folge: list[str], i: int) -> _Feld | _Fehler:
    zusammen = "\n".join([wert, *folge])
    ende = _klammer_ende(zusammen)
    if ende < 0:
        return _Fehler("klammer", i)
    if not _nur_kommentar_danach(zusammen[ende:].split("\n")[0]):
        return _Fehler("nachWert", i)
    return _roh(schluessel, rest)


def _schlicht_lesen(schluessel: str, rest: str, kopfwert: str, folge: list[str], i: int) -> _Feld | _Fehler:
    wert = _ohne_kommentar(kopfwert)
    if re.search(r":(?:[ \t]|\Z)", wert):
        return _Fehler("doppelpunkt", i)
    weiter = [(k, z) for k, z in enumerate(folge) if not _leer_oder_kommentar(z)]
    if weiter:
        for k, zeile in weiter:
            if re.search(r":(?:[ \t]|\Z)", _ohne_kommentar(_js_trim(zeile))):
                return _Fehler("einzug", i + 1 + k)
        return _roh(schluessel, rest)
    if _NULL.match(wert):
        return _Feld(schluessel, "text", rest, text="")
    if _JANEIN.match(wert):
        return _Feld(schluessel, "janein", rest)
    return _Feld(schluessel, "text", rest, text=wert)


def _feld_streng_lesen(inhalte: list[str], i: int, bis: int, schluessel: str, rest: str) -> _Feld | _Fehler:
    folge = inhalte[i + 1 : bis + 1]
    wert = rest.lstrip(" \t")
    if _ohne_kommentar(rest) == "":
        return _block_lesen(schluessel, rest, folge, i)
    if not re.match(r"[|>]", wert):
        for k, zeile in enumerate(folge):
            if re.match(r" *\t", zeile) and not _LEER.match(zeile):
                return _Fehler("tabulator", i + 1 + k)
    zeichen = wert[0]
    if zeichen in ('"', "'"):
        return _gequotet_lesen(schluessel, rest, wert, folge, i)
    if zeichen == "[":
        return _fluss_lesen(schluessel, rest, wert, folge, i)
    if zeichen == "{":
        return _klammer_roh(schluessel, rest, wert, folge, i)
    if zeichen in "|>&*!":
        return _roh(schluessel, rest)
    if re.match(r"[@`%,\]}]", wert) or re.match(r"[-?:](?:[ \t]|\Z)", wert):
        return _Fehler("zeichen", i)
    return _schlicht_lesen(schluessel, rest, wert, folge, i)


def _feld_lesen(inhalte: list[str], i: int, bis: int, schluessel: str, rest: str) -> _Feld | _Fehler:
    """Ein Feld; lehnt YAML den Wert einer einzelnen Zeile ab, gilt er als Text (`feldLesen` der App)."""
    einzeilig = all(_leer_oder_kommentar(z) for z in inhalte[i + 1 : bis + 1])
    feld = _feld_streng_lesen(inhalte, i, bis, schluessel, rest)
    if not isinstance(feld, _Fehler):
        return replace(feld, einzeilig=einzeilig)
    if feld.index != i or feld.art not in _TOLERIERBAR or not einzeilig:
        return feld
    return _Feld(schluessel, "text", rest, text=_toleranter_text(rest), tolerant=True, einzeilig=True)


def _felder_lesen(inhalte: list[str]) -> list[_Feld] | _Fehler:
    felder: list[_Feld] = []
    gesehen: set[str] = set()
    i = 0
    while i < len(inhalte):
        zeile = inhalte[i]
        if _leer_oder_kommentar(zeile):
            i += 1
            continue
        if _EINGERUECKT.match(zeile):
            return _Fehler("tabulator" if re.match(r" *\t", zeile) else "einzug", i)
        kopf = _SCHLUESSEL.match(zeile)
        if kopf is None:
            return _Fehler("ohneSchluessel", i)
        schluessel = _schluessel_lesen(kopf.group(1))
        if schluessel in gesehen:
            return _Fehler("doppelt", i)
        gesehen.add(schluessel)
        rest = kopf.group(2)
        bis = _feld_ende(inhalte, i, _ohne_kommentar(rest) == "")
        feld = _feld_lesen(inhalte, i, bis, schluessel, rest)
        if isinstance(feld, _Fehler):
            return feld
        felder.append(feld)
        i = bis + 1
    return felder


# ---- Titel, Symbol und Schlagwörter ----


def _tolerante_schlagwoerter(rest: str) -> list[str]:
    ohne_klammern = re.sub(r"^\[|\]\Z", "", rest.strip(" \t"))
    return [w for w in (_toleranter_text(t) for t in ohne_klammern.split(",")) if w]


def _schlagwoerter_von(feld: _Feld | None) -> list[str]:
    if feld is None:
        return []
    if feld.tolerant:
        return _tolerante_schlagwoerter(feld.rest)
    if feld.art == "liste":
        return list(feld.eintraege)
    if feld.art != "text" or not feld.text:
        return []
    if feld.anfuehrung:
        return [feld.text]
    return [w for w in (_js_trim(t) for t in feld.text.split(",")) if w]


def _titel_feld(felder: list[_Feld]) -> _Feld | None:
    """Wie `titelFeld` der App: Ist der Wert des Titels in einer Zeile ein Objekt oder eine Liste, gilt er als Text der
    Zeile wie bei der Toleranzregel."""
    feld = next((f for f in felder if f.schluessel in _TITEL_SCHLUESSEL), None)
    if feld is None or not feld.einzeilig or not re.match(r"[ \t]*[\[{]", feld.rest) or feld.art not in ("liste", "roh"):
        return feld
    return _Feld(feld.schluessel, "text", feld.rest, text=_toleranter_text(feld.rest), tolerant=True, einzeilig=True)


def _einzeiliger_text(feld: _Feld | None) -> str | None:
    return feld.text or None if feld is not None and feld.art == "text" else None


def seiten_felder(zeilen: list[str]) -> SeitenFelder:
    """Titel, Symbol und Schlagwörter aus den Zeilen zwischen den Trennzeilen des Vorspanns. Ist er kein gültiges YAML,
    steht nichts davon fest; beim Titel zählt der erste von `title` und `titel`."""
    felder = _felder_lesen(zeilen)
    if isinstance(felder, _Fehler):
        return SeitenFelder()
    nach_schluessel = {f.schluessel: f for f in felder}
    titel = _titel_feld(felder)
    return SeitenFelder(
        titel=_einzeiliger_text(titel),
        symbol=_einzeiliger_text(nach_schluessel.get(_SYMBOL_SCHLUESSEL)),
        schlagwoerter=_schlagwoerter_von(nach_schluessel.get(_SCHLAGWORT_SCHLUESSEL)),
    )
