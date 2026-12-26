"""Anhänge über den Programmweg: welche Dateien ein Programm neben Seiten ablegen und lesen darf.

Ein Anhang liegt in einem Anhangordner nach der Regel der App (Vorgabe `assets/`, auch `{seite}.assets`), außerhalb von
Punktordnern. Erlaubt sind Bilder, Ton, Video, PDF und die Zeichnungen der App (`.excalidraw.svg`, `.drawio.svg`); die
Art bestimmt die Endung. SVG zeigt die App nur bereinigt an (`src/integration/svg/bereinigen.ts`), ein Skript darin
läuft also nie. Die Größe begrenzt `zugang_anhang_hoechstens_mb`.
"""

from __future__ import annotations

from ..fehler import MarkdownCraftFehler
from ..pfade import pruefe_pfad
from ..seiten.pfade import ANHANG_ORDNER, datei_name, ist_verborgen

ANHANG_ARTEN: dict[str, str] = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".avif": "image/avif",
    ".svg": "image/svg+xml",
    ".mp3": "audio/mpeg",
    ".m4a": "audio/mp4",
    ".ogg": "audio/ogg",
    ".opus": "audio/ogg",
    ".wav": "audio/wav",
    ".flac": "audio/flac",
    ".mp4": "video/mp4",
    ".webm": "video/webm",
    ".mov": "video/quicktime",
    ".pdf": "application/pdf",
}
"""Endung und Art der Dateien, die als Anhang gelten; `.excalidraw.svg` und `.drawio.svg` sind SVG."""


def anhang_art(name: str) -> str | None:
    """Art (MIME) eines Anhangs nach seiner Endung, sonst None."""
    punkt = name.rfind(".")
    return ANHANG_ARTEN.get(name[punkt:].lower()) if punkt > 0 else None


def _ordner_passt(name: str, regel: str) -> bool:
    """Ist `name` ein Anhangordner nach der Regel (`assets`, oder `{seite}.assets` mit beliebigem Seitenstamm)?"""
    erster = regel.split("/")[0] or ANHANG_ORDNER
    if "{seite}" not in erster:
        return name.lower() == erster.lower()
    vorn, hinten = erster.split("{seite}", 1)
    return len(name) > len(vorn) + len(hinten) and name.lower().startswith(vorn.lower()) and name.lower().endswith(hinten.lower())


def anhangpfad(pfad: str, regel: str) -> str:
    """Der Pfad eines Anhangs, wenn er erlaubt ist; sonst `ungueltiger_name` oder `keine_berechtigung`."""
    pruefe_pfad(pfad)
    if ist_verborgen(pfad):
        raise MarkdownCraftFehler(
            "keine_berechtigung", f"'{pfad}' liegt in einem Punktordner wie .klartext. Es hat sich nichts geändert.", pfad
        )
    if anhang_art(datei_name(pfad)) is None:
        endungen = ", ".join(sorted({e for e in ANHANG_ARTEN}))
        raise MarkdownCraftFehler(
            "ungueltiger_name", f"'{pfad}' ist kein Anhang. Erlaubt sind {endungen}. Es hat sich nichts geändert.", pfad
        )
    ordner = pfad.split("/")[:-1]
    if not any(_ordner_passt(teil, regel) for teil in ordner):
        beispiel = (regel.split("/")[0] or ANHANG_ORDNER).replace("{seite}", "Seite")
        raise MarkdownCraftFehler(
            "ungueltiger_name",
            f"'{pfad}' liegt in keinem Anhangordner. Leg Anhänge in einen Ordner {beispiel} neben die Seite. "
            "Es hat sich nichts geändert.",
            pfad,
        )
    return pfad
