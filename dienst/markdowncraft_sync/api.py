"""HTTP-Schnittstelle /api/v1 nach docs/SYNC.md. Fehler kommen immer als JSON {art, meldung, pfad}."""

from __future__ import annotations

import logging
import re
import time
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import APIRouter, Depends, FastAPI, Header, Query, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from appkern.kellerwolke import Kellerwolke as Cloud
from pydantic import BaseModel, Field
from starlette.exceptions import HTTPException as StarletteHTTPException

from . import __version__
from .anbindungen import AnbindungsFabrik, Anbindungen, anbindungen_aus, anbindungs_wege
from .bereiche import (
    AenderungsErgebnis,
    Bereich,
    BereichImPapierkorbAntwort,
    BereichLoeschfolgen,
    Bereichsverwaltung,
    DateiErgebnis,
    TextErgebnis,
    Verbleib,
)
from .buecherfreunde import BuecherFreundeZugang
from .buecherfreunde_speicher import BuecherFreundeSpeicher
from .einstellungen import Einstellungen
from .ereignisse import sse_strom
from .fehler import MarkdownCraftFehler
from .geraet import GeraetDep, geraet_sauber
from .cloud_speicher import CloudSpeicher
from .ordner_speicher import OrdnerSpeicher
from .pfade import ABGESCHOTTET, inhaltstyp, sicher_anzeigbar
from .programme.dienst import Programmzugriff
from .programme.mcp import mcp_wege
from .programme.wege import router as programm_wege
from .rumpf import koerper_lesen
from .speicher import Eintrag, GelesenesStueck, Speicher, SpeicherInfo
from .zugang.pruefung import Torwache, Zugang
from .zugang.verwaltung import router as zugangs_wege

log = logging.getLogger(__name__)


# ---- Modelle ----


class BereichAnlegen(BaseModel):
    speicher: str
    name: str = Field(min_length=1, max_length=200)


class Umbenennen(BaseModel):
    name: str = Field(min_length=1, max_length=200)


class BereichAntwort(BaseModel):
    id: str
    speicher: str
    name: str
    fassung: int


class TextSchreiben(BaseModel):
    text: str
    basis: str | None = None
    """Fassung, auf der der Text beruht; leer bei einer neuen Datei."""
    basis_text: str | None = None
    """Text dieser Fassung, für das Zusammenführen."""
    geraet: str | None = None
    nur_anlegen: bool = False
    """Neu angelegt: Gibt es die Datei schon, nichts schreiben und `existiert_schon` melden."""
    nur_auf_basis: bool = False
    """Das Gerät führt selbst zusammen (Handschrift und heft.json): Steht beim Speicher nicht mehr die Basis,
    nichts schreiben und `konflikt` melden."""
    umzug_folgen: bool = False
    """Liegt die Begleitdatei einer Seite nicht mehr am Pfad, weil die Seite inzwischen umzog, am neuen Ort schreiben
    (`pfad` in der Antwort). Geräte bis 0.7.3 ziehen Kommentare noch selbst um und senden es nicht."""
    sendung: str | None = Field(default=None, min_length=1, max_length=100)
    """Kennung dieses Sendens: Kommt sie noch einmal, schreibt der Dienst nicht ein zweites Mal."""


class VonNach(BaseModel):
    von: str
    nach: str
    seit: int | None = Field(default=None, ge=0)
    """Fassung des Bereichs, die das Gerät kannte; fehlt `von`, nennt der Fehler den `verbleib`."""


class PfadAnfrage(BaseModel):
    pfad: str


class PapierkorbAnfrage(PfadAnfrage):
    seit: int | None = Field(default=None, ge=0)
    """Wie bei VonNach: fehlt `pfad`, nennt der Fehler den `verbleib`."""
    erwartet: dict[str, str] | None = None
    """Fassung je Datei unter `pfad`, wie das Gerät sie kannte (`*` für jede); sonst `konflikt` mit `geaendert`."""


class BereichLoeschen(BaseModel):
    fassung: int = Field(ge=0)
    """Fassung des Bereichs aus der Folgenvorschau; hat er sich seitdem geändert, wird nichts gelöscht."""


class Zustand(BaseModel):
    bereit: bool
    version: str
    speicher: list[SpeicherInfo]


class FehlerAntwort(BaseModel):
    art: str
    meldung: str
    pfad: str | None = None
    verbleib: Verbleib | None = None
    """Wohin die Quelle eines Umbaus inzwischen kam."""
    geaendert: list[str] | None = None
    """Was ein anderes Gerät unter einem Pfad inzwischen geändert hat (Papierkorb mit `erwartet`)."""
    fassung: str | None = None
    """Die Fassung, die jetzt gilt, wenn ein Programm auf eine andere schreiben wollte."""
    grenze: int | None = None
    """Bei `zu_gross`: die Größengrenze in Bytes, über der die Datei oder Anfrage liegt."""
    groesse: int | None = None
    """Bei `zu_gross`: die Größe der Datei oder Anfrage in Bytes, soweit der Dienst sie kennt."""
    anfrage_grenze: int | None = None
    """Bei `zu_gross`: Grenze der ganzen Anfrage in Bytes, wenn der Dienst nur sie gemessen hat (Text samt Basistext);
    über die Datei darin sagt die Antwort dann nichts."""
    speicher: str | None = None
    """Bei `zu_gross`: Name des Speichers, der die Datei ablehnt, wenn es nicht der Dienst selbst ist, etwa
    "Cloud"."""


def bereich_antwort(b: Bereich) -> BereichAntwort:
    return BereichAntwort(id=b.id, speicher=b.speicher.kennung, name=b.name, fassung=b.fassung)


# ---- Abhängigkeiten ----


def verwaltung(request: Request) -> Bereichsverwaltung:
    return request.app.state.verwaltung


def einstellungen(request: Request) -> Einstellungen:
    return request.app.state.einstellungen


VerwaltungDep = Annotated[Bereichsverwaltung, Depends(verwaltung)]
EinstellungenDep = Annotated[Einstellungen, Depends(einstellungen)]


async def bereich(bereich_id: str, v: VerwaltungDep) -> Bereich:
    return await v.hole(bereich_id)


BereichDep = Annotated[Bereich, Depends(bereich)]
PfadQuery = Annotated[str, Query(description="Relativer POSIX-Pfad im Bereich")]


def fassung_aus_kopf(kopf: str | None) -> str | None:
    if kopf is None:
        return None
    return kopf.strip().removeprefix("W/").strip('"') or None


# ---- Wege ----

router = APIRouter(prefix="/api/v1")


async def _zustaende(request: Request, v: Bereichsverwaltung, e: Einstellungen) -> list[SpeicherInfo]:
    gemerkt: tuple[float, list[SpeicherInfo]] | None = request.app.state.zustaende
    if gemerkt is None or time.monotonic() - gemerkt[0] > e.zustand_merken_s:
        gemerkt = (time.monotonic(), await v.zustaende())
        request.app.state.zustaende = gemerkt
    return gemerkt[1]


@router.get("/zustand", response_model=Zustand)
async def zustand(request: Request, v: VerwaltungDep, e: EinstellungenDep) -> Zustand:
    return Zustand(bereit=True, version=__version__, speicher=await _zustaende(request, v, e))


@router.get("/speicher", response_model=list[SpeicherInfo])
async def speicher_auflisten(request: Request, v: VerwaltungDep, e: EinstellungenDep) -> list[SpeicherInfo]:
    return await _zustaende(request, v, e)


@router.get("/bereiche", response_model=list[BereichAntwort])
async def bereiche_auflisten(v: VerwaltungDep) -> list[BereichAntwort]:
    return [bereich_antwort(b) for b in await v.alle()]


@router.post("/bereiche", response_model=BereichAntwort, status_code=201)
async def bereich_anlegen(anfrage: BereichAnlegen, v: VerwaltungDep) -> BereichAntwort:
    return bereich_antwort(await v.anlegen(anfrage.speicher, anfrage.name))


@router.post("/bereiche/{bereich_id}/umbenennen", response_model=BereichAntwort)
async def bereich_umbenennen(bereich_id: str, anfrage: Umbenennen, v: VerwaltungDep) -> BereichAntwort:
    return bereich_antwort(await v.umbenennen(bereich_id, anfrage.name))


@router.get("/bereiche/{bereich_id}/loeschfolgen", response_model=BereichLoeschfolgen)
async def bereich_loeschfolgen(bereich_id: str, v: VerwaltungDep) -> BereichLoeschfolgen:
    return await v.folgen(bereich_id)


@router.post("/bereiche/{bereich_id}/in-papierkorb", response_model=BereichImPapierkorbAntwort)
async def bereich_in_papierkorb(
    bereich_id: str, anfrage: BereichLoeschen, v: VerwaltungDep, g: GeraetDep
) -> BereichImPapierkorbAntwort:
    return await v.in_papierkorb(bereich_id, anfrage.fassung, g)


@router.get("/papierkorb", response_model=list[BereichImPapierkorbAntwort])
async def papierkorb_auflisten(v: VerwaltungDep) -> list[BereichImPapierkorbAntwort]:
    return await v.im_papierkorb()


@router.post("/papierkorb/{bereich_id}/wiederherstellen", response_model=BereichAntwort)
async def bereich_wiederherstellen(bereich_id: str, v: VerwaltungDep) -> BereichAntwort:
    return bereich_antwort(await v.wiederherstellen(bereich_id))


@router.get("/bereiche/{bereich_id}/baum", response_model=list[Eintrag], response_model_exclude_none=True)
async def baum(b: BereichDep) -> list[Eintrag]:
    return await b.baum()


def stueck_aus_kopf(kopf: str | None) -> tuple[int, int] | None:
    """Start und Länge aus `Range: bytes=A-B`; andere Formen liefern die ganze Datei."""
    treffer = re.fullmatch(r"\s*bytes\s*=\s*(\d{1,12})-(\d{1,12})\s*", kopf or "")
    if not treffer:
        return None
    start, ende = int(treffer.group(1)), int(treffer.group(2))
    return (start, ende - start + 1) if ende >= start else None


# Kopfzeile, mit der ein Gerät eine fehlende Datei als leere Antwort (204) statt als 404 erbittet.
FEHLT_KOPF = "X-Klartext-Fehlt"
FEHLT_LEER = "leer"


@router.get("/bereiche/{bereich_id}/datei")
async def datei_lesen(
    b: BereichDep,
    pfad: PfadQuery,
    if_none_match: Annotated[str | None, Header()] = None,
    teil: Annotated[str | None, Header(alias="Range")] = None,
    fehlt: Annotated[str | None, Header(alias=FEHLT_KOPF)] = None,
) -> Response:
    stueck = stueck_aus_kopf(teil)
    try:
        gelesen = await (b.lesen(pfad) if stueck is None else b.lesen_stueck(pfad, stueck[1], stueck[0]))
    except MarkdownCraftFehler as f:
        # Wer fragt, ob es eine Datei gibt (Reihenfolge, Begriffe, Kommentare einer Seite), bekommt "gibt es nicht"
        # als gewöhnliche Antwort statt als Fehler; sonst färbt jede fehlende Datei die Konsole des Browsers rot.
        if fehlt == FEHLT_LEER and f.art == "nicht_gefunden":
            return Response(status_code=204, headers={FEHLT_KOPF: FEHLT_LEER, "Cache-Control": "no-store"})
        raise
    kopf = {"ETag": f'"{gelesen.fassung}"', "X-Klartext-Fassung": gelesen.fassung, "Cache-Control": "no-cache"}
    # Gleicher Ursprung wie die App: Der Browser rät keinen Typ, und HTML oder SVG laufen als Seite nie mit Skript.
    kopf["X-Content-Type-Options"] = "nosniff"
    if not sicher_anzeigbar(pfad):
        kopf["Content-Security-Policy"] = ABGESCHOTTET
    if fassung_aus_kopf(if_none_match) == gelesen.fassung:
        return Response(status_code=304, headers=kopf)
    art = inhaltstyp(pfad) or "application/octet-stream"
    # Eine leere Datei hat keinen Anfang: Sie kommt ganz (leer) zurück, wie es HTTP für Bereiche erlaubt.
    if stueck and isinstance(gelesen, GelesenesStueck) and gelesen.groesse > 0:
        start = stueck[0]
        if start >= gelesen.groesse:
            return Response(status_code=416, headers={**kopf, "Content-Range": f"bytes */{gelesen.groesse}"})
        bereich = f"bytes {start}-{start + len(gelesen.daten) - 1}/{gelesen.groesse}"
        return Response(status_code=206, content=gelesen.daten, media_type=art, headers={**kopf, "Content-Range": bereich})
    return Response(content=gelesen.daten, media_type=art, headers=kopf)


@router.put("/bereiche/{bereich_id}/text", response_model=TextErgebnis)
async def text_schreiben(
    request: Request, b: BereichDep, g: GeraetDep, pfad: PfadQuery, e: EinstellungenDep
) -> TextErgebnis:
    # Text, Basistext und JSON-Hülle: Der Rumpf darf mehr tragen als eine Datei, ob sie zu groß ist, prüft der Bereich
    roh = await koerper_lesen(request, e.hoechste_dateigroesse * 3, nur_anfrage=True)
    anfrage = TextSchreiben.model_validate_json(roh)
    return await b.schreibe_text(
        pfad,
        anfrage.text,
        anfrage.basis or None,
        anfrage.basis_text,
        geraet_sauber(anfrage.geraet) or g,
        nur_anlegen=anfrage.nur_anlegen,
        nur_auf_basis=anfrage.nur_auf_basis,
        umzug_folgen=anfrage.umzug_folgen,
        sendung=anfrage.sendung,
    )


@router.put("/bereiche/{bereich_id}/datei", response_model=DateiErgebnis)
async def datei_schreiben(request: Request, b: BereichDep, g: GeraetDep, pfad: PfadQuery, e: EinstellungenDep) -> DateiErgebnis:
    daten = await koerper_lesen(request, e.hoechste_dateigroesse)
    return await b.schreibe_datei(pfad, daten, g)


@router.post("/bereiche/{bereich_id}/verschieben", response_model=AenderungsErgebnis)
async def verschieben(b: BereichDep, g: GeraetDep, anfrage: VonNach) -> AenderungsErgebnis:
    return await b.verschieben(anfrage.von, anfrage.nach, g, anfrage.seit)


@router.post("/bereiche/{bereich_id}/kopieren", response_model=AenderungsErgebnis)
async def kopieren(b: BereichDep, g: GeraetDep, anfrage: VonNach) -> AenderungsErgebnis:
    return await b.kopieren(anfrage.von, anfrage.nach, g, anfrage.seit)


@router.post("/bereiche/{bereich_id}/ordner", response_model=AenderungsErgebnis)
async def ordner_anlegen(b: BereichDep, g: GeraetDep, anfrage: PfadAnfrage) -> AenderungsErgebnis:
    return await b.ordner_anlegen(anfrage.pfad, g)


@router.post("/bereiche/{bereich_id}/papierkorb", response_model=AenderungsErgebnis)
async def papierkorb(b: BereichDep, g: GeraetDep, anfrage: PapierkorbAnfrage) -> AenderungsErgebnis:
    return await b.in_papierkorb(anfrage.pfad, g, anfrage.seit, anfrage.erwartet)


@router.get("/bereiche/{bereich_id}/ereignisse")
async def ereignisse(
    b: BereichDep,
    e: EinstellungenDep,
    seit: Annotated[int | None, Query(ge=0)] = None,
    last_event_id: Annotated[str | None, Header()] = None,
) -> StreamingResponse:
    if seit is None and last_event_id is not None and last_event_id.strip().isdigit():
        seit = int(last_event_id.strip())
    return StreamingResponse(
        sse_strom(b.protokoll, seit, e.herzschlag_s),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


# ---- Fehler ----


def _fehler_antwort(
    status: int,
    art: str,
    meldung: str,
    pfad: str | None = None,
    angaben: dict[str, object] | None = None,
    koepfe: dict[str, str] | None = None,
) -> JSONResponse:
    inhalt = FehlerAntwort.model_validate({"art": art, "meldung": meldung, "pfad": pfad, **(angaben or {})})
    return JSONResponse(status_code=status, content=inhalt.model_dump(exclude_none=True), headers=koepfe)


def _fehler_einbinden(app: FastAPI) -> None:
    @app.exception_handler(MarkdownCraftFehler)
    async def markdowncraft_fehler(_: Request, fehler: MarkdownCraftFehler) -> JSONResponse:
        return _fehler_antwort(fehler.status, fehler.art, fehler.meldung, fehler.pfad, fehler.angaben, fehler.koepfe)

    @app.exception_handler(RequestValidationError)
    async def anfrage_fehler(_: Request, fehler: RequestValidationError) -> JSONResponse:
        orte = ", ".join(".".join(str(t) for t in f.get("loc", ())) for f in fehler.errors())
        return _fehler_antwort(
            422, "unbekannt", f"Die Anfrage ist unvollständig oder fehlerhaft ({orte}). Es wurde nichts geändert."
        )

    @app.exception_handler(StarletteHTTPException)
    async def http_fehler(_: Request, fehler: StarletteHTTPException) -> JSONResponse:
        art = "nicht_gefunden" if fehler.status_code == 404 else "unbekannt"
        return _fehler_antwort(fehler.status_code, art, f"{fehler.detail}. Es wurde nichts geändert.")

    @app.exception_handler(ValueError)
    async def wert_fehler(_: Request, fehler: ValueError) -> JSONResponse:
        return _fehler_antwort(422, "unbekannt", f"Die Anfrage ist fehlerhaft ({fehler}). Es wurde nichts geändert.")


# ---- Anwendung ----


SpeicherFabrik = Callable[[Einstellungen], list[Speicher]]


def speicher_aus(e: Einstellungen) -> list[Speicher]:
    """Die eingerichteten Speicher; ein Speicher ohne Einstellungen fehlt einfach."""
    liste: list[Speicher] = []
    if e.cloud_eingerichtet:
        zugang = Cloud(
            e.cloud_adresse, e.cloud_schluessel.get_secret_value(), geduld_s=e.cloud_geduld_s
        )
        liste.append(CloudSpeicher("cloud", e.cloud_name, zugang))
    if e.nas_ordner is not None:
        liste.append(OrdnerSpeicher("nas", e.nas_name, e.nas_ordner, e.nas_abfrage_s, e.nas_muss_eingehaengt_sein))
    if e.buecherfreunde_eingerichtet:
        liste.append(
            BuecherFreundeSpeicher(
                BuecherFreundeZugang.aus(e),
                e.daten_ordner / "buecherfreunde",
                bereich_name=e.buecherfreunde_name,
                abfrage_s=e.buecherfreunde_abfrage_s,
            )
        )
    return liste


def erzeuge_app(
    e: Einstellungen | None = None,
    fabrik: SpeicherFabrik = speicher_aus,
    anbindungs_fabrik: AnbindungsFabrik = anbindungen_aus,
) -> FastAPI:
    e = e or Einstellungen()
    v = Bereichsverwaltung(e, fabrik(e))
    anbindungen = Anbindungen(anbindungs_fabrik(e), e.zustand_merken_s)
    zugang = Zugang(e)
    programme = Programmzugriff(v, zugang.protokoll, e)

    @asynccontextmanager
    async def lebenszeit(_: FastAPI) -> AsyncIterator[None]:
        if not v.speicher:
            log.warning(
                "Kein Speicher eingerichtet: MARKDOWNCRAFT_CLOUD_ADRESSE und MARKDOWNCRAFT_CLOUD_SCHLUESSEL "
                "oder MARKDOWNCRAFT_NAS_ORDNER setzen, sonst gibt es keine Bereiche."
            )
        await v.starten()
        log.info("MarkdownCraft-Sync %s bereit, Speicher: %s.", __version__, ", ".join(v.speicher) or "keiner")
        try:
            yield
        finally:
            await v.anhalten()
            await anbindungen.schliessen()
            zugang.schliessen()

    app = FastAPI(title="MarkdownCraft-Sync", version=__version__, lifespan=lebenszeit)
    app.state.einstellungen = e
    app.state.verwaltung = v
    app.state.zustaende = None
    app.state.anbindungen = anbindungen
    app.state.zugang = zugang
    app.state.programme = programme
    # Die Torwache steht innen: Was CORS durchlässt, prüft sie danach; ein Schlüssel für Programme öffnet nur deren Wege.
    app.add_middleware(Torwache)
    if e.cors_urspruenge:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=e.cors_urspruenge,
            allow_methods=["GET", "PUT", "POST", "OPTIONS"],
            allow_headers=["Content-Type", "X-Klartext-Basis", "X-Klartext-Geraet", "If-None-Match", "Last-Event-ID", "Range", FEHLT_KOPF],
            expose_headers=["ETag", "X-Klartext-Fassung", "Content-Range", FEHLT_KOPF],
        )
    _fehler_einbinden(app)
    app.include_router(router)
    app.include_router(anbindungs_wege(anbindungen))
    app.include_router(zugangs_wege)
    app.include_router(programm_wege)
    app.include_router(mcp_wege(programme))
    return app
