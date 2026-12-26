"""Speicher in der Cloud über den Appkern-Zugang: ein Bereich ist ein Ordner im Zweig der App.

Der Zweig kommt aus `(await kw.ich()).zweig`. Je Bereich hält der Dienst einen Knotenbaum (Kennung, Elternordner,
Name, etag) als Zwischenspeicher für die Pfadauflösung. Eigene Schreibvorgänge tragen sich sofort dort ein; das
Änderungsjournal der Cloud wird dagegen verglichen, sodass nur fremde Änderungen gemeldet werden.
"""

from __future__ import annotations

import contextlib
import logging
from collections.abc import AsyncIterator, Iterator
from dataclasses import dataclass, field
from typing import Any, Literal, Protocol
from uuid import UUID

from appkern.kellerwolke import (
    Aenderung,
    Aenderungen,
    Gesperrt,
    Ich,
    ImPapierkorb,
    KeinRecht,
    KellerwolkeFehler as CloudFehler,
    Knoten,
    Konflikt,
    NichtErreichbar,
    NichtGefunden,
    SchluesselUngueltig,
    StandFehlt,
    Ungueltig,
    ZuGross,
    pfad_aus,
)
from appkern.kellerwolke import StandVeraltet as KwStandVeraltet

from .ereignisse import jetzt_ms
from .fehler import MarkdownCraftFehler, nicht_erreichbar, zu_gross
from .pfade import KLARTEXT_ORDNER, eltern, inhaltstyp, liegt_in, name, papierkorb_stempel, pruefe_name, verbinden, verdraengt_name
from .speicher import (
    AenderungVonAussen,
    BereichFolgen,
    BereichImPapierkorb,
    BereichInfo,
    Eintrag,
    Gelesen,
    GelesenesStueck,
    Mitnahme,
    Speicher,
    SpeicherInfo,
    StandVeraltet,
)

log = logging.getLogger(__name__)

JOURNAL_SEITE = 500

CLOUD_VOLL = 507
"""Insufficient Storage: Der Speicher der Cloud ist voll. Der Zugang kennt dafür keine eigene Art, sie kommt als
`CloudFehler` mit diesem Status. MarkdownCraft macht daraus `ablage_voll` (endgültig) statt `unbekannt`,
sonst sendete jedes Gerät seine Änderung immer wieder."""


class CloudZugang(Protocol):
    """Was der Dienst von `appkern.kellerwolke.Kellerwolke` braucht (die Attrappe der Tests bildet genau das nach)."""

    async def ich(self) -> Ich: ...
    async def knoten(self, knoten_id: UUID | str) -> Knoten: ...
    async def finden(self, pfad: str) -> Knoten | None: ...
    def alle_kinder(self, ordner_id: UUID | str) -> AsyncIterator[Knoten]: ...
    async def lesen_ganz(self, knoten_id: UUID | str) -> bytes: ...
    def lesen(self, knoten_id: UUID | str, *, start: int | None = None, ende: int | None = None) -> AsyncIterator[bytes]: ...
    async def ordner(self, pfad: str) -> Knoten: ...
    async def schreiben(
        self, pfad: str, inhalt: bytes, *, stand: str | None = None, nur_neu: bool = False, inhaltstyp: str | None = None
    ) -> Knoten: ...
    async def neue_version(
        self, knoten_id: UUID | str, inhalt: bytes, *, stand: str, inhaltstyp: str | None = None
    ) -> Knoten: ...
    async def umziehen(self, knoten_id: UUID | str, ordner_id: UUID | str, name: str | None = None) -> Knoten: ...
    async def loeschen(self, knoten_id: UUID | str) -> None: ...
    def alle_im_papierkorb(self, ordner_id: UUID | str) -> AsyncIterator[ImPapierkorb]: ...
    async def wiederherstellen(self, knoten_id: UUID | str) -> Knoten: ...
    async def loeschfolgen(self, knoten_id: UUID | str) -> dict[str, Any]: ...
    async def aenderungen(self, ordner_id: UUID | str, seit: int = 0, anzahl: int = 500) -> Aenderungen: ...
    def beobachten(self, ordner_id: UUID | str, seit: int = 0) -> AsyncIterator[Aenderungen]: ...
    def mit_geduld(self, geduld_s: float) -> CloudZugang: ...
    async def schliessen(self) -> None: ...


# ---- Knotenbaum ----


@dataclass
class KnotenStand:
    id: str
    eltern_id: str | None
    name: str
    ordner: bool
    etag: str | None
    groesse: int
    geaendert: int

    @classmethod
    def aus(cls, k: Knoten) -> KnotenStand:
        return cls(
            id=str(k.id),
            eltern_id=str(k.parent_id) if k.parent_id else None,
            name=k.name,
            ordner=k.ist_ordner,
            etag=k.etag,
            groesse=k.groesse or 0,
            geaendert=int(k.geaendert_am.timestamp() * 1000),
        )


@dataclass
class Knotenbaum:
    """Knoten eines Bereichs mit Kindern je Ordner (Namen ohne Unterschied von Groß und Klein, wie die Cloud)."""

    wurzel_id: str
    wurzel_pfad: str
    _knoten: dict[str, KnotenStand] = field(default_factory=dict)
    _kinder: dict[str, dict[str, str]] = field(default_factory=dict)

    def hole(self, knoten_id: str) -> KnotenStand | None:
        return self._knoten.get(knoten_id)

    def enthaelt_ordner(self, knoten_id: str) -> bool:
        if knoten_id == self.wurzel_id:
            return True
        k = self._knoten.get(knoten_id)
        return k is not None and k.ordner

    def setzen(self, stand: KnotenStand) -> None:
        alt = self._knoten.get(stand.id)
        if alt is not None and alt.eltern_id is not None:
            self._kinder.get(alt.eltern_id, {}).pop(alt.name.lower(), None)
        self._knoten[stand.id] = stand
        if stand.eltern_id is not None:
            self._kinder.setdefault(stand.eltern_id, {})[stand.name.lower()] = stand.id

    def entfernen(self, knoten_id: str) -> None:
        stand = self._knoten.pop(knoten_id, None)
        if stand is None:
            return
        if stand.eltern_id is not None:
            self._kinder.get(stand.eltern_id, {}).pop(stand.name.lower(), None)
        for kind in list(self._kinder.pop(knoten_id, {}).values()):
            self.entfernen(kind)

    def kinder(self, knoten_id: str) -> list[KnotenStand]:
        return [self._knoten[i] for i in self._kinder.get(knoten_id, {}).values() if i in self._knoten]

    def pfad(self, knoten_id: str) -> str | None:
        teile: list[str] = []
        aktuell = self._knoten.get(knoten_id)
        while aktuell is not None:
            teile.append(aktuell.name)
            if aktuell.eltern_id == self.wurzel_id:
                return "/".join(reversed(teile))
            aktuell = self._knoten.get(aktuell.eltern_id or "")
        return None

    def id_von(self, pfad: str) -> str | None:
        aktuell = self.wurzel_id
        for teil in pfad.split("/"):
            naechster = self._kinder.get(aktuell, {}).get(teil.lower())
            if naechster is None:
                return None
            aktuell = naechster
        return aktuell

    def eintraege(self) -> list[Eintrag]:
        ergebnis = []
        for k in self._knoten.values():
            pfad = self.pfad(k.id)
            if pfad is None or liegt_in(pfad, KLARTEXT_ORDNER):
                continue
            ergebnis.append(
                Eintrag(
                    pfad=pfad,
                    name=k.name,
                    art="ordner" if k.ordner else "datei",
                    groesse=0 if k.ordner else k.groesse,
                    geaendert=k.geaendert,
                    fassung=None if k.ordner else k.etag,
                )
            )
        return sorted(ergebnis, key=lambda e: e.pfad)


class _Neuaufbau:
    """Anstoß: Knotenbaum frisch einlesen (Beginn des Folgens)."""


# ---- Speicher ----


class CloudSpeicher(Speicher):
    def __init__(self, kennung: str, name: str, zugang: CloudZugang) -> None:
        self.kennung = kennung
        self.name = name
        self._kw = zugang
        self._wurzel: Knoten | None = None
        self._baeume: dict[str, Knotenbaum] = {}
        self._verdraengt: set[str] = set()
        """Knoten verdrängter Stände: angelegt und gleich gelöscht; das Journal meldet sie nie als fremde Änderung."""

    async def schliessen(self) -> None:
        await self._kw.schliessen()

    # ---- Fehler ----

    @contextlib.contextmanager
    def _uebersetzt(self, pfad: str | None = None) -> Iterator[None]:
        """Übersetzt Fehler der Cloud in Fehlerarten von MarkdownCraft, mit Meldung und Folge."""
        try:
            yield
        except NichtErreichbar as f:
            raise nicht_erreichbar(self.name, f.meldung) from f
        except NichtGefunden as f:
            raise MarkdownCraftFehler("nicht_gefunden", f"'{pfad or ''}' gibt es in der Cloud nicht mehr.", pfad) from f
        except (KeinRecht, SchluesselUngueltig) as f:
            raise MarkdownCraftFehler(
                "keine_berechtigung", f"Die Cloud verweigert den Zugriff ({f.meldung}). Nichts wurde geändert.", pfad
            ) from f
        except Gesperrt as f:
            raise MarkdownCraftFehler(
                "keine_berechtigung",
                f"Eine andere App bearbeitet '{pfad or ''}' gerade ({f.meldung}). Es hat sich nichts geändert, versuch es später noch einmal.",
                pfad,
            ) from f
        except Konflikt as f:
            raise MarkdownCraftFehler("existiert_schon", f"'{pfad or ''}' gibt es schon ({f.meldung}). Nichts wurde geändert.", pfad) from f
        except ZuGross as f:
            # 413 der Cloud: Die Datei ist über ihrer Grenze (welche, sagt sie nicht), ihr Speicher ist nicht voll.
            raise zu_gross(
                None, None, pfad, f"Die Datei ist zu groß für die Cloud ({f.meldung}) und wurde nicht gespeichert.", speicher=self.name
            ) from f
        except Ungueltig as f:
            raise MarkdownCraftFehler("ungueltiger_name", f"Die Cloud lehnt den Namen ab ({f.meldung}).", pfad) from f
        except CloudFehler as f:
            if f.status == CLOUD_VOLL:
                raise MarkdownCraftFehler(
                    "ablage_voll", f"Der Speicher der Cloud ist voll ({f.meldung}), deshalb ist die Änderung nicht gespeichert.", pfad
                ) from f
            raise MarkdownCraftFehler("unbekannt", f"Die Cloud meldet einen Fehler ({f.meldung}).", pfad) from f

    # ---- Zustand und Wurzel ----

    async def zustand(self) -> SpeicherInfo:
        try:
            ich = await self._kw.mit_geduld(0).ich()
        except CloudFehler as f:
            return SpeicherInfo(
                id=self.kennung,
                name=self.name,
                erreichbar=False,
                meldung=f"Die Cloud ist nicht nutzbar ({f.meldung}). Ihre Bereiche siehst du erst wieder, wenn sie antwortet.",
            )
        return SpeicherInfo(id=self.kennung, name=self.name, erreichbar=True, meldung=f"Zweig {ich.zweig} von {ich.konto}.")

    async def _wurzel_knoten(self) -> Knoten:
        if self._wurzel is None:
            with self._uebersetzt():
                zweig = (await self._kw.ich()).zweig
                self._wurzel = await self._kw.finden(zweig) or await self._kw.ordner(zweig)
        return self._wurzel

    # ---- Bereiche ----

    async def bereiche(self) -> list[BereichInfo]:
        wurzel = await self._wurzel_knoten()
        with self._uebersetzt():
            return [
                BereichInfo(id=str(k.id), name=k.name)
                async for k in self._kw.alle_kinder(wurzel.id)
                if k.ist_ordner and not k.name.startswith(".")
            ]

    async def bereich_anlegen(self, name: str) -> BereichInfo:
        name = pruefe_name(name)
        wurzel = await self._wurzel_knoten()
        pfad = pfad_aus(wurzel.pfad, name)
        with self._uebersetzt(name):
            if await self._kw.finden(pfad) is not None:
                raise MarkdownCraftFehler("existiert_schon", f"Den Bereich '{name}' gibt es schon. Es wurde nichts angelegt.")
            k = await self._kw.ordner(pfad)
        return BereichInfo(id=str(k.id), name=k.name)

    async def bereich_umbenennen(self, bereich: str, name: str) -> BereichInfo:
        name = pruefe_name(name)
        wurzel = await self._wurzel_knoten()
        with self._uebersetzt(name):
            k = await self._kw.umziehen(bereich, wurzel.id, name)
        baum = self._baeume.get(bereich)
        if baum is not None:
            baum.wurzel_pfad = k.pfad
        return BereichInfo(id=str(k.id), name=k.name)

    async def _bereichs_knoten(self, bereich: str) -> Knoten | None:
        """Der Ordner des Bereichs; None, wenn es ihn im Zweig nicht (mehr) gibt (Papierkorb, anderswohin verschoben)."""
        wurzel = await self._wurzel_knoten()
        with self._uebersetzt():
            try:
                k = await self._kw.knoten(bereich)
            except NichtGefunden:
                return None
        return k if k.ist_ordner and str(k.parent_id) == str(wurzel.id) else None

    async def _bereich_sicher(self, bereich: str) -> Knoten:
        k = await self._bereichs_knoten(bereich)
        if k is None:
            raise MarkdownCraftFehler("bereich_weg", f"Den Bereich '{bereich}' gibt es in der Cloud nicht mehr.")
        return k

    async def bereich_da(self, bereich: str) -> bool:
        return await self._bereichs_knoten(bereich) is not None

    async def bereich_folgen(self, bereich: str) -> BereichFolgen:
        k = await self._bereich_sicher(bereich)
        with self._uebersetzt(k.name):
            folgen = await self._kw.loeschfolgen(bereich)
        mitgenommen = [
            Mitnahme(pfad=str(f.get("pfad") or f.get("name") or ""), art="begleiter" if f.get("art") == "begleiter" else "verweis")
            for f in folgen.get("folgen", [])
        ]
        return BereichFolgen(
            ort=k.pfad, papierkorb_art="cloud", mitgenommen=mitgenommen, verborgen=int(folgen.get("verborgen", 0))
        )

    async def bereich_in_papierkorb(self, bereich: str) -> BereichImPapierkorb:
        k = await self._bereich_sicher(bereich)
        with self._uebersetzt(k.name):
            await self._kw.loeschen(bereich)
        self._baeume.pop(bereich, None)
        return BereichImPapierkorb(id=str(k.id), name=k.name, geloescht=jetzt_ms(), ort=k.pfad)

    async def bereiche_im_papierkorb(self) -> list[BereichImPapierkorb]:
        wurzel = await self._wurzel_knoten()
        with self._uebersetzt():
            return [
                BereichImPapierkorb(
                    id=str(e.id), name=e.name, geloescht=int(e.geloescht_am.timestamp() * 1000), ort=e.pfad
                )
                async for e in self._kw.alle_im_papierkorb(wurzel.id)
                if e.ist_ordner and str(e.parent_id) == str(wurzel.id) and not e.name.startswith(".")
            ]

    async def bereich_wiederherstellen(self, bereich: str) -> BereichInfo:
        if not any(b.id == bereich for b in await self.bereiche_im_papierkorb()):
            raise MarkdownCraftFehler(
                "nicht_gefunden", "Diesen Bereich gibt es im Papierkorb der Cloud nicht mehr. Es hat sich nichts geändert."
            )
        with self._uebersetzt():
            k = await self._kw.wiederherstellen(bereich)
        self._baeume.pop(bereich, None)
        return BereichInfo(id=str(k.id), name=k.name)

    # ---- Knotenbaum ----

    async def _baum(self, bereich: str) -> Knotenbaum:
        baum = self._baeume.get(bereich)
        if baum is None:
            baum = await self._einlesen(bereich)
            self._baeume[bereich] = baum
        return baum

    async def _einlesen(self, bereich: str) -> Knotenbaum:
        k = await self._bereich_sicher(bereich)
        baum = Knotenbaum(wurzel_id=bereich, wurzel_pfad=k.pfad)
        with self._uebersetzt():
            await self._teilbaum_laden(baum, bereich)
        return baum

    async def _teilbaum_laden(self, baum: Knotenbaum, ordner_id: str) -> None:
        offen = [ordner_id]
        while offen:
            aktuell = offen.pop()
            async for kind in self._kw.alle_kinder(aktuell):
                stand = KnotenStand.aus(kind)
                baum.setzen(stand)
                if stand.ordner:
                    offen.append(stand.id)

    def _voll(self, baum: Knotenbaum, pfad: str) -> str:
        return pfad_aus(baum.wurzel_pfad, pfad)

    async def _nachladen(self, baum: Knotenbaum, pfad: str) -> str | None:
        """Holt einen Pfad frisch aus der Cloud in den Knotenbaum (etwa wenn das Journal noch nicht da war)."""
        if pfad == "":
            return baum.wurzel_id
        if await self._nachladen(baum, eltern(pfad)) is None:
            return None
        k = await self._kw.finden(self._voll(baum, pfad))
        if k is None:
            alt = baum.id_von(pfad)
            if alt is not None:
                baum.entfernen(alt)
            return None
        baum.setzen(KnotenStand.aus(k))
        return str(k.id)

    async def _id(self, baum: Knotenbaum, pfad: str) -> str | None:
        return baum.id_von(pfad) or await self._nachladen(baum, pfad)

    async def _ordner_sicherstellen(self, baum: Knotenbaum, pfad: str) -> str:
        if pfad == "":
            return baum.wurzel_id
        vorhanden = baum.id_von(pfad)
        if vorhanden is not None and baum.enthaelt_ordner(vorhanden):
            return vorhanden
        await self._ordner_sicherstellen(baum, eltern(pfad))
        k = await self._kw.ordner(self._voll(baum, pfad))
        if not k.ist_ordner:
            raise MarkdownCraftFehler("existiert_schon", f"'{pfad}' ist eine Datei, kein Ordner. Nichts wurde geändert.", pfad)
        baum.setzen(KnotenStand.aus(k))
        return str(k.id)

    # ---- Inhalte ----

    async def baum(self, bereich: str) -> list[Eintrag]:
        return (await self._baum(bereich)).eintraege()

    async def art(self, bereich: str, pfad: str) -> Literal["datei", "ordner"] | None:
        baum = await self._baum(bereich)
        with self._uebersetzt(pfad):
            knoten_id = await self._id(baum, pfad)
        stand = baum.hole(knoten_id) if knoten_id is not None else None
        if stand is None:
            return None
        return "ordner" if stand.ordner else "datei"

    async def fassung(self, bereich: str, pfad: str) -> str | None:
        baum = await self._baum(bereich)
        with self._uebersetzt(pfad):
            knoten_id = await self._id(baum, pfad)
        if knoten_id is None:
            return None
        stand = baum.hole(knoten_id)
        if stand is None or stand.ordner:
            raise MarkdownCraftFehler("existiert_schon", f"Unter '{pfad}' liegt ein Ordner, keine Datei.", pfad)
        return stand.etag

    async def lesen(self, bereich: str, pfad: str) -> Gelesen | None:
        baum = await self._baum(bereich)
        with self._uebersetzt(pfad):
            knoten_id = await self._id(baum, pfad)
            if knoten_id is None:
                return None
            try:
                k = await self._kw.knoten(knoten_id)
                daten = await self._kw.lesen_ganz(knoten_id)
            except NichtGefunden:
                baum.entfernen(knoten_id)
                return None
        if k.ist_ordner:
            raise MarkdownCraftFehler("existiert_schon", f"Unter '{pfad}' liegt ein Ordner, keine Datei.", pfad)
        baum.setzen(KnotenStand.aus(k))
        return Gelesen(daten=daten, fassung=k.etag or "")

    async def lesen_stueck(self, bereich: str, pfad: str, laenge: int, start: int = 0) -> GelesenesStueck | None:
        """Nur das Stück geht durchs Netz: Die Cloud liefert einen Bereich der Datei."""
        baum = await self._baum(bereich)
        with self._uebersetzt(pfad):
            knoten_id = await self._id(baum, pfad)
            if knoten_id is None:
                return None
            try:
                k = await self._kw.knoten(knoten_id)
                lesen = not k.ist_ordner and laenge > 0 and (k.groesse is None or start < k.groesse)
                teile = [d async for d in self._kw.lesen(knoten_id, start=start, ende=start + laenge - 1)] if lesen else []
            except NichtGefunden:
                baum.entfernen(knoten_id)
                return None
        if k.ist_ordner:
            raise MarkdownCraftFehler("existiert_schon", f"Unter '{pfad}' liegt ein Ordner, keine Datei.", pfad)
        baum.setzen(KnotenStand.aus(k))
        daten = b"".join(teile)[:laenge]
        return GelesenesStueck(daten=daten, fassung=k.etag or "", groesse=k.groesse if k.groesse is not None else len(daten))

    async def schreiben(self, bereich: str, pfad: str, daten: bytes, erwartet: str | None) -> str:
        baum = await self._baum(bereich)
        knoten_id = baum.id_von(pfad)
        with self._uebersetzt(pfad):
            try:
                if erwartet is None:
                    if knoten_id is not None:
                        raise StandVeraltet(pfad)
                    await self._ordner_sicherstellen(baum, eltern(pfad))
                    k = await self._kw.schreiben(self._voll(baum, pfad), daten, nur_neu=True, inhaltstyp=inhaltstyp(pfad))
                else:
                    if knoten_id is None:
                        raise StandVeraltet(pfad)
                    k = await self._kw.neue_version(knoten_id, daten, stand=erwartet, inhaltstyp=inhaltstyp(pfad))
            except (KwStandVeraltet, StandFehlt, NichtGefunden) as f:
                await self._nachladen(baum, pfad)
                raise StandVeraltet(pfad) from f
        baum.setzen(KnotenStand.aus(k))
        return k.etag or ""

    async def ordner_anlegen(self, bereich: str, pfad: str) -> None:
        baum = await self._baum(bereich)
        with self._uebersetzt(pfad):
            if await self._id(baum, pfad) is not None:
                raise MarkdownCraftFehler("existiert_schon", f"'{pfad}' gibt es schon. Es wurde nichts angelegt.", pfad)
            await self._ordner_sicherstellen(baum, pfad)

    async def _quelle_und_ziel(self, baum: Knotenbaum, von: str, nach: str) -> tuple[str, str | None]:
        if liegt_in(nach, von):
            raise MarkdownCraftFehler("ungueltiger_name", f"'{nach}' liegt in '{von}' selbst. Es wurde nichts geändert.", nach)
        quelle = await self._id(baum, von)
        if quelle is None:
            raise MarkdownCraftFehler("nicht_gefunden", f"'{von}' gibt es nicht mehr. Es hat sich nichts geändert.", von)
        return quelle, await self._id(baum, nach)

    async def verschieben(self, bereich: str, von: str, nach: str) -> None:
        baum = await self._baum(bereich)
        with self._uebersetzt(von):
            quelle, ziel = await self._quelle_und_ziel(baum, von, nach)
            if ziel is not None and ziel != quelle:
                raise MarkdownCraftFehler("existiert_schon", f"'{nach}' gibt es schon. Es wurde nichts verschoben.", nach)
            ordner_id = await self._ordner_sicherstellen(baum, eltern(nach))
            k = await self._kw.umziehen(quelle, ordner_id, name(nach))
        baum.setzen(KnotenStand.aus(k))

    async def kopieren(self, bereich: str, von: str, nach: str) -> None:
        baum = await self._baum(bereich)
        with self._uebersetzt(von):
            quelle, ziel = await self._quelle_und_ziel(baum, von, nach)
            if ziel is not None:
                raise MarkdownCraftFehler("existiert_schon", f"'{nach}' gibt es schon. Es wurde nichts kopiert.", nach)
            await self._kopiere(baum, quelle, nach)

    async def _kopiere(self, baum: Knotenbaum, quelle: str, nach: str) -> None:
        stand = baum.hole(quelle)
        if stand is None:
            return
        if stand.ordner:
            await self._ordner_sicherstellen(baum, nach)
            for kind in baum.kinder(quelle):
                await self._kopiere(baum, kind.id, verbinden(nach, kind.name))
            return
        await self._ordner_sicherstellen(baum, eltern(nach))
        daten = await self._kw.lesen_ganz(quelle)
        k = await self._kw.schreiben(self._voll(baum, nach), daten, nur_neu=True, inhaltstyp=inhaltstyp(nach))
        baum.setzen(KnotenStand.aus(k))

    async def papierkorb(self, bereich: str, pfad: str) -> None:
        if liegt_in(pfad, KLARTEXT_ORDNER):
            raise MarkdownCraftFehler("ungueltiger_name", f"'{pfad}' gehört zu MarkdownCraft selbst.", pfad)
        baum = await self._baum(bereich)
        with self._uebersetzt(pfad):
            knoten_id = await self._id(baum, pfad)
            if knoten_id is None:
                raise MarkdownCraftFehler("nicht_gefunden", f"'{pfad}' gibt es nicht mehr. Es hat sich nichts geändert.", pfad)
            await self._kw.loeschen(knoten_id)
        baum.entfernen(knoten_id)

    async def verdraengt_ablegen(self, bereich: str, pfad: str, daten: bytes) -> str:
        """Neben der Datei als `Name (verdrängt <zeit>).md` anlegen und gleich in den Papierkorb legen: Wiederherstellen
        in der Cloud bringt den Stand an seinen Ort neben der Datei zurück. Der Baum des Bereichs sieht ihn nie."""
        baum = await self._baum(bereich)
        ziel = verdraengt_name(pfad, papierkorb_stempel())
        with self._uebersetzt(pfad):
            await self._ordner_sicherstellen(baum, eltern(pfad))
            k = await self._kw.schreiben(self._voll(baum, ziel), daten, nur_neu=True, inhaltstyp=inhaltstyp(pfad))
            self._verdraengt.add(str(k.id))
            await self._kw.loeschen(k.id)
        return ziel

    # ---- Änderungen von außen ----

    async def _journal_ende(self, bereich: str) -> int:
        seit = 0
        while True:
            with self._uebersetzt():
                stand = await self._kw.aenderungen(bereich, seit, JOURNAL_SEITE)
            if len(stand.eintraege) < JOURNAL_SEITE:
                return stand.bis
            seit = stand.bis

    async def aenderungen_folgen(self, bereich: str) -> AsyncIterator[object]:
        seit = await self._journal_ende(bereich)
        yield _Neuaufbau()
        async for stand in self._kw.beobachten(bereich, seit):
            yield stand

    async def abgleichen(self, bereich: str, anstoss: object) -> list[AenderungVonAussen]:
        if isinstance(anstoss, _Neuaufbau):
            self._baeume[bereich] = await self._einlesen(bereich)
            return []
        if not isinstance(anstoss, Aenderungen):
            return []
        if anstoss.luecke:
            self._baeume[bereich] = await self._einlesen(bereich)
            return [AenderungVonAussen(art="neu_laden", pfad="")]
        baum = await self._baum(bereich)
        gefunden: list[AenderungVonAussen] = []
        with self._uebersetzt():
            for eintrag in anstoss.eintraege:
                gefunden += await self._eintrag_abgleichen(baum, eintrag)
        return [a for a in gefunden if not liegt_in(a.pfad, KLARTEXT_ORDNER)]

    def _weg(self, baum: Knotenbaum, knoten_id: str) -> list[AenderungVonAussen]:
        pfad = baum.pfad(knoten_id)
        baum.entfernen(knoten_id)
        return [AenderungVonAussen(art="entfernt", pfad=pfad)] if pfad else []

    async def _eintrag_abgleichen(self, baum: Knotenbaum, eintrag: Aenderung) -> list[AenderungVonAussen]:
        knoten_id = str(eintrag.knoten_id)
        if knoten_id in self._verdraengt:
            return []
        if knoten_id == baum.wurzel_id:
            with contextlib.suppress(NichtGefunden):
                baum.wurzel_pfad = (await self._kw.knoten(knoten_id)).pfad
            return []
        bekannt = baum.hole(knoten_id)
        if eintrag.typ in ("geloescht", "entfernt"):
            return self._weg(baum, knoten_id) if bekannt else []
        try:
            k = await self._kw.knoten(knoten_id)
        except NichtGefunden:
            return self._weg(baum, knoten_id) if bekannt else []
        neu = KnotenStand.aus(k)
        if neu.eltern_id is None or not baum.enthaelt_ordner(neu.eltern_id):
            return self._weg(baum, knoten_id) if bekannt else []  # aus dem Bereich hinaus verschoben
        alter_pfad = baum.pfad(knoten_id) if bekannt else None
        baum.setzen(neu)
        neuer_pfad = baum.pfad(knoten_id) or ""
        if bekannt is None:
            if neu.ordner:
                await self._teilbaum_laden(baum, knoten_id)  # hineinverschobene Ordner bringen ihren Inhalt mit
            return [AenderungVonAussen(art="neu", pfad=neuer_pfad)]
        if alter_pfad != neuer_pfad:
            return [AenderungVonAussen(art="verschoben", pfad=alter_pfad or "", nach=neuer_pfad)]
        if not neu.ordner and bekannt.etag != neu.etag:
            return [AenderungVonAussen(art="geaendert", pfad=neuer_pfad)]
        return []
