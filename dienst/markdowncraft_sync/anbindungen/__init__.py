"""Anbindungen an andere Dienste. Neue Anbindung: Klasse nach `basis.Anbindung` und Eintrag in
`anbindungen_aus`; Liste, Prüfung und eigene Wege übernimmt `wege.anbindungs_wege`."""

from __future__ import annotations

from collections.abc import Callable

import httpx

from .. import __version__
from ..buecherfreunde import BuecherFreundeZugang
from ..einstellungen import Einstellungen
from ..vorschau.abruf import Abruf
from .basis import Anbindung, AnbindungInfo, Anbindungen
from .bildnamen import BildnamenAnbindung
from .buecherfreunde import BuecherFreunde
from .codesandbox import CodeSandbox
from .dienstkarten import Bildgrenzen, Dienstkarten
from .handschrift import Handschrift
from .bildarchiv import Bildarchiv
from .cloud_dateien import CloudDateien
from .netzbild import Netzbilder
from .pdfsatz import PdfSatz
from .pinnwand import Pinnwand
from .schulferien import Schulferien
from .texterkennung import Texterkennung
from .tonnotizen import Tonnotizen
from .videoarchiv import Videoarchiv
from .uebersetzen import Uebersetzen
from .vorlesen import Vorlesen
from .vorschauen import Kartenbilder, Linkvorschau
from .wege import anbindungs_wege

__all__ = [
    "Anbindung",
    "AnbindungInfo",
    "Anbindungen",
    "AnbindungsFabrik",
    "BuecherFreunde",
    "CodeSandbox",
    "Dienstkarten",
    "Handschrift",
    "Bildarchiv",
    "Kartenbilder",
    "CloudDateien",
    "Linkvorschau",
    "Netzbilder",
    "PdfSatz",
    "Pinnwand",
    "Schulferien",
    "Texterkennung",
    "Tonnotizen",
    "Videoarchiv",
    "Uebersetzen",
    "Vorlesen",
    "anbindungen_aus",
    "anbindungs_wege",
]

AnbindungsFabrik = Callable[[Einstellungen], list[Anbindung]]


def abruf_aus(
    e: Einstellungen, transport: httpx.AsyncBaseTransport | None = None, *, zeitgrenze_s: float | None = None
) -> Abruf:
    """Abruf fremder Adressen mit eigenem User-Agent (Nutzungsregeln der Kachelquelle) und den Grenzen der Einstellungen;
    `zeitgrenze_s` gilt statt der allgemeinen, etwa für ganze Bilder aus dem Netz."""
    return Abruf(
        kennung=e.abruf_kennung or f"MarkdownCraft-Sync/{__version__}",
        zeitgrenze_s=zeitgrenze_s if zeitgrenze_s is not None else e.abruf_zeitgrenze_s,
        umleitungen=e.abruf_umleitungen,
        transport=transport,
    )


def anbindungen_aus(e: Einstellungen, transport: httpx.AsyncBaseTransport | None = None) -> list[Anbindung]:
    """Alle Anbindungen, auch nicht eingerichtete (sie erscheinen als Karte zum Einrichten)."""
    abruf = abruf_aus(e, transport)
    return [
        CodeSandbox(
            e.codesandbox_adresse,
            e.cloud_schluessel.get_secret_value(),
            zeitgrenze_s=e.codesandbox_zeitgrenze_s,
            pruefen_s=e.codesandbox_pruefen_s,
            merken_s=e.zustand_merken_s,
            transport=transport,
        ),
        Linkvorschau(
            e.linkvorschau,
            abruf,
            seite_hoechstens=e.abruf_seite_hoechstens_kb * 1024,
            bild_hoechstens=int(e.abruf_bild_hoechstens_mb * 1024 * 1024),
            bildbreite=e.vorschau_bildbreite,
        ),
        Kartenbilder(
            e.karte_kacheln, e.karte_vermerk, breite=e.karte_breite, hoehe=e.karte_hoehe, zeitgrenze_s=e.karte_zeitgrenze_s, abruf=abruf
        ),
        Netzbilder(
            e.netzbild,
            abruf_aus(e, transport, zeitgrenze_s=e.netzbild_zeitgrenze_s),
            hoechstens=int(e.netzbild_hoechstens_mb * 1024 * 1024),
        ),
        PdfSatz(
            e.pdf_satz,
            hoechstens=int(e.pdf_hoechstens_mb * 1024 * 1024),
            zeitgrenze_s=e.pdf_zeitgrenze_s,
            gleichzeitig=e.pdf_gleichzeitig,
            speicher=int(e.pdf_speicher_mb * 1024 * 1024),
        ),
        Handschrift(
            e.kizentrale_adresse,
            e.kizentrale_schluessel.get_secret_value(),
            zeitgrenze_s=e.handschrift_zeitgrenze_s,
            nachlesen_s=e.handschrift_nachlesen_s,
            pruefen_s=e.handschrift_pruefen_s,
            hoechstens=int(e.handschrift_hoechstens_mb * 1024 * 1024),
            vorrang=e.handschrift_vorrang,
            bildmodell=e.handschrift_bildmodell,
            transport=transport,
        ),
        Texterkennung(
            e.kizentrale_adresse,
            e.kizentrale_schluessel.get_secret_value(),
            zeitgrenze_s=e.texterkennung_zeitgrenze_s,
            pruefen_s=e.texterkennung_pruefen_s,
            hoechstens=int(e.texterkennung_hoechstens_mb * 1024 * 1024),
            sprachen=e.texterkennung_sprachen,
            transport=transport,
        ),
        Uebersetzen(
            e.kizentrale_adresse,
            e.kizentrale_schluessel.get_secret_value(),
            zeitgrenze_s=e.uebersetzen_zeitgrenze_s,
            pruefen_s=e.uebersetzen_pruefen_s,
            transport=transport,
        ),
        BildnamenAnbindung(
            e.kizentrale_adresse,
            e.kizentrale_schluessel.get_secret_value(),
            modelle=e.bildnamen_modelle,
            zeitgrenze_s=e.bildnamen_zeitgrenze_s,
            pruefen_s=e.bildnamen_pruefen_s,
            hoechstens=int(e.bildnamen_hoechstens_mb * 1024 * 1024),
            transport=transport,
        ),
        Vorlesen(
            e.vertonung_adresse,
            e.cloud_schluessel.get_secret_value(),
            zeitgrenze_s=e.vorlesen_zeitgrenze_s,
            pruefen_s=e.vorlesen_pruefen_s,
            stimmen_s=e.vorlesen_stimmen_s,
            transport=transport,
        ),
        Tonnotizen(
            e.vertonung_adresse,
            e.cloud_schluessel.get_secret_value(),
            zeitgrenze_s=e.tonnotizen_zeitgrenze_s,
            hochladen_s=e.tonnotizen_hochladen_s,
            pruefen_s=e.vorlesen_pruefen_s,
            hoechstens=int(e.tonnotizen_hoechstens_mb * 1024 * 1024),
            transport=transport,
        ),
        Schulferien(e.schulferien_adresse, abruf),
        Pinnwand(e.pinnwand_adresse, pruefen_s=e.pinnwand_pruefen_s, transport=transport),
        BuecherFreunde(BuecherFreundeZugang.aus(e, transport)),
        *dienstkarten_aus(e, transport),
    ]


def dienstkarten_aus(e: Einstellungen, transport: httpx.AsyncBaseTransport | None = None) -> list[Dienstkarten]:
    """Karten aus eigenen Diensten, alle mit dem App-Schlüssel der Cloud und denselben Grenzen."""
    schluessel = e.cloud_schluessel.get_secret_value()
    bilder = Bildgrenzen(
        breite=e.vorschau_bildbreite,
        hoechstens=int(e.karten_bild_hoechstens_mb * 1024 * 1024),
        suche_hoechstens=int(e.karten_suchbild_hoechstens_mb * 1024 * 1024),
        suche_gleichzeitig=e.karten_suchbilder_gleichzeitig,
        original_hoechstens=int(e.karten_original_hoechstens_mb * 1024 * 1024),
    )
    gemeinsam = {
        "zeitgrenze_s": e.karten_zeitgrenze_s,
        "pruefen_s": e.karten_pruefen_s,
        "transport": transport,
        "bilder": bilder,
        "merken_s": e.zustand_merken_s,
    }
    return [
        Videoarchiv(e.videoarchiv_adresse, schluessel, **gemeinsam),
        CloudDateien(e.cloud_dateien, e.cloud_adresse, schluessel, **gemeinsam),
        Bildarchiv(
            e.bildarchiv_adresse,
            schluessel,
            sammlung=e.bildarchiv_sammlung,
            original_hoechstens=int(e.bildarchiv_original_hoechstens_mb * 1024 * 1024),
            original_zeitgrenze_s=e.bildarchiv_original_zeitgrenze_s,
            **gemeinsam,
        ),
    ]
