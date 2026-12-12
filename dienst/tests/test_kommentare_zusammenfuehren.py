"""Kommentare einer Seite (FORMAT.md): Die Begleitdatei steht in Zeilenform, ein Kommentar je Zeile. Der
Sync-Dienst führt sie über die Kennungen zusammen, mit denselben Regeln wie das Gerät (`src/kern/kommentare/aenderungen.ts`):
Neue Kommentare beider Geräte bleiben, eine Bearbeitung schlägt ein gleichzeitiges Löschen, Änderungen verschiedener
Angaben desselben Kommentars bleiben beide."""

from __future__ import annotations

import json

from conftest import Umgebung

from markdowncraft_sync.kommentare import ist_kommentardatei, kommentare_drei_wege

LEER = '{"fassung": 1\n}\n'
PFAD = ".klartext/kommentare/Notizen.md.json"


def zeile(kennung: str, text: str, zu: str | None = None, **weiter: object) -> str:
    """Zeile eines Kommentars mit den Angaben in der Reihenfolge, in der MarkdownCraft sie schreibt."""
    werte: dict[str, object] = {"zu": zu, "anker": weiter.pop("anker", None), "autor": "Gerät", "erstellt": "2026-12-04T10:00:00.000Z"}
    werte |= {**weiter, "text": text}
    werte = {k: v for k, v in werte.items() if v is not None}
    return f",{json.dumps(kennung)}: {json.dumps(werte, ensure_ascii=False)}\n"


def datei(*zeilen: str, kopf: str = '{"fassung": 1') -> str:
    return kopf + "\n" + "".join(zeilen) + "}\n"


def kennungen(text: str) -> list[str]:
    return [k for k in json.loads(text) if k != "fassung"]


def zusammen(basis: str, aktuell: str, neu: str) -> tuple[str, int]:
    ergebnis = kommentare_drei_wege(basis, aktuell, neu)
    assert ergebnis is not None
    json.loads(ergebnis.text)
    return ergebnis.text, ergebnis.ueberlappungen


STELLE = {"zitat": "Hund", "vorher": "Der ", "nachher": " bellt", "stelle": 4}
NEUE_STELLE = {"zitat": "Hund", "vorher": "Oben.\nDer ", "nachher": " bellt", "stelle": 10}
A = zeile("k-a", "eins")
B = zeile("k-b", "zwei")
C = zeile("k-c", "drei", anker=STELLE)


def test_nur_begleitdateien_der_kommentare() -> None:
    assert ist_kommentardatei(PFAD)
    assert ist_kommentardatei(".klartext/kommentare/Ordner/Seite.md.json")
    assert not ist_kommentardatei("Notizen.md")
    assert not ist_kommentardatei(".klartext/papierkorb/2026/.klartext/kommentare/Notizen.md.json")


def test_zwei_geraete_legen_gleichzeitig_die_ersten_kommentare_an() -> None:
    text, ueberlappungen = zusammen(LEER, datei(zeile("k-a", "vom iPad")), datei(zeile("k-b", "vom Mac")))
    assert ueberlappungen == 0
    assert kennungen(text) == ["k-a", "k-b"]


def test_antwort_und_neuer_kommentar_kommen_zusammen() -> None:
    basis = datei(A, B)
    text, ueberlappungen = zusammen(basis, datei(A, B, zeile("k-c", "Antwort", zu="k-a")), datei(A, B, zeile("k-d", "Neu")))
    assert ueberlappungen == 0
    assert kennungen(text) == ["k-a", "k-b", "k-c", "k-d"]


def test_bearbeiten_und_loeschen_verschiedener_kommentare() -> None:
    text, ueberlappungen = zusammen(datei(A, B, C), datei(A, zeile("k-b", "ZWEI"), C), datei(A, B))
    assert ueberlappungen == 0
    assert kennungen(text) == ["k-a", "k-b"]
    assert json.loads(text)["k-b"]["text"] == "ZWEI"


def test_derselbe_kommentar_auf_zwei_geraeten_bearbeitet() -> None:
    text, ueberlappungen = zusammen(datei(A), datei(zeile("k-a", "vom iPad")), datei(zeile("k-a", "vom Mac")))
    assert ueberlappungen == 1
    assert json.loads(text)["k-a"]["text"] == "vom Mac"


def test_neuer_kommentar_bleibt_wenn_daneben_geloescht_und_bearbeitet_wird() -> None:
    """Zeile für Zeile sähe "letzten löschen, neuen anlegen" wie eine ersetzte Zeile aus, und der neue verschwände."""
    basis = datei(A, B, C)
    geloescht_und_neu = datei(A, B, zeile("k-d", "neu vom Mac"))
    bearbeitet = datei(A, B, zeile("k-c", "DREI", anker=STELLE, geaendert="t"))
    for aktuell, neu in ((geloescht_und_neu, bearbeitet), (bearbeitet, geloescht_und_neu)):
        text, ueberlappungen = zusammen(basis, aktuell, neu)
        werte = json.loads(text)
        assert sorted(kennungen(text)) == ["k-a", "k-b", "k-c", "k-d"]
        assert werte["k-c"]["text"] == "DREI" and werte["k-d"]["text"] == "neu vom Mac"
        assert ueberlappungen == 0


def test_bearbeiten_schlaegt_loeschen_in_beiden_reihenfolgen() -> None:
    basis = datei(A, C, B)
    bearbeitet = datei(A, zeile("k-c", "DREI", anker=STELLE, geaendert="t"), B)
    erledigt = datei(A, zeile("k-c", "drei", anker=STELLE, erledigt={"von": "iPad", "am": "t"}), B)
    geloescht = datei(A, B)
    for geaendert in (bearbeitet, erledigt):
        for aktuell, neu in ((geaendert, geloescht), (geloescht, geaendert)):
            text, ueberlappungen = zusammen(basis, aktuell, neu)
            assert sorted(kennungen(text)) == ["k-a", "k-b", "k-c"]
            assert json.loads(text)["k-c"] == json.loads(geaendert)["k-c"]
            assert ueberlappungen == 0


def test_neue_stelle_haelt_ein_loeschen_nicht_auf() -> None:
    """Die Stelle schreibt das Gerät nach dem Speichern der Seite von selbst; sie ist keine Änderung am Kommentar."""
    basis = datei(A, C)
    neue_stelle = datei(A, zeile("k-c", "drei", anker=NEUE_STELLE))
    for aktuell, neu in ((neue_stelle, datei(A)), (datei(A), neue_stelle)):
        text, ueberlappungen = zusammen(basis, aktuell, neu)
        assert kennungen(text) == ["k-a"] and ueberlappungen == 0


def test_neue_stelle_und_bearbeiten_desselben_kommentars_bleiben_beide() -> None:
    """Ein Gerät speichert die Seite (neue Stelle), ein anderes bearbeitet oder erledigt den Faden: nichts geht verloren."""
    basis = datei(A, C)
    neue_stelle = datei(A, zeile("k-c", "drei", anker=NEUE_STELLE))
    erledigt = datei(A, zeile("k-c", "DREI", anker=STELLE, geaendert="t", erledigt={"von": "Mac", "am": "t"}))
    for aktuell, neu in ((erledigt, neue_stelle), (neue_stelle, erledigt)):
        text, ueberlappungen = zusammen(basis, aktuell, neu)
        k = json.loads(text)["k-c"]
        assert k["anker"] == NEUE_STELLE and k["text"] == "DREI" and k["erledigt"] == {"von": "Mac", "am": "t"}
        assert list(k) == ["anker", "autor", "erstellt", "geaendert", "erledigt", "text"]
        assert ueberlappungen == 0


def test_verschiedene_neue_stellen_sind_keine_ueberlappung() -> None:
    basis = datei(C)
    andere = {**NEUE_STELLE, "stelle": 11}
    text, ueberlappungen = zusammen(basis, datei(zeile("k-c", "drei", anker=andere)), datei(zeile("k-c", "drei", anker=NEUE_STELLE)))
    assert json.loads(text)["k-c"]["anker"] == NEUE_STELLE and ueberlappungen == 0


def test_unveraenderte_zeilen_und_kopf_bleiben_woertlich() -> None:
    eigen = ',"k-e":{"autor":"Alt","erstellt":"t","text":"von Hand","x":[1, 2]}\n'
    kopf = '{"fassung": 1, "von": "später"'
    basis = datei(eigen, A, kopf=kopf)
    text, _ = zusammen(basis, datei(eigen, A, B, kopf=kopf), datei(eigen, A, zeile("k-d", "neu"), kopf=kopf))
    assert text == datei(eigen, A, B, zeile("k-d", "neu"), kopf=kopf)


def test_andere_form_fuehrt_zeilenweise_zusammen() -> None:
    eingerueckt = '{\n  "fassung": 1\n}\n'
    assert kommentare_drei_wege(eingerueckt, datei(A), datei(B)) is None
    assert kommentare_drei_wege(LEER, "kein json", datei(B)) is None


async def test_der_dienst_fuehrt_kommentare_ueber_die_kennungen_zusammen(umgebung: Umgebung) -> None:
    b = umgebung.bereich
    basis = datei(A, B, C)
    start = await b.schreibe_text(PFAD, basis, None, None, "Mac")
    await b.schreibe_text(PFAD, datei(A, B, zeile("k-d", "neu vom Mac")), start.fassung, basis, "Mac")
    antwort = await b.schreibe_text(PFAD, datei(A, B, zeile("k-c", "DREI", anker=STELLE, geaendert="t")), start.fassung, basis, "iPad")
    assert antwort.zusammengefuehrt and antwort.ueberlappungen == 0 and antwort.verdraengt is None
    assert sorted(kennungen(antwort.text)) == ["k-a", "k-b", "k-c", "k-d"]
    assert umgebung.papierkorb_inhalt() == []


async def test_seiten_fuehrt_der_dienst_weiter_zeilenweise_zusammen(umgebung: Umgebung) -> None:
    b = umgebung.bereich
    basis = datei(A, B, C)
    start = await b.schreibe_text("Kommentare.json", basis, None, None, "Mac")
    await b.schreibe_text("Kommentare.json", datei(A, B, zeile("k-d", "neu")), start.fassung, basis, "Mac")
    antwort = await b.schreibe_text("Kommentare.json", datei(A, B, zeile("k-c", "DREI")), start.fassung, basis, "iPad")
    assert antwort.ueberlappungen == 1
