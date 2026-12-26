"""Begriffe eines Bereichs aus `.klartext/begriffe.md` (FORMAT.md, Abschnitt Begriffe), gelesen wie in der App
(src/kern/begriffe/tabelle.ts): die erste Tabelle mit Kopf und Trennzeile, Spalten über ihre Namen im Kopf (Reihenfolge
egal, sonst nach Lage), `\\|` als Zeichen in einer Zelle, Zeilen ohne Begriff entfallen.

Begriffe je Mappe: Die Spalte Mappe nennt den Ordner, in dem ein Begriff gilt; leer heißt ganzer Bereich.
Ein Link sucht von seiner Seite aus nach außen (`mappen_kette`), wie `mappenKette` in src/kern/begriffe/aufloesung.ts.
Die gemeinsame Probe steht in tests/gleich_mappen.json."""

from __future__ import annotations

import re
import unicodedata
from collections.abc import Callable
from dataclasses import dataclass, field, replace

from .pfade import datei_name, eltern_pfad, endung, ist_ordner_seiten_name

_SPALTEN = {
    "begriff": "name", "name": "name", "ziel": "ziel", "varianten": "varianten", "variante": "varianten",
    "beschreibung": "beschreibung", "mappe": "mappe",
}
_TRENNER = re.compile(r"^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$")


@dataclass
class Begriff:
    name: str
    ziel: str = ""
    """Pfad einer Seite ohne Endung (mit `#Anker`), eine Adresse oder `-> Begriff` (Weiterleitung)."""
    varianten: list[str] = field(default_factory=list)
    beschreibung: str = ""
    mappe: str = ""
    """Ordner, in dem der Begriff gilt (`Astrax`); leer heißt ganzer Bereich."""


def zellen_lesen(zeile: str) -> list[str]:
    rest = zeile.strip()
    if rest.startswith("|"):
        rest = rest[1:]
    if rest.endswith("|") and not rest.endswith("\\|"):
        rest = rest[:-1]
    zellen: list[str] = []
    aktuell = ""
    i = 0
    while i < len(rest):
        z = rest[i]
        if z == "\\" and rest[i + 1 : i + 2] == "|":
            aktuell += "|"
            i += 2
            continue
        if z == "|":
            zellen.append(aktuell.strip())
            aktuell = ""
        else:
            aktuell += z
        i += 1
    zellen.append(aktuell.strip())
    return zellen


def _ist_tabellen_zeile(zeile: str) -> bool:
    return "|" in zeile and zeile.strip() != ""


def _ist_trenner(zeile: str) -> bool:
    return bool(_TRENNER.match(zeile)) and "-" in zeile


def _zelle_schreiben(wert: str) -> str:
    text = re.sub(r"\r?\n", " ", wert).replace("|", "\\|").strip()
    return f" {text} " if text else " "


def _zeile_schreiben(zellen: list[str]) -> str:
    return "|" + "|".join(_zelle_schreiben(z) for z in zellen) + "|"


_KOPF_NEU = ["Begriff", "Ziel", "Varianten", "Beschreibung"]
_KOPF_MAPPE = "Mappe"


@dataclass
class _Zeile:
    roh: str | None
    """Wie gelesen (ohne Zeilenende); None, wenn sie neu gesetzt wird."""
    zellen: list[str] = field(default_factory=list)


@dataclass
class _Tabelle:
    kopf: int
    spalten: dict[str, int]
    breite: int
    von: int
    bis: int


class BegriffeDatei:
    """`.klartext/begriffe.md` lesen, ändern und schreiben wie `BegriffeDatei` der App (src/kern/begriffe/tabelle.ts):
    unveränderte Zeilen bleiben byte-genau, nur geänderte und neue werden gesetzt. Probe: tests/gleich_begriffe_datei.json."""

    def __init__(self, text: str | None) -> None:
        text = text or ""
        self._zeilenende = "\r\n" if "\r\n" in text else "\n"
        self._ende_mit_umbruch = text == "" or text.endswith("\n")
        roh = [] if text == "" else re.split(r"\r?\n", re.sub(r"\r?\n\Z", "", text))
        self._zeilen = [_Zeile(z) for z in roh]
        self._tabelle = self._tabelle_finden()

    def liste(self) -> list[Begriff]:
        t = self._tabelle
        if t is None:
            return []
        return [b for i in range(t.von, t.bis) if (b := self._begriff_aus(self._zeilen[i])) is not None]

    def anlegen(self, b: Begriff) -> None:
        t = self._tabelle_sichern()
        if b.mappe:
            self._mappen_spalte_sichern(t)
        zellen = [""] * t.breite
        self._zellen_setzen(zellen, t, b)
        self._zeilen.insert(t.bis, _Zeile(None, zellen))
        t.bis += 1

    def ersetzen(self, k: Begriff, b: Begriff) -> bool:
        t = self._tabelle
        i = self._zeile_von(k)
        if t is None or i < 0:
            return False
        if b.mappe:
            self._mappen_spalte_sichern(t)
        zeile = self._zeilen[i]
        zellen = list(zeile.zellen) + [""] * max(0, t.breite - len(zeile.zellen))
        self._zellen_setzen(zellen, t, b)
        if zellen == zeile.zellen:
            return True
        self._zeilen[i] = _Zeile(None, zellen)
        return True

    def entfernen(self, k: Begriff) -> bool:
        t = self._tabelle
        i = self._zeile_von(k)
        if t is None or i < 0:
            return False
        del self._zeilen[i]
        t.bis -= 1
        return True

    def text(self) -> str:
        t = self._tabelle
        aus: list[str] = []
        for i, z in enumerate(self._zeilen):
            if z.roh is not None:
                aus.append(z.roh)
            elif t is not None and i == t.kopf + 1:
                aus.append("|" + "|".join("---" for _ in z.zellen) + "|")
            else:
                aus.append(_zeile_schreiben(z.zellen))
        if not aus:
            return ""
        return self._zeilenende.join(aus) + (self._zeilenende if self._ende_mit_umbruch else "")

    # ---- Innenleben ----

    def _zeile_von(self, k: Begriff) -> int:
        t = self._tabelle
        if t is None:
            return -1
        for i in range(t.von, t.bis):
            b = self._begriff_aus(self._zeilen[i])
            if b is not None and gleicher_begriff(b, k):
                return i
        return -1

    def _mappen_spalte_sichern(self, t: _Tabelle) -> None:
        if "mappe" in t.spalten:
            return
        kopf = list(self._zeilen[t.kopf].zellen)
        kopf += [""] * max(0, t.breite - len(kopf))
        t.spalten["mappe"] = len(kopf)
        kopf.append(_KOPF_MAPPE)
        self._zeilen[t.kopf] = _Zeile(None, kopf)
        self._zeilen[t.kopf + 1] = _Zeile(None, ["---"] * len(kopf))
        t.breite = len(kopf)

    def _begriff_aus(self, zeile: _Zeile) -> Begriff | None:
        t = self._tabelle
        if t is None:
            return None

        def zelle(s: str) -> str:
            k = t.spalten.get(s)
            return zeile.zellen[k] if k is not None and k < len(zeile.zellen) else ""

        name = zelle("name")
        if not name:
            return None
        varianten = [v.strip() for v in zelle("varianten").split(",") if v.strip()]
        return Begriff(name=name, ziel=zelle("ziel"), varianten=varianten, beschreibung=zelle("beschreibung"), mappe=mappe_normal(zelle("mappe")))

    def _zellen_setzen(self, zellen: list[str], t: _Tabelle, b: Begriff) -> None:
        werte = {
            "name": b.name.strip(),
            "ziel": b.ziel.strip(),
            "varianten": ", ".join(v.strip() for v in b.varianten if v.strip()),
            "beschreibung": b.beschreibung.strip(),
            "mappe": mappe_normal(b.mappe),
        }
        for s, wert in werte.items():
            if (i := t.spalten.get(s)) is not None:
                zellen[i] = wert

    def _tabelle_finden(self) -> _Tabelle | None:
        z = self._zeilen
        for i in range(len(z) - 1):
            kopf = z[i].roh or ""
            if not _ist_tabellen_zeile(kopf) or not _ist_trenner(z[i + 1].roh or ""):
                continue
            namen = zellen_lesen(kopf)
            spalten: dict[str, int] = {}
            for k, n in enumerate(namen):
                s = _SPALTEN.get(re.sub(r"[^a-zäöüß]", "", n.lower()))
                if s and s not in spalten:
                    spalten[s] = k
            if "name" not in spalten:
                spalten = {s: k for k, s in enumerate(("name", "ziel", "varianten", "beschreibung")) if k < len(namen)}
            bis = i + 2
            while bis < len(z) and _ist_tabellen_zeile(z[bis].roh or ""):
                bis += 1
            for k in range(i, bis):
                z[k].zellen = zellen_lesen(z[k].roh or "")
            return _Tabelle(kopf=i, spalten=spalten, breite=len(namen), von=i + 2, bis=bis)
        return None

    def _tabelle_sichern(self) -> _Tabelle:
        if self._tabelle is not None:
            return self._tabelle
        self._ende_mit_umbruch = True
        if self._zeilen and (self._zeilen[-1].roh or "").strip() != "":
            self._zeilen.append(_Zeile(""))
        kopf = len(self._zeilen)
        self._zeilen.append(_Zeile(None, list(_KOPF_NEU)))
        self._zeilen.append(_Zeile(None, ["---"] * len(_KOPF_NEU)))
        self._tabelle = _Tabelle(kopf=kopf, spalten={"name": 0, "ziel": 1, "varianten": 2, "beschreibung": 3}, breite=4, von=kopf + 2, bis=kopf + 2)
        return self._tabelle


def begriffe_lesen(text: str | None) -> list[Begriff]:
    """Alle Begriffe in der Reihenfolge der Datei; ohne Datei oder Tabelle keine."""
    return BegriffeDatei(text).liste()


def gleicher_begriff(a: Begriff, b: Begriff) -> bool:
    """Gleicher Name in derselben Mappe, Groß und Klein egal (`gleicherBegriff` der App)."""
    return begriff_schluessel(a.name) == begriff_schluessel(b.name) and begriff_schluessel(mappe_normal(a.mappe)) == begriff_schluessel(mappe_normal(b.mappe))


# ---- Begriffe je Mappe ----


def begriff_schluessel(text: str) -> str:
    """Vergleich wie `begriffSchluessel` der App: NFC, Leerraum zusammengefasst, Groß/Klein egal."""
    return re.sub(r"\s+", " ", unicodedata.normalize("NFC", text).strip()).lower()


def mappe_normal(mappe: str) -> str:
    return mappe.strip().strip("/")


def mappen_kette_ab(mappe: str) -> list[str]:
    """Die Mappe selbst und alle darüber bis zum ganzen Bereich (`""`)."""
    kette: list[str] = []
    m = mappe_normal(mappe)
    while m:
        kette.append(m)
        m = m.rsplit("/", 1)[0] if "/" in m else ""
    kette.append("")
    return kette


def mappen_kette(von: str | None) -> list[str]:
    """Mappen, deren Begriffe ein Link auf der Seite `von` findet, innerste zuerst: der Pfad der Seite ohne Endung (eine
    Seite mit Unterseiten ist selbst eine Mappe), alle Ordner darüber, zuletzt `""`. Ohne Seite nur der ganze Bereich."""
    if not von:
        return [""]
    if ist_ordner_seiten_name(datei_name(von)) and eltern_pfad(von):
        stamm = eltern_pfad(von)
    else:
        e = endung(von)
        stamm = von[: -len(e)] if e else von
    return mappen_kette_ab(stamm)


def begriffe_fuer(begriffe: list[Begriff], pfad: str) -> list[Begriff]:
    """Die Begriffe, die auf der Seite `pfad` gelten, in der Reihenfolge der Suche: innerste Mappe zuerst."""
    reihe: list[Begriff] = []
    for m in mappen_kette(pfad):
        reihe.extend(b for b in begriffe if begriff_schluessel(b.mappe) == begriff_schluessel(m))
    return reihe


def begriff_finden(begriffe: list[Begriff], name: str, kette: list[str]) -> Begriff | None:
    """Begriff zu einem Namen oder einer Variante wie `Aufloeser.begriff` der App: je Mappe der Kette zuerst die Namen,
    dann die Varianten, bei Gleichstand der erste in der Datei."""
    s = begriff_schluessel(name)
    if not s:
        return None
    for m in kette:
        ebene = [b for b in begriffe if begriff_schluessel(b.mappe) == begriff_schluessel(m)]
        for b in ebene:
            if begriff_schluessel(b.name) == s:
                return b
        for b in ebene:
            if any(begriff_schluessel(v) == s for v in b.varianten):
                return b
    return None


# Wiki-Links wie `findeWikiLinks` der App, so weit es für Begriffe zählt: nie in Vorspann, Code-Zäunen oder Inline-Code;
# `\\|` trennt Ziel und Text (Begriffsnamen enthalten nie einen Strich, darum ist das hier gleichwertig).
_ZAUN = re.compile(r"^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^ {0,3}\1[`~]*[ \t]*$|(?![\s\S]))", re.M)
_WIKI = re.compile(r"\[\[((?:\\[^|]|[^\[\]\n|\\])+?)(?:\\?\|(?:\\.|[^\[\]\n\\])+?)?\]\]")


def _code_bereiche(text: str, ab: int) -> list[tuple[int, int]]:
    bereiche = [(0, ab)] if ab else []
    for m in _ZAUN.finditer(text, ab):
        bereiche.append((m.start(), m.end()))
    i = ab
    while (m := re.compile(r"`+").search(text, i)) is not None:
        if any(a <= m.start() < b for a, b in bereiche):
            i = m.end()
            continue
        zaun = m.group(0)
        schluss = re.compile(rf"(?<!`){zaun}(?!`)").search(text, m.end())
        if schluss is None:
            i = m.end()
            continue
        bereiche.append((m.start(), schluss.end()))
        i = schluss.end()
    return bereiche


def wiki_ziele(text: str) -> list[str]:
    """Ziele der Wiki-Links einer Seite in der Reihenfolge des Texts, ohne Links in Vorspann und Code."""
    from .text import vorspann_laenge

    code = _code_bereiche(text, vorspann_laenge(text))
    ziele: list[str] = []
    for m in _WIKI.finditer(text):
        if m.start() > 0 and text[m.start() - 1] == "\\":
            continue
        if any(a <= m.start() < b for a, b in code):
            continue
        ziele.append(re.sub(r"\\(.)", r"\1", m.group(1)))
    return ziele


@dataclass
class BegriffLink:
    ziel: str
    """So, wie es im Link steht (`Materie`, `Materie#Abbau`)."""
    begriff: str
    mappe: str
    """Mappe des Begriffs, über den der Link geht; leer heißt ganzer Bereich."""


def begriff_links(text: str, pfad: str, begriffe: list[Begriff]) -> list[BegriffLink]:
    """Wiki-Links der Seite `pfad`, deren Ziel ein Begriff ist, mit dem Begriff, der dort gilt (je Ziel einmal)."""
    kette = mappen_kette(pfad)
    funde: list[BegriffLink] = []
    gesehen: set[str] = set()
    for ziel in wiki_ziele(text):
        seite = ziel.split("#", 1)[0].strip()
        if not seite or ziel in gesehen:
            continue
        gesehen.add(ziel)
        b = begriff_finden(begriffe, seite, kette)
        if b is not None:
            funde.append(BegriffLink(ziel=ziel, begriff=b.name, mappe=b.mappe))
    return funde


# ---- Begriffe nach einem Umzug ----

WEITERLEITUNG = "->"
_UNGUELTIG_IM_NAMEN = re.compile(r"[\[\]|#\n\r]")
"""Zeichen, die ein Begriffsname nicht enthält (`gueltigerName` in src/kern/begriffe/dienst.svelte.ts)."""
WEITERLEITUNG_BESCHREIBUNGEN = ("Früherer Titel, nach Umbenennen", "Former title, after renaming")
"""Beschreibung der Weiterleitung vom früheren Titel, wie die App sie in ihrer Sprache schreibt (`KERN_TEXTE`)."""


def weiterleitung_auf(ziel: str) -> str | None:
    t = ziel.strip()
    return t[len(WEITERLEITUNG) :].strip() if t.startswith(WEITERLEITUNG) else None


def ist_adresse(ziel: str) -> bool:
    return bool(re.match(r"(?:[a-z][a-z0-9+.-]*://|mailto:|tel:)", ziel.strip(), re.I))


def ziel_zerlegen(ziel: str) -> tuple[str, str | None]:
    """`Seite#Anker` in Seite und Anker (leerer Anker heißt keiner), wie `zerlegen` der App."""
    raute = ziel.find("#")
    if raute < 0:
        return ziel.strip(), None
    return ziel[:raute].strip(), ziel[raute + 1 :].strip() or None


def seiten_ziel_pfad(pfad: str) -> str:
    """Pfad einer Seite, wie Begriffe und Wiki-Links ihn schreiben (`seitenZielPfad` der App): Markdown und Handschrift
    ohne Endung, eine Ordnerseite als ihr Ordner, Text mit Endung."""
    from .pfade import ist_handschrift, ist_markdown, ohne_endung

    if not ist_markdown(pfad) and not ist_handschrift(pfad):
        return pfad
    if ist_ordner_seiten_name(datei_name(pfad)) and eltern_pfad(pfad):
        return eltern_pfad(pfad)
    eltern = eltern_pfad(pfad)
    stamm = ohne_endung(datei_name(pfad))
    return f"{eltern}/{stamm}" if eltern else stamm


def neues_begriff_ziel(ziel: str, umzug: Callable[[str], str | None]) -> str | None:
    """Ziel eines Begriffs nach einem Umzug, oder None, wenn es bleibt (`neuesBegriffZiel` der App)."""
    from .links import handschrift_ziel_nach_umzug, ist_handschrift_ziel

    if ist_handschrift_ziel(ziel):
        return handschrift_ziel_nach_umzug(ziel, umzug)
    if weiterleitung_auf(ziel) is not None or ist_adresse(ziel):
        return None
    seite, anker = ziel_zerlegen(ziel)
    if not seite:
        return None
    for kandidat in (f"{seite}.md", f"{seite}.markdown", f"{seite}.txt", seite):
        neu = umzug(kandidat)
        if neu is None:
            continue
        pfad = neu if kandidat == seite else seiten_ziel_pfad(neu)
        return pfad if anker is None else f"{pfad}#{anker}"
    return None


def neue_mappe(mappe: str, umzug: Callable[[str], str | None]) -> str | None:
    if not mappe:
        return None
    neu = umzug(mappe)
    return None if neu is None or neu == mappe else neu


def begriffe_nach_umzug(
    text: str | None,
    umzug: Callable[[str], str | None],
    weiterleitung: tuple[str, str] | None,
    titel_von_ziel: Callable[[str], str | None],
) -> str | None:
    """Neuer Inhalt von `.klartext/begriffe.md` nach einem Umzug wie `nachUmzug` der App, oder None ohne Änderung.

    Ziele und Mappen ziehen mit; eine frühere Weiterleitung, deren Seite wieder so heißt wie sie, entfällt. Mit
    `weiterleitung` (alter Titel, neuer Pfad) entsteht eine Weiterleitung vom alten Titel im ganzen Bereich."""
    datei = BegriffeDatei(text)

    def nachher(b: Begriff) -> Begriff:
        return replace(b, ziel=neues_begriff_ziel(b.ziel, umzug) or b.ziel, mappe=neue_mappe(b.mappe, umzug) or b.mappe)

    def geaendert(b: Begriff) -> bool:
        return neues_begriff_ziel(b.ziel, umzug) is not None or neue_mappe(b.mappe, umzug) is not None

    def ueberholt(b: Begriff) -> bool:
        n = nachher(b)
        if b.beschreibung not in WEITERLEITUNG_BESCHREIBUNGEN or n.varianten or weiterleitung_auf(n.ziel) is not None:
            return False
        seite, anker = ziel_zerlegen(n.ziel)
        titel = titel_von_ziel(seite)
        return anker is None and titel is not None and begriff_schluessel(titel) == begriff_schluessel(n.name)

    liste = datei.liste()
    if not any(geaendert(b) or ueberholt(b) for b in liste) and weiterleitung is None:
        return None
    for b in liste:
        if ueberholt(b):
            datei.entfernen(b)
        elif geaendert(b):
            datei.ersetzen(b, nachher(b))
    if weiterleitung is not None:
        titel = weiterleitung[0].strip()
        if titel and not _UNGUELTIG_IM_NAMEN.search(titel) and not any(gleicher_begriff(x, Begriff(name=titel)) for x in datei.liste()):
            datei.anlegen(Begriff(name=titel, ziel=seiten_ziel_pfad(weiterleitung[1]), beschreibung=WEITERLEITUNG_BESCHREIBUNGEN[0]))
    neu = datei.text()
    return None if neu == (text or "") else neu
