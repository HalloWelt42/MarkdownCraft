"""Begleitdateien einer Seite: MarkdownCraft-Daten zu einer Seite unter `.klartext/<art>/`, ein Spiegel
des Bereichs. Zwilling von `src/ablage/begleitdateien.ts`; beide folgen derselben Regel (docs/FORMAT.md, docs/SYNC.md).

- Spiegel eines Pfads: die Datei `<ordner>/<pfad><endung>` (Kommentare der Seite) und der Ordner `<ordner>/<pfad>`
  (Kommentare der Seiten darunter). Was unter `.klartext/` liegt, hat keinen Spiegel.
- Eine Seite, die an einen Pfad kommt, bringt ihren Spiegel mit oder beginnt ohne. Verschieben und Umbenennen nehmen
  den Spiegel im selben Zug mit, unter der Sperre des Bereichs; was am Ziel noch von einer früheren Seite liegt, kommt
  vorher nach `.klartext/papierkorb/<zeitstempel>/<Pfad des Spiegels>`. Ein Umzug nur in Groß- und Kleinschreibung
  legt nichts beiseite (ohne diesen Unterschied ist es dieselbe Datei).
- Die Seite ohne Text eines Ordners (`Ordner.md`, noch ohne Datei) zieht mit dem Ordner um, ihr Spiegel ebenso.
- Eine neue Seite und das Ziel einer Kopie beginnen ohne Spiegel: Was dort noch liegt, kommt ebenso beiseite. Ist
  das Neue ein Ordner ohne Seite mit Text (neu angelegt oder kopiert), gilt das auch für seine Seite ohne Text.
- Der Papierkorb lässt den Spiegel liegen: Kommt die Seite zurück, findet sie ihn wieder.
- Schreibt ein Gerät spät auf den Spiegel einer Seite, die inzwischen umgezogen ist (es hatte den Umzug noch nicht
  gesehen), landet es beim Spiegel am neuen Ort (`spaeter_ort`). Steht am alten Pfad inzwischen wieder eine Seite (neu
  angelegt oder dorthin umgezogen), gehört der Spiegel dort ihr: Dann bleibt es beim gesendeten Pfad.
"""

from __future__ import annotations

from dataclasses import dataclass

from .ereignisse import Ereignis
from .pfade import KLARTEXT_ORDNER, PAPIERKORB_ORDNER, liegt_in, verbinden


@dataclass(frozen=True)
class BegleitArt:
    ordner: str
    """Ordner unter `.klartext/`, darin der Spiegel unter dem Pfad der Seite."""
    endung: str
    """Endung der Datei einer Seite, angehängt an den Pfad samt dessen Endung."""


BEGLEITDATEIEN: dict[str, BegleitArt] = {
    "kommentare": BegleitArt(ordner=f"{KLARTEXT_ORDNER}/kommentare", endung=".json"),
}


def hat_spiegel(pfad: str) -> bool:
    """Nur Pfade des Bereichs haben einen Spiegel, nichts unter `.klartext/` (auch der Spiegel selbst nicht)."""
    return pfad != "" and not liegt_in(pfad, KLARTEXT_ORDNER)


def spiegel_datei(art: BegleitArt, pfad: str) -> str:
    return f"{art.ordner}/{pfad}{art.endung}"


def spiegel_ordner(art: BegleitArt, pfad: str) -> str:
    return f"{art.ordner}/{pfad}"


def kuenftige_seite(ordner: str) -> str:
    """Pfad der Seite ohne Text eines Ordners, wie MarkdownCraft sie nennt (`src/kern/seitenpfade.ts`)."""
    return f"{ordner}.md"


def spiegel_umzuege(von: str, nach: str, seite_ohne_text: bool = False) -> list[tuple[str, str]]:
    """Was mit einem Umzug von `von` nach `nach` mitzieht: Datei und Ordner des Spiegels je Art, mit `seite_ohne_text`
    (ein Ordner ohne Seite mit Text an beiden Orten) auch die Datei seiner Seite ohne Text."""
    if not hat_spiegel(von) or not hat_spiegel(nach):
        return []
    umzuege: list[tuple[str, str]] = []
    for art in BEGLEITDATEIEN.values():
        umzuege.append((spiegel_datei(art, von), spiegel_datei(art, nach)))
        umzuege.append((spiegel_ordner(art, von), spiegel_ordner(art, nach)))
        if seite_ohne_text:
            umzuege.append((spiegel_datei(art, kuenftige_seite(von)), spiegel_datei(art, kuenftige_seite(nach))))
    return umzuege


def spiegel_von(pfad: str, mit_ordner: bool, seite_ohne_text: bool = False) -> list[str]:
    """Spiegel eines Pfads: die Datei je Art, mit `mit_ordner` auch der Ordner (für das Ziel einer Kopie), mit
    `seite_ohne_text` (ein Ordner ohne Seite mit Text) auch die Datei seiner Seite ohne Text."""
    if not hat_spiegel(pfad):
        return []
    pfade: list[str] = []
    for art in BEGLEITDATEIEN.values():
        pfade.append(spiegel_datei(art, pfad))
        if mit_ordner:
            pfade.append(spiegel_ordner(art, pfad))
        if seite_ohne_text:
            pfade.append(spiegel_datei(art, kuenftige_seite(pfad)))
    return pfade


def ordner_der_seite_ohne_text(seite: str) -> str | None:
    """Umkehrung von `kuenftige_seite`: der Ordner, dessen Seite ohne Text `seite` wäre; None ohne `.md`."""
    return seite[: -len(".md")] if seite.endswith(".md") and seite != ".md" else None


def seite_zur_spiegel_datei(pfad: str) -> str | None:
    """Die Seite, zu der die Spiegeldatei `pfad` gehört (wie `seiteImSpiegel`); None, wenn `pfad` keine ist."""
    for art in BEGLEITDATEIEN.values():
        if not liegt_in(pfad, art.ordner) or not pfad.endswith(art.endung):
            continue
        seite = pfad[len(art.ordner) + 1 : -len(art.endung)]
        if seite:
            return seite
    return None


def beiseite_ort(pfad: str, stempel: str, nummer: int) -> str:
    """Ort im Papierkorb unter `.klartext/`, an dem ein verdrängter Spiegel liegt (wie im Browser)."""
    return verbinden(PAPIERKORB_ORDNER, stempel if nummer == 0 else f"{stempel}-{nummer}", pfad)


def spaeter_ort(ereignisse: list[Ereignis], pfad: str) -> str | None:
    """Wohin die Spiegeldatei `pfad` zuletzt umgezogen ist (mit ihrer Seite oder einem Ordner darüber); None, wenn sie
    seitdem neu entstand, nie umzog oder beiseitegelegt wurde."""
    ort: str | None = None
    for e in ereignisse:
        if ort is None:
            if e.art == "verschoben" and e.nach and liegt_in(pfad, e.pfad):
                ort = e.nach + pfad[len(e.pfad) :]
            continue
        if e.art in ("neu", "geaendert") and e.pfad == pfad:
            ort = None
        elif e.art == "verschoben" and e.nach and liegt_in(ort, e.pfad):
            ort = e.nach + ort[len(e.pfad) :]
        elif e.art == "entfernt" and liegt_in(ort, e.pfad):
            ort = None
    if ort is None or liegt_in(ort, PAPIERKORB_ORDNER):
        return None
    return ort
