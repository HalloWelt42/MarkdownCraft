"""Ratenbremsen für andere Programme: je Schlüssel höchstens so viele Anfragen in einem gleitenden Fenster, und für
falsche oder widerrufene Schlüssel eine gemeinsame Grenze. Die gemeinsame Grenze trifft nur Anfragen mit ungültigem
Schlüssel; ein gültiger Schlüssel kommt auch dann durch (er hängt nur an seiner eigenen Grenze). Alle Programme kommen
über denselben Proxy, darum unterscheidet der Dienst Absender nicht nach ihrer Adresse."""

from __future__ import annotations

import time
from collections import deque
from collections.abc import Callable


class Fenster:
    """Höchstens `grenze` Ereignisse je Schlüssel in `fenster_s` Sekunden."""

    def __init__(self, grenze: int, fenster_s: float, uhr: Callable[[], float] = time.monotonic) -> None:
        self.grenze, self.fenster_s, self._uhr = grenze, fenster_s, uhr
        self._zeiten: dict[str, deque[float]] = {}

    def _frisch(self, wer: str) -> deque[float]:
        q = self._zeiten.setdefault(wer, deque())
        jetzt = self._uhr()
        while q and jetzt - q[0] >= self.fenster_s:
            q.popleft()
        return q

    def warten_s(self, wer: str) -> float:
        """0, solange noch Platz ist; sonst die Sekunden, bis das älteste Ereignis herausfällt."""
        q = self._frisch(wer)
        if len(q) < self.grenze:
            return 0.0
        return max(0.0, self.fenster_s - (self._uhr() - q[0]))

    def zaehlen(self, wer: str) -> None:
        self._frisch(wer).append(self._uhr())

    def nehmen(self, wer: str) -> float:
        """Zählt das Ereignis, wenn Platz ist (0); sonst nichts gezählt und die Wartezeit."""
        warten = self.warten_s(wer)
        if warten == 0:
            self.zaehlen(wer)
        return warten
