"""Sammlungen von Bildarchiv fürs Malen: auflisten, durchsehen, einsetzen, ablegen. Nur gegen die Attrappe."""

from __future__ import annotations

from pathlib import Path

import pytest
from attrappe_dienste import DiensteAttrappe, bild
from test_dienstkarten import _aufbau

WEG = "/api/v1/anbindungen/bildarchiv"
PNG = {"Content-Type": "image/png"}


@pytest.mark.asyncio
async def test_eigene_sammlung_steht_vorn_und_geschuetzte_fehlen(tmp_path: Path) -> None:
    async with _aufbau(tmp_path) as a:
        liste = (await a.client.get(f"{WEG}/sammlungen")).json()
        assert [(s["name"], s["eigen"]) for s in liste] == [("Malerei", True), ("Garten", False)]
        # Nur Nachsehen legt nichts an.
        assert [s["name"] for s in a.dienste.sammlungen] == ["Garten", "Geheim"]


@pytest.mark.asyncio
async def test_ablegen_legt_sammlung_einmal_an_und_nimmt_doppelte_nur_einmal(tmp_path: Path) -> None:
    async with _aufbau(tmp_path) as a:
        vorher = len(a.dienste.bilder)
        for _ in range(2):
            r = await a.client.post(f"{WEG}/ablegen", params={"name": "Garten am Abend.png", "eigenes": True}, content=bild("PNG", 40, 30, (1, 2, 3)), headers=PNG)
            assert r.status_code == 200, r.text
            assert (r.json()["titel"], r.json()["breite"], r.json()["frei"]) == ("Garten am Abend", 40, True)
        assert len(a.dienste.bilder) == vorher + 1
        assert [s["name"] for s in a.dienste.sammlungen].count("Malerei") == 1
        drin = (await a.client.get(f"{WEG}/bilder", params={"sammlung": "Malerei"})).json()
        assert drin["gesamt"] == 1 and drin["eintraege"][0]["id"] == r.json()["id"]


@pytest.mark.asyncio
async def test_ohne_einordnung_bleibt_das_bild_ungeklaert(tmp_path: Path) -> None:
    async with _aufbau(tmp_path) as a:
        r = await a.client.post(f"{WEG}/ablegen", params={"name": "x.png"}, content=bild("PNG", 9, 9, (5, 5, 5)), headers=PNG)
        assert r.json()["frei"] is False
        assert a.dienste.bilder[0].stufe == "ungeklaert"


@pytest.mark.asyncio
async def test_gesperrtes_bild_nur_ansehen(tmp_path: Path) -> None:
    dienste = DiensteAttrappe()
    dienste.bilder[0].frei = False
    async with _aufbau(tmp_path, dienste) as a:
        kennung = dienste.bilder[0].id
        nein = await a.client.get(f"{WEG}/original/{kennung}")
        assert nein.status_code == 403 and "Gesperrt" in nein.json()["meldung"] and "nichts eingesetzt" in nein.json()["meldung"]
        ja = await a.client.get(f"{WEG}/original/{kennung}", params={"zweck": "ansehen"})
        assert ja.status_code == 200 and ja.headers["content-type"].startswith("image/") and "sandbox" in ja.headers["content-security-policy"]


@pytest.mark.asyncio
async def test_grenzen_und_falsche_inhalte(tmp_path: Path) -> None:
    async with _aufbau(tmp_path, bildarchiv_original_hoechstens_mb=0.0001) as a:
        zu_gross = await a.client.post(f"{WEG}/ablegen", params={"name": "x.png"}, content=b"x" * 500, headers=PNG)
        assert zu_gross.status_code == 413 and "nichts abgelegt" in zu_gross.json()["meldung"]
        assert (await a.client.get(f"{WEG}/original/{a.dienste.bilder[0].id}")).status_code == 413
        text = await a.client.post(f"{WEG}/ablegen", params={"name": "x.txt"}, content=b"x", headers={"Content-Type": "text/plain"})
        assert text.status_code == 422
        assert (await a.client.get(f"{WEG}/original/..%2Fapp")).status_code in (404, 422)
        assert not any(m == "POST" for _, m, _ in a.dienste.anfragen)


@pytest.mark.asyncio
async def test_gespeicherte_suche_als_ziel_und_stoerung(tmp_path: Path) -> None:
    async with _aufbau(tmp_path) as a:
        a.dienste.sammlungen.append({"name": "malerei", "art": "suche", "schutz": False})
        r = await a.client.post(f"{WEG}/ablegen", params={"name": "x.png"}, content=bild("PNG", 9, 9, (5, 5, 5)), headers=PNG)
        assert r.status_code == 409 and "gespeicherte Suche" in r.json()["meldung"]
        a.dienste.erreichbar["bilder.attrappe"] = False
        weg = await a.client.get(f"{WEG}/bilder")
        assert weg.status_code == 503 and "antwortet nicht" in weg.json()["meldung"]
