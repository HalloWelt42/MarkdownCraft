"""Drei-Wege-Zusammenführung: Regeln einzeln und als Eigenschaften über viele Zufallsfälle."""

from __future__ import annotations

import random

import pytest

from markdowncraft_sync.zusammenfuehren import drei_wege, zeilen

BASIS = "eins\nzwei\ndrei\nvier\nfünf\n"


def test_unveraendert_auf_einer_seite() -> None:
    assert drei_wege(BASIS, BASIS, "neu\n").text == "neu\n"
    assert drei_wege(BASIS, "anders\n", BASIS).text == "anders\n"
    assert drei_wege(BASIS, "gleich\n", "gleich\n").text == "gleich\n"


def test_nicht_ueberlappend_beide_bleiben() -> None:
    aktuell = "EINS\nzwei\ndrei\nvier\nfünf\n"
    neu = "eins\nzwei\ndrei\nvier\nFÜNF\n"
    ergebnis = drei_wege(BASIS, aktuell, neu)
    assert ergebnis.text == "EINS\nzwei\ndrei\nvier\nFÜNF\n"
    assert ergebnis.ueberlappungen == 0


def test_benachbarte_zeilen_bleiben_beide() -> None:
    aktuell = "eins\nZWEI\ndrei\nvier\nfünf\n"
    neu = "eins\nzwei\nDREI\nvier\nfünf\n"
    ergebnis = drei_wege(BASIS, aktuell, neu)
    assert ergebnis.text == "eins\nZWEI\nDREI\nvier\nfünf\n"
    assert ergebnis.ueberlappungen == 0


def test_ueberlappend_neuer_text_gewinnt() -> None:
    aktuell = "eins\nzwei (Mac)\ndrei\nvier\nfünf\n"
    neu = "eins\nzwei (iPad)\ndrei\nvier\nfünf\n"
    ergebnis = drei_wege(BASIS, aktuell, neu)
    assert ergebnis.text == neu
    assert ergebnis.ueberlappungen == 1


def test_ueberlappung_nur_an_der_stelle_sonst_beide() -> None:
    aktuell = "EINS\nzwei (Mac)\ndrei\nvier\nfünf\n"
    neu = "eins\nzwei (iPad)\ndrei\nvier\nFÜNF\n"
    ergebnis = drei_wege(BASIS, aktuell, neu)
    assert ergebnis.text == "EINS\nzwei (iPad)\ndrei\nvier\nFÜNF\n"
    assert ergebnis.ueberlappungen == 1


def test_teilweise_ueberlappend_zeile_fuer_zeile() -> None:
    aktuell = "eins\nZWEI\nDREI\nvier\nfünf\n"  # ändert 2 und 3
    neu = "eins\nzwei\n3\n4\nfünf\n"  # ändert 3 und 4
    ergebnis = drei_wege(BASIS, aktuell, neu)
    assert ergebnis.text == "eins\nZWEI\n3\n4\nfünf\n"
    assert ergebnis.ueberlappungen == 1


def test_ungleich_grosse_bloecke_ueberlappend_neuer_gewinnt_die_ganze_stelle() -> None:
    aktuell = "eins\nzwei und drei\nvier\nfünf\n"  # 2 und 3 zu einer Zeile
    neu = "eins\nzwei\nDREI\nvier\nfünf\n"
    ergebnis = drei_wege(BASIS, aktuell, neu)
    assert ergebnis.text == neu
    assert ergebnis.ueberlappungen == 1


def test_beide_haengen_an_beide_bleiben() -> None:
    ergebnis = drei_wege(BASIS, BASIS + "vom Mac\n", BASIS + "vom iPad\n")
    assert ergebnis.text == BASIS + "vom Mac\nvom iPad\n"
    assert ergebnis.ueberlappungen == 0


def test_gleiche_einfuegung_nur_einmal() -> None:
    assert drei_wege(BASIS, BASIS + "x\n", "eins\nY\nzwei\ndrei\nvier\nfünf\nx\n").text == (
        "eins\nY\nzwei\ndrei\nvier\nfünf\nx\n"
    )


def test_loeschen_und_aendern_anderswo() -> None:
    aktuell = "eins\ndrei\nvier\nfünf\n"  # zwei gelöscht
    neu = "eins\nzwei\ndrei\nvier\nFÜNF\n"
    assert drei_wege(BASIS, aktuell, neu).text == "eins\ndrei\nvier\nFÜNF\n"


def test_loeschen_gegen_aendern_derselben_zeile_neuer_gewinnt() -> None:
    aktuell = "eins\ndrei\nvier\nfünf\n"  # zwei gelöscht
    neu = "eins\nZWEI\ndrei\nvier\nfünf\n"
    assert drei_wege(BASIS, aktuell, neu).text == neu
    assert drei_wege(BASIS, neu, aktuell).text == aktuell


def test_letzte_zeile_ohne_umbruch_anfuegen_auf_beiden_seiten() -> None:
    basis = "a\nb"
    ergebnis = drei_wege(basis, "a\nb\nvom Mac", "A\nb")
    assert ergebnis.text == "A\nb\nvom Mac"
    assert ergebnis.ueberlappungen == 0


def test_umbruch_am_ende_nach_drei_wege_regel() -> None:
    assert drei_wege("a\nb\n", "a\nb", "A\nb\n").text == "A\nb"  # nur aktuell nahm den Umbruch weg
    assert drei_wege("a\nb", "A\nb", "a\nb\n").text == "A\nb\n"  # neu fügte ihn hinzu


def test_leere_basis_beide_neu() -> None:
    assert drei_wege("", "vom Mac\n", "vom iPad\n").text == "vom Mac\nvom iPad\n"


def test_windows_zeilenenden_bleiben() -> None:
    basis = "a\r\nb\r\nc\r\n"
    ergebnis = drei_wege(basis, "A\r\nb\r\nc\r\n", "a\r\nb\r\nC\r\n")
    assert ergebnis.text == "A\r\nb\r\nC\r\n"


def test_viele_gleiche_zeilen_ohne_autojunk() -> None:
    basis = "".join("- [ ] Punkt\n" for _ in range(400)) + "Ende\n"
    aktuell = "Anfang\n" + basis
    neu = basis.replace("Ende\n", "Schluss\n")
    assert drei_wege(basis, aktuell, neu).text == "Anfang\n" + neu


def test_zeilen_zerlegen() -> None:
    assert zeilen("") == []
    assert zeilen("a\n\nb\n") == ["a\n", "\n", "b\n"]


def _zufallsaenderung(zufall: random.Random, basis: list[str], bereich: range, marke: str) -> list[str]:
    """Ändert nur Zeilen in `bereich` (ersetzen, löschen, einfügen)."""
    ergebnis = list(basis)
    for i in sorted(zufall.sample(list(bereich), k=min(3, len(bereich))), reverse=True):
        wahl = zufall.random()
        if wahl < 0.4:
            ergebnis[i] = f"{marke}{i}\n"
        elif wahl < 0.7:
            del ergebnis[i]
        else:
            ergebnis.insert(i + 1, f"{marke}+{i}\n")
    return ergebnis


@pytest.mark.parametrize("saat", range(200))
def test_eigenschaft_getrennte_haelften_ergeben_beide_aenderungen(saat: int) -> None:
    """Ändert jede Seite nur ihre Hälfte (mit einer unberührten Zeile dazwischen), bleiben beide Änderungen ganz."""
    zufall = random.Random(saat)
    basis = [f"zeile {i}\n" for i in range(30)]
    aktuell = _zufallsaenderung(zufall, basis, range(0, 13), "M")
    neu = _zufallsaenderung(zufall, basis, range(16, 30), "I")
    erwartet = _kopf(aktuell, basis, 13) + basis[13:16] + neu[_stelle(neu, basis, 16) :]
    ergebnis = drei_wege("".join(basis), "".join(aktuell), "".join(neu))
    assert ergebnis.text == "".join(erwartet)
    assert ergebnis.ueberlappungen == 0


def _kopf(seite: list[str], basis: list[str], grenze: int) -> list[str]:
    """Alles in `seite` vor der unberührten Basiszeile `grenze`."""
    return seite[: seite.index(basis[grenze])]


def _stelle(seite: list[str], basis: list[str], grenze: int) -> int:
    """Index in `seite`, an dem der von der Seite geänderte Teil ab Basiszeile `grenze` beginnt."""
    return seite.index(basis[grenze - 1]) + 1


@pytest.mark.parametrize("saat", range(200))
def test_eigenschaft_neu_ueberall_gegen_aktuell(saat: int) -> None:
    """Grundregeln über Zufallsfälle: eine Seite unverändert ergibt die andere; aktuell == neu ergibt neu."""
    zufall = random.Random(1000 + saat)
    basis = [f"z{i}\n" for i in range(zufall.randint(0, 20))]
    seite = _zufallsaenderung(zufall, basis, range(len(basis)), "X") if basis else ["x\n"]
    b, s = "".join(basis), "".join(seite)
    assert drei_wege(b, b, s).text == s
    assert drei_wege(b, s, b).text == s
    assert drei_wege(b, s, s).text == s
