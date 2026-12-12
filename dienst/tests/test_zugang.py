"""Schlüssel, Ratenbremse und Protokoll für andere Programme, ohne Server."""

from __future__ import annotations

import json
import os
import stat
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path

import pytest

from markdowncraft_sync.fehler import MarkdownCraftFehler
from markdowncraft_sync.zugang.bremse import Fenster
from markdowncraft_sync.zugang.protokoll import Zugriff, Zugriffsprotokoll
from markdowncraft_sync.zugang.schluessel import PRAEFIX, Schluesselbund


class Uhr:
    def __init__(self) -> None:
        self.jetzt = 1000.0

    def __call__(self) -> float:
        return self.jetzt


def test_wert_nur_beim_anlegen_und_nur_als_pruefsumme_gespeichert(tmp_path: Path) -> None:
    datei = tmp_path / "zugang" / "schluessel.json"
    bund = Schluesselbund(datei)
    s, wert = bund.anlegen("  Mein   Skript ", ["schreiben", "lesen", "lesen"], None)
    assert wert.startswith(PRAEFIX) and len(wert) > 40
    assert s.name == "Mein Skript" and s.rechte == ["lesen", "schreiben"] and s.bereiche is None
    assert s.anfang == wert[:8]
    inhalt = datei.read_text()
    assert wert not in inhalt and wert[8:] not in inhalt
    assert stat.S_IMODE(datei.stat().st_mode) == 0o600
    assert "pruefsumme" not in s.model_dump()
    assert bund.finden(wert) == s
    assert bund.finden(wert + "x") is None and bund.finden("kw_app_123") is None
    # Neu geladen gilt er weiter
    assert Schluesselbund(datei).finden(wert) is not None


def test_ungueltige_angaben(tmp_path: Path) -> None:
    bund = Schluesselbund(tmp_path / "s.json")
    with pytest.raises(MarkdownCraftFehler):
        bund.anlegen("   ", ["lesen"], None)
    with pytest.raises(MarkdownCraftFehler):
        bund.anlegen("Skript", [], None)
    with pytest.raises(MarkdownCraftFehler):
        bund.anlegen("Skript", ["lesen"], [])
    assert bund.liste() == []


def test_umbenennen_und_widerrufen_bleibt_in_der_liste(tmp_path: Path) -> None:
    datei = tmp_path / "s.json"
    bund = Schluesselbund(datei)
    alt, wert = bund.anlegen("Alt", ["lesen"], ["nas:a"])
    neu, _ = bund.anlegen("Neu", ["suchen"], None)
    assert bund.umbenennen(alt.id, "Älter").name == "Älter"
    widerrufen = bund.widerrufen(alt.id)
    assert widerrufen.widerrufen is not None
    assert bund.widerrufen(alt.id).widerrufen == widerrufen.widerrufen  # zweimal ändert nichts
    gefunden = bund.finden(wert)
    assert gefunden is not None and gefunden.widerrufen is not None
    assert [s.id for s in Schluesselbund(datei).liste()] == [neu.id, alt.id]  # widerrufene am Ende
    with pytest.raises(MarkdownCraftFehler) as fehler:
        bund.widerrufen("gibt-es-nicht")
    assert fehler.value.art == "nicht_gefunden"


def test_rechte_und_bereiche(tmp_path: Path) -> None:
    s, _ = Schluesselbund(tmp_path / "s.json").anlegen("Skript", ["suchen"], ["nas:b", "nas:a"])
    assert s.darf("suchen") and not s.darf("lesen") and not s.darf("schreiben")
    assert s.bereiche == ["nas:a", "nas:b"]
    assert s.bereich_erlaubt("nas:a") and not s.bereich_erlaubt("cloud:x")


# ---- Unlesbare Datei ----

_GEHEIM = '{"schluessel": [{"id": "a1", "name": "Geheimprojekt Zitronenfalter"}]}'
"""Gültiges JSON, aber unvollständige Schlüssel: Die Prüfmeldung von pydantic zitierte den Inhalt."""


def _fehler(aufruf: Callable[[], object]) -> MarkdownCraftFehler:
    with pytest.raises(MarkdownCraftFehler) as fehler:
        aufruf()
    return fehler.value


@pytest.mark.parametrize("inhalt", ["{kaputt", _GEHEIM], ids=["kein_json", "unvollstaendig"])
def test_unlesbare_datei_sperrt_und_wird_nie_ueberschrieben(tmp_path: Path, inhalt: str) -> None:
    datei = tmp_path / "zugang" / "schluessel.json"
    datei.parent.mkdir()
    datei.write_text(inhalt)
    bund = Schluesselbund(datei, merken_s=0)  # startet trotzdem
    assert bund.gesperrt()
    zustand = bund.zustand()
    assert not zustand.bereit and zustand.meldung
    assert str(datei.absolute()) in zustand.meldung and "beschädigt" in zustand.meldung
    assert "Zitronenfalter" not in zustand.meldung
    for aufruf in (bund.liste, lambda: bund.anlegen("Neu", ["lesen"], None), lambda: bund.widerrufen("a1")):
        fehler = _fehler(aufruf)
        assert fehler.status == 503 and str(datei.absolute()) in fehler.meldung
    assert bund.finden(PRAEFIX + "irgendwas") is None
    bund.benutzt("a1")
    bund.schliessen()
    assert datei.read_text() == inhalt
    assert [p.name for p in datei.parent.iterdir()] == ["schluessel.json"]  # auch keine Zwischendatei


def test_in_ordnung_gebrachte_datei_gilt_ohne_neustart(tmp_path: Path) -> None:
    datei = tmp_path / "s.json"
    gut = Schluesselbund(tmp_path / "gut.json")
    _, wert = gut.anlegen("Skript", ["lesen"], None)
    datei.write_text("{kaputt")
    bund = Schluesselbund(datei)
    assert bund.gesperrt()
    datei.write_bytes((tmp_path / "gut.json").read_bytes())  # aus der Sicherung zurück
    assert not bund.gesperrt() and bund.zustand().bereit
    assert bund.finden(wert) is not None
    # Weggelöscht heißt: keine alten Schlüssel mehr, neue gehen
    datei.write_text("{kaputt")
    assert bund.gesperrt()
    datei.unlink()
    assert bund.liste() == [] and bund.anlegen("Neu", ["lesen"], None)


def test_ohne_leserechte_gesperrt(tmp_path: Path) -> None:
    datei = tmp_path / "s.json"
    Schluesselbund(datei).anlegen("Skript", ["lesen"], None)
    datei.chmod(0)
    try:
        if os.access(datei, os.R_OK):
            pytest.skip("Lesen geht trotz fehlender Rechte (Verwalter)")
        bund = Schluesselbund(datei)
        assert "keine Leserechte" in (bund.zustand().meldung or "")
        assert _fehler(lambda: bund.anlegen("Neu", ["lesen"], None)).status == 503
    finally:
        datei.chmod(0o600)


def test_waehrend_des_betriebs_unlesbar_wird_nicht_ueberschrieben(tmp_path: Path) -> None:
    datei = tmp_path / "s.json"
    bund = Schluesselbund(datei, merken_s=0)
    s, wert = bund.anlegen("Skript", ["lesen"], None)
    datei.write_text(_GEHEIM)
    bund.benutzt(s.id)  # schreibt sonst sofort (merken_s=0)
    bund.schliessen()
    assert datei.read_text() == _GEHEIM
    assert bund.finden(wert) is None and bund.gesperrt()
    assert _fehler(lambda: bund.umbenennen(s.id, "Anders")).status == 503
    assert datei.read_text() == _GEHEIM


def test_aenderung_von_aussen_gilt(tmp_path: Path) -> None:
    datei = tmp_path / "s.json"
    hier, dort = Schluesselbund(datei, merken_s=3600), Schluesselbund(datei)
    s, wert = hier.anlegen("Skript", ["lesen"], None)
    assert dort.finden(wert) is not None  # liest die geänderte Datei neu
    dort.widerrufen(s.id)
    gefunden = hier.finden(wert)
    assert gefunden is not None and gefunden.widerrufen is not None
    # Was hier noch nicht geschrieben war, überschreibt die Änderung von dort nicht
    hier.benutzt(s.id)
    dort.umbenennen(s.id, "Anders")
    hier.schliessen()
    assert Schluesselbund(datei).liste()[0].name == "Anders"


def test_nutzung_wird_gesammelt_gespeichert(tmp_path: Path) -> None:
    uhr = Uhr()
    datei = tmp_path / "s.json"
    bund = Schluesselbund(datei, merken_s=30, uhr=uhr)
    s, _ = bund.anlegen("Skript", ["lesen"], None)
    bund.benutzt(s.id)
    assert json.loads(datei.read_text())["schluessel"][0]["zugriffe"] == 0
    uhr.jetzt += 31
    bund.benutzt(s.id)
    assert json.loads(datei.read_text())["schluessel"][0]["zugriffe"] == 2
    bund.benutzt(s.id)
    bund.schliessen()
    assert json.loads(datei.read_text())["schluessel"][0]["zugriffe"] == 3


def test_fenster_gleitet() -> None:
    uhr = Uhr()
    f = Fenster(2, 60, uhr)
    assert f.nehmen("a") == 0 and f.nehmen("a") == 0
    assert f.nehmen("a") == pytest.approx(60)
    assert f.nehmen("b") == 0  # jeder Schlüssel hat sein eigenes Fenster
    uhr.jetzt += 30
    assert f.nehmen("a") == pytest.approx(30)  # abgewiesene zählen nicht mit
    uhr.jetzt += 30
    assert f.nehmen("a") == 0


def test_protokoll_je_monat_neueste_zuerst(tmp_path: Path) -> None:
    p = Zugriffsprotokoll(tmp_path / "protokoll")
    p.eintragen(Zugriff(zeit=datetime(2026, 11, 30, tzinfo=UTC), schluessel="a", vorgang="seite_lesen", status=200))
    p.eintragen(Zugriff(zeit=datetime(2026, 12, 1, tzinfo=UTC), schluessel="a", vorgang="suchen", status=200))
    p.eintragen(Zugriff(zeit=datetime(2026, 12, 2, tzinfo=UTC), vorgang="abgewiesen", status=401))
    assert sorted(d.name for d in (tmp_path / "protokoll").iterdir()) == ["2026-11.jsonl", "2026-12.jsonl"]
    assert stat.S_IMODE((tmp_path / "protokoll" / "2026-12.jsonl").stat().st_mode) == 0o600
    assert [z.vorgang for z in p.letzte(10)] == ["abgewiesen", "suchen", "seite_lesen"]
    assert [z.vorgang for z in p.letzte(2)] == ["abgewiesen", "suchen"]
    assert Zugriffsprotokoll(tmp_path / "fehlt").letzte(5) == []
