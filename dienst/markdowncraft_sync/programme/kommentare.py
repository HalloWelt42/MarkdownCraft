"""Kommentare über den Zugang für Programme: Fäden einer Seite lesen, anlegen, beantworten, bearbeiten und
erledigen.

Die Kommentare einer Seite stehen in ihrer Begleitdatei `.klartext/kommentare/<Pfad der Seite>.json` (docs/FORMAT.md,
"Kommentare"). Jede Änderung liest die Datei frisch, ändert nur die Zeile ihres Kommentars und schreibt auf die gelesene
Fassung; hat inzwischen ein Gerät geschrieben, wiederholt sie den Schritt auf dem neuen Stand. Hier steht nur, was aus
einem Stand der Datei den nächsten macht, ohne Speicher; die Vorgänge mit Recht und Protokoll stehen in `dienst.py`.

Der Anker eines neuen Fadens entsteht aus dem Lesetext der Seite (`seite_analysieren`, leere Zeilen weggelassen), wie
ihn die App zählt, nur ungefähr: Die App findet die Stelle über das Zitat und seine Umgebung, nicht über die Zahl.
Ein Faden kann auch an einem ganzen Block hängen (Diagramm, Formel, Bild und so weiter, `seiten/bloecke.py`) oder an der
ganzen Seite; dann gibt das Programm Art und Nummer des Blocks bzw. `seite` an, den Fingerabdruck bildet der
Dienst.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from pydantic import BaseModel, Field

from ..fehler import MarkdownCraftFehler
from ..kommentare import LEERER_KOPF, ORDNER, ENDUNG, kommentar_zeile, zeilen_lesen, zeilen_text
from ..seiten.bloecke import bloecke
from ..seiten.text import datei_analysieren

FASSUNG = 1
"""Version des Formats, die der Programmweg schreibt; eine neuere ändert er nicht."""
UMGEBUNG = 32
"""So viele Zeichen vor und nach dem Zitat hält der Anker fest (`ANKER_UMGEBUNG` der App)."""
TEXT_HOECHSTENS = 20_000
ZITAT_HOECHSTENS = 2_000
BEKANNT = ("zu", "anker", "autor", "erstellt", "geaendert", "erledigt", "text")
"""Reihenfolge, in der neue Angaben in einen Kommentar kommen (`BEKANNT` in format.ts)."""


# ---- Antworten ----


class Erledigt(BaseModel):
    von: str
    am: str


class Kommentar(BaseModel):
    id: str
    autor: str
    erstellt: str
    geaendert: str | None = None
    text: str


class BlockWahl(BaseModel):
    """Welcher Block einen neuen Kommentar bekommt: Art und Nummer, wie `seite_lesen` sie unter `bloecke` nennt."""

    art: str = Field(min_length=1, max_length=40)
    nr: int = Field(1, ge=1, le=10_000)


class BlockStelle(BaseModel):
    """Ein Block der Seite: Art, Nummer unter den Blöcken dieser Art (ab 1) und ein kurzer Auszug."""

    art: str
    nr: int
    auszug: str = ""


class Faden(Kommentar):
    zitat: str | None = None
    """Die Textstelle in der Seite; fehlt bei einem Faden an einem Block oder an der Seite und bei einer Antwort ohne
    ersten Kommentar."""
    block: BlockStelle | None = None
    """Der Block, an dem der Faden hängt, so wie er beim letzten Speichern in der App aussah."""
    seite: bool = False
    """Der Faden gilt der ganzen Seite."""
    erledigt: Erledigt | None = None
    antworten: list[Kommentar] = Field(default_factory=list)


class Kommentare(BaseModel):
    bereich: str
    pfad: str
    faeden: list[Faden]


class KommentarGeschrieben(BaseModel):
    bereich: str
    pfad: str
    id: str
    """Kennung des Kommentars (`k-...`), für Antworten, Bearbeiten und Erledigen."""


# ---- Datei ----


def kommentardatei(seite: str) -> str:
    """Begleitdatei der Kommentare einer Seite."""
    return f"{ORDNER}{seite}{ENDUNG}"


def jetzt() -> str:
    """Zeitpunkt wie `toISOString()` der App: UTC mit Millisekunden und `Z`."""
    return datetime.now(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def neue_kennung() -> str:
    return f"k-{uuid.uuid4()}"


@dataclass
class Stand:
    """Eine Kommentardatei zum Ändern: Kopfzeile und Zeilen je Kennung, in ihrer Reihenfolge."""

    kopfzeile: str
    werte: dict[str, dict[str, Any]]
    zeilen: dict[str, str]

    @staticmethod
    def aus(text: str | None, pfad: str) -> Stand:
        if text is None:
            return Stand(LEERER_KOPF, {}, {})
        gelesen = zeilen_lesen(text)
        if gelesen is None:
            raise MarkdownCraftFehler(
                "ungueltiger_name",
                "Die Kommentare dieser Seite stehen nicht in der Form, die MarkdownCraft schreibt. Öffne die Seite einmal in "
                "MarkdownCraft, dann geht es. Es hat sich nichts geändert.",
                pfad,
            )
        fassung = gelesen.kopf.get("fassung", FASSUNG)
        if not isinstance(fassung, int) or fassung > FASSUNG:
            raise MarkdownCraftFehler(
                "ungueltiger_name", "Die Kommentare dieser Seite stammen aus einer neueren MarkdownCraft-Version. Es hat sich nichts geändert.", pfad
            )
        return Stand(
            gelesen.kopfzeile, {k: w for k, w, _ in gelesen.kommentare}, {k: z for k, _, z in gelesen.kommentare}
        )

    def text(self) -> str:
        return zeilen_text(self.kopfzeile, list(self.zeilen.values()))

    def setzen(self, kennung: str, wert: dict[str, Any]) -> None:
        """Neuer oder geänderter Kommentar; nur seine Zeile ändert sich, ein neuer kommt ans Ende."""
        self.werte[kennung] = wert
        self.zeilen[kennung] = kommentar_zeile(kennung, wert)

    def kommentar(self, kennung: str, pfad: str) -> dict[str, Any]:
        wert = self.werte.get(kennung)
        if wert is None or not isinstance(wert.get("text"), str):
            raise MarkdownCraftFehler("nicht_gefunden", f"Den Kommentar '{kennung}' gibt es an dieser Seite nicht. Es hat sich nichts geändert.", pfad)
        return wert


def angabe_setzen(wert: dict[str, Any], schluessel: str, neu: Any) -> dict[str, Any]:
    """Setzt eine Angabe: Vorhandene bleiben an ihrer Stelle, neue kommen in der Reihenfolge `BEKANNT` hinein."""
    if schluessel in wert:
        return {k: (neu if k == schluessel else v) for k, v in wert.items()}
    danach = BEKANNT[BEKANNT.index(schluessel) + 1 :] if schluessel in BEKANNT else ()
    ergebnis: dict[str, Any] = {}
    gesetzt = False
    for k, v in wert.items():
        if not gesetzt and k in danach:
            ergebnis[schluessel] = neu
            gesetzt = True
        ergebnis[k] = v
    if not gesetzt:
        ergebnis[schluessel] = neu
    return ergebnis


def angabe_weg(wert: dict[str, Any], schluessel: str) -> dict[str, Any]:
    return {k: v for k, v in wert.items() if k != schluessel}


def sauberer_text(text: str, pfad: str, hoechstens: int = TEXT_HOECHSTENS) -> str:
    sauber = text.replace("\r\n", "\n").replace("\r", "\n").strip()
    if not sauber:
        raise MarkdownCraftFehler("ungueltiger_name", "Ein Kommentar braucht Text. Es hat sich nichts geändert.", pfad)
    if len(sauber) > hoechstens:
        raise MarkdownCraftFehler("ungueltiger_name", f"Ein Kommentar hat höchstens {hoechstens} Zeichen. Es hat sich nichts geändert.", pfad)
    return sauber


# ---- Anker ----


def lesetext(pfad: str, roh: str) -> str:
    """Der Text der Seite ungefähr so, wie die App die Stelle zählt: lesbarer Text, je Block eine Zeile."""
    zeilen = datei_analysieren(pfad, roh).klartext.split("\n")
    return "\n".join(z for z in zeilen if z.strip())


def anker_bilden(pfad: str, roh: str, zitat: str, vorkommen: int) -> dict[str, Any]:
    """Anker für `zitat` (das `vorkommen`-te, ab 1) im Lesetext der Seite; Fehler, wenn das Zitat dort nicht steht."""
    zitat = zitat.strip()
    if not zitat:
        raise MarkdownCraftFehler("ungueltiger_name", "Gib die Textstelle als Zitat an. Es hat sich nichts geändert.", pfad)
    if len(zitat) > ZITAT_HOECHSTENS:
        raise MarkdownCraftFehler("ungueltiger_name", f"Ein Zitat hat höchstens {ZITAT_HOECHSTENS} Zeichen. Es hat sich nichts geändert.", pfad)
    text = lesetext(pfad, roh)
    von = -1
    for _ in range(max(1, vorkommen)):
        von = text.find(zitat, von + 1)
        if von < 0:
            break
    if von < 0:
        raise MarkdownCraftFehler(
            "nicht_gefunden",
            "Das Zitat steht so nicht im Text der Seite (gezählt wird der lesbare Text ohne Markdown-Zeichen). Es hat sich "
            "nichts geändert.",
            pfad,
        )
    bis = von + len(zitat)
    return {"zitat": zitat, "vorher": text[max(0, von - UMGEBUNG) : von], "nachher": text[bis : bis + UMGEBUNG], "stelle": von}


def block_anker_bilden(pfad: str, roh: str, art: str, nr: int) -> dict[str, Any]:
    """Anker für den `nr`-ten Block der Art `art` (ab 1); Fehler, wenn die Seite so einen Block nicht hat."""
    gleiche = [b for b in bloecke(roh) if b.art == art]
    if not 1 <= nr <= len(gleiche):
        raise MarkdownCraftFehler(
            "nicht_gefunden",
            f"Die Seite hat {len(gleiche)} Blöcke der Art {art}, Nummer {nr} gibt es nicht. `seite_lesen` nennt die Blöcke "
            "unter `bloecke`. Es hat sich nichts geändert.",
            pfad,
        )
    b = gleiche[nr - 1]
    return {"block": {"art": b.art, "nr": b.nr, "auszug": b.auszug, "abdruck": b.abdruck}}


SEITEN_ANKER: dict[str, Any] = {"seite": True}


# ---- Lesen ----


def _kommentar(kennung: str, wert: dict[str, Any]) -> Kommentar:
    return Kommentar(
        id=kennung,
        autor=str(wert.get("autor", "")),
        erstellt=str(wert.get("erstellt", "")),
        geaendert=wert["geaendert"] if isinstance(wert.get("geaendert"), str) else None,
        text=str(wert.get("text", "")),
    )


def _block_stelle(wert: Any) -> BlockStelle | None:
    if not isinstance(wert, dict) or not isinstance(wert.get("art"), str):
        return None
    nr = wert.get("nr")
    auszug = wert.get("auszug")
    return BlockStelle(art=wert["art"], nr=nr if isinstance(nr, int) and nr >= 1 else 1, auszug=auszug if isinstance(auszug, str) else "")


def faeden(stand: Stand) -> list[Faden]:
    """Fäden in der Reihenfolge der Datei, Antworten nach `erstellt`; eine Antwort ohne ersten Kommentar ist ein Faden."""
    werte = {k: w for k, w in stand.werte.items() if isinstance(w.get("text"), str)}
    antworten: dict[str, list[Kommentar]] = {}
    for k, w in werte.items():
        zu = w.get("zu")
        if isinstance(zu, str) and zu in werte:
            antworten.setdefault(zu, []).append(_kommentar(k, w))
    ergebnis: list[Faden] = []
    for k, w in werte.items():
        zu = w.get("zu")
        if isinstance(zu, str) and zu in werte:
            continue
        anker = w.get("anker") if isinstance(w.get("anker"), dict) else {}
        erledigt = w.get("erledigt")
        ergebnis.append(
            Faden(
                **_kommentar(k, w).model_dump(),
                zitat=anker.get("zitat") if isinstance(anker.get("zitat"), str) else None,
                block=_block_stelle(anker.get("block")),
                seite=anker.get("seite") is True,
                erledigt=Erledigt(von=str(erledigt.get("von", "")), am=str(erledigt.get("am", ""))) if isinstance(erledigt, dict) else None,
                antworten=sorted(antworten.get(k, []), key=lambda a: a.erstellt),
            )
        )
    return ergebnis


# ---- Ändern ----


def anlegen(stand: Stand, anker: dict[str, Any], autor: str, text: str) -> str:
    kennung = neue_kennung()
    stand.setzen(kennung, {"anker": anker, "autor": autor, "erstellt": jetzt(), "text": text})
    return kennung


def antworten(stand: Stand, zu: str, autor: str, text: str, pfad: str) -> str:
    erster = stand.kommentar(zu, pfad)
    ziel = erster.get("zu") if isinstance(erster.get("zu"), str) and erster["zu"] in stand.werte else zu
    kennung = neue_kennung()
    stand.setzen(kennung, {"zu": ziel, "autor": autor, "erstellt": jetzt(), "text": text})
    return kennung


def bearbeiten(stand: Stand, kennung: str, autor: str, text: str, pfad: str) -> None:
    wert = stand.kommentar(kennung, pfad)
    if wert.get("autor") != autor:
        raise MarkdownCraftFehler(
            "keine_berechtigung", "Ein Programm bearbeitet nur die Kommentare, die es selbst geschrieben hat. Es hat sich nichts geändert.", pfad
        )
    if wert.get("text") == text:
        return
    stand.setzen(kennung, angabe_setzen(angabe_setzen(wert, "text", text), "geaendert", jetzt()))


def erledigen(stand: Stand, kennung: str, von: str, erledigt: bool, pfad: str) -> None:
    wert = stand.kommentar(kennung, pfad)
    if isinstance(wert.get("zu"), str) and wert["zu"] in stand.werte:
        raise MarkdownCraftFehler(
            "ungueltiger_name", "Erledigt wird ein ganzer Faden: Gib die Kennung seines ersten Kommentars an. Es hat sich nichts geändert.", pfad
        )
    if erledigt == isinstance(wert.get("erledigt"), dict):
        return
    neu = angabe_setzen(wert, "erledigt", {"von": von, "am": jetzt()}) if erledigt else angabe_weg(wert, "erledigt")
    stand.setzen(kennung, neu)
