"""Begleitdateien (Kommentare) ziehen beim Dienst im selben Zug mit ihrer Seite um, für beide Speicher gleich.

Ein Gerät ohne Netz merkt den Umzug nur vor; geht er später hinaus, nimmt der Dienst den Spiegel unter
`.klartext/kommentare/` mit. Eine neue Seite und das Ziel einer Kopie beginnen ohne Kommentare, der Papierkorb lässt
sie liegen, und wer spät auf den alten Ort schreibt, landet am neuen.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest
from conftest import Umgebung

from markdowncraft_sync.begleitdateien import spaeter_ort, spiegel_umzuege, spiegel_von
from markdowncraft_sync.ereignisse import Ereignis

K = ".klartext/kommentare"


def kommentare(*texte: str) -> str:
    zeilen = "".join(f",{json.dumps(f'k-{i}')}: {json.dumps({'autor': 'Gerät', 'text': t}, ensure_ascii=False)}\n" for i, t in enumerate(texte))
    return '{"fassung": 1\n' + zeilen + "}\n"


async def anlegen(u: Umgebung, pfad: str, text: str) -> None:
    await u.bereich.schreibe_text(pfad, text, None, None, "Mac")


async def lesen(u: Umgebung, pfad: str) -> str | None:
    daten = await u.fremd_lesen(pfad)
    return None if daten is None else daten.decode("utf-8")


def ereignisse(u: Umgebung, seit: int) -> list[tuple[str, str, str | None]]:
    return [(e.art, e.pfad, e.nach) for e in u.ereignisse(seit)]


# ---- Regeln ----


def test_spiegel_einer_seite_und_eines_ordners() -> None:
    assert spiegel_umzuege("A.md", "B.md") == [(f"{K}/A.md.json", f"{K}/B.md.json"), (f"{K}/A.md", f"{K}/B.md")]
    assert spiegel_umzuege("Ordner", "Neu") == [(f"{K}/Ordner.json", f"{K}/Neu.json"), (f"{K}/Ordner", f"{K}/Neu")]
    assert spiegel_umzuege("Ordner", "Neu", seite_ohne_text=True)[-1] == (f"{K}/Ordner.md.json", f"{K}/Neu.md.json")
    assert spiegel_umzuege(".klartext/begriffe.md", "x.md") == []
    assert spiegel_von("A.md", mit_ordner=False) == [f"{K}/A.md.json"]
    assert spiegel_von("Kopie", mit_ordner=True) == [f"{K}/Kopie.json", f"{K}/Kopie"]


def test_spaeter_ort_folgt_umzuegen_nicht_dem_papierkorb() -> None:
    def e(fassung: int, art: str, pfad: str, nach: str | None = None) -> Ereignis:
        return Ereignis(fassung=fassung, art=art, pfad=pfad, nach=nach, geraet="Mac", von_aussen=False, zeit=0)  # type: ignore[arg-type]

    alt = f"{K}/A.md.json"
    assert spaeter_ort([e(1, "verschoben", alt, f"{K}/B.md.json")], alt) == f"{K}/B.md.json"
    assert spaeter_ort([e(1, "verschoben", f"{K}/Ordner", f"{K}/Neu")], f"{K}/Ordner/A.md.json") == f"{K}/Neu/A.md.json"
    # Seitdem neu entstanden: kein Umzug mehr.
    assert spaeter_ort([e(1, "verschoben", alt, f"{K}/B.md.json"), e(2, "neu", alt)], alt) is None
    # Danach beiseitegelegt: nicht in den Papierkorb schreiben.
    beiseite = [e(1, "verschoben", alt, f"{K}/B.md.json"), e(2, "verschoben", f"{K}/B.md.json", ".klartext/papierkorb/x/.klartext/kommentare/B.md.json")]
    assert spaeter_ort(beiseite, alt) is None
    assert spaeter_ort([], alt) is None


# ---- Umbenennen und Verschieben ----


async def test_umbenennen_nimmt_die_kommentare_mit(umgebung: Umgebung) -> None:
    u = umgebung
    await anlegen(u, "A.md", "# A\n")
    await anlegen(u, f"{K}/A.md.json", kommentare("eins"))
    seit = u.bereich.fassung
    await u.bereich.verschieben("A.md", "B.md", "Mac")
    assert await lesen(u, f"{K}/B.md.json") == kommentare("eins")
    assert await lesen(u, f"{K}/A.md.json") is None
    assert ereignisse(u, seit) == [("verschoben", "A.md", "B.md"), ("verschoben", f"{K}/A.md.json", f"{K}/B.md.json")]


async def test_ordner_umbenennen_nimmt_alle_kommentare_darunter_mit(umgebung: Umgebung) -> None:
    """Auch Seiten ohne lesbaren Text (Fall 5) und Seiten im Papierkorb (Fall 7): Ihr Spiegel liegt im Ordner."""
    u = umgebung
    await anlegen(u, "Projekte/Plan.md", "# Plan\n")
    await anlegen(u, "Projekte/Liste.txt", "eins\n")
    await anlegen(u, "Projekte/Alt.md", "# Alt\n")
    for seite in ("Plan.md", "Liste.txt", "Alt.md"):
        await anlegen(u, f"{K}/Projekte/{seite}.json", kommentare(seite))
    await u.bereich.in_papierkorb("Projekte/Alt.md", "Mac")
    await u.bereich.verschieben("Projekte", "Archiv", "Mac")
    for seite in ("Plan.md", "Liste.txt", "Alt.md"):
        assert await lesen(u, f"{K}/Archiv/{seite}.json") == kommentare(seite)
        assert await lesen(u, f"{K}/Projekte/{seite}.json") is None


async def test_ziel_mit_kommentaren_einer_frueheren_seite_kommt_beiseite(umgebung: Umgebung) -> None:
    u = umgebung
    await anlegen(u, "A.md", "# A\n")
    await anlegen(u, f"{K}/A.md.json", kommentare("neu"))
    await anlegen(u, f"{K}/B.md.json", kommentare("von früher"))
    seit = u.bereich.fassung
    await u.bereich.verschieben("A.md", "B.md", "Mac")
    assert await lesen(u, f"{K}/B.md.json") == kommentare("neu")
    beiseite = [e for e in u.ereignisse(seit) if e.pfad == f"{K}/B.md.json"]
    assert len(beiseite) == 1 and beiseite[0].nach is not None
    assert beiseite[0].nach.startswith(".klartext/papierkorb/") and beiseite[0].nach.endswith(f"/{K}/B.md.json")
    assert await lesen(u, beiseite[0].nach) == kommentare("von früher")


async def test_nur_gross_und_klein_zieht_mit_und_legt_nichts_beiseite(umgebung: Umgebung) -> None:
    """Fall 6: Vorher blieb die alte Begleitdatei stehen."""
    u = umgebung
    await anlegen(u, "notiz.md", "# Notiz\n")
    await anlegen(u, f"{K}/notiz.md.json", kommentare("eins"))
    seit = u.bereich.fassung
    await u.bereich.verschieben("notiz.md", "Notiz.md", "Mac")
    assert await lesen(u, f"{K}/Notiz.md.json") == kommentare("eins")
    assert await _namen(u, K) == ["Notiz.md.json"]
    assert not any(e.nach and e.nach.startswith(".klartext/papierkorb/") for e in u.ereignisse(seit))


async def _namen(u: Umgebung, ordner: str) -> list[str]:
    """Namen im Ordner, wie sie im Speicher stehen (Lesen über den Pfad sähe Groß und Klein auf dem Mac gleich)."""
    if u.art == "nas":
        return sorted(p.name for p in (u.speicher._wurzel / u.bereich.name / ordner).iterdir())  # type: ignore[attr-defined]  # noqa: SLF001
    kw = u.speicher._kw  # type: ignore[attr-defined]  # noqa: SLF001
    k = await kw.finden(f"Apps/MarkdownCraft/{u.bereich.name}/{ordner}")
    return sorted(c.name for c in await kw.kinder(k.id))


async def test_ohne_eigene_kommentare_beginnt_die_seite_am_ziel_ohne(umgebung: Umgebung) -> None:
    """Am Ziel lagen noch Kommentare einer früheren Seite (im Papierkorb): Sie gehören nicht zur umgezogenen."""
    u = umgebung
    await anlegen(u, "A.md", "# A\n")
    await anlegen(u, f"{K}/B.md.json", kommentare("von früher"))
    await u.bereich.verschieben("A.md", "B.md", "Mac")
    assert await lesen(u, f"{K}/B.md.json") is None
    assert kommentare("von früher").encode() in [await u.fremd_lesen(p) for p in await _beiseite(u)]


async def test_seite_ohne_text_nimmt_ihre_kommentare_mit_dem_ordner_mit(umgebung: Umgebung) -> None:
    """`Ordner.md` gibt es noch nicht als Datei; die Seite zieht mit dem Ordner um, ihre Kommentare auch."""
    u = umgebung
    await anlegen(u, "Ordner/Kind.md", "# Kind\n")
    await anlegen(u, f"{K}/Ordner.md.json", kommentare("an der Ordnerseite"))
    await u.bereich.verschieben("Ordner", "Neu", "Mac")
    assert await lesen(u, f"{K}/Neu.md.json") == kommentare("an der Ordnerseite")
    assert await lesen(u, f"{K}/Ordner.md.json") is None


async def test_seite_mit_text_zieht_selbst_ihr_ordner_nimmt_nichts_mit(umgebung: Umgebung) -> None:
    """MarkdownCraft verschiebt Seite und Unterseiten-Ordner einzeln, in beliebiger Reihenfolge: Jeder nimmt nur seins mit."""
    u = umgebung
    await anlegen(u, "Seite.md", "# Seite\n")
    await anlegen(u, "Seite/Kind.md", "# Kind\n")
    await anlegen(u, f"{K}/Seite.md.json", kommentare("an der Seite"))
    await anlegen(u, f"{K}/Seite/Kind.md.json", kommentare("am Kind"))
    await u.bereich.verschieben("Seite", "Neu", "Mac")
    assert await lesen(u, f"{K}/Seite.md.json") == kommentare("an der Seite")
    await u.bereich.verschieben("Seite.md", "Neu.md", "Mac")
    assert await lesen(u, f"{K}/Neu.md.json") == kommentare("an der Seite")
    assert await lesen(u, f"{K}/Neu/Kind.md.json") == kommentare("am Kind")
    assert await _beiseite(u) == []


async def test_erst_die_seite_dann_der_ordner_legt_nichts_beiseite(umgebung: Umgebung) -> None:
    u = umgebung
    await anlegen(u, "Seite.md", "# Seite\n")
    await anlegen(u, "Seite/Kind.md", "# Kind\n")
    await anlegen(u, f"{K}/Seite.md.json", kommentare("an der Seite"))
    await u.bereich.verschieben("Seite.md", "Neu.md", "Mac")
    await u.bereich.verschieben("Seite", "Neu", "Mac")
    assert await lesen(u, f"{K}/Neu.md.json") == kommentare("an der Seite")
    assert await _beiseite(u) == []


# ---- Neue Seite, Kopie, Papierkorb ----


async def test_neue_seite_beginnt_ohne_alte_kommentare(umgebung: Umgebung) -> None:
    """Fall 3: Auch eine ohne Netz angelegte Seite (geht mit `nur_anlegen` hinaus) erbt nichts."""
    u = umgebung
    await anlegen(u, f"{K}/Neu.md.json", kommentare("von früher"))
    await u.bereich.schreibe_text("Neu.md", "# Neu\n", None, None, "iPad", nur_anlegen=True)
    assert await lesen(u, f"{K}/Neu.md.json") is None
    assert kommentare("von früher").encode() in [await u.fremd_lesen(p) for p in await _beiseite(u)]


async def test_programm_legt_seite_an_ohne_alte_kommentare(umgebung: Umgebung) -> None:
    u = umgebung
    await anlegen(u, f"{K}/Bericht.md.json", kommentare("von früher"))
    await u.bereich.schreibe_text_bedingt("Bericht.md", "# Bericht\n", None, "Programm")
    assert await lesen(u, f"{K}/Bericht.md.json") is None


async def test_erstes_speichern_einer_seite_ohne_text_behaelt_ihre_kommentare(umgebung: Umgebung) -> None:
    """Die Seite ohne Text eines Ordners hat schon Kommentare, bevor `Ordner.md` entsteht."""
    u = umgebung
    await anlegen(u, "Ordner/Kind.md", "# Kind\n")
    await anlegen(u, f"{K}/Ordner.md.json", kommentare("an der Ordnerseite"))
    await u.bereich.schreibe_text("Ordner.md", "Text\n", None, None, "Mac")
    assert await lesen(u, f"{K}/Ordner.md.json") == kommentare("an der Ordnerseite")


async def test_kopie_beginnt_ohne_kommentare_das_original_behaelt_seine(umgebung: Umgebung) -> None:
    u = umgebung
    await anlegen(u, "A.md", "# A\n")
    await anlegen(u, f"{K}/A.md.json", kommentare("am Original"))
    await anlegen(u, f"{K}/Kopie.md.json", kommentare("von früher"))
    await anlegen(u, f"{K}/Kopie/Kind.md.json", kommentare("Unterseite von früher"))
    await u.bereich.kopieren("A.md", "Kopie.md", "Mac")
    await u.bereich.kopieren("A.md", "Kopie", "Mac")
    assert await lesen(u, f"{K}/A.md.json") == kommentare("am Original")
    assert await lesen(u, f"{K}/Kopie.md.json") is None
    assert await lesen(u, f"{K}/Kopie/Kind.md.json") is None


async def test_papierkorb_laesst_die_kommentare_liegen(umgebung: Umgebung) -> None:
    u = umgebung
    await anlegen(u, "A.md", "# A\n")
    await anlegen(u, f"{K}/A.md.json", kommentare("bleibt"))
    await u.bereich.in_papierkorb("A.md", "Mac")
    assert await lesen(u, f"{K}/A.md.json") == kommentare("bleibt")


async def _beiseite(u: Umgebung) -> list[str]:
    return [e.nach for e in u.ereignisse(0) if e.nach and e.nach.startswith(".klartext/papierkorb/")]


# ---- Spätes Schreiben ----


async def test_spaetes_schreiben_auf_den_alten_ort_landet_am_neuen(umgebung: Umgebung) -> None:
    """Fall 2: Ein Gerät schreibt einen Kommentar, während ein anderes die Seite umbenennt; es kannte nur den alten Ort."""
    u = umgebung
    basis = kommentare("eins")
    await anlegen(u, "A.md", "# A\n")
    alt = await u.bereich.schreibe_text(f"{K}/A.md.json", basis, None, None, "Mac")
    await u.bereich.verschieben("A.md", "B.md", "Mac")
    spaet = kommentare("eins", "vom iPad")
    r = await u.bereich.schreibe_text(f"{K}/A.md.json", spaet, alt.fassung, basis, "iPad", umzug_folgen=True)
    assert r.pfad == f"{K}/B.md.json"
    assert await lesen(u, f"{K}/B.md.json") == spaet
    assert await lesen(u, f"{K}/A.md.json") is None


async def test_neue_seite_am_alten_namen_behaelt_ihren_ersten_kommentar(umgebung: Umgebung) -> None:
    """Nach dem Umbenennen entsteht am alten Namen eine neue Seite (etwa wieder "Unbenannt"). Ihr erster Kommentar
    gehört ihr, nicht der umbenannten Seite, obwohl das Protokoll den Umzug des alten Spiegels kennt."""
    u = umgebung
    await anlegen(u, "Unbenannt.md", "# Plan\n")
    await anlegen(u, f"{K}/Unbenannt.md.json", kommentare("am Plan"))
    await u.bereich.verschieben("Unbenannt.md", "Plan.md", "Mac")
    await u.bereich.schreibe_text("Unbenannt.md", "# Neu\n", None, None, "Mac", nur_anlegen=True)
    r = await u.bereich.schreibe_text(f"{K}/Unbenannt.md.json", kommentare("an der neuen"), None, None, "Mac", umzug_folgen=True)
    assert r.pfad is None
    assert await lesen(u, f"{K}/Unbenannt.md.json") == kommentare("an der neuen")
    assert await lesen(u, f"{K}/Plan.md.json") == kommentare("am Plan")


async def test_neue_seite_ohne_text_am_alten_ordnernamen_behaelt_ihren_kommentar(umgebung: Umgebung) -> None:
    """Ebenso für die Seite ohne Text eines Ordners, der nach dem Umbenennen unter altem Namen neu entsteht."""
    u = umgebung
    await anlegen(u, "Ordner/Kind.md", "# Kind\n")
    await anlegen(u, f"{K}/Ordner.md.json", kommentare("an der Ordnerseite"))
    await u.bereich.verschieben("Ordner", "Archiv", "Mac")
    await u.bereich.schreibe_text("Ordner/Neu.md", "# Neu\n", None, None, "Mac", nur_anlegen=True)
    r = await u.bereich.schreibe_text(f"{K}/Ordner.md.json", kommentare("am neuen Ordner"), None, None, "Mac", umzug_folgen=True)
    assert r.pfad is None
    assert await lesen(u, f"{K}/Ordner.md.json") == kommentare("am neuen Ordner")
    assert await lesen(u, f"{K}/Archiv.md.json") == kommentare("an der Ordnerseite")


async def test_ohne_umzug_entsteht_die_datei_am_gesendeten_ort(umgebung: Umgebung) -> None:
    u = umgebung
    r = await u.bereich.schreibe_text(f"{K}/C.md.json", kommentare("eins"), None, None, "Mac", umzug_folgen=True)
    assert r.pfad is None
    assert await lesen(u, f"{K}/C.md.json") == kommentare("eins")


async def test_altes_geraet_leert_den_alten_ort_ohne_die_umgezogenen_kommentare_zu_treffen(umgebung: Umgebung) -> None:
    """Geräte bis 0.7.3 ziehen Kommentare nach dem Umbenennen noch selbst um: Sie schreiben sie an den neuen Ort und
    leeren dann den alten, auf der Fassung von dort. Hat der Dienst die Datei schon mitgenommen, darf dieses Leeren
    nicht dem Umzug folgen, sonst löschte es alle Kommentare am neuen Ort. Folgen gibt es nur auf Wunsch
    (`umzug_folgen`), den alte Geräte nicht senden."""
    u = umgebung
    inhalt = kommentare("eins")
    leer = '{"fassung": 1\n}\n'
    await anlegen(u, "A.md", "# A\n")
    alt = await u.bereich.schreibe_text(f"{K}/A.md.json", inhalt, None, None, "Mac")
    await u.bereich.verschieben("A.md", "B.md", "iPad")
    await u.bereich.schreibe_text(f"{K}/B.md.json", inhalt, None, leer, "iPad")
    r = await u.bereich.schreibe_text(f"{K}/A.md.json", leer, alt.fassung, inhalt, "iPad")
    assert r.pfad is None
    assert await lesen(u, f"{K}/B.md.json") == inhalt


# ---- Gemeinsame Probe mit dem Gerät (`gleich_begleitdateien.json`) ----

PROBE: dict[str, Any] = json.loads((Path(__file__).parent / "gleich_begleitdateien.json").read_text("utf-8"))
KORB = ".klartext/papierkorb/"


async def _handeln(u: Umgebung, h: dict[str, str]) -> None:
    b = u.bereich
    if h["art"] == "verschieben":
        await b.verschieben(h["von"], h["nach"], "Mac")
    elif h["art"] == "kopieren":
        await b.kopieren(h["von"], h["nach"], "Mac")
    elif h["art"] == "neue_seite":
        await b.schreibe_text(h["pfad"], h["text"], None, None, "Mac", nur_anlegen=True)
    elif h["art"] == "schreiben":
        await b.schreibe_text(h["pfad"], h["text"], None, None, "Mac")
    elif h["art"] == "papierkorb":
        await b.in_papierkorb(h["pfad"], "Mac")
    elif h["art"] == "ordner_anlegen":
        await b.ordner_anlegen(h["pfad"], "Mac")
    else:
        raise AssertionError(f"Unbekannte Handlung {h['art']}")


async def _alle_dateien(u: Umgebung) -> dict[str, str]:
    """Alle Dateien des Bereichs mit Inhalt, wie sie im Speicher stehen (auch unter `.klartext/`)."""
    if u.art == "nas":
        wurzel = u.speicher._wurzel / u.bereich.name  # type: ignore[attr-defined]  # noqa: SLF001
        return {p.relative_to(wurzel).as_posix(): p.read_text("utf-8") for p in wurzel.rglob("*") if p.is_file()}
    kw = u.speicher._kw  # type: ignore[attr-defined]  # noqa: SLF001
    gefunden: dict[str, str] = {}

    async def sammeln(knoten_id: Any, vor: str) -> None:
        for kind in await kw.kinder(knoten_id):
            pfad = f"{vor}{kind.name}"
            if kind.typ == "ordner":
                await sammeln(kind.id, f"{pfad}/")
            else:
                gefunden[pfad] = (await kw.lesen_ganz(kind.id)).decode("utf-8")

    await sammeln((await kw.finden(f"Apps/MarkdownCraft/{u.bereich.name}")).id, "")
    return gefunden


@pytest.mark.parametrize("fall", PROBE["faelle"], ids=[f["name"] for f in PROBE["faelle"]])
async def test_gleich_wie_im_geraet(umgebung: Umgebung, fall: dict[str, Any]) -> None:
    """Dieselben Fälle prüft `tests/gleich-begleitdateien.test.ts` für Ordner im Browser, die App und ohne Netz."""
    u = umgebung
    for pfad, text in fall["vorher"].items():
        await anlegen(u, pfad, text)
    for h in fall["handlungen"]:
        await _handeln(u, h)
    alle = await _alle_dateien(u)
    sichtbar = {p: t for p, t in alle.items() if not p.startswith(".klartext/") or p.startswith(f"{K}/")}
    assert sichtbar == fall["nachher"]
    beiseite = {}
    for p, t in alle.items():
        rest = p.removeprefix(KORB).split("/", 1)[-1] if p.startswith(KORB) else None
        if rest is not None and rest.startswith(f"{K}/"):
            beiseite[rest] = t
    assert beiseite == fall["beiseite"]
