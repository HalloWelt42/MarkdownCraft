"""Speicher in einem eingehängten Ordner (NAS): ein Bereich ist ein Unterordner.

- Kennung eines Bereichs: UUID in `<bereich>/.klartext/bereich.json`, damit sie beim Umbenennen gleich bleibt.
- Fassung einer Datei: Änderungszeit in Nanosekunden und Größe.
- Schreiben atomar über eine Zwischendatei im selben Ordner und os.replace.
- Papierkorb: `<bereich>/.klartext/papierkorb/<zeitstempel>/<pfad>` wie im Browser.
- Ganze Bereiche: `<wurzel>/.klartext/papierkorb/<zeitstempel>/<Name>`, dieselbe Form eine Ebene höher; die Kennung
  in `bereich.json` wandert mit. MarkdownCraft leert diesen Papierkorb nie.
- Änderungen von außen: Abfrage in festem Takt, Vergleich mit dem zuletzt bekannten Stand.
"""

from __future__ import annotations

import asyncio
import contextlib
import json
import os
import re
import shutil
import uuid
from collections.abc import AsyncIterator
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Literal

from .fehler import MarkdownCraftFehler, aus_os_fehler, nicht_erreichbar
from .pfade import (
    KLARTEXT_ORDNER,
    PAPIERKORB_ORDNER,
    aufloesen,
    eltern,
    freier_name,
    liegt_in,
    papierkorb_stempel,
    pruefe_name,
    verbinden,
)
from .speicher import (
    AenderungVonAussen,
    BereichFolgen,
    BereichImPapierkorb,
    BereichInfo,
    Eintrag,
    Gelesen,
    GelesenesStueck,
    Speicher,
    SpeicherInfo,
    StandVeraltet,
)

ZWISCHEN_VORSILBE = ".kt-schreiben-"
KENNUNG_DATEI = f"{KLARTEXT_ORDNER}/bereich.json"


_STEMPEL = re.compile(r"^(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2})-(\d{3})Z(?:-\d+)?$")


def stempel_zeit(stempel: str) -> int | None:
    """Gegenstück zu `papierkorb_stempel` (Millisekunden seit 1970); ein Zusatz `-n` bei Belegung zählt nicht."""
    treffer = _STEMPEL.match(stempel)
    if treffer is None:
        return None
    zeit = datetime.strptime(treffer.group(1), "%Y-%m-%dT%H-%M-%S").replace(tzinfo=UTC)
    return int(zeit.timestamp()) * 1000 + int(treffer.group(2))


def _freies_fach(korb: Path, stempel: str) -> Path:
    nummer = 0
    while True:
        fach = korb / (stempel if nummer == 0 else f"{stempel}-{nummer}")
        if not os.path.lexists(fach):
            return fach
        nummer += 1


def fassung_aus(info: os.stat_result) -> str:
    return f"{info.st_mtime_ns:x}-{info.st_size:x}"


@dataclass(frozen=True)
class _Bekannt:
    ordner: bool
    fassung: str | None


def _verborgen(name: str) -> bool:
    return name == KLARTEXT_ORDNER or name.startswith(ZWISCHEN_VORSILBE)


def _einlesen(wurzel: Path) -> dict[str, Eintrag]:
    """Alle Einträge unter `wurzel` ohne .klartext, Zwischendateien und symbolische Verknüpfungen."""
    gefunden: dict[str, Eintrag] = {}

    def sammeln(ordner: Path, relativ: str) -> None:
        with os.scandir(ordner) as eintraege:
            for e in eintraege:
                if _verborgen(e.name) or e.is_symlink():
                    continue
                pfad = verbinden(relativ, e.name)
                info = e.stat()
                ist_ordner = e.is_dir()
                gefunden[pfad] = Eintrag(
                    pfad=pfad,
                    name=e.name,
                    art="ordner" if ist_ordner else "datei",
                    groesse=0 if ist_ordner else info.st_size,
                    geaendert=info.st_mtime_ns // 1_000_000,
                    fassung=None if ist_ordner else fassung_aus(info),
                )
                if ist_ordner:
                    sammeln(Path(e.path), pfad)

    sammeln(wurzel, "")
    return gefunden


def _nur_oberste(pfade: list[str]) -> list[str]:
    """Lässt Pfade weg, deren Elternordner schon in der Liste steht."""
    menge = set(pfade)
    return [p for p in sorted(pfade) if not any(liegt_in(p, o) and p != o for o in menge)]


class OrdnerSpeicher(Speicher):
    def __init__(self, kennung: str, name: str, wurzel: Path, abfrage_s: float, muss_eingehaengt_sein: bool) -> None:
        self.kennung = kennung
        self.name = name
        self._wurzel = wurzel
        self._abfrage_s = abfrage_s
        self._muss_eingehaengt_sein = muss_eingehaengt_sein
        self._ordnernamen: dict[str, str] = {}
        self._bekannt: dict[str, dict[str, _Bekannt]] = {}

    # ---- Zustand ----

    def _bereit(self) -> str | None:
        """None, wenn der Ordner nutzbar ist; sonst der Grund."""
        if not self._wurzel.is_dir():
            return f"der Ordner {self._wurzel} fehlt"
        if self._muss_eingehaengt_sein and not os.path.ismount(self._wurzel):
            return f"unter {self._wurzel} ist nichts eingehängt"
        return None

    def _pruefen(self) -> None:
        grund = self._bereit()
        if grund is not None:
            raise nicht_erreichbar(self.name, grund)

    async def zustand(self) -> SpeicherInfo:
        grund = await asyncio.to_thread(self._bereit)
        if grund is None:
            return SpeicherInfo(id=self.kennung, name=self.name, erreichbar=True, meldung=f"Ordner {self._wurzel}.")
        return SpeicherInfo(
            id=self.kennung,
            name=self.name,
            erreichbar=False,
            meldung=f"Nicht nutzbar ({grund}). Die Bereiche darin siehst du erst wieder, wenn das NAS eingehängt ist.",
        )

    # ---- Bereiche ----

    @staticmethod
    def _kennung_aus(ordner: Path) -> str | None:
        try:
            return str(uuid.UUID(json.loads((ordner / KENNUNG_DATEI).read_text("utf-8"))["id"]))
        except (OSError, ValueError, KeyError, TypeError):
            return None

    def _kennung_lesen(self, ordner: Path) -> str:
        """Kennung eines Bereichsordners; ein Ordner ohne Kennung bekommt jetzt eine."""
        vorhanden = self._kennung_aus(ordner)
        if vorhanden is not None:
            return vorhanden
        kennung = str(uuid.uuid4())
        datei = ordner / KENNUNG_DATEI
        datei.parent.mkdir(parents=True, exist_ok=True)
        datei.write_text(json.dumps({"id": kennung}) + "\n", "utf-8")
        return kennung

    def _bereiche_einlesen(self) -> list[BereichInfo]:
        self._pruefen()
        gefunden = []
        self._ordnernamen = {}
        for ordner in sorted(self._wurzel.iterdir()):
            if not ordner.is_dir() or ordner.is_symlink() or ordner.name.startswith("."):
                continue
            kennung = self._kennung_lesen(ordner)
            self._ordnernamen[kennung] = ordner.name
            gefunden.append(BereichInfo(id=kennung, name=ordner.name))
        return gefunden

    async def bereiche(self) -> list[BereichInfo]:
        return await asyncio.to_thread(self._bereiche_einlesen)

    def _bereich_ordner(self, bereich: str) -> Path:
        self._pruefen()
        name = self._ordnernamen.get(bereich)
        if name is None or not (self._wurzel / name).is_dir():
            self._bereiche_einlesen()
            name = self._ordnernamen.get(bereich)
        if name is None:
            raise MarkdownCraftFehler("bereich_weg", f"Den Bereich '{bereich}' gibt es im Speicher {self.name} nicht mehr.")
        return self._wurzel / name

    async def bereich_anlegen(self, name: str) -> BereichInfo:
        name = pruefe_name(name)

        def anlegen() -> BereichInfo:
            self._pruefen()
            ordner = self._wurzel / name
            if os.path.lexists(ordner):
                raise MarkdownCraftFehler("existiert_schon", f"Den Bereich '{name}' gibt es schon. Es wurde nichts angelegt.")
            try:
                ordner.mkdir()
                kennung = self._kennung_lesen(ordner)
            except OSError as fehler:
                raise aus_os_fehler(fehler) from fehler
            self._ordnernamen[kennung] = name
            return BereichInfo(id=kennung, name=name)

        return await asyncio.to_thread(anlegen)

    async def bereich_umbenennen(self, bereich: str, name: str) -> BereichInfo:
        name = pruefe_name(name)

        def umbenennen() -> BereichInfo:
            alt = self._bereich_ordner(bereich)
            neu = self._wurzel / name
            if os.path.lexists(neu) and not (alt.name.lower() == name.lower() and os.path.samefile(alt, neu)):
                raise MarkdownCraftFehler("existiert_schon", f"Den Bereich '{name}' gibt es schon. Es wurde nichts umbenannt.")
            try:
                os.rename(alt, neu)
            except OSError as fehler:
                raise aus_os_fehler(fehler) from fehler
            self._ordnernamen[bereich] = name
            return BereichInfo(id=bereich, name=name)

        return await asyncio.to_thread(umbenennen)

    # ---- Bereiche im Papierkorb ----

    def _korb(self) -> Path:
        return aufloesen(self._wurzel, PAPIERKORB_ORDNER)

    async def bereich_da(self, bereich: str) -> bool:
        def pruefen() -> bool:
            self._pruefen()
            try:
                self._bereich_ordner(bereich)
            except MarkdownCraftFehler as fehler:
                if fehler.art == "bereich_weg":
                    return False
                raise
            return True

        return await asyncio.to_thread(pruefen)

    async def bereich_folgen(self, bereich: str) -> BereichFolgen:
        def folgen() -> BereichFolgen:
            ordner = self._bereich_ordner(bereich)
            return BereichFolgen(ort=str(ordner), papierkorb_art="ordner", papierkorb_ort=str(self._wurzel / PAPIERKORB_ORDNER))

        return await asyncio.to_thread(folgen)

    async def bereich_in_papierkorb(self, bereich: str) -> BereichImPapierkorb:
        def wegwerfen() -> BereichImPapierkorb:
            ordner = self._bereich_ordner(bereich)
            stempel = papierkorb_stempel()
            fach = _freies_fach(self._korb(), stempel)
            ziel = fach / ordner.name
            try:
                fach.mkdir(parents=True)
                os.rename(ordner, ziel)  # atomar im selben Dateisystem, die Kennung wandert mit
            except OSError as fehler:
                with contextlib.suppress(OSError):
                    fach.rmdir()
                raise aus_os_fehler(fehler) from fehler
            self._ordnernamen.pop(bereich, None)
            self._bekannt.pop(bereich, None)
            return BereichImPapierkorb(id=bereich, name=ordner.name, geloescht=stempel_zeit(stempel) or 0, ort=str(ziel))

        return await asyncio.to_thread(wegwerfen)

    def _im_papierkorb(self) -> list[BereichImPapierkorb]:
        self._pruefen()
        korb = self._korb()
        if not korb.is_dir():
            return []
        gefunden: list[BereichImPapierkorb] = []
        for fach in sorted(korb.iterdir()):
            if not fach.is_dir() or fach.is_symlink():
                continue
            for ordner in sorted(fach.iterdir()):
                if not ordner.is_dir() or ordner.is_symlink():
                    continue
                kennung = self._kennung_aus(ordner)
                if kennung is None:
                    continue
                zeit = stempel_zeit(fach.name) or ordner.stat().st_mtime_ns // 1_000_000
                gefunden.append(BereichImPapierkorb(id=kennung, name=ordner.name, geloescht=zeit, ort=str(ordner)))
        return sorted(gefunden, key=lambda b: -b.geloescht)

    async def bereiche_im_papierkorb(self) -> list[BereichImPapierkorb]:
        return await asyncio.to_thread(self._im_papierkorb)

    async def bereich_wiederherstellen(self, bereich: str) -> BereichInfo:
        def zurueck() -> BereichInfo:
            eintrag = next((b for b in self._im_papierkorb() if b.id == bereich), None)
            if eintrag is None:
                raise MarkdownCraftFehler(
                    "nicht_gefunden", f"Diesen Bereich gibt es im Papierkorb von {self.name} nicht mehr. Es hat sich nichts geändert."
                )
            self._bereiche_einlesen()
            if bereich in self._ordnernamen:
                raise MarkdownCraftFehler("existiert_schon", f"Den Bereich gibt es in {self.name} schon. Es hat sich nichts geändert.")
            quelle = Path(eintrag.ort)
            name = freier_name(eintrag.name, (p.name for p in self._wurzel.iterdir()))
            try:
                os.rename(quelle, self._wurzel / name)
            except OSError as fehler:
                raise aus_os_fehler(fehler) from fehler
            with contextlib.suppress(OSError):
                quelle.parent.rmdir()  # das leere Fach des Papierkorbs, ein eigener Verwaltungsordner
            self._ordnernamen[bereich] = name
            return BereichInfo(id=bereich, name=name)

        return await asyncio.to_thread(zurueck)

    # ---- Inhalte ----

    def _pfad(self, bereich: str, pfad: str) -> Path:
        return aufloesen(self._bereich_ordner(bereich), pfad)

    async def baum(self, bereich: str) -> list[Eintrag]:
        def lesen() -> list[Eintrag]:
            return sorted(_einlesen(self._bereich_ordner(bereich)).values(), key=lambda e: e.pfad)

        return await asyncio.to_thread(lesen)

    def _fassung(self, ziel: Path, pfad: str) -> str | None:
        try:
            info = ziel.stat()
        except (FileNotFoundError, NotADirectoryError):
            return None
        except OSError as fehler:
            raise aus_os_fehler(fehler, pfad) from fehler
        if os.path.isdir(ziel):
            raise MarkdownCraftFehler("existiert_schon", f"Unter '{pfad}' liegt ein Ordner, keine Datei.", pfad)
        return fassung_aus(info)

    async def fassung(self, bereich: str, pfad: str) -> str | None:
        return await asyncio.to_thread(lambda: self._fassung(self._pfad(bereich, pfad), pfad))

    async def art(self, bereich: str, pfad: str) -> Literal["datei", "ordner"] | None:
        ziel = self._pfad(bereich, pfad)

        def pruefen() -> Literal["datei", "ordner"] | None:
            if os.path.isdir(ziel):
                return "ordner"
            return "datei" if os.path.lexists(ziel) else None

        return await asyncio.to_thread(pruefen)

    async def lesen(self, bereich: str, pfad: str) -> Gelesen | None:
        def lesen() -> Gelesen | None:
            ziel = self._pfad(bereich, pfad)
            if self._fassung(ziel, pfad) is None:
                return None
            try:
                with open(ziel, "rb") as datei:
                    info = os.fstat(datei.fileno())
                    return Gelesen(daten=datei.read(), fassung=fassung_aus(info))
            except FileNotFoundError:
                return None
            except OSError as fehler:
                raise aus_os_fehler(fehler, pfad) from fehler

        return await asyncio.to_thread(lesen)

    async def lesen_stueck(self, bereich: str, pfad: str, laenge: int, start: int = 0) -> GelesenesStueck | None:
        def lesen() -> GelesenesStueck | None:
            ziel = self._pfad(bereich, pfad)
            if self._fassung(ziel, pfad) is None:
                return None
            try:
                with open(ziel, "rb") as datei:
                    info = os.fstat(datei.fileno())
                    datei.seek(start)
                    return GelesenesStueck(daten=datei.read(laenge), fassung=fassung_aus(info), groesse=info.st_size)
            except FileNotFoundError:
                return None
            except OSError as fehler:
                raise aus_os_fehler(fehler, pfad) from fehler

        return await asyncio.to_thread(lesen)

    async def schreiben(self, bereich: str, pfad: str, daten: bytes, erwartet: str | None) -> str:
        def schreiben() -> str:
            ziel = self._pfad(bereich, pfad)
            if self._fassung(ziel, pfad) != erwartet:
                raise StandVeraltet(pfad)
            try:
                ziel.parent.mkdir(parents=True, exist_ok=True)
                zwischen = ziel.parent / f"{ZWISCHEN_VORSILBE}{uuid.uuid4().hex}"
                try:
                    zwischen.write_bytes(daten)
                    os.replace(zwischen, ziel)
                finally:
                    zwischen.unlink(missing_ok=True)
                fassung = fassung_aus(ziel.stat())
            except OSError as fehler:
                raise aus_os_fehler(fehler, pfad) from fehler
            self._auffrischen(bereich, pfad)
            return fassung

        return await asyncio.to_thread(schreiben)

    async def ordner_anlegen(self, bereich: str, pfad: str) -> None:
        def anlegen() -> None:
            ziel = self._pfad(bereich, pfad)
            if os.path.lexists(ziel):
                raise MarkdownCraftFehler("existiert_schon", f"'{pfad}' gibt es schon. Es wurde nichts angelegt.", pfad)
            try:
                ziel.mkdir(parents=True)
            except OSError as fehler:
                raise aus_os_fehler(fehler, pfad) from fehler
            self._auffrischen(bereich, pfad)

        await asyncio.to_thread(anlegen)

    def _quelle_und_ziel(self, bereich: str, von: str, nach: str) -> tuple[Path, Path]:
        if liegt_in(nach, von):
            raise MarkdownCraftFehler("ungueltiger_name", f"'{nach}' liegt in '{von}' selbst. Es wurde nichts geändert.", nach)
        quelle = self._pfad(bereich, von)
        if not os.path.lexists(quelle):
            raise MarkdownCraftFehler("nicht_gefunden", f"'{von}' gibt es nicht mehr. Es hat sich nichts geändert.", von)
        return quelle, self._pfad(bereich, nach)

    def _verschieben(self, bereich: str, von: str, nach: str) -> None:
        quelle, ziel = self._quelle_und_ziel(bereich, von, nach)
        nur_schreibweise = von.lower() == nach.lower() and os.path.lexists(ziel) and os.path.samefile(quelle, ziel)
        if os.path.lexists(ziel) and not nur_schreibweise:
            raise MarkdownCraftFehler("existiert_schon", f"'{nach}' gibt es schon. Es wurde nichts verschoben.", nach)
        try:
            ziel.parent.mkdir(parents=True, exist_ok=True)
            os.rename(quelle, ziel)
        except OSError as fehler:
            raise aus_os_fehler(fehler, von) from fehler
        self._auffrischen(bereich, von)
        self._auffrischen(bereich, nach)

    async def verschieben(self, bereich: str, von: str, nach: str) -> None:
        await asyncio.to_thread(self._verschieben, bereich, von, nach)

    async def kopieren(self, bereich: str, von: str, nach: str) -> None:
        def kopieren() -> None:
            quelle, ziel = self._quelle_und_ziel(bereich, von, nach)
            if os.path.lexists(ziel):
                raise MarkdownCraftFehler("existiert_schon", f"'{nach}' gibt es schon. Es wurde nichts kopiert.", nach)
            try:
                ziel.parent.mkdir(parents=True, exist_ok=True)
                if quelle.is_dir():
                    shutil.copytree(quelle, ziel, symlinks=True, ignore=shutil.ignore_patterns(KLARTEXT_ORDNER))
                else:
                    shutil.copy2(quelle, ziel)
            except OSError as fehler:
                raise aus_os_fehler(fehler, von) from fehler
            self._auffrischen(bereich, nach)

        await asyncio.to_thread(kopieren)

    async def papierkorb(self, bereich: str, pfad: str) -> None:
        def wegwerfen() -> None:
            if liegt_in(pfad, KLARTEXT_ORDNER):
                raise MarkdownCraftFehler("ungueltiger_name", f"'{pfad}' gehört zu MarkdownCraft selbst.", pfad)
            if not os.path.lexists(self._pfad(bereich, pfad)):
                raise MarkdownCraftFehler("nicht_gefunden", f"'{pfad}' gibt es nicht mehr. Es hat sich nichts geändert.", pfad)
            stempel = papierkorb_stempel()
            nummer = 0
            while True:
                ziel = verbinden(PAPIERKORB_ORDNER, stempel if nummer == 0 else f"{stempel}-{nummer}", pfad)
                if not os.path.lexists(self._pfad(bereich, ziel)):
                    break
                nummer += 1
            self._verschieben(bereich, pfad, ziel)

        await asyncio.to_thread(wegwerfen)

    async def verdraengt_ablegen(self, bereich: str, pfad: str, daten: bytes) -> str:
        """Wie ein gelöschtes Element: `<bereich>/.klartext/papierkorb/<zeitstempel>/<pfad>`; der Abgleich sieht es nie."""

        def ablegen() -> str:
            stempel = papierkorb_stempel()
            nummer = 0
            while True:
                ziel = verbinden(PAPIERKORB_ORDNER, stempel if nummer == 0 else f"{stempel}-{nummer}", pfad)
                if not os.path.lexists(self._pfad(bereich, ziel)):
                    break
                nummer += 1
            datei = self._pfad(bereich, ziel)
            try:
                datei.parent.mkdir(parents=True, exist_ok=True)
                datei.write_bytes(daten)
            except OSError as fehler:
                raise aus_os_fehler(fehler, pfad) from fehler
            return ziel

        return await asyncio.to_thread(ablegen)

    # ---- Bekannter Stand und Änderungen von außen ----

    def _stand(self, bereich: str) -> dict[str, _Bekannt]:
        return {p: _Bekannt(e.art == "ordner", e.fassung) for p, e in _einlesen(self._bereich_ordner(bereich)).items()}

    def _auffrischen(self, bereich: str, pfad: str) -> None:
        """Nach einem eigenen Schreibvorgang: den bekannten Stand für `pfad` (samt Inhalt und Elternordnern) nachführen."""
        if liegt_in(pfad, KLARTEXT_ORDNER):
            return
        bekannt = self._bekannt.get(bereich)
        if bekannt is None:
            return  # der erste Abgleich liest ohnehin alles ein
        for p in [p for p in bekannt if liegt_in(p, pfad)]:
            del bekannt[p]
        ordner = self._bereich_ordner(bereich)
        ziel = aufloesen(ordner, pfad)
        if not os.path.lexists(ziel):
            return
        if ziel.is_dir():
            bekannt[pfad] = _Bekannt(True, None)
            for p, e in _einlesen(ziel).items():
                bekannt[verbinden(pfad, p)] = _Bekannt(e.art == "ordner", e.fassung)
        else:
            bekannt[pfad] = _Bekannt(False, fassung_aus(ziel.stat()))
        oben = eltern(pfad)
        while oben:
            bekannt[oben] = _Bekannt(True, None)
            oben = eltern(oben)

    async def aenderungen_folgen(self, bereich: str) -> AsyncIterator[object]:
        while True:
            yield None
            await asyncio.sleep(self._abfrage_s)

    async def abgleichen(self, bereich: str, anstoss: object) -> list[AenderungVonAussen]:
        def vergleichen() -> list[AenderungVonAussen]:
            jetzt = self._stand(bereich)
            vorher = self._bekannt.get(bereich)
            self._bekannt[bereich] = jetzt
            if vorher is None:
                return []
            neu = _nur_oberste([p for p in jetzt if p not in vorher])
            weg = _nur_oberste([p for p in vorher if p not in jetzt])
            geaendert = sorted(
                p for p, b in jetzt.items() if p in vorher and not b.ordner and b.fassung != vorher[p].fassung
            )
            return (
                [AenderungVonAussen(art="neu", pfad=p) for p in neu]
                + [AenderungVonAussen(art="geaendert", pfad=p) for p in geaendert]
                + [AenderungVonAussen(art="entfernt", pfad=p) for p in weg]
            )

        return await asyncio.to_thread(vergleichen)
