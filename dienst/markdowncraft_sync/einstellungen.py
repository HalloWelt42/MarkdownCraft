"""Einstellungen des Dienstes: alles kommt aus Umgebungsvariablen mit der Vorsilbe MARKDOWNCRAFT_ (oder aus .env)."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Annotated

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


#: Sprachen der Texterkennung als BCP-47-Kennungen (etwa de-DE), höchstens vier je Auftrag
SPRACHE = re.compile(r"^[a-z]{2,3}(-[A-Z][a-z]{3})?(-[A-Z]{2})?$")
SPRACHEN_HOECHSTENS = 4


def sprachen_aus(roh: str) -> list[str] | None:
    """Sprachen aus einer Liste mit Kommas; None, wenn sie nicht passen."""
    sprachen = [s.strip() for s in roh.split(",") if s.strip()]
    if not sprachen or len(sprachen) > SPRACHEN_HOECHSTENS or not all(SPRACHE.match(s) for s in sprachen):
        return None
    return sprachen


class Einstellungen(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="MARKDOWNCRAFT_", env_file=".env", extra="ignore")

    # Netz
    adresse: str = Field("0.0.0.0", description="Adresse, an der der Dienst lauscht")
    port: int = Field(8597, ge=1, le=65535)
    cors_urspruenge: Annotated[list[str], NoDecode] = Field(
        default_factory=list, description="Erlaubte Ursprünge für Browser, durch Komma getrennt"
    )
    abschalten_s: float = Field(5, ge=0, description="Wartezeit für offene Verbindungen beim Beenden")

    # Eigene Daten des Dienstes (Ereignisprotokolle je Bereich)
    daten_ordner: Path = Field(Path("daten"), description="Ordner für Ereignisprotokolle und Sendungsbücher")
    ereignisse_behalten: int = Field(1000, ge=10, description="So viele Ereignisse je Bereich liefert seit nach")
    herzschlag_s: float = Field(15, gt=0, description="Abstand der Herzschläge im Ereignisstrom")
    sendungen_behalten_tage: float = Field(
        30, gt=0, description="So lange erkennt der Dienst ein Senden wieder, das er schon geschrieben hat"
    )

    # Speicher Cloud (eingerichtet, wenn Adresse und Schlüssel gesetzt sind)
    cloud_adresse: str = Field("", description="Adresse der Cloud, etwa https://cloud.example.org")
    cloud_schluessel: SecretStr = Field(SecretStr(""), description="App-Schlüssel der App MarkdownCraft")
    cloud_name: str = Field("Cloud", description="Anzeigename des Speichers")
    cloud_geduld_s: float = Field(10, ge=0, description="So lange wartet ein Aufruf auf eine fehlende Cloud")

    # Speicher NAS (eingerichtet, wenn der Ordner gesetzt ist)
    nas_ordner: Path | None = Field(None, description="Eingehängter Ordner auf dem NAS")
    nas_name: str = Field("NAS", description="Anzeigename des Speichers")
    nas_abfrage_s: float = Field(5, gt=0, description="Abstand der Abfragen nach Änderungen von außen")
    nas_muss_eingehaengt_sein: bool = Field(
        True, description="Nur nutzen, wenn unter dem Ordner wirklich etwas eingehängt ist (sonst landet alles lokal)"
    )

    # Anbindung CodeSandbox (Code ausführen): eingerichtet mit Adresse und dem Schlüssel der Cloud
    codesandbox_adresse: str = Field("", description="Adresse der CodeSandbox; leer heißt: Code ausführen ist aus")
    codesandbox_zeitgrenze_s: float = Field(30, gt=0, description="So lange darf ein Lauf samt Antwort dauern")
    codesandbox_pruefen_s: float = Field(5, gt=0, description="So lange wartet die Prüfung der Erreichbarkeit")

    # KiZentrale: KI-Dienste im Heimnetz, angemeldet mit dem Schlüssel der Anwendung MarkdownCraft
    kizentrale_adresse: str = Field("", description="Adresse der KiZentrale, etwa https://kizentrale.example.org; leer heißt: kein Umsetzen von Handschrift")
    kizentrale_schluessel: SecretStr = Field(SecretStr(""), description="Schlüssel der Anwendung MarkdownCraft in der KiZentrale (Fähigkeiten handschrift_erkennen, bild_erkennen, uebersetzen, text und bild_beschreiben)")
    # Handschrift erkennen: beide Fristen zusammen unter der Frist der Geräte (60 s je Antwort)
    handschrift_zeitgrenze_s: float = Field(
        40, gt=0, description="So lange darf ein Auftrag mit dem Bildmodell dauern; danach liest nur die Strich-Erkennung des Systems"
    )
    handschrift_nachlesen_s: float = Field(15, gt=0, description="So lange darf das Nachlesen nur mit der Strich-Erkennung des Systems dauern")
    handschrift_pruefen_s: float = Field(5, gt=0, description="So lange wartet die Prüfung der Erreichbarkeit der KiZentrale")
    handschrift_hoechstens_mb: float = Field(
        12, gt=0, description="Größter Auftrag des Schreibfelds (Striche als JSON); größere werden ungelesen abgewiesen (413)"
    )
    handschrift_vorrang: str = Field(
        "", description="Bei beiden Erkennern: wessen Lesart gilt (system oder bildmodell); leer heißt: die Vorgabe des Dienstes"
    )
    handschrift_bildmodell: str = Field("", description="Bildmodell der KiZentrale für den Bildweg; leer heißt: die Vorgabe des Dienstes")
    # Texterkennung (Stufe E): Text gescannter Seiten über den Dienst bild-erkennen der KiZentrale
    texterkennung_zeitgrenze_s: float = Field(45, gt=0, description="So lange darf das Lesen einer Seite samt Antwort dauern (unter der Frist der Geräte)")
    texterkennung_pruefen_s: float = Field(5, gt=0, description="So lange wartet die Prüfung der Erreichbarkeit der KiZentrale")
    texterkennung_hoechstens_mb: float = Field(32, gt=0, description="Größtes Bild einer Seite; größere werden ungelesen abgewiesen (413)")
    texterkennung_sprachen: str = Field("de-DE,en-US", description="Sprachen der Texterkennung in ihrer Reihenfolge, durch Komma getrennt (höchstens vier)")

    # Übersetzen: Modelle der KiZentrale mit der Fähigkeit uebersetzen, nur im Heimnetz
    uebersetzen_zeitgrenze_s: float = Field(
        110, gt=0, description="So lange darf ein Auftrag zum Übersetzen samt Laden des Modells dauern"
    )
    uebersetzen_pruefen_s: float = Field(5, gt=0, description="So lange wartet die Prüfung der Erreichbarkeit der KiZentrale")
    # Bildnamen: ein Bildmodell der KiZentrale schlägt Namen für gemalte Bilder vor
    bildnamen_modelle: str = Field(
        "meta/muse-glimmer-1.5,zai-org/glm-4.6v-flash", description="Bildmodelle der KiZentrale in der gewünschten Reihenfolge, durch Komma getrennt; das zweite ist der Ersatz"
    )
    bildnamen_zeitgrenze_s: float = Field(110, gt=0, description="So lange darf ein Vorschlag samt Laden des Modells dauern")
    bildnamen_pruefen_s: float = Field(5, gt=0, description="So lange wartet die Prüfung der Erreichbarkeit der KiZentrale")
    bildnamen_hoechstens_mb: float = Field(8, gt=0, description="Größtes Bild; das Gerät schickt es verkleinert")
    # Vorlesen: die Vertonung spricht mit ihren Stimmen, angemeldet mit dem App-Schlüssel der Cloud
    vertonung_adresse: str = Field("", description="Adresse der Vertonung, etwa https://stimme.example.org; leer heißt: kein Vorlesen und keine Tonnotizen")
    vorlesen_zeitgrenze_s: float = Field(120, gt=0, description="So lange darf ein Stück vom Auftrag bis zum letzten Satz dauern")
    vorlesen_pruefen_s: float = Field(5, gt=0, description="So lange wartet die Prüfung der Erreichbarkeit der Vertonung")
    vorlesen_stimmen_s: float = Field(
        60, gt=0, description="So lange darf die Liste der Stimmen dauern; den Katalog fragt die Vertonung beim Sprachmodell, das hinter anderen Aufträgen wartet"
    )

    # Tonnotizen: Aufnahmen und Text aus der Vertonung, dieselbe Adresse und derselbe Schlüssel wie beim Vorlesen
    tonnotizen_zeitgrenze_s: float = Field(30, gt=0, description="So lange darf eine Liste, ein Text oder eine Änderung dauern")
    tonnotizen_hochladen_s: float = Field(300, gt=0, description="So lange darf eine Aufnahme beim Hochladen oder Vorbereiten zum Abspielen stocken")
    tonnotizen_hoechstens_mb: float = Field(500, gt=0, description="Größte Aufnahme, die der Dienst an die Vertonung weitergibt; größere bleiben auf dem Gerät (413)")

    # Linkvorschau und Kartenbilder: Abrufe außerhalb des Heimnetzes, nur auf ausdrücklichen Wunsch
    linkvorschau: bool = Field(True, description="Vorschauen von Links holen; aus heißt: kein Abruf fremder Seiten")
    karte_kacheln: str = Field(
        "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
        description="Kachelquelle für Kartenbilder mit {z}, {x} und {y}; leer heißt: keine Kartenbilder",
    )
    karte_vermerk: str = Field("© OpenStreetMap-Mitwirkende", description="Pflichtvermerk der Kachelquelle am Bild")
    karte_breite: int = Field(640, ge=128, le=1280, description="Breite eines Kartenbilds in Pixeln")
    karte_hoehe: int = Field(320, ge=128, le=1024, description="Höhe eines Kartenbilds in Pixeln")
    karte_zeitgrenze_s: float = Field(
        40, gt=0, description="So lange darf ein ganzes Kartenbild samt aller Kacheln dauern; unter der Frist der Geräte (60 s)"
    )
    abruf_kennung: str = Field(
        "", description="User-Agent der Abrufe; leer heißt MarkdownCraft-Sync/<Version>, gern mit Kontaktadresse ergänzen"
    )
    abruf_zeitgrenze_s: float = Field(10, gt=0, description="So lange darf ein Abruf samt Umleitungen dauern")
    abruf_umleitungen: int = Field(3, ge=0, le=10, description="So vielen Umleitungen folgt ein Abruf höchstens")
    abruf_seite_hoechstens_kb: int = Field(1024, ge=16, description="So viel einer Seite wird höchstens gelesen")
    abruf_bild_hoechstens_mb: float = Field(5, gt=0, description="Größtes Bild, das noch verkleinert wird")
    vorschau_bildbreite: int = Field(640, ge=64, le=1600, description="Breite, auf die Vorschaubilder verkleinert werden")

    # Bilder aus dem Netz: Der Dienst holt ein Bild für den Browser, gespeichert wird es im Gerät
    netzbild: bool = Field(True, description="Bilder aus dem Netz für den Browser holen (Bei der Seite speichern in der Bildleiste), aus schaltet es im Browser ab")
    netzbild_hoechstens_mb: float = Field(25, gt=0, description="Größtes Bild, das der Dienst aus dem Netz holt")
    netzbild_zeitgrenze_s: float = Field(
        30, gt=0, description="So lange darf ein Bild samt Umleitungen dauern; unter der Frist der Geräte (60 s)"
    )

    # Schulferien für den Notizkalender: fragt den freien Dienst OpenHolidays nach Bundesland und Zeitraum
    schulferien_adresse: str = Field(
        "https://openholidaysapi.org", description="Adresse von OpenHolidays; leer schaltet die Schulferien im Notizkalender ab"
    )

    # Pinnwand: Kartenkennungen wie TRI-4 in Kommentaren werden zum Link auf die Karte
    pinnwand_adresse: str = Field("", description="Adresse der Pinnwand, etwa https://pinnwand.example.org; leer heißt: Kennungen bleiben Text")
    pinnwand_pruefen_s: float = Field(5, gt=0, description="So lange wartet die Prüfung der Erreichbarkeit")

    # Karten aus eigenen Diensten: Suche, Angaben und Vorschaubild, angemeldet mit dem App-Schlüssel der
    # Cloud (MARKDOWNCRAFT_CLOUD_SCHLUESSEL); der Proxy vor Videoarchiv lässt ihn durch, Bildarchiv nimmt ihn an
    videoarchiv_adresse: str = Field("", description="Adresse von Videoarchiv, etwa https://tube.example.org; leer heißt: keine Karten aus Videoarchiv")
    bildarchiv_adresse: str = Field("", description="Adresse von Bildarchiv, etwa https://bilder.example.org; leer heißt: keine Karten aus Bildarchiv")
    bildarchiv_sammlung: str = Field(
        "Malerei", min_length=1, max_length=80, description="Sammlung in Bildarchiv, in die MarkdownCraft Bilder aus der Malerei legt; entsteht beim ersten Ablegen"
    )
    bildarchiv_original_hoechstens_mb: float = Field(60, gt=0, description="Größtes Bild, das zwischen Malerei und Bildarchiv wandert; Bildarchiv nimmt bis 60 MB")
    bildarchiv_original_zeitgrenze_s: float = Field(50, gt=0, description="So lange darf Ablegen oder Holen eines Bilds dauern; unter der Frist der Geräte (60 s)")
    cloud_dateien: bool = Field(
        True, description="Dateien der Cloud als Karte; braucht dort die Freigabe 'Alles lesen' für den Zugang MarkdownCraft"
    )
    karten_zeitgrenze_s: float = Field(15, gt=0, description="So lange darf eine Suche oder ein Abruf für eine Karte bei einem Dienst dauern")
    karten_pruefen_s: float = Field(5, gt=0, description="So lange wartet die Prüfung der Erreichbarkeit eines Dienstes für Karten")
    karten_bild_hoechstens_mb: float = Field(
        25, gt=0, description="Größtes Bild (etwa ein Foto in der Cloud), das MarkdownCraft für eine Karte verkleinert; größere bekommen ein Symbol"
    )
    # Die Cloud liefert noch kein kleines Bild: Für jeden Treffer liest MarkdownCraft die ganze Datei.
    karten_suchbild_hoechstens_mb: float = Field(
        5, gt=0, description="Größtes Bild, aus dem die Suche ein kleines Bild macht; größere Treffer zeigen ein Symbol"
    )
    karten_original_hoechstens_mb: float = Field(50, gt=0, description="Größtes Bild, das MarkdownCraft aus Bildarchiv in voller Größe in eine Seite legt")
    karten_suchbilder_gleichzeitig: int = Field(2, ge=1, le=10, description="So viele kleine Bilder der Suche holt MarkdownCraft je Dienst höchstens gleichzeitig")

    # Buchseiten aus BücherFreunde ausfüllen: Speicher und Anbindung, angemeldet mit dem App-Schlüssel der Cloud
    buecherfreunde_adresse: str = Field("", description="Adresse von BücherFreunde, etwa https://buecher.example.org; leer heißt: keine Buchseiten")
    buecherfreunde_name: str = Field("Buchseiten", description="Name des Bereichs mit den Buchseiten")
    buecherfreunde_abfrage_s: float = Field(5, gt=0, description="Takt, in dem der Dienst nach neuen und geänderten Buchseiten fragt")
    buecherfreunde_zeitgrenze_s: float = Field(40, gt=0, description="So lange darf ein Blatt oder ein Seitenbild dauern; ein Buch kommt manchmal erst aus der Cloud")
    buecherfreunde_pruefen_s: float = Field(5, gt=0, description="So lange wartet der Aufbau der Verbindung")

    # PDF-Satz: große Seiten und Tablet und Telefon
    pdf_satz: bool = Field(True, description="PDF setzen; aus heißt: die Geräte setzen PDF selbst")
    pdf_hoechstens_mb: float = Field(200, gt=0, description="Größtes Satzpaket (Text, Bilder, Schriften), das angenommen wird")
    pdf_zeitgrenze_s: float = Field(
        50, gt=0, description="So lange darf ein Satz dauern; unter der Frist der App (60 s je Antwort) und vorgeschalteter Dienste"
    )
    pdf_gleichzeitig: int = Field(1, ge=1, le=8, description="So viele Sätze laufen höchstens gleichzeitig (Speicher des Pi)")
    pdf_speicher_mb: float = Field(
        4096, gt=0, description="So viel Speicher (Adressraum) darf ein Satz belegen, dann endet er; gilt unter Linux, also auf dem Pi"
    )

    # Zugang für andere Programme: Schlüssel unter <daten_ordner>/zugang, Wege /api/v1/programme und /api/v1/mcp
    zugang_je_minute: int = Field(120, ge=1, description="So viele Anfragen darf ein Schlüssel je Minute stellen, dann 429")
    zugang_fehlversuche: int = Field(
        30, ge=1, description="So viele Anfragen mit ungültigem Schlüssel nimmt der Dienst in zehn Minuten an, dann 429"
    )
    zugang_treffer_hoechstens: int = Field(50, ge=1, le=500, description="So viele Treffer liefert eine Suche höchstens")
    zugang_anhang_hoechstens_mb: float = Field(
        25, gt=0, description="Größter Anhang, den ein Programm ablegt; größere weist der Dienst ungelesen ab (413)"
    )
    oberflaeche_adresse: str = Field(
        "", description="Adresse der App, etwa https://markdowncraft.example.org; leer heißt: Abschnitte nennen nur den Pfad der Adresse"
    )
    anhang_ordner: str = Field(
        "assets", description="Regel für Anhangordner wie in der App (etwa assets oder {seite}.assets), die der Seitenbaum ausblendet"
    )

    # Schreiben und Folgen
    hoechste_dateigroesse_mb: float = Field(100, gt=0, description="Größte Datei, die angenommen wird")
    schreib_versuche: int = Field(5, ge=1, description="Versuche, wenn sich eine Datei beim Schreiben gerade ändert")
    folgen_wiederholen_s: float = Field(10, gt=0, description="Wartezeit, bis das Folgen nach einem Abbruch neu beginnt")
    zustand_merken_s: float = Field(30, ge=0, description="So lange gilt die letzte Prüfung der Erreichbarkeit")

    @field_validator("cors_urspruenge", mode="before")
    @classmethod
    def _komma_liste(cls, wert: object) -> object:
        if isinstance(wert, str):
            return [teil.strip() for teil in wert.split(",") if teil.strip()]
        return wert

    @field_validator("karte_kacheln", "karte_vermerk", "abruf_kennung")
    @classmethod
    def _getrimmt(cls, wert: str) -> str:
        return wert.strip()

    @field_validator("texterkennung_sprachen")
    @classmethod
    def _texterkennung_sprachen(cls, wert: str) -> str:
        if sprachen_aus(wert) is None:
            raise ValueError("Sprachen als Kennungen mit Komma, etwa de-DE,en-US (höchstens vier)")
        return wert

    @field_validator("handschrift_vorrang")
    @classmethod
    def _vorrang(cls, wert: str) -> str:
        wert = wert.strip()
        if wert not in ("", "system", "bildmodell"):
            raise ValueError("MARKDOWNCRAFT_HANDSCHRIFT_VORRANG ist system, bildmodell oder leer")
        return wert

    @field_validator(
        "cloud_adresse", "codesandbox_adresse", "kizentrale_adresse", "videoarchiv_adresse", "bildarchiv_adresse", "pinnwand_adresse", "buecherfreunde_adresse",
        "vertonung_adresse", "oberflaeche_adresse"
    )
    @classmethod
    def _ohne_schraegstrich(cls, wert: str) -> str:
        return wert.strip().rstrip("/")

    @field_validator("nas_ordner", mode="before")
    @classmethod
    def _leer_ist_aus(cls, wert: object) -> object:
        return None if isinstance(wert, str) and not wert.strip() else wert

    @property
    def cloud_eingerichtet(self) -> bool:
        return bool(self.cloud_adresse and self.cloud_schluessel.get_secret_value())

    @property
    def buecherfreunde_eingerichtet(self) -> bool:
        return bool(self.buecherfreunde_adresse and self.cloud_schluessel.get_secret_value())

    @property
    def hoechste_dateigroesse(self) -> int:
        return int(self.hoechste_dateigroesse_mb * 1024 * 1024)

    @property
    def zugang_anhang_hoechstens(self) -> int:
        return int(min(self.zugang_anhang_hoechstens_mb * 1024 * 1024, self.hoechste_dateigroesse))
