"""Attrappe der Cloud mit denselben Methoden wie `appkern.kellerwolke.Kellerwolke`, soweit der Dienst sie nutzt.

Bildet nach: etag je Fassung, StandVeraltet und StandFehlt beim Schreiben, Konflikt bei belegten Namen,
Papierkorb wie die Cloud (ein gelöschter Ordner geht mit seinem Teilbaum, im Journal steht nur seine Wurzel,
`geloescht_wurzel` hält den Teilbaum zusammen; Wiederherstellen mit Zusatz bei belegtem Namen), Löschfolgen
(einstellbar), Sperren anderer Apps (`Gesperrt`), Journal mit seq, bis und luecke wie der Server
(journal_im_ordner), Ereignisstrom über `beobachten`, der für einen gelöschten Ordner endet. Dazu eine HTTP-Fassade für httpx.MockTransport,
damit auch die echte Klasse gegen dieselbe Attrappe läuft.
"""

from __future__ import annotations

import asyncio
import json
import re
import uuid
from collections.abc import AsyncIterator
from dataclasses import dataclass, field
from datetime import UTC, datetime
from uuid import UUID

import httpx
from appkern.kellerwolke import (
    Aenderung,
    Aenderungen,
    Gesperrt,
    Ich,
    ImPapierkorb,
    KellerwolkeFehler as CloudFehler,
    Knoten,
    Konflikt,
    NichtGefunden,
    StandFehlt,
    StandVeraltet,
)

APP = "MarkdownCraft"


@dataclass
class _K:
    id: UUID
    parent_id: UUID | None
    name: str
    typ: str
    inhalt: bytes = b""
    etag: str | None = None
    geloescht: bool = False
    geloescht_wurzel: UUID | None = None
    """Bei einem gelöschten Knoten: die Wurzel des Löschens (er selbst oder der gelöschte Ordner darüber)."""
    geloescht_am: datetime | None = None
    gesperrt: bool = False
    erstellt: datetime = field(default_factory=lambda: datetime.now(UTC))
    geaendert: datetime = field(default_factory=lambda: datetime.now(UTC))


class CloudAttrappe:
    def __init__(self) -> None:
        self._knoten: dict[UUID, _K] = {}
        self._journal: list[Aenderung] = []
        self._seq = 0
        self._etag = 0
        self._kleinste = 1
        self._neu = asyncio.Event()
        self.aufrufe: dict[str, int] = {}
        self.folgen: dict[str, object] = {"folgen": [], "verborgen": 0}
        """Antwort von `loeschfolgen` (Tests setzen Links anderer Apps)."""

    # ---- Hilfen ----

    def _zaehlen(self, name: str) -> None:
        self.aufrufe[name] = self.aufrufe.get(name, 0) + 1

    def _lebend(self, knoten_id: UUID | str) -> _K:
        k = self._knoten.get(UUID(str(knoten_id)))
        if k is None or k.geloescht:
            raise NichtGefunden("Gibt es nicht", 404)
        return k

    def _pfad(self, k: _K) -> str:
        teile = [k.name]
        while k.parent_id is not None:
            k = self._knoten[k.parent_id]
            teile.append(k.name)
        return "/".join(reversed(teile))

    def _knoten_aus(self, k: _K) -> Knoten:
        return Knoten(
            id=k.id,
            parent_id=k.parent_id,
            name=k.name,
            typ=k.typ,
            pfad=self._pfad(k),
            recht="schreiben",
            etag=k.etag,
            groesse=len(k.inhalt) if k.typ == "datei" else None,
            app=APP,
            erstellt_am=k.erstellt,
            geaendert_am=k.geaendert,
        )

    def _kind(self, eltern: UUID | None, name: str) -> _K | None:
        for k in self._knoten.values():
            if k.parent_id == eltern and not k.geloescht and k.name.lower() == name.lower():
                return k
        return None

    def _merken(self, k: _K, typ: str, von_parent_id: UUID | None = None) -> None:
        self._seq += 1
        self._journal.append(
            Aenderung(seq=self._seq, knoten_id=k.id, typ=typ, von_parent_id=von_parent_id, zeit=datetime.now(UTC))
        )
        self._neu.set()

    def _naechster_etag(self) -> str:
        self._etag += 1
        return f"e{self._etag}"

    def _ordner_von(self, pfad: str) -> UUID | None:
        if not pfad:
            return None
        k = self._finden(pfad)
        if k is None or k.typ != "ordner":
            raise NichtGefunden(f"Ordner {pfad} fehlt", 404)
        return k.id

    def _finden(self, pfad: str) -> _K | None:
        eltern: UUID | None = None
        k = None
        for teil in [t for t in pfad.split("/") if t]:
            k = self._kind(eltern, teil)
            if k is None:
                return None
            eltern = k.id
        return k

    def _unter(self, k: _K | None, ordner: UUID) -> bool:
        while k is not None:
            if k.id == ordner:
                return True
            k = self._knoten.get(k.parent_id) if k.parent_id else None
        return False

    # ---- Methoden wie Cloud ----

    def mit_geduld(self, geduld_s: float) -> CloudAttrappe:
        return self

    async def schliessen(self) -> None:
        return None

    async def ich(self) -> Ich:
        self._zaehlen("ich")
        return Ich(app=APP, konto="probe", rechte=[])

    async def knoten(self, knoten_id: UUID | str) -> Knoten:
        self._zaehlen("knoten")
        return self._knoten_aus(self._lebend(knoten_id))

    async def finden(self, pfad: str) -> Knoten | None:
        self._zaehlen("finden")
        k = self._finden(pfad)
        return self._knoten_aus(k) if k else None

    async def pfad(self, pfad: str) -> Knoten:
        k = await self.finden(pfad)
        if k is None:
            raise NichtGefunden("Gibt es nicht", 404)
        return k

    def _kinder(self, ordner_id: UUID | str) -> list[Knoten]:
        eltern = self._lebend(ordner_id)
        kinder = [k for k in self._knoten.values() if k.parent_id == eltern.id and not k.geloescht]
        kinder.sort(key=lambda k: (k.typ != "ordner", k.name.lower()))
        return [self._knoten_aus(k) for k in kinder]

    async def kinder(self, ordner_id: UUID | str, ab: int = 0, anzahl: int = 200) -> list[Knoten]:
        self._zaehlen("kinder")
        return self._kinder(ordner_id)[ab : ab + anzahl]

    async def alle_kinder(self, ordner_id: UUID | str) -> AsyncIterator[Knoten]:
        for k in await self.kinder(ordner_id, 0, 10_000):
            yield k

    async def lesen_ganz(self, knoten_id: UUID | str) -> bytes:
        self._zaehlen("lesen_ganz")
        return self._lebend(knoten_id).inhalt

    async def lesen(self, knoten_id: UUID | str, *, start: int | None = None, ende: int | None = None) -> AsyncIterator[bytes]:
        """Wie die echte Cloud: mit `start` (und `ende`, einschließlich) nur ein Bereich."""
        self._zaehlen("lesen")
        inhalt = self._lebend(knoten_id).inhalt
        if start is not None:
            inhalt = inhalt[start : None if ende is None else ende + 1]
        yield inhalt

    async def ordner(self, pfad: str) -> Knoten:
        self._zaehlen("ordner")
        eltern: UUID | None = None
        k: _K | None = None
        for teil in [t for t in pfad.split("/") if t]:
            k = self._kind(eltern, teil)
            if k is None:
                k = _K(id=uuid.uuid4(), parent_id=eltern, name=teil, typ="ordner")
                self._knoten[k.id] = k
                self._merken(k, "erstellt")
            elif k.typ != "ordner":
                raise Konflikt(f"{teil} ist eine Datei", 409)
            eltern = k.id
        assert k is not None
        return self._knoten_aus(k)

    async def schreiben(
        self, pfad: str, inhalt: bytes, *, stand: str | None = None, nur_neu: bool = False, inhaltstyp: str | None = None
    ) -> Knoten:
        self._zaehlen("schreiben")
        eltern_pfad, _, name = pfad.rpartition("/")
        eltern = self._ordner_von(eltern_pfad)
        vorhanden = self._kind(eltern, name)
        if vorhanden is not None:
            if nur_neu:
                raise StandVeraltet("Die Datei gibt es schon", 412)
            if vorhanden.typ == "ordner":
                raise Konflikt("Ordner statt Datei", 409)
            return await self.neue_version(vorhanden.id, inhalt, stand=stand)  # type: ignore[arg-type]
        k = _K(id=uuid.uuid4(), parent_id=eltern, name=name, typ="datei", inhalt=bytes(inhalt), etag=self._naechster_etag())
        self._knoten[k.id] = k
        self._merken(k, "erstellt")
        return self._knoten_aus(k)

    async def neue_version(
        self, knoten_id: UUID | str, inhalt: bytes, *, stand: str | None, inhaltstyp: str | None = None
    ) -> Knoten:
        self._zaehlen("neue_version")
        k = self._lebend(knoten_id)
        if stand is None:
            raise StandFehlt("Stand fehlt", 428)
        if stand != k.etag:
            raise StandVeraltet("Die Datei wurde inzwischen geändert", 412)
        k.inhalt = bytes(inhalt)
        k.etag = self._naechster_etag()
        k.geaendert = datetime.now(UTC)
        self._merken(k, "geaendert")
        return self._knoten_aus(k)

    async def umziehen(self, knoten_id: UUID | str, ordner_id: UUID | str, name: str | None = None) -> Knoten:
        self._zaehlen("umziehen")
        k = self._lebend(knoten_id)
        ziel = self._lebend(ordner_id)
        neuer_name = name or k.name
        belegt = self._kind(ziel.id, neuer_name)
        if belegt is not None and belegt.id != k.id:
            raise Konflikt("Name vergeben", 409)
        von = k.parent_id
        k.parent_id, k.name = ziel.id, neuer_name
        self._merken(k, "verschoben", von_parent_id=von)
        return self._knoten_aus(k)

    def _teilbaum(self, k: _K) -> list[_K]:
        """Lebende Knoten unter `k` (ohne `k`)."""
        kinder = [x for x in self._knoten.values() if x.parent_id == k.id and not x.geloescht]
        return kinder + [n for kind in kinder for n in self._teilbaum(kind)]

    async def loeschen(self, knoten_id: UUID | str) -> None:
        self._zaehlen("loeschen")
        k = self._lebend(knoten_id)
        teilbaum = self._teilbaum(k)
        if any(x.gesperrt for x in [k, *teilbaum]):
            raise Gesperrt("Eine andere App hält die Bearbeitungssperre", 423)
        jetzt = datetime.now(UTC)
        for x in [k, *teilbaum]:
            x.geloescht, x.geloescht_wurzel, x.geloescht_am = True, k.id, jetzt
        self._merken(k, "geloescht")

    def im_papierkorb(self) -> list[str]:
        return sorted(self._pfad(k) for k in self._knoten.values() if k.geloescht)

    async def papierkorb(self, ordner_id: UUID | str, ab: int = 0, anzahl: int = 200) -> list[ImPapierkorb]:
        self._zaehlen("papierkorb")
        ordner = self._lebend(ordner_id)
        wurzeln = [
            k for k in self._knoten.values() if k.geloescht and k.geloescht_wurzel == k.id and self._unter(k, ordner.id)
        ]
        wurzeln.sort(key=lambda k: k.geloescht_am or k.geaendert, reverse=True)
        return [
            ImPapierkorb(**self._knoten_aus(k).model_dump(), geloescht_am=k.geloescht_am or k.geaendert)
            for k in wurzeln[ab : ab + anzahl]
        ]

    async def alle_im_papierkorb(self, ordner_id: UUID | str) -> AsyncIterator[ImPapierkorb]:
        for k in await self.papierkorb(ordner_id, 0, 10_000):
            yield k

    async def wiederherstellen(self, knoten_id: UUID | str) -> Knoten:
        """Wie die Cloud: an den alten Ort, Teilbaum mit; ein vergebener Name bekommt "(wiederhergestellt)"."""
        self._zaehlen("wiederherstellen")
        k = self._knoten.get(UUID(str(knoten_id)))
        if k is None or not k.geloescht or k.geloescht_wurzel != k.id:
            raise NichtGefunden("Nicht im Papierkorb", 404)
        if k.parent_id is not None:
            self._lebend(k.parent_id)
        name, n = k.name, 1
        while self._kind(k.parent_id, name) is not None:
            name = f"{k.name} (wiederhergestellt)" if n == 1 else f"{k.name} (wiederhergestellt {n})"
            n += 1
        k.name = name
        for x in self._knoten.values():
            if x.geloescht and x.geloescht_wurzel == k.id:
                x.geloescht, x.geloescht_wurzel, x.geloescht_am = False, None, None
        self._merken(k, "erstellt")
        return self._knoten_aus(k)

    async def loeschfolgen(self, knoten_id: UUID | str) -> dict[str, object]:
        self._zaehlen("loeschfolgen")
        self._lebend(knoten_id)
        return dict(self.folgen)

    def sperre_setzen(self, pfad: str) -> None:
        """Wie die Sperre einer anderen App: Löschen darüber scheitert mit `Gesperrt`."""
        k = self._finden(pfad)
        assert k is not None
        k.gesperrt = True

    async def aenderungen(self, ordner_id: UUID | str, seit: int = 0, anzahl: int = 500) -> Aenderungen:
        self._zaehlen("aenderungen")
        ordner = UUID(str(ordner_id))
        self._lebend(ordner)
        passend = [
            a
            for a in self._journal
            if a.seq > seit
            and a.seq >= self._kleinste
            and (self._unter(self._knoten.get(a.knoten_id), ordner) or self._unter(self._knoten.get(a.von_parent_id), ordner))
        ][:anzahl]
        luecke = 0 < seit < self._kleinste - 1
        bis = passend[-1].seq if len(passend) == anzahl else max(seit, self._seq)
        return Aenderungen(eintraege=passend, bis=bis, luecke=luecke)

    async def beobachten(self, ordner_id: UUID | str, seit: int = 0) -> AsyncIterator[Aenderungen]:
        """Wie die Cloud: Ein gelöschter Ordner beendet den Strom (`event: ende`) mit `CloudFehler`."""
        while True:
            self._neu.clear()
            try:
                stand = await self.aenderungen(ordner_id, seit)
            except NichtGefunden as f:
                raise CloudFehler("Ordner gelöscht") from f
            seit = stand.bis
            if stand.eintraege or stand.luecke:
                yield stand
                continue
            await self._neu.wait()

    # ---- Für Tests: fremde Änderungen und Journalpflege ----

    async def fremd_schreiben(self, pfad: str, inhalt: bytes) -> Knoten:
        k = self._finden(pfad)
        if k is None:
            return await self.schreiben(pfad, inhalt, nur_neu=True)
        return await self.neue_version(k.id, inhalt, stand=k.etag)

    def journal_kuerzen(self) -> None:
        """Wie das Aufräumen der Cloud: alle bisherigen Einträge vergessen."""
        self._kleinste = self._seq + 2
        self._seq += 1
        self._neu.set()


# ---- HTTP-Fassade für die echte Klasse ----


def http_fassade(attrappe: CloudAttrappe) -> httpx.MockTransport:
    """Beantwortet die Ablage-Schnittstelle /api/v1/ablage aus der Attrappe (ohne Ereignisstrom)."""

    def antwort(k: Knoten | None) -> httpx.Response:
        return httpx.Response(200, json=k.model_dump(mode="json") if k else None)

    async def bearbeiten(anfrage: httpx.Request) -> httpx.Response:
        pfad = anfrage.url.path.removeprefix("/api/v1/ablage")
        p = anfrage.url.params
        methode = anfrage.method
        try:
            if methode == "GET" and pfad == "/ich":
                return httpx.Response(200, json=(await attrappe.ich()).model_dump(mode="json"))
            if methode == "GET" and pfad == "/pfad":
                return antwort(await attrappe.pfad(p["pfad"]))
            if methode == "POST" and pfad == "/ordner":
                return antwort(await attrappe.ordner(json.loads(anfrage.content)["pfad"]))
            if methode == "PUT" and pfad == "/datei":
                stand = anfrage.headers.get("if-match", "").strip('"') or None
                nur_neu = anfrage.headers.get("if-none-match") == "*"
                return antwort(await attrappe.schreiben(p["pfad"], anfrage.content, stand=stand, nur_neu=nur_neu))
            if methode == "GET" and pfad == "/aenderungen":
                stand = await attrappe.aenderungen(p["ordner"], int(p["seit"]), int(p["anzahl"]))
                return httpx.Response(200, json=stand.model_dump(mode="json"))
            treffer = re.fullmatch(r"/knoten/([0-9a-f-]+)(/[a-z]+)?", pfad)
            if treffer:
                kid, rest = treffer.group(1), treffer.group(2) or ""
                if methode == "GET" and rest == "":
                    return antwort(await attrappe.knoten(kid))
                if methode == "GET" and rest == "/kinder":
                    seite = await attrappe.kinder(kid, int(p["ab"]), int(p["anzahl"]))
                    return httpx.Response(200, json=[k.model_dump(mode="json") for k in seite])
                if methode == "GET" and rest == "/inhalt":
                    bereich = re.fullmatch(r"bytes=(\d+)-(\d*)", anfrage.headers.get("range", ""))
                    if bereich:
                        start, ende = int(bereich.group(1)), int(bereich.group(2)) if bereich.group(2) else None
                        teil = b"".join([d async for d in attrappe.lesen(kid, start=start, ende=ende)])
                        return httpx.Response(206, content=teil)
                    return httpx.Response(200, content=await attrappe.lesen_ganz(kid))
                if methode == "PUT" and rest == "/inhalt":
                    stand = anfrage.headers.get("if-match", "").strip('"') or None
                    return antwort(await attrappe.neue_version(kid, anfrage.content, stand=stand))
                if methode == "POST" and rest == "/ort":
                    daten = json.loads(anfrage.content)
                    return antwort(await attrappe.umziehen(kid, daten["ordner_id"], daten.get("name")))
                if methode == "DELETE" and rest == "":
                    await attrappe.loeschen(kid)
                    return httpx.Response(204)
                if methode == "POST" and rest == "/wiederherstellen":
                    return antwort(await attrappe.wiederherstellen(kid))
                if methode == "GET" and rest == "/loeschfolgen":
                    return httpx.Response(200, json=await attrappe.loeschfolgen(kid))
            if methode == "GET" and pfad == "/papierkorb":
                seite = await attrappe.papierkorb(p["ordner"], int(p["ab"]), int(p["anzahl"]))
                return httpx.Response(200, json=[k.model_dump(mode="json") for k in seite])
            return httpx.Response(404, json={"detail": f"Unbekannter Weg {methode} {pfad}"})
        except CloudFehler as f:
            return httpx.Response(f.status or 500, json={"detail": f.meldung})

    return httpx.MockTransport(bearbeiten)
