"""Abruf fremder Adressen für Vorschauen: nur http und https, nur GET, ohne Kekse, mit Zeit- und Größengrenze.

Umleitungen folgt der Abruf selbst, höchstens `umleitungen` Mal, und prüft jedes Ziel wie die erste Adresse. Gelesen
wird nur bis zur Größengrenze; was darüber hinausgeht, bleibt ungelesen (`gekuerzt`). Die Grenze gilt für die entpackten
Daten: gzip und deflate entpackt der Abruf selbst und nie mehr als bis zur Grenze, damit eine kleine gepackte Antwort
nicht als großer Block im Speicher landet. Andere Packverfahren fragt er nicht an und nimmt er nicht an.
Bei TLS vertraut er den üblichen Stellen und dazu denen der übrigen Clients des Dienstes (`vertrauen.py`).
"""

from __future__ import annotations

import asyncio
import re
import ssl
import zlib
from collections.abc import Callable
from dataclasses import dataclass
from functools import cached_property
from urllib.parse import urljoin, urlsplit

import httpx

from .. import vertrauen
from ..fehler import MarkdownCraftFehler

HOECHSTE_ADRESSLAENGE = 2048
UMLEITUNG = frozenset({301, 302, 303, 307, 308})
_STEUERZEICHEN = re.compile(r"[\x00-\x20\x7f]")
#: Packverfahren, die der Abruf anfragt und selbst begrenzt entpackt
PACKVERFAHREN = "gzip, deflate"


def _abgelehnt(grund: str) -> MarkdownCraftFehler:
    return MarkdownCraftFehler("ungueltiger_name", f"Diese Adresse lässt sich nicht abrufen ({grund}). Es wurde nichts geholt.", status=422)


def adresse_pruefen(adresse: str) -> str:
    """Gibt die Adresse zurück, wenn sie abgerufen werden darf: http oder https, mit Rechner, ohne Zugangsdaten."""
    adresse = adresse.strip()
    if not adresse or len(adresse) > HOECHSTE_ADRESSLAENGE:
        raise _abgelehnt("sie ist leer oder zu lang")
    if _STEUERZEICHEN.search(adresse):
        raise _abgelehnt("sie enthält Leer- oder Steuerzeichen")
    teile = urlsplit(adresse)
    if teile.scheme.lower() not in ("http", "https"):
        raise _abgelehnt("nur http und https sind erlaubt")
    if not teile.hostname:
        raise _abgelehnt("der Rechner fehlt")
    if teile.username is not None or teile.password is not None:
        raise _abgelehnt("Zugangsdaten in der Adresse sind nicht erlaubt")
    try:
        teile.port  # noqa: B018 - wirft bei ungültigem Port
    except ValueError as f:
        raise _abgelehnt("der Port ist ungültig") from f
    return adresse


def ohne_anker(adresse: str) -> str:
    """Der Teil nach `#` geht nie an den Rechner."""
    return adresse.split("#", 1)[0]


@dataclass(frozen=True)
class Abgerufen:
    endadresse: str
    """Adresse nach allen Umleitungen."""
    inhaltstyp: str
    """Medientyp ohne Zusätze, klein geschrieben."""
    zeichensatz: str | None
    daten: bytes
    gekuerzt: bool


def _ursache(fehler: httpx.HTTPError) -> str:
    if isinstance(fehler, httpx.TimeoutException):
        return "keine Antwort in der Zeit"
    if isinstance(fehler, httpx.ConnectError):
        return "keine Verbindung"
    return type(fehler).__name__


def _inhaltstyp(kopf: str) -> tuple[str, str | None]:
    teile = [t.strip() for t in kopf.split(";")]
    typ = teile[0].lower()
    zeichensatz = next((t.split("=", 1)[1].strip().strip('"').lower() for t in teile[1:] if t.lower().startswith("charset=")), None)
    return typ, zeichensatz or None


class Abruf:
    """Ein Abruf je Aufruf von `holen`, jeweils mit eigenem Client: nichts bleibt zwischen zwei Abrufen hängen."""

    def __init__(
        self, *, kennung: str, zeitgrenze_s: float, umleitungen: int, transport: httpx.AsyncBaseTransport | None = None
    ) -> None:
        self.kennung = kennung
        self.zeitgrenze_s = zeitgrenze_s
        self.umleitungen = umleitungen
        self._transport = transport

    @cached_property
    def _vertrauen(self) -> ssl.SSLContext:
        # Ohne Proxys aus der Umgebung, aber mit denselben Stellen wie die übrigen Clients und den üblichen dazu.
        return vertrauen.fuer_fremde_adressen()

    async def holen(
        self,
        adresse: str,
        *,
        hoechstens: int,
        annehmen: str,
        wer: str = "Die Seite",
        typ_pruefen: Callable[[str], None] | None = None,
    ) -> Abgerufen:
        """Holt die Adresse; MarkdownCraftFehler mit verständlicher Meldung bei Ablehnung, Fehlerstatus oder Zeitüberschreitung.

        `wer` nennt die Gegenstelle in den Meldungen ("Die Seite", "Die Kachelquelle"). `typ_pruefen` bekommt den
        Medientyp der endgültigen Antwort, bevor ein Byte ihres Rumpfs gelesen ist, und wirft, wenn er nicht passt.
        """
        ziel = ohne_anker(adresse_pruefen(adresse))
        try:
            async with asyncio.timeout(self.zeitgrenze_s):
                return await self._folgen(ziel, hoechstens, annehmen, wer, typ_pruefen)
        except TimeoutError as f:
            raise MarkdownCraftFehler(
                "abgebrochen", f"{wer} hat nicht innerhalb von {self.zeitgrenze_s:g} s geantwortet. Es wurde nichts geholt.", status=504
            ) from f

    async def _folgen(
        self, ziel: str, hoechstens: int, annehmen: str, wer: str, typ_pruefen: Callable[[str], None] | None
    ) -> Abgerufen:
        kopf = {
            "User-Agent": self.kennung,
            "Accept": annehmen,
            "Accept-Encoding": PACKVERFAHREN,
            "Accept-Language": "de, en;q=0.8",
        }
        async with httpx.AsyncClient(
            transport=self._transport,
            verify=self._vertrauen,
            follow_redirects=False,
            timeout=self.zeitgrenze_s,
            headers=kopf,
            trust_env=False,
        ) as client:
            for _ in range(self.umleitungen + 1):
                # Kekse einer Antwort gehen nie mit der nächsten Anfrage mit.
                client.cookies.clear()
                try:
                    antwort = await client.send(client.build_request("GET", ziel), stream=True)
                except httpx.HTTPError as f:
                    raise MarkdownCraftFehler(
                        "abgebrochen", f"{wer} ist nicht erreichbar ({_ursache(f)}). Es wurde nichts geholt.", status=502
                    ) from f
                try:
                    if antwort.status_code in UMLEITUNG and antwort.headers.get("location"):
                        ziel = ohne_anker(adresse_pruefen(urljoin(str(antwort.url), antwort.headers["location"])))
                        continue
                    if antwort.status_code >= 400:
                        raise MarkdownCraftFehler(
                            "abgebrochen",
                            f"{wer} antwortet mit Fehler {antwort.status_code}. Es wurde nichts geholt.",
                            status=502,
                        )
                    typ, zeichensatz = _inhaltstyp(antwort.headers.get("content-type", ""))
                    if typ_pruefen is not None:
                        typ_pruefen(typ)
                    daten, gekuerzt = await _lesen(antwort, hoechstens, wer)
                    return Abgerufen(str(antwort.url), typ, zeichensatz, daten, gekuerzt)
                except httpx.HTTPError as f:
                    raise MarkdownCraftFehler(
                        "abgebrochen", f"{wer} brach die Antwort ab ({_ursache(f)}). Es wurde nichts geholt.", status=502
                    ) from f
                finally:
                    await antwort.aclose()
        raise MarkdownCraftFehler(
            "abgebrochen", f"{wer} leitet mehr als {self.umleitungen} Mal um. Es wurde nichts geholt.", status=502
        )


class _Entpacker:
    """Entpackt eine Antwort nach `Content-Encoding`, je Aufruf höchstens so viele Bytes, wie verlangt sind."""

    def __init__(self, kodierung: str, wer: str) -> None:
        art = kodierung.strip().lower()
        self._wer = wer
        self._noch_nichts = True
        if art in ("", "identity"):
            self._z: zlib._Decompress | None = None
        elif art in ("gzip", "x-gzip"):
            self._z = zlib.decompressobj(zlib.MAX_WBITS | 16)
        elif art == "deflate":
            self._z = zlib.decompressobj(zlib.MAX_WBITS)
        else:
            raise MarkdownCraftFehler(
                "abgebrochen", f"{wer} antwortet in einem nicht angefragten Packverfahren ({art}). Es wurde nichts geholt.", status=502
            )
        self._deflate = art == "deflate"

    def weiter(self, roh: bytes, hoechstens: int) -> bytes:
        if self._z is None:
            return roh[:hoechstens]
        try:
            teil = self._z.decompress(roh, hoechstens)
        except zlib.error as f:
            # deflate kommt mal mit, mal ohne zlib-Kopf: ohne Kopf noch einmal von vorn, solange nichts entpackt ist.
            if self._deflate and self._noch_nichts:
                self._noch_nichts = False
                self._z = zlib.decompressobj(-zlib.MAX_WBITS)
                return self.weiter(roh, hoechstens)
            raise MarkdownCraftFehler("abgebrochen", f"{self._wer} liefert beschädigte Daten. Es wurde nichts geholt.", status=502) from f
        self._noch_nichts = False
        return teil


async def _lesen(antwort: httpx.Response, hoechstens: int, wer: str) -> tuple[bytes, bool]:
    """Liest bis zur Grenze; ein Byte mehr zeigt, dass die Antwort gekürzt ist. Gepacktes entpackt nur bis dahin."""
    if antwort.is_stream_consumed:
        # Liegt schon vollständig und entpackt vor (eine Antwort, die nicht aus dem Netz kommt, etwa eine Attrappe).
        return antwort.content[:hoechstens], len(antwort.content) > hoechstens
    entpacker = _Entpacker(antwort.headers.get("content-encoding", ""), wer)
    teile: list[bytes] = []
    gelesen = 0
    async for roh in antwort.aiter_raw():
        rest = hoechstens - gelesen
        teil = entpacker.weiter(roh, rest + 1)
        if len(teil) > rest:
            teile.append(teil[:rest])
            return b"".join(teile), True
        teile.append(teil)
        gelesen += len(teil)
    return b"".join(teile), False
