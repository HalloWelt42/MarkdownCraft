"""Protokoll der Zugriffe anderer Programme, ohne Inhalte: Zeit, Schlüssel (Kennung und Name), Vorgang, Bereich, Pfad
und Ergebnis (HTTP-Status). Nie Texte, Suchwörter, Schlüsselwerte oder Absender. Eine JSON-Zeile je Zugriff, je Monat
eine Datei im Datenordner des Dienstes (`zugang/protokoll/2026-12.jsonl`, Rechte 600). Der Dienst löscht nichts davon;
alte Monate entfernt nur, wer den Dienst betreibt."""

from __future__ import annotations

import logging
import os
from collections import deque
from datetime import UTC, datetime
from pathlib import Path

from pydantic import BaseModel, Field, ValidationError

log = logging.getLogger(__name__)


class Zugriff(BaseModel):
    zeit: datetime = Field(default_factory=lambda: datetime.now(UTC))
    schluessel: str | None = None
    """Kennung des Schlüssels; fehlt bei einem unbekannten Schlüssel."""
    name: str | None = None
    vorgang: str
    """Was das Programm wollte, etwa `seite_lesen`, oder `abgewiesen` bei einem ungültigen Schlüssel."""
    bereich: str | None = None
    pfad: str | None = None
    status: int


class Zugriffsprotokoll:
    def __init__(self, ordner: Path) -> None:
        self._ordner = ordner

    def _datei(self, zeit: datetime) -> Path:
        return self._ordner / f"{zeit:%Y-%m}.jsonl"

    def eintragen(self, zugriff: Zugriff) -> None:
        datei = self._datei(zugriff.zeit)
        try:
            self._ordner.mkdir(parents=True, exist_ok=True)
            neu = not datei.exists()
            with datei.open("a", encoding="utf-8") as f:
                f.write(zugriff.model_dump_json(exclude_none=True) + "\n")
            if neu:
                os.chmod(datei, 0o600)
        except OSError as fehler:
            log.warning("Zugriff nicht im Protokoll: %s", fehler)

    def letzte(self, anzahl: int) -> list[Zugriff]:
        """Die neuesten Einträge zuerst, über Monatsgrenzen hinweg; unlesbare Zeilen fallen weg."""
        ergebnis: list[Zugriff] = []
        dateien = sorted(self._ordner.glob("*.jsonl"), reverse=True) if self._ordner.exists() else []
        for datei in dateien:
            try:
                with datei.open("r", encoding="utf-8") as f:
                    zeilen = deque(f, maxlen=anzahl - len(ergebnis))
            except OSError:
                continue
            for zeile in reversed(zeilen):
                try:
                    ergebnis.append(Zugriff.model_validate_json(zeile))
                except ValidationError:
                    continue
            if len(ergebnis) >= anzahl:
                break
        return ergebnis
