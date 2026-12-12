"""Grenzfälle beim Löschen ganzer Bereiche (Gegenprüfung): beide Speicher gleich."""

from __future__ import annotations

import pytest
from conftest import Umgebung

from markdowncraft_sync.fehler import MarkdownCraftFehler

BASIS = "# Titel\n\neins\n"


async def test_schreiben_nach_loeschen_von_aussen_ist_bereich_weg(umgebung: Umgebung) -> None:
    """Am Dienst vorbei gelöscht, bevor das Folgen es merkt: Die Änderung darf nicht als `nicht_gefunden` verworfen
    werden, sondern muss `bereich_weg` sein (bleibt im Gerät)."""
    b = umgebung.bereich
    erst = await b.schreibe_text("Seite.md", BASIS, None, None, "Mac")
    await b.anhalten()  # das Folgen merkt das Löschen noch nicht
    await umgebung.fremd_bereich_loeschen()
    with pytest.raises(MarkdownCraftFehler) as fehler:
        await b.schreibe_text("Seite.md", BASIS + "zwei\n", erst.fassung, BASIS, "Mac")
    assert fehler.value.art == "bereich_weg"
    with pytest.raises(MarkdownCraftFehler) as fehler:
        await umgebung.verwaltung.hole(b.id)  # vergessen, die Geräte bekommen `bereich_entfernt`
    assert fehler.value.art == "bereich_weg"
    assert b.protokoll._abschluss is not None and b.protokoll._abschluss.von_aussen


async def test_wiederherstellen_unbekannt_aendert_nichts(umgebung: Umgebung) -> None:
    v, b = umgebung.verwaltung, umgebung.bereich
    with pytest.raises(MarkdownCraftFehler) as fehler:
        await v.wiederherstellen(b.id)  # liegt nicht im Papierkorb
    assert fehler.value.art in ("nicht_gefunden", "existiert_schon")
    assert await v.hole(b.id) is b


async def test_zweimal_loeschen_ist_bereich_weg(umgebung: Umgebung) -> None:
    v, b = umgebung.verwaltung, umgebung.bereich
    fassung = (await v.folgen(b.id)).fassung
    await v.in_papierkorb(b.id, fassung, None)
    with pytest.raises(MarkdownCraftFehler) as fehler:
        await v.in_papierkorb(b.id, fassung, None)
    assert fehler.value.art == "bereich_weg"
    assert len(await v.im_papierkorb()) == 1


async def test_loeschen_zurueck_loeschen_zurueck(umgebung: Umgebung) -> None:
    v, b = umgebung.verwaltung, umgebung.bereich
    await b.schreibe_text("Seite.md", BASIS, None, None, "Mac")
    for _ in range(2):
        await v.in_papierkorb(b.id, (await v.folgen(b.id)).fassung, None)
        zurueck = await v.wiederherstellen(b.id)
        assert zurueck.id == b.id and zurueck.name == "Notizen"
        assert (await zurueck.lesen("Seite.md")).daten.decode() == BASIS
    assert await v.im_papierkorb() == []
    assert [x.name for x in await v.alle()] == ["Notizen"]


async def test_rundlauf_byte_genau(umgebung: Umgebung) -> None:
    """Löschen und Wiederherstellen ändert kein Byte (BOM, CRLF, Leerzeichen am Zeilenende, Binärdatei)."""
    v, b = umgebung.verwaltung, umgebung.bereich
    text = b"\xef\xbb\xbf# Titel\r\n\r\n  eins  \r\n\tzwei\n\n\n"
    bild = bytes(range(256))
    await b.schreibe_datei("Roh.md", text, "Mac")
    await b.schreibe_datei("assets/bild.bin", bild, "Mac")
    await v.in_papierkorb(b.id, (await v.folgen(b.id)).fassung, None)
    zurueck = await v.wiederherstellen(b.id)
    assert (await zurueck.lesen("Roh.md")).daten == text
    assert (await zurueck.lesen("assets/bild.bin")).daten == bild
    assert await umgebung.fremd_lesen("Roh.md") == text
