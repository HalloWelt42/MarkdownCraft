"""Anbindung Bildnamen gegen eine Attrappe der KiZentrale: Wahl des Modells, Auftrag, Namen und Fehler."""

from __future__ import annotations

import json
from dataclasses import dataclass, field

import httpx
import pytest
from conftest import einstellungen_fuer

from markdowncraft_sync.anbindungen import anbindungen_aus
from markdowncraft_sync.anbindungen.bildnamen import BildnamenAnbindung, namen_lesen
from markdowncraft_sync.fehler import MarkdownCraftFehler

JPEG = b"\xff\xd8\xff\xe0\x00\x10JFIF\x00" + b"\x00" * 40


def brief(kennung: str, gb: float, zone: str = "heim", erlaubt: bool = True) -> dict[str, object]:
    return {"id": kennung, "gb": gb, "aufruf_erlaubt": erlaubt, "steckbrief": {"faehigkeiten": ["text", "bild_beschreiben"], "zone": zone}}


ALLE = [brief("gross/modell", 60), brief("zai-org/glm-4.6v-flash", 11), brief("fremd/extern", 1, "extern"), brief("meta/muse-glimmer-1.5", 16)]


@dataclass
class Attrappe:
    briefe: list[dict[str, object]] = field(default_factory=lambda: ALLE)
    status: int = 200
    code: str = ""
    nachricht: dict[str, str] = field(default_factory=lambda: {"content": '{"namen": ["Segelboot auf dem Meer", "Abendsonne"]}'})
    auftraege: list[dict[str, object]] = field(default_factory=list)

    async def __call__(self, anfrage: httpx.Request) -> httpx.Response:
        assert anfrage.headers["authorization"] == "Bearer schluessel"
        if anfrage.url.path == "/v1/steckbriefe":
            return httpx.Response(200, json={"data": self.briefe})
        if self.status != 200:
            return httpx.Response(self.status, json={"error": {"code": self.code, "message": "geheim /pfad"}})
        self.auftraege.append(json.loads(anfrage.content))
        return httpx.Response(200, json={"model": "meta/muse-glimmer-1.5", "choices": [{"message": self.nachricht}]})


@pytest.fixture
def anbindung(tmp_path):
    def bauen(a: Attrappe) -> BildnamenAnbindung:
        e = einstellungen_fuer(tmp_path, kizentrale_adresse="https://kizentrale.test", kizentrale_schluessel="schluessel")
        return next(x for x in anbindungen_aus(e, transport=httpx.MockTransport(a)) if isinstance(x, BildnamenAnbindung))

    return bauen


async def test_vorschlagen(anbindung):
    a = Attrappe()
    n = await anbindung(a).vorschlagen(JPEG, "en")
    assert n.namen == ["Segelboot auf dem Meer", "Abendsonne"]
    auftrag = a.auftraege[0]
    assert auftrag["model"] == "meta/muse-glimmer-1.5" and auftrag["alternativen"] == ["zai-org/glm-4.6v-flash"]
    assert "Englisch" in auftrag["messages"][0]["content"]
    assert auftrag["messages"][1]["content"][1]["image_url"]["url"].startswith("data:image/jpeg;base64,")


async def test_modelle_nur_eigene_und_erlaubte(anbindung):
    a = Attrappe(briefe=[brief("gross/modell", 60), brief("klein/modell", 5), brief("fremd/extern", 1, "extern"), brief("meta/muse-glimmer-1.5", 16, erlaubt=False)])
    assert await anbindung(a).modelle() == ["klein/modell", "gross/modell"]


async def test_antwort_im_denkfeld(anbindung):
    n = await anbindung(Attrappe(nachricht={"content": "", "reasoning_content": '{"namen": ["Katze"]}'})).vorschlagen(JPEG, "de")
    assert n.namen == ["Katze"]


def test_namen_lesen():
    assert namen_lesen('<think>{"namen": ["x"]}</think>{"namen": ["Haus/Baum", " Haus Baum. ", "HAUS BAUM", "", 3, "' + "a" * 61 + '", "1", "2", "3", "4", "5"]}') == ["Haus Baum", "1", "2", "3", "4"]
    assert namen_lesen("kein JSON") == [] and namen_lesen("[]") == []


@pytest.mark.parametrize(("a", "bild", "status", "satz"), [
    (Attrappe(), b"kein Bild", 422, "kein Bild"),
    (Attrappe(briefe=[]), JPEG, 403, "bild_beschreiben"),
    (Attrappe(status=403, code="faehigkeit_nicht_erlaubt"), JPEG, 403, "bild_beschreiben"),
    (Attrappe(status=503, code="rechner_schlaeft"), JPEG, 503, "schläft"),
    (Attrappe(nachricht={"content": "Ein Boot"}), JPEG, 503, "nichts eingefallen"),
])
async def test_fehler(anbindung, a, bild, status, satz):
    with pytest.raises(MarkdownCraftFehler) as f:
        await anbindung(a).vorschlagen(bild, "de")
    assert f.value.status == status and satz in f.value.meldung and "geheim" not in f.value.meldung
