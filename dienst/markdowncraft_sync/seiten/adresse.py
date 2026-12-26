"""Adressen der App für eine Seite: Zwilling von `src/oberflaeche/logik/adresse.ts` für den Fall Seite.

Der Dienst nennt Programmen beim Lesen einer Seite die Adresse jedes Abschnitts, damit Links in Kommentaren und auf
Pinnwand-Karten genau dorthin führen. Pfadteile bleiben lesbar: Umlaute stehen wörtlich, Leerzeichen werden zu `_` (ein
echter `_` zu `%5F`), kodiert wird nur, was die Adresse oder ein Markdown-Linkziel sonst bräche. Die gemeinsame Probe
steht in `tests/gleich_adresse.json`, beide Seiten spielen sie durch.
"""

from __future__ import annotations

from urllib.parse import quote

_KODIERT = set('%/?#\\"<>`^{}|()')
"""Zeichen, die eine Adresse oder ein Markdown-Linkziel beenden; runde Klammern beenden `[text](ziel)`."""

_ANKER_SICHER = "-_.!~*'()"
"""Was `encodeURIComponent` stehen lässt (neben Buchstaben und Ziffern)."""


def teil_kodieren(teil: str) -> str:
    """Ein Pfadteil lesbar kodiert; ein führendes `~` wird kodiert, damit keine Seite einen Sondernamen trifft."""
    if teil in (".", ".."):
        return teil.replace(".", "%2E")
    aus = []
    for z in teil:
        if z == " ":
            aus.append("_")
        elif z == "_":
            aus.append("%5F")
        elif z in _KODIERT or ord(z) < 0x20 or ord(z) == 0x7F:
            aus.append(quote(z, safe=""))
        else:
            aus.append(z)
    kodiert = "".join(aus)
    return f"%7E{kodiert[1:]}" if kodiert.startswith("~") else kodiert


def seite_in_adresse(datei: str) -> str:
    """Seitenpfad in der Adresse: `.md` entfällt, andere Endungen bleiben."""
    return datei[:-3] if datei.lower().endswith(".md") else datei


def speicher_von(bereich: str) -> str:
    """Kennung des Speichers vorn in der Kennung des Bereichs (`cloud:...`)."""
    return bereich.split(":", 1)[0]


def seiten_adresse(bereich: str, datei: str, anker: str | None = None, basis: str = "") -> str:
    """Adresse einer Seite (und eines Abschnitts) in der App; ohne `basis` nur der Pfad ab `/`."""
    pfad = "/".join(teil_kodieren(t) for t in seite_in_adresse(datei).split("/") if t)
    aus = f"{basis.rstrip('/')}/{teil_kodieren(speicher_von(bereich))}/{teil_kodieren(bereich)}/{pfad}"
    if anker:
        aus += f"#{quote(anker, safe=_ANKER_SICHER)}"
    return aus
