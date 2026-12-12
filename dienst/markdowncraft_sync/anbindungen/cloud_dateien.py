"""Anbindung Cloud-Dateien: Dateien der Cloud als Karte mit Name, Format, Größe und Datum.

MarkdownCraft spricht die Cloud mit seinem App-Schlüssel an (`appkern.kellerwolke`). Ohne weitere Freigabe sieht er nur
den Ordner Apps; Suche (`POST /volltext`) und Lesen beliebiger Dateien brauchen dort beim Zugang MarkdownCraft die Freigabe
"Alles lesen" (Einstellungen, Zugänge). Ob sie gesetzt ist, zeigt `GET /wurzel/kinder` (403 ohne).

Links führen in die Oberfläche der Cloud (`/dateien/<pfad>`, jeder Teil wie `encodeURIComponent`): Sie öffnet den
Ordner und zeigt die Datei. Eine Datei, die es nicht gibt oder die MarkdownCraft nicht sehen darf, beantwortet die Cloud
bewusst gleich (404 "Nicht gefunden"); ob die Freigabe fehlt, zeigt erst die Wurzel. Ein Vorschaubild gibt es
nur für Bilder bis zur Größengrenze; MarkdownCraft verkleinert sie selbst, eine Vorschau-Schnittstelle für Apps hat die
Cloud nicht.
"""

from __future__ import annotations

from urllib.parse import quote, unquote

import httpx
from appkern.kellerwolke import (
    KeinRecht,
    Kellerwolke as Cloud,
    KellerwolkeFehler as CloudFehler,
    Knoten,
    NichtErreichbar,
    NichtGefunden,
    SchluesselUngueltig,
)

from ..fehler import MarkdownCraftFehler
from ..vorschau.ablage import KartenAngaben
from .basis import AnbindungInfo
from .dienstkarten import (
    SCHLUESSEL_FEHLT,
    SEITE_BLEIBT,
    UUID_MUSTER,
    Bildgrenzen,
    Dienstkarten,
    Eintrag,
    Treffer,
    einzeilig,
    format_aus,
    pfad_nach,
)

# Der Schalter heißt in der Cloud "Darf alle Dateien dieses Kontos lesen"; "Alles lesen" steht dort erst, wenn er an ist.
ALLES_LESEN = (
    'Für Karten aus der Cloud braucht MarkdownCraft dort die Freigabe "Alles lesen". '
    'Schalt in der Cloud unter Einstellungen, Zugänge beim Zugang MarkdownCraft "Darf alle Dateien dieses Kontos lesen" ein.'
)
UNLESBAR = "Die Antwort der Cloud lässt sich nicht lesen. Bis dahin gibt es keine Karten aus der Cloud."
#: So antwortet die Cloud auf eine Datei, die es nicht gibt oder die die App nicht sehen darf (ein unbekannter Weg
#: dagegen mit "Not Found")
UNSICHTBAR = "Nicht gefunden"
#: Zeichen, die `encodeURIComponent` in der Oberfläche der Cloud stehen lässt
_WIE_IM_BROWSER = "!~*'()"


def link_teil(teil: str) -> str:
    return quote(teil, safe=_WIE_IM_BROWSER)


class CloudDateien(Dienstkarten):
    kennung = "cloud-dateien"
    name = "Cloud-Dateien"
    pfade = ("/dateien/",)
    dieser_eintrag = "Diese Datei"
    im_dienst = "in der Cloud"

    def __init__(
        self,
        an: bool,
        adresse: str,
        schluessel: str,
        *,
        zeitgrenze_s: float,
        pruefen_s: float,
        transport: httpx.AsyncBaseTransport | None = None,
        bilder: Bildgrenzen,
        merken_s: float,
    ) -> None:
        super().__init__(bilder=bilder, merken_s=merken_s)
        self._an = an
        self._adresse = adresse.strip().rstrip("/")
        self._schluessel = schluessel
        self._zeitgrenze = httpx.Timeout(zeitgrenze_s, connect=pruefen_s)
        self._transport = transport
        self._client: httpx.AsyncClient | None = None
        self._zugang: Cloud | None = None

    # ---- Zustand ----

    @property
    def adresse(self) -> str:
        return self._adresse

    @property
    def oberflaeche(self) -> str:
        return self._adresse

    @property
    def eingerichtet(self) -> bool:
        return bool(self._an and self._adresse and self._schluessel)

    def _nicht_eingerichtet(self) -> str:
        if not self._an:
            return "Abgeschaltet mit MARKDOWNCRAFT_CLOUD_DATEIEN. Schalt es im Sync-Dienst ein, dann kannst du Dateien der Cloud als Karte einfügen."
        return (
            "Nicht eingerichtet. Setz im Sync-Dienst MARKDOWNCRAFT_CLOUD_ADRESSE und MARKDOWNCRAFT_CLOUD_SCHLUESSEL, "
            "dann kannst du Dateien der Cloud als Karte einfügen."
        )

    def _fehlt_zum_holen(self) -> str | None:
        if not self._an:
            return None
        if not self._adresse:
            return "Im Sync-Dienst fehlt die Adresse der Cloud (MARKDOWNCRAFT_CLOUD_ADRESSE)"
        return SCHLUESSEL_FEHLT if not self._schluessel else None

    def zugang(self) -> Cloud:
        """Eigener Zugang ohne Geduld: Eine fehlende Cloud meldet sich sofort, statt eine Suche warten zu lassen."""
        if self._zugang is None:
            self._client = httpx.AsyncClient(timeout=self._zeitgrenze, transport=self._transport, follow_redirects=False)
            self._zugang = Cloud(self._adresse, self._schluessel, client=self._client, geduld_s=0)
        return self._zugang

    async def schliessen(self) -> None:
        if self._client is not None:
            await self._client.aclose()
        self._client = None
        self._zugang = None

    async def _pruefen(self) -> AnbindungInfo:
        zugang = self.zugang()
        try:
            await zugang.ich()
            await zugang.wurzel(anzahl=1)
        except KeinRecht:
            return self._stand(True, False, ALLES_LESEN)
        except CloudFehler as f:
            return self._stand_aus(f)
        except ValueError:
            return self._stand(True, False, UNLESBAR)
        return self._stand(True, True, "Die Cloud ist bereit. Dateien fügst du über / ein.")

    def _stand_aus(self, f: CloudFehler) -> AnbindungInfo:
        if isinstance(f, NichtErreichbar):
            return self._stand(False, False, "Die Cloud antwortet nicht. Bis dahin gibt es keine Karten aus der Cloud.")
        if isinstance(f, SchluesselUngueltig):
            return self._stand(
                True, False, "Die Cloud kennt den App-Schlüssel von MarkdownCraft nicht. Prüf MARKDOWNCRAFT_CLOUD_SCHLUESSEL im Sync-Dienst."
            )
        return self._stand(True, False, f"Die Cloud meldet einen Fehler ({f.status}). Bis dahin gibt es keine Karten aus der Cloud.")

    def _fehler(self, f: CloudFehler) -> MarkdownCraftFehler:
        """Fehler der Cloud als Meldung; was den Zugang betrifft, zeigt danach auch die Lampe. Ein 404 klärt jeder
        Weg selbst (`_weg_fehlt`, `_datei_nicht_gefunden`)."""
        if isinstance(f, KeinRecht):
            self.nicht_bereit(ALLES_LESEN)
            return MarkdownCraftFehler("keine_berechtigung", ALLES_LESEN, status=403)
        stand = self._stand_aus(f)
        self._merken(stand)
        if isinstance(f, NichtErreichbar):
            return MarkdownCraftFehler("abgebrochen", stand.meldung, status=503)
        if isinstance(f, SchluesselUngueltig):
            return MarkdownCraftFehler("keine_berechtigung", stand.meldung, status=403)
        return MarkdownCraftFehler("unbekannt", stand.meldung, status=502)

    def _eintrag_weg(self) -> str:
        return "Unter diesem Pfad liegt in der Cloud keine Datei mehr, vielleicht wurde sie verschoben, umbenannt oder gelöscht."

    async def _datei_nicht_gefunden(self, f: NichtGefunden) -> MarkdownCraftFehler:
        """404 beim Lesen einer Datei: Fehlt der Weg, ist die Freigabe "Alles lesen" weg oder die Datei? Die beiden letzten
        unterscheidet die Cloud bei der Datei bewusst nicht, die Wurzel aber schon."""
        if f.meldung != UNSICHTBAR:
            return self._weg_fehlt("angaben")
        try:
            await self.zugang().wurzel(anzahl=1)
        except KeinRecht:
            self.nicht_bereit(ALLES_LESEN)
            return MarkdownCraftFehler("keine_berechtigung", f"{ALLES_LESEN} {SEITE_BLEIBT}", status=403)
        except NichtGefunden:
            return self._weg_fehlt("angaben")
        except CloudFehler as g:
            return self._fehler(g)
        except ValueError:
            return self._unlesbar()
        return self._eintrag_fehlt()

    def _unlesbar(self) -> MarkdownCraftFehler:
        """Eine Antwort, die nicht zur Schnittstelle passt (etwa eine neuere Cloud)."""
        self.nicht_bereit(UNLESBAR)
        return MarkdownCraftFehler("unbekannt", UNLESBAR, status=502)

    # ---- Adressen ----

    def eintrag_aus(self, adresse: str) -> str | None:
        """Der Pfad der Datei im Konto ("Dokumente/Bericht.pdf")."""
        rest = pfad_nach(adresse, self.oberflaeche, self.pfade)
        if rest is None:
            return None
        teile = [unquote(t) for t in rest.split("/")]
        if any(not t.strip() or t in (".", "..") or "/" in t for t in teile):
            return None
        return "/".join(teile)

    def _link(self, pfad: str) -> str:
        return f"{self.oberflaeche}/dateien/" + "/".join(link_teil(t) for t in pfad.split("/"))

    def bild_gueltig(self, kennung: str) -> bool:
        return UUID_MUSTER.fullmatch(kennung) is not None

    @staticmethod
    def _mit_bild(k: Knoten, hoechstens: int) -> bool:
        """Ein Bild bis `hoechstens` Bytes: Nur daraus macht MarkdownCraft ein Vorschaubild."""
        return bool(k.inhaltstyp and k.inhaltstyp.startswith("image/") and k.groesse and k.groesse <= hoechstens)

    @staticmethod
    def _angaben(k: Knoten, *, mit_ordner: bool = False) -> KartenAngaben:
        ordner = k.pfad.rpartition("/")[0] if mit_ordner else ""
        return KartenAngaben(
            format=format_aus(k.name, k.inhaltstyp),
            groesse=k.groesse,
            datum=k.geaendert_am.date(),
            inhaltstyp=k.inhaltstyp,
            ordner=ordner or None,
        )

    # ---- Nutzen ----

    async def _suchen(self, text: str, anzahl: int) -> list[Treffer]:
        try:
            gefunden = await self.zugang().volltext(text, anzahl * 2)
        except NichtGefunden as f:
            # Die Suche fragt nach keinem Gegenstand: Ein 404 heißt, der Weg fehlt.
            raise self._weg_fehlt("suche") from f
        except CloudFehler as f:
            raise self._fehler(f) from f
        except ValueError as f:
            raise self._unlesbar() from f
        # Nur Dateien, im Namen getroffene zuerst (sonst traf der Inhalt)
        dateien = sorted((t for t in gefunden if t.typ == "datei"), key=lambda t: not t.im_namen)[:anzahl]
        return [
            Treffer(
                adresse=self._link(t.pfad),
                titel=einzeilig(t.name) or t.pfad,
                angaben=self._angaben(t, mit_ordner=True),
                bild=str(t.id) if self._mit_bild(t, self._bilder.suche_hoechstens) else None,
            )
            for t in dateien
        ]

    async def _eintrag(self, kennung: str) -> Eintrag:
        try:
            k = await self.zugang().pfad(kennung)
        except NichtGefunden as f:
            raise await self._datei_nicht_gefunden(f) from f
        except CloudFehler as f:
            raise self._fehler(f) from f
        except ValueError as f:
            raise self._unlesbar() from f
        if k.typ != "datei":
            raise MarkdownCraftFehler("ungueltiger_name", "Das ist ein Ordner. Als Karte zeigt MarkdownCraft nur Dateien.", status=422)
        mit_bild = self._mit_bild(k, self._bilder.hoechstens)
        return Eintrag(titel=einzeilig(k.name) or kennung, angaben=self._angaben(k), bild=str(k.id) if mit_bild else None)

    async def _bild(self, kennung: str, hoechstens: int) -> bytes | None:
        # Die Cloud gibt Apps noch kein kleines Bild nach Kennung: MarkdownCraft liest die ganze Datei (bis `hoechstens`)
        # und verkleinert selbst. Die eigentliche Lösung sind kleine Bilder nach Kennung in der Cloud.
        zugang = self.zugang()
        try:
            k = await zugang.knoten(kennung)
            if k.typ != "datei" or not self._mit_bild(k, hoechstens):
                return None
            teile: list[bytes] = []
            gelesen = 0
            async for teil in zugang.lesen(k.id):
                gelesen += len(teil)
                if gelesen > hoechstens:
                    return None
                teile.append(teil)
        except NichtGefunden:
            return None
        except CloudFehler as f:
            raise self._fehler(f) from f
        except ValueError as f:
            raise self._unlesbar() from f
        return b"".join(teile)
