"""Rumpf einer Anfrage mit Größengrenze: gelesen wird nur bis zur Grenze, nie die ganze übergroße Anfrage."""

from __future__ import annotations

from fastapi import Request

from .fehler import ZU_GROSS_MELDUNG, MarkdownCraftFehler, anfrage_zu_gross, zu_gross


async def koerper_lesen(request: Request, grenze: int, meldung: str = ZU_GROSS_MELDUNG, *, nur_anfrage: bool = False) -> bytes:
    """Liest den Rumpf, bricht aber ab, sobald er größer als erlaubt ist (`zu_gross`, 413); `meldung` nennt Grenze
    ({mb}) und Folge. Trägt der Rumpf mehr als eine Datei (Text samt Basistext und JSON-Hülle, `nur_anfrage`), nennt
    die Antwort nur die Grenze der Anfrage (`anfrage_grenze`): Gemessen ist der Rumpf, nicht die Datei darin."""
    laenge = request.headers.get("content-length")
    if laenge is not None and laenge.isdigit() and int(laenge) > grenze:
        raise _zu_gross(grenze, int(laenge), meldung, nur_anfrage)
    teile: list[bytes] = []
    gelesen = 0
    async for teil in request.stream():
        gelesen += len(teil)
        if gelesen > grenze:
            # Weiter liest der Dienst nicht, die ganze Größe kennt er hier also nicht.
            raise _zu_gross(grenze, None, meldung, nur_anfrage)
        teile.append(teil)
    return b"".join(teile)


def _zu_gross(grenze: int, groesse: int | None, meldung: str, nur_anfrage: bool) -> MarkdownCraftFehler:
    if nur_anfrage:
        return anfrage_zu_gross(grenze)
    return zu_gross(grenze, groesse, meldung=meldung)
