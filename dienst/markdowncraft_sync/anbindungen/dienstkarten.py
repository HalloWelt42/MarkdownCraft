"""Dienstkarten: Einträge eigener Dienste (Video, Datei, Bild) als Link mit Titel, Vorschaubild und Angaben.

Eine Anbindung dieser Art sucht im Dienst (Einfügen über "/"), holt die Angaben eines Eintrags und legt sie mit dem
verkleinerten Vorschaubild unter `.klartext/vorschau/` im Bereich ab, unter dem Schlüssel des Links (`seite\\n<adresse>`)
wie die Linkvorschau (FORMAT.md). Die Geräte lesen nur diese Ablage; den Dienst selbst erreichen sie nie, der Schlüssel
bleibt hier. Geholt wird nur auf ausdrücklichen Wunsch (Karte einfügen, "Aktualisieren").

Wege je Anbindung unter `/api/v1/anbindungen/<kennung>`:
- `GET /suche?q=&anzahl=`: Treffer mit Adresse, Titel, Angaben und Kennung des Vorschaubilds,
- `GET /bild/{kennung}`: kleines Vorschaubild für die Suche (WebP, nicht abgelegt, kurz gemerkt, mit eigener kleinerer
  Größengrenze und eigener Zahl gleichzeitiger Abrufe, damit viele Treffer weder Speicher noch Netz fluten),
- `POST /holen` mit `{bereich, adresse}`: Antwort ist der Inhalt der abgelegten JSON-Datei,
- `POST /original` mit `{adresse}`: das Bild selbst in voller Größe mit seinem Medientyp, nur bei Diensten, deren
  Einträge Bilder sind (`liefert_bilder`). Abgelegt wird es im Gerät wie jede eingefügte Datei; hier bleibt nichts liegen.

Woran die Geräte eine Adresse des Dienstes erkennen (Ursprung der Oberfläche, Pfadanfänge), meldet die Anbindung in
ihrem Zustand (`karten`); ob die Adresse wirklich zu einem Eintrag führt, prüft nur `eintrag_aus`.

Ein 404 des Dienstes heißt nur dann "Eintrag weg", wenn der Dienst das selbst so sagt. Fehlt ihm der Weg, den
MarkdownCraft fragt (andere Fassung), sagt das über den Eintrag nichts: Die Meldung nennt den fehlenden Weg, die Karte bleibt.
"""

from __future__ import annotations

import asyncio
import logging
import math
import re
from abc import abstractmethod
from collections import OrderedDict
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import TYPE_CHECKING, Annotated, Literal
from urllib.parse import SplitResult, urlsplit

import httpx
from fastapi import APIRouter, Query, Request, Response
from pydantic import BaseModel, Field

from ..fehler import MarkdownCraftFehler
from ..geraet import GeraetDep
from ..vorschau.ablage import Dienstvorschau, KartenAngaben, ablegen, bild_name, schluessel
from ..vorschau.abruf import HOECHSTE_ADRESSLAENGE, adresse_pruefen
from ..vorschau.bild import verkleinern
from ..vorschau.bildtyp import bildtyp_von, ist_svg
from .basis import Anbindung, AnbindungInfo, KartenAngebot
from .vorschauen import bereich_von

if TYPE_CHECKING:
    from collections.abc import Awaitable, Callable

    from ..bereiche import Bereich

log = logging.getLogger(__name__)

#: Breite der kleinen Bilder in der Suche (nicht abgelegt)
SUCHBILD_BREITE = 240
#: So viele kleine Bilder der Suche merkt sich eine Anbindung (je wenige KB)
SUCHBILDER_MERKEN = 120
#: so viele Abrufe einer Anbindung (Suche, Holen) laufen höchstens gleichzeitig; die kleinen Bilder der Suche zählen
#: getrennt (`Bildgrenzen.suche_gleichzeitig`)
GLEICHZEITIG = 3
SUCHE_HOECHSTENS_ZEICHEN = 200
ANZAHL_VORGABE = 12
ANZAHL_HOECHSTENS = 30
TITEL_HOECHSTENS = 300
#: Folge einer Ablehnung beim Holen: In der Seite ändert sich nichts. Beim Auffrischen bleibt die Karte, bei "Als Karte"
#: der Link; der Dienst weiß nicht, welches davon.
SEITE_BLEIBT = "In der Seite bleibt alles, wie es war."
#: Was einer Anbindung zum Holen fehlt, wenn sie ohne Schlüssel nicht eingerichtet ist (alle drei nutzen ihn)
SCHLUESSEL_FEHLT = "Im Sync-Dienst fehlt der App-Schlüssel der Cloud (MARKDOWNCRAFT_CLOUD_SCHLUESSEL)"
UUID_MUSTER = re.compile(r"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}")
_STEUERZEICHEN = re.compile(r"[\x00-\x1f\x7f]")

#: Wofür MarkdownCraft einen Weg des Dienstes fragt: die Suche, die Angaben eines Eintrags oder das Original (für Meldungen)
Weg = Literal["suche", "angaben", "original"]


class Treffer(BaseModel):
    """Ein Eintrag in der Suche eines Dienstes."""

    adresse: str
    """Link auf den Eintrag in der Oberfläche des Dienstes."""
    titel: str
    angaben: KartenAngaben
    bild: str | None = None
    """Kennung für `GET .../bild/{kennung}`; None ohne Vorschaubild."""


@dataclass(frozen=True)
class Bildgrenzen:
    """Grenzen der Vorschaubilder einer Anbindung (aus den Einstellungen)."""

    breite: int
    """Breite, auf die ein abgelegtes Vorschaubild verkleinert wird."""
    hoechstens: int
    """Größtes Bild in Bytes, das MarkdownCraft für eine Karte verkleinert; größere bleiben ohne Bild."""
    suche_hoechstens: int
    """Größtes Bild in Bytes, aus dem die Suche ein kleines Bild macht; größere Treffer zeigen das Symbol."""
    suche_gleichzeitig: int
    """So viele kleine Bilder der Suche holt eine Anbindung höchstens gleichzeitig."""
    original_hoechstens: int
    """Größtes Original in Bytes, das MarkdownCraft in eine Seite legt; größere lehnt der Dienst mit Meldung ab."""


@dataclass(frozen=True)
class Eintrag:
    """Was eine Anbindung zu einem Eintrag weiß."""

    titel: str
    angaben: KartenAngaben
    bild: str | None
    """Kennung des Vorschaubilds (für `_bild`); None ohne."""


@dataclass(frozen=True)
class Original:
    """Ein Bild in voller Größe: Medientyp nach dem Inhalt (nie nach dem Kopf der Antwort) und die Daten, wie sie kamen."""

    medientyp: str
    daten: bytes


class OriginalAnfrage(BaseModel):
    adresse: str = Field(min_length=1, max_length=HOECHSTE_ADRESSLAENGE)


class HolenAnfrage(BaseModel):
    bereich: str = Field(min_length=1, max_length=200)
    adresse: str = Field(min_length=1, max_length=HOECHSTE_ADRESSLAENGE)


# ---- Hilfen ----


def jetzt() -> datetime:
    return datetime.now(UTC).replace(microsecond=0)


def einzeilig(roh: object, hoechstens: int = TITEL_HOECHSTENS) -> str:
    """Text eines Dienstes als eine Zeile ohne Steuerzeichen, gekürzt."""
    if not isinstance(roh, str):
        return ""
    return " ".join(_STEUERZEICHEN.sub(" ", roh).split())[:hoechstens]


def zahl(roh: object) -> int | None:
    """Ganze Zahl über 0 aus einer Antwort, sonst None (auch für NaN und unendlich, die JSON als 1e400 liefern kann)."""
    if isinstance(roh, bool) or not isinstance(roh, int | float) or not math.isfinite(roh):
        return None
    wert = int(roh)
    return wert if wert > 0 else None


def megabyte_text(grenze: int) -> str:
    """Eine Grenze in MB, wie man sie schreibt ("50", "0,5")."""
    return f"{round(grenze / (1024 * 1024), 2):g}".replace(".", ",")


def gross_vorn(text: str) -> str:
    return text[:1].upper() + text[1:]


def klein_vorn(text: str) -> str:
    return text[:1].lower() + text[1:]


def format_aus(name: str = "", inhaltstyp: str | None = None) -> str | None:
    """Kurzname der Dateiart in Großbuchstaben: die Endung, sonst der Untertyp (image/jpeg -> JPEG)."""
    endung = name.rpartition(".")[2] if "." in name.strip(".") else ""
    if endung and len(endung) <= 6 and endung.isalnum():
        return endung.upper()
    if inhaltstyp and "/" in inhaltstyp:
        unter = inhaltstyp.split("/", 1)[1].split(";", 1)[0].strip()
        if unter and len(unter) <= 6 and unter.isalnum():
            return unter.upper()
    return None


def ursache(fehler: httpx.HTTPError) -> str:
    if isinstance(fehler, httpx.TimeoutException):
        return "keine Antwort in der Zeit"
    if isinstance(fehler, httpx.ConnectError):
        return "keine Verbindung"
    return type(fehler).__name__


def _ursprung(teile: SplitResult) -> tuple[str, str, int | None]:
    schema = teile.scheme.lower()
    try:
        port = teile.port
    except ValueError:
        port = -1
    if port is None:
        port = {"https": 443, "http": 80}.get(schema)
    return schema, (teile.hostname or "").lower(), port


def gleicher_ursprung(adresse: str, basis: str) -> bool:
    """Schema, Rechner und Port gleich (ohne Unterschied von Groß und Klein beim Rechner)."""
    if not basis:
        return False
    return _ursprung(urlsplit(adresse)) == _ursprung(urlsplit(basis))


def pfad_nach(adresse: str, basis: str, anfaenge: tuple[str, ...]) -> str | None:
    """Der Teil des Pfads hinter einem der Anfänge, wenn die Adresse zur Oberfläche gehört; sonst None."""
    if not gleicher_ursprung(adresse, basis):
        return None
    pfad = urlsplit(adresse).path
    for anfang in anfaenge:
        if pfad.startswith(anfang) and len(pfad) > len(anfang):
            return pfad[len(anfang) :].rstrip("/")
    return None


def json_oder_none(antwort: httpx.Response) -> object:
    if "json" not in antwort.headers.get("content-type", ""):
        return None
    try:
        return antwort.json()
    except ValueError:
        return None


def detail_aus(antwort: httpx.Response) -> str:
    """Der Satz einer Fehlerantwort (`{"detail": "..."}`); leer, wenn keiner da ist."""
    daten = json_oder_none(antwort)
    detail = daten.get("detail") if isinstance(daten, dict) else None
    return detail if isinstance(detail, str) else ""


# ---- Grundart ----


class Dienstkarten(Anbindung):
    """Eine Anbindung, die Einträge eines eigenen Dienstes als Karte liefert."""

    #: Pfadanfänge der Oberfläche, die zu einem Eintrag führen (die Geräte erkennen Adressen daran)
    pfade: tuple[str, ...] = ()
    #: Was ein Eintrag ist, mit Artikel, für Meldungen ("Dieses Video")
    dieser_eintrag: str = "Dieser Eintrag"
    #: Wo die Einträge liegen, für Meldungen ("in der Cloud")
    im_dienst: str = ""
    #: Sind die Einträge Bilder, die der Dienst in voller Größe liefert (`_original`)?
    liefert_bilder: bool = False

    def __init__(self, *, bilder: Bildgrenzen, merken_s: float) -> None:
        super().__init__()
        self._bilder = bilder
        self._merken_s = merken_s
        self._gleichzeitig = asyncio.Semaphore(GLEICHZEITIG)
        self._suchbilder_gleichzeitig = asyncio.Semaphore(bilder.suche_gleichzeitig)
        self._suchbilder: OrderedDict[str, bytes] = OrderedDict()

    @property
    @abstractmethod
    def oberflaeche(self) -> str:
        """Ursprung der Oberfläche des Dienstes, auf die die Links führen."""

    @abstractmethod
    def eintrag_aus(self, adresse: str) -> str | None:
        """Kennung des Eintrags hinter einer Adresse (für `_eintrag`); None, wenn sie zu keinem Eintrag führt."""

    @abstractmethod
    def bild_gueltig(self, kennung: str) -> bool:
        """Sieht die Kennung eines Vorschaubilds so aus, wie sie der Dienst vergibt?"""

    @abstractmethod
    async def _suchen(self, text: str, anzahl: int) -> list[Treffer]: ...

    @abstractmethod
    async def _eintrag(self, kennung: str) -> Eintrag:
        """Angaben zu einem Eintrag; MarkdownCraftFehler mit Meldung, wenn es ihn nicht gibt."""

    @abstractmethod
    async def _bild(self, kennung: str, hoechstens: int) -> bytes | None:
        """Rohdaten des Vorschaubilds beim Dienst; None, wenn es keins gibt oder es größer als `hoechstens` Bytes ist."""

    async def _original(self, kennung: str, hoechstens: int) -> bytes:
        """Rohdaten des Bildes in voller Größe; MarkdownCraftFehler mit Meldung, wenn es fehlt oder größer als `hoechstens` ist."""
        raise NotImplementedError

    def karten_angebot(self) -> KartenAngebot | None:
        if not self.eingerichtet:
            return None
        return KartenAngebot(oberflaeche=self.oberflaeche, pfade=list(self.pfade), bilder=self.liefert_bilder)

    # ---- Nutzen ----

    async def _bereit(self) -> None:
        """Wirft mit der Meldung des Zustands, wenn die Anbindung gerade nicht nutzbar ist."""
        if not self.eingerichtet:
            raise MarkdownCraftFehler("nicht_gefunden", self._nicht_eingerichtet(), status=404)
        if self.veraltet(self._merken_s) or not self.info().bereit:
            await self.pruefen()
        info = self.info()
        if not info.bereit:
            if info.erreichbar:
                raise MarkdownCraftFehler("keine_berechtigung", info.meldung, status=403)
            raise MarkdownCraftFehler("abgebrochen", info.meldung, status=503)

    def _fehlt_zum_holen(self) -> str | None:
        """Was der nicht eingerichteten Anbindung fehlt, mit der Einstellung (etwa der Schlüssel); None, wenn sie aus ist."""
        return None

    def _aus_beim_holen(self) -> MarkdownCraftFehler:
        """Holen bei nicht eingerichteter Anbindung: nennt, was fehlt, sonst dass sie aus ist. Die abgelegte Karte bleibt,
        auch sonst holt niemand (die Linkvorschau ersetzt keine Dienstkarte)."""
        grund = self._fehlt_zum_holen() or f"Die Anbindung {self.name} ist im Sync-Dienst aus"
        return MarkdownCraftFehler("nicht_gefunden", f"{grund}, deshalb holt MarkdownCraft nichts. {SEITE_BLEIBT}", status=404)

    async def _bereit_zum_holen(self) -> None:
        """Wie `_bereit`, mit der Folge für eine abgelegte Karte dahinter."""
        try:
            await self._bereit()
        except MarkdownCraftFehler as f:
            raise MarkdownCraftFehler(f.art, f"{f.meldung} {SEITE_BLEIBT}", status=f.status) from f

    def _eintrag_weg(self) -> str:
        """Satz, wenn der Dienst sagt, dass es den Eintrag nicht gibt."""
        return f"{self.dieser_eintrag} gibt es {self.im_dienst} nicht mehr."

    def _eintrag_fehlt(self) -> MarkdownCraftFehler:
        """Der Dienst sagt selbst, dass es den Eintrag nicht (mehr) gibt."""
        return MarkdownCraftFehler("nicht_gefunden", f"{self._eintrag_weg()} {SEITE_BLEIBT}", status=404)

    def _weg_fehlt(self, weg: Weg) -> MarkdownCraftFehler:
        """Ein 404, das nicht sagt, dass der Eintrag fehlt: Dem Dienst fehlt der Weg (andere Fassung). Über den Eintrag
        sagt das nichts. Die Lampe bleibt, wie sie ist: Ihre Prüfung fragt einen anderen Weg und fände den Dienst gleich
        wieder bereit."""
        if weg == "suche":
            was, folge = "die Suche", "Solange findet MarkdownCraft dort nichts. Eingefügte Karten bleiben, wie sie sind."
        elif weg == "original":
            was, folge = "das Bild in voller Größe", SEITE_BLEIBT
        else:
            was, folge = "die Angaben", f"Ob es {klein_vorn(self.dieser_eintrag)} noch gibt, ist damit offen. {SEITE_BLEIBT}"
        meldung = f"{gross_vorn(self.im_dienst)} fehlt der Weg für {was} (404), vermutlich passen die Fassungen nicht zusammen. {folge}"
        return MarkdownCraftFehler("unbekannt", meldung, status=502)

    def nicht_bereit(self, meldung: str, erreichbar: bool = True) -> None:
        """Merkt eine Ablehnung des Dienstes als Zustand, damit die Lampe sie zeigt."""
        self._merken(self._stand(erreichbar, False, meldung))

    async def suchen(self, text: str, anzahl: int = ANZAHL_VORGABE) -> list[Treffer]:
        text = " ".join(text.split())[:SUCHE_HOECHSTENS_ZEICHEN]
        if not text:
            return []
        await self._bereit()
        async with self._gleichzeitig:
            return await self._suchen(text, max(1, min(anzahl, ANZAHL_HOECHSTENS)))

    async def suchbild(self, kennung: str, abgebrochen: Callable[[], Awaitable[bool]] | None = None) -> bytes:
        """Kleines Vorschaubild für die Suche (WebP). `abgebrochen` fragt, ob das Gerät noch auf die Antwort wartet: Wer
        die Suche abgebrochen hat (neue Eingabe, Dialog zu), bekommt sein Bild nicht mehr, wenn es an der Reihe wäre.
        Sonst läse MarkdownCraft für jeden alten Treffer weiter die ganze Datei, und neue Treffer warteten dahinter."""
        if not self.bild_gueltig(kennung):
            raise MarkdownCraftFehler("ungueltiger_name", "Zu dieser Kennung gibt es kein Bild.", status=422)
        gemerkt = self._suchbilder.get(kennung)
        if gemerkt is not None:
            self._suchbilder.move_to_end(kennung)
            return gemerkt
        await self._bereit()
        async with self._suchbilder_gleichzeitig:
            if abgebrochen is not None and await abgebrochen():
                raise MarkdownCraftFehler("abgebrochen", "Die Suche wurde abgebrochen, deshalb holt MarkdownCraft dieses Bild nicht mehr.")
            bild = await self._verkleinert(kennung, SUCHBILD_BREITE, self._bilder.suche_hoechstens)
        if bild is None:
            raise MarkdownCraftFehler("nicht_gefunden", "Zu diesem Eintrag gibt es kein Vorschaubild.", status=404)
        self._suchbilder[kennung] = bild[0]
        while len(self._suchbilder) > SUCHBILDER_MERKEN:
            self._suchbilder.popitem(last=False)
        return bild[0]

    async def holen(self, bereich: Bereich, adresse: str, geraet: str | None) -> Dienstvorschau:
        """Holt Angaben und Vorschaubild eines Eintrags und legt beides im Bereich ab."""
        adresse = adresse_pruefen(adresse)
        if not self.eingerichtet:
            raise self._aus_beim_holen()
        kennung = self.eintrag_aus(adresse)
        if kennung is None:
            raise MarkdownCraftFehler(
                "ungueltiger_name", f"Diese Adresse führt zu keinem Eintrag {self.im_dienst}. Es wurde nichts geholt.", status=422
            )
        await self._bereit_zum_holen()
        async with self._gleichzeitig:
            eintrag = await self._eintrag(kennung)
            bild = await self._verkleinert(eintrag.bild, self._bilder.breite, self._bilder.hoechstens) if eintrag.bild else None
        s = schluessel("seite", adresse)
        daten = Dienstvorschau(
            anbindung=self.kennung,
            dienst=self.name,
            adresse=adresse,
            titel=eintrag.titel,
            angaben=eintrag.angaben,
            bild=bild_name(s) if bild else None,
            bild_breite=bild[1] if bild else None,
            bild_hoehe=bild[2] if bild else None,
            geholt=jetzt(),
        )
        await ablegen(bereich, "seite", daten, bild[0] if bild else None, geraet)
        return daten

    async def original(self, adresse: str) -> Original:
        """Holt das Bild eines Eintrags in voller Größe, für die Ablage bei der Seite; hier wird nichts abgelegt."""
        adresse = adresse_pruefen(adresse)
        if not self.eingerichtet:
            raise self._aus_beim_holen()
        kennung = self.eintrag_aus(adresse)
        if kennung is None:
            raise MarkdownCraftFehler(
                "ungueltiger_name", f"Diese Adresse führt zu keinem Eintrag {self.im_dienst}. Es wurde nichts geholt.", status=422
            )
        await self._bereit_zum_holen()
        async with self._gleichzeitig:
            daten = await self._original(kennung, self._bilder.original_hoechstens)
        medientyp = bildtyp_von(daten) or ("image/svg+xml" if ist_svg(daten) else None)
        if medientyp is None:
            raise MarkdownCraftFehler(
                "abgebrochen", f"{self.dieser_eintrag} hat ein Format, das MarkdownCraft nicht in eine Seite legen kann. {SEITE_BLEIBT}", status=502
            )
        return Original(medientyp, daten)

    def _original_zu_gross(self, hoechstens: int) -> MarkdownCraftFehler:
        return MarkdownCraftFehler(
            "abgebrochen",
            f"{self.dieser_eintrag} ist größer als {megabyte_text(hoechstens)} MB, so groß legt MarkdownCraft kein Bild in eine Seite. {SEITE_BLEIBT}",
            status=413,
        )

    async def _verkleinert(self, kennung: str, breite: int, hoechstens: int) -> tuple[bytes, int, int] | None:
        """Vorschaubild verkleinert als WebP; fehlt es, ist es zu groß oder kein Bild, bleibt die Karte ohne."""
        try:
            roh = await self._bild(kennung, hoechstens)
        except MarkdownCraftFehler as f:
            log.info("Vorschaubild %s bei %s nicht geholt: %s", kennung, self.name, f.meldung)
            return None
        if not roh:
            return None
        return await asyncio.to_thread(verkleinern, roh, breite)

    def wege(self) -> APIRouter:
        r = APIRouter(tags=["anbindungen"])
        anbindung = self

        @r.get("/suche", response_model=list[Treffer])
        async def suche(
            q: Annotated[str, Query(max_length=SUCHE_HOECHSTENS_ZEICHEN)] = "",
            anzahl: Annotated[int, Query(ge=1, le=ANZAHL_HOECHSTENS)] = ANZAHL_VORGABE,
        ) -> list[Treffer]:
            """Sucht im Dienst (für das Einfügen einer Karte)."""
            return await anbindung.suchen(q, anzahl)

        @r.get("/bild/{kennung}", response_class=Response, responses={200: {"content": {"image/webp": {}}}})
        async def bild(kennung: str, request: Request) -> Response:
            """Kleines Vorschaubild eines Treffers der Suche."""
            bild = await anbindung.suchbild(kennung, request.is_disconnected)
            return Response(bild, media_type="image/webp", headers={"Cache-Control": "private, max-age=3600"})

        @r.post("/holen", response_model=Dienstvorschau)
        async def holen(anfrage: HolenAnfrage, request: Request, g: GeraetDep) -> Dienstvorschau:
            """Holt Angaben und Bild eines Eintrags neu und legt sie im Bereich ab."""
            return await anbindung.holen(await bereich_von(request, anfrage.bereich), anfrage.adresse, g)

        if self.liefert_bilder:

            @r.post("/original", response_class=Response, responses={200: {"content": {"image/png": {}, "image/jpeg": {}}}})
            async def original(anfrage: OriginalAnfrage) -> Response:
                """Das Bild in voller Größe mit dem Medientyp nach seinem Inhalt; nichts wird abgelegt."""
                bild = await anbindung.original(anfrage.adresse)
                # Eine SVG kann Skripte enthalten: nie als Seite dieses Ursprungs anzeigen, nur als Datei.
                kopf = {"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Content-Disposition": "attachment"}
                return Response(bild.daten, media_type=bild.medientyp, headers=kopf)

        return r


# ---- Dienste mit eigener Schnittstelle über HTTP ----


class HttpDienstkarten(Dienstkarten):
    """Dienstkarten eines Dienstes mit eigener HTTP-Schnittstelle, angemeldet mit dem App-Schlüssel (Bearer)."""

    #: Name der Einstellung mit der Adresse, für Meldungen
    adress_einstellung: str = ""

    def __init__(
        self,
        adresse: str,
        schluessel: str,
        *,
        zeitgrenze_s: float,
        pruefen_s: float,
        transport: httpx.AsyncBaseTransport | None = None,
        bilder: Bildgrenzen,
        merken_s: float,
    ) -> None:
        super().__init__(bilder=bilder, merken_s=merken_s)
        self._adresse = adresse.strip().rstrip("/")
        self._schluessel = schluessel
        self._zeitgrenze = httpx.Timeout(zeitgrenze_s, connect=pruefen_s)
        self._pruefzeit = httpx.Timeout(pruefen_s)
        self._transport = transport
        self._client: httpx.AsyncClient | None = None

    @property
    def adresse(self) -> str:
        return self._adresse

    @property
    def oberflaeche(self) -> str:
        return self._adresse

    @property
    def eingerichtet(self) -> bool:
        return bool(self._adresse and self._schluessel)

    def _ohne_schluessel(self) -> str:
        return f"Der App-Schlüssel der Cloud fehlt (MARKDOWNCRAFT_CLOUD_SCHLUESSEL). Ohne ihn gibt es keine Karten aus {self.name}."

    def _fehlt_zum_holen(self) -> str | None:
        # Ohne Adresse ist die Anbindung aus (so schaltet man sie ab), ohne Schlüssel fehlt etwas.
        return SCHLUESSEL_FEHLT if self._adresse and not self._schluessel else None

    def client(self) -> httpx.AsyncClient:
        if self._client is None:
            # Keine Umleitungen: Eine Umleitung führt zur Anmeldung oder aus dem Heimnetz hinaus, beides holt MarkdownCraft nicht.
            self._client = httpx.AsyncClient(
                base_url=self._adresse,
                headers={"Authorization": f"Bearer {self._schluessel}", "Accept": "application/json"},
                timeout=self._zeitgrenze,
                transport=self._transport,
                follow_redirects=False,
            )
        return self._client

    async def schliessen(self) -> None:
        if self._client is not None:
            await self._client.aclose()
            self._client = None

    async def _anfrage(self, pfad: str, params: dict[str, object] | None = None, *, pruefung: bool = False) -> httpx.Response:
        """GET beim Dienst; ohne Verbindung MarkdownCraftFehler mit Folge (und rote Lampe)."""
        try:
            return await self.client().get(pfad, params=params, timeout=self._pruefzeit if pruefung else self._zeitgrenze)
        except httpx.HTTPError as f:
            if pruefung:
                raise
            self.nicht_bereit(f"{self.name} antwortet nicht ({ursache(f)}). Bis dahin gibt es keine Karten aus {self.name}.", erreichbar=False)
            raise MarkdownCraftFehler("abgebrochen", f"{self.name} ist gerade nicht erreichbar ({ursache(f)}). Es wurde nichts geholt.", status=503) from f

    def _json(self, antwort: httpx.Response) -> dict[str, object]:
        daten = json_oder_none(antwort)
        if not isinstance(daten, dict):
            raise MarkdownCraftFehler("unbekannt", f"Die Antwort von {self.name} lässt sich nicht lesen. Es wurde nichts geholt.", status=502)
        return daten

    def _ablehnung(self, antwort: httpx.Response, weg: Weg) -> MarkdownCraftFehler:
        """Verständlicher Fehler zu einer Antwort, die kein Ergebnis ist; `weg`: wofür MarkdownCraft gefragt hat."""
        status = antwort.status_code
        if status in (401, 403) or antwort.is_redirect:
            meldung = self._abgewiesen()
            self.nicht_bereit(meldung)
            return MarkdownCraftFehler("keine_berechtigung", meldung, status=403)
        if status == 404:
            if weg != "suche" and self._sagt_eintrag_fehlt(detail_aus(antwort)):
                return self._eintrag_fehlt()
            return self._weg_fehlt(weg)
        return MarkdownCraftFehler("abgebrochen", f"{self.name} meldet einen Fehler ({status}). Es wurde nichts geholt.", status=502)

    @abstractmethod
    def _abgewiesen(self) -> str:
        """Meldung, wenn der Dienst den Schlüssel von MarkdownCraft nicht annimmt: was einzurichten ist."""

    @abstractmethod
    def _sagt_eintrag_fehlt(self, detail: str) -> bool:
        """Ist das der Satz, mit dem der Dienst auf einen Eintrag antwortet, den es nicht gibt? Nur dann gilt ein 404 als
        "Eintrag weg"; jeder andere (etwa `Not Found` für einen unbekannten Weg) heißt, dass der Weg fehlt."""

    async def _bilddaten(self, pfad: str, hoechstens: int) -> bytes | None:
        """Ein Bild beim Dienst bis `hoechstens` Bytes; None bei Umleitung, Fehler, anderem Inhalt oder zu groß."""
        try:
            async with self.client().stream("GET", pfad, headers={"Accept": "image/webp,image/png,image/jpeg,image/*;q=0.8"}) as antwort:
                if antwort.status_code != 200 or not antwort.headers.get("content-type", "").startswith("image/"):
                    return None
                teile: list[bytes] = []
                gelesen = 0
                async for teil in antwort.aiter_bytes():
                    gelesen += len(teil)
                    if gelesen > hoechstens:
                        return None
                    teile.append(teil)
                return b"".join(teile)
        except httpx.HTTPError as f:
            log.info("Vorschaubild %s bei %s nicht geholt: %s", pfad, self.name, ursache(f))
            return None

    async def _originaldaten(self, pfad: str, hoechstens: int) -> bytes:
        """Ein Bild beim Dienst in voller Größe; anders als bei `_bilddaten` nennt jede Ablehnung ihren Grund."""
        try:
            async with self.client().stream("GET", pfad, headers={"Accept": "image/*"}) as antwort:
                if antwort.status_code != 200:
                    await antwort.aread()
                    raise self._ablehnung(antwort, "original")
                teile: list[bytes] = []
                gelesen = 0
                async for teil in antwort.aiter_bytes():
                    gelesen += len(teil)
                    if gelesen > hoechstens:
                        raise self._original_zu_gross(hoechstens)
                    teile.append(teil)
                return b"".join(teile)
        except httpx.HTTPError as f:
            raise MarkdownCraftFehler(
                "abgebrochen", f"{self.name} hat das Bild nicht geliefert ({ursache(f)}). {SEITE_BLEIBT}", status=503
            ) from f

    async def _pruefen_mit(self, pfad: str, erkennen: Callable[[dict[str, object]], str | None]) -> AnbindungInfo | str:
        """Fragt einen Prüfweg; Zustand bei Fehlern, sonst die Version aus `erkennen` (leer erlaubt, None heißt fremd)."""
        try:
            antwort = await self._anfrage(pfad, pruefung=True)
        except httpx.HTTPError as f:
            return self._stand(False, False, f"{self.name} antwortet nicht ({ursache(f)}). Bis dahin gibt es keine Karten aus {self.name}.")
        if antwort.status_code in (401, 403) or antwort.is_redirect:
            # Eine Umleitung führt zur Anmeldung des Proxys: Der Schlüssel kam nicht durch.
            return self._stand(True, False, self._abgewiesen())
        daten = json_oder_none(antwort)
        version = erkennen(daten) if antwort.status_code == 200 and isinstance(daten, dict) else None
        if version is None:
            return self._stand(False, False, f"Unter dieser Adresse antwortet kein {self.name}. Prüf {self.adress_einstellung}.")
        return version

