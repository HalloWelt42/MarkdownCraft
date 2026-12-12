"""Wem der Dienst bei TLS vertraut.

Die Einstellung gibt es genau einmal: `SSL_CERT_FILE` (oder `SSL_CERT_DIR`) in der Umgebung, so wie httpx sie für die
Clients der Anbindungen liest. Im Betrieb nennt sie die Zertifizierungsstelle (`deploy/compose.yml`), ohne sie gelten die üblichen
Stellen aus certifi.

Abrufe fremder Adressen (Linkvorschau, Kartenbilder, Bilder aus dem Netz) vertrauen den üblichen Stellen und dazu dieser
Einstellung: Die Zertifizierungsstelle allein ließe keine öffentliche Seite mehr zu, die üblichen Stellen allein keinen eigenen
Dienst im Heimnetz. Proxys aus der Umgebung liest der Abruf trotzdem nicht (`trust_env=False`), darum bekommt er das
Vertrauen ausdrücklich von hier.
"""

from __future__ import annotations

import ssl

import certifi
import httpx


def fuer_fremde_adressen() -> ssl.SSLContext:
    """Die Stellen der übrigen Clients des Dienstes und dazu die üblichen Stellen aus certifi."""
    kontext = httpx.create_ssl_context(trust_env=True)
    kontext.load_verify_locations(cafile=certifi.where())
    return kontext
