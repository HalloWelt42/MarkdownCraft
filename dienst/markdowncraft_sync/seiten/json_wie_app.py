"""JSON-Dateien der App (`heft.json`, Kopf einer Handschrift-Notiz, `.klartext/reihenfolge.json`) lesen wie
`JSON.parse` der App: Pythons `json` nimmt auch `NaN`, `Infinity` und `-Infinity` an, die App hält solchen Text für
unlesbar. So halten Dienst und App dieselben Dateien für unlesbar."""

from __future__ import annotations

import json


def _kein_json(wert: str) -> object:
    raise ValueError(f"{wert} gibt es in JSON nicht")


def json_objekt(text: str) -> dict[str, object] | None:
    """Das JSON-Objekt in `text`; None, wenn der Text unlesbar ist oder etwas anderes als ein Objekt enthält."""
    try:
        roh = json.loads(text, parse_constant=_kein_json)
    except ValueError:
        return None
    return roh if isinstance(roh, dict) else None
