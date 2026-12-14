"""Schulferien für den Notizkalender gegen eine Attrappe von OpenHolidays über httpx.MockTransport: keine
echten Abrufe. Geprüft wird, dass nur Bundesland und Zeitraum hinausgehen, was zurückkommt (Name, Beginn, Ende) und dass
falsche Angaben abgewiesen werden, ohne dass etwas abgefragt wird."""

from __future__ import annotations

import json
from collections.abc import AsyncIterator
from pathlib import Path

import httpx
import pytest
from conftest import einstellungen_fuer

from markdowncraft_sync.anbindungen import anbindungen_aus
from markdowncraft_sync.anbindungen.schulferien import zeiten_aus
from markdowncraft_sync.api import erzeuge_app
from markdowncraft_sync.ordner_speicher import OrdnerSpeicher

WEG = "/api/v1/anbindungen/schulferien/zeiten"
ANTWORT = [
    {"startDate": "2026-11-02", "endDate": "2026-11-06", "name": [{"language": "EN", "text": "Autumn"}, {"language": "DE", "text": "Herbstferien"}]},
    {"startDate": "2026-08-03", "endDate": "2026-09-14", "name": [{"language": "DE", "text": "Sommerferien"}]},
    {"startDate": "2026-12-30", "endDate": "2026-12-24", "name": [{"language": "DE", "text": "verkehrt"}]},
    {"startDate": "kaputt", "endDate": "2026-12-24", "name": [{"language": "DE", "text": "kaputt"}]},
    "kein Eintrag",
]


class Netz:
    def __init__(self) -> None:
        self.anfragen: list[httpx.Request] = []

    async def __call__(self, anfrage: httpx.Request) -> httpx.Response:
        self.anfragen.append(anfrage)
        return httpx.Response(200, json=ANTWORT)


@pytest.fixture
async def aufbau(tmp_path: Path) -> AsyncIterator[tuple[httpx.AsyncClient, Netz]]:
    netz = Netz()
    wurzel = tmp_path / "nas"
    wurzel.mkdir()
    e = einstellungen_fuer(tmp_path, abruf_kennung="MarkdownCraft-Sync/Test")
    app = erzeuge_app(
        e,
        fabrik=lambda e: [OrdnerSpeicher("nas", "NAS", wurzel, e.nas_abfrage_s, muss_eingehaengt_sein=False)],
        anbindungs_fabrik=lambda e: anbindungen_aus(e, httpx.MockTransport(netz)),
    )
    async with app.router.lifespan_context(app):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app), base_url="http://markdowncraft.test") as client:
            yield client, netz


async def test_holt_die_ferien_eines_landes_sortiert(aufbau: tuple[httpx.AsyncClient, Netz]) -> None:
    client, netz = aufbau
    r = await client.get(WEG, params={"land": "BY", "von": "2026-08-01", "bis": "2027-07-31"}, headers={"X-Klartext-Geraet": "Mac"})
    assert r.status_code == 200, r.text
    assert r.json() == {
        "zeiten": [
            {"name": "Sommerferien", "von": "2026-08-03", "bis": "2026-09-14"},
            {"name": "Herbstferien", "von": "2026-11-02", "bis": "2026-11-06"},
        ]
    }
    assert len(netz.anfragen) == 1
    url = netz.anfragen[0].url
    assert url.host == "openholidaysapi.org" and url.path == "/SchoolHolidays"
    # Hinaus gehen nur Land und Zeitraum.
    assert dict(url.params) == {
        "countryIsoCode": "DE", "subdivisionCode": "DE-BY", "languageIsoCode": "DE", "validFrom": "2026-08-01", "validTo": "2027-07-31",
    }
    assert "cookie" not in netz.anfragen[0].headers


@pytest.mark.parametrize(
    "angaben",
    [
        {"land": "XX", "von": "2026-08-01", "bis": "2027-07-31"},
        {"land": "BY", "von": "2026-8-1", "bis": "2027-07-31"},
        {"land": "BY", "von": "2027-08-01", "bis": "2026-07-31"},
        {"land": "BY", "von": "2020-01-01", "bis": "2027-07-31"},
        {"land": "BY", "von": "2026-02-30", "bis": "2027-07-31"},
    ],
)
async def test_falsche_angaben_fragen_nichts_ab(aufbau: tuple[httpx.AsyncClient, Netz], angaben: dict[str, str]) -> None:
    client, netz = aufbau
    r = await client.get(WEG, params=angaben, headers={"X-Klartext-Geraet": "Mac"})
    assert r.status_code == 422
    assert "nichts geholt" in r.json()["meldung"]
    assert netz.anfragen == []


def test_unlesbare_antwort_meldet_sich() -> None:
    with pytest.raises(Exception, match="keine lesbare Antwort"):
        zeiten_aus(b"<html>")
    assert zeiten_aus(json.dumps([]).encode()) == []
