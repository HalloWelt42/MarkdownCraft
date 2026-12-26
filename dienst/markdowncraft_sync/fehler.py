"""Fehlerarten wie in src/ablage/schnittstelle.ts, dazu verständliche Meldungen mit Folge."""

from __future__ import annotations

import errno
from typing import Literal

FehlerArt = Literal[
    "nicht_gefunden",
    "keine_berechtigung",
    "konflikt",
    "existiert_schon",
    "ablage_voll",
    "zu_gross",
    "ungueltiger_name",
    "abgebrochen",
    "bereich_weg",
    "unbekannt",
]

HTTP_STATUS: dict[FehlerArt, int] = {
    "nicht_gefunden": 404,
    "keine_berechtigung": 403,
    "konflikt": 409,
    "existiert_schon": 409,
    "ablage_voll": 507,
    # 413 und nicht 507: Eine ältere App ohne diese Art liest 413 als endgültig ("voll") und sendet nicht endlos neu.
    "zu_gross": 413,
    "ungueltiger_name": 400,
    "abgebrochen": 409,
    "bereich_weg": 410,
    "unbekannt": 500,
}

VORGABE_MELDUNG: dict[FehlerArt, str] = {
    "nicht_gefunden": "Den Eintrag gibt es nicht mehr. Es hat sich nichts geändert.",
    "keine_berechtigung": "Der Sync-Dienst darf hier nicht schreiben, deshalb ist die Änderung nicht gespeichert.",
    "konflikt": "Gleichzeitig hat sich dort etwas anderes geändert, deshalb ist die Änderung nicht gespeichert. MarkdownCraft sendet sie noch einmal.",
    "existiert_schon": "Hier gibt es schon einen Eintrag mit diesem Namen. Es hat sich nichts geändert.",
    "ablage_voll": "Der Speicher des Sync-Dienstes ist voll, deshalb ist die Änderung nicht gespeichert.",
    "zu_gross": "Die Datei ist zu groß für den Sync-Dienst, deshalb ist sie nicht gespeichert.",
    "ungueltiger_name": "Diesen Pfad kannst du nicht verwenden. Es hat sich nichts geändert.",
    "abgebrochen": "Abgebrochen, es hat sich nichts geändert.",
    "bereich_weg": "Den Bereich gibt es hier nicht mehr. Er liegt im Papierkorb oder wurde anderswo gelöscht. Deine Änderungen gehen nicht verloren.",
    "unbekannt": "Im Sync-Dienst ist etwas schiefgegangen. Vielleicht ist die Änderung nicht gespeichert, sie wird noch einmal gesendet.",
}


class MarkdownCraftFehler(Exception):
    """Fehler, den die Schnittstelle als JSON {art, meldung, pfad} beantwortet.

    `angaben` ergänzt die Antwort um Felder, aus denen das Gerät einen Zusammenstoß erklärt: `verbleib`
    (wohin eine Quelle inzwischen kam) und `geaendert` (was ein anderes Gerät inzwischen geändert hat); für andere
    Programme `fassung`, die Fassung, die jetzt gilt. `koepfe` gehen mit der Antwort (etwa Retry-After)."""

    def __init__(
        self,
        art: FehlerArt,
        meldung: str | None = None,
        pfad: str | None = None,
        status: int | None = None,
        angaben: dict[str, object] | None = None,
        koepfe: dict[str, str] | None = None,
    ) -> None:
        self.art: FehlerArt = art
        self.meldung = meldung or VORGABE_MELDUNG[art]
        self.pfad = pfad
        self.status = status or HTTP_STATUS[art]
        self.angaben = angaben or {}
        self.koepfe = koepfe or {}
        super().__init__(f"{art}: {self.meldung}")


ZU_GROSS_MELDUNG = "Die Datei ist größer als {mb} MB und wurde nicht gespeichert."


def zu_gross(
    grenze: int | None,
    groesse: int | None = None,
    pfad: str | None = None,
    meldung: str | None = None,
    *,
    speicher: str | None = None,
) -> MarkdownCraftFehler:
    """Datei oder Anfrage über einer Größengrenze: Der Speicher ist nicht voll, nur das hier ist zu groß.
    Die Antwort nennt `grenze` und, soweit der Dienst sie kennt, `groesse` (beide in Bytes); `meldung` nennt die
    Grenze als {mb}. Ohne bekannte Grenze (eine Gegenstelle lehnt ab, ohne sie zu nennen) fehlt sie in der Antwort,
    und ohne eigene Meldung gilt die Vorgabe der Art. Lehnt nicht der Dienst selbst ab, sondern der Speicher hinter ihm,
    nennt `speicher` dessen Namen, damit die App den richtigen nennt."""
    angaben: dict[str, object] = {}
    if grenze is not None:
        angaben["grenze"] = grenze
        meldung = (meldung or ZU_GROSS_MELDUNG).format(mb=f"{grenze / 1024 / 1024:g}")
    if groesse is not None:
        angaben["groesse"] = groesse
    if speicher is not None:
        angaben["speicher"] = speicher
    return MarkdownCraftFehler("zu_gross", meldung, pfad, angaben=angaben)


ANFRAGE_ZU_GROSS_MELDUNG = "Die Anfrage ist größer als {mb} MB, so viel nimmt der Dienst auf einmal nicht an. Es hat sich nichts geändert."


def anfrage_zu_gross(grenze: int, meldung: str | None = None) -> MarkdownCraftFehler:
    """Die ganze Anfrage ist über ihrer Grenze, etwa ein Text samt Basistext. Gemessen ist nur sie, über die
    Datei darin weiß der Dienst nichts: Die Antwort nennt deshalb nur `anfrage_grenze` (Bytes), weder Grenze noch Größe
    einer Datei."""
    text = (meldung or ANFRAGE_ZU_GROSS_MELDUNG).format(mb=f"{grenze / 1024 / 1024:g}")
    return MarkdownCraftFehler("zu_gross", text, angaben={"anfrage_grenze": grenze})


AENDERUNG_BLEIBT = "Die Änderung geht nicht verloren und wird später gesendet."


def nicht_erreichbar(speicher: str, ursache: str, folge: str = AENDERUNG_BLEIBT) -> MarkdownCraftFehler:
    """Speicher gerade weg: nichts ist verloren, das Gerät behält die Änderung und sendet erneut. Wo nur gelesen wird, sagt
    `folge`, was stattdessen gilt."""
    return MarkdownCraftFehler(
        "unbekannt",
        f"{speicher} ist gerade nicht erreichbar ({ursache}). {folge}",
        status=503,
    )


_OS_ARTEN: dict[int, FehlerArt] = {
    errno.ENOENT: "nicht_gefunden",
    errno.EEXIST: "existiert_schon",
    errno.ENOTEMPTY: "existiert_schon",
    errno.EISDIR: "existiert_schon",
    errno.ENOTDIR: "existiert_schon",
    errno.EACCES: "keine_berechtigung",
    errno.EPERM: "keine_berechtigung",
    errno.EROFS: "keine_berechtigung",
    errno.ENOSPC: "ablage_voll",
    errno.EDQUOT: "ablage_voll",
    errno.ENAMETOOLONG: "ungueltiger_name",
}


def aus_os_fehler(fehler: OSError, pfad: str | None = None) -> MarkdownCraftFehler:
    art = _OS_ARTEN.get(fehler.errno or 0, "unbekannt")
    return MarkdownCraftFehler(art, pfad=pfad)
