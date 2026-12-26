/**
 * Einstellungen der Nutzerin oder des Nutzers, dauerhaft im Browser bzw. in der App gespeichert.
 * Einzige Quelle für Darstellung und Verhalten; jede Option hier hat eine Wirkung.
 */
import { untrack } from 'svelte';
import type { SchemaId } from '../themen/schemata';
import type { Dichte, Schriftart, Textbreite } from '../themen/darstellung';
import type { Papier } from '../handschrift/papier/papier';
import { PAPIERWAHL_VORGABE, papierwahlLesen, type Papierwahl } from '../handschrift/papier/wahl';
import { MALEREI_VORGABE, malereiWahlLesen, type MalereiWahl } from '../malerei/wahl';
import { SCAN_VORGABE, scanWahlLesen, type ScanWahl } from '../scan/wahl';
import { KALENDER_EINSTELLUNG_VORGABE, kalenderEinstellungLesen, type KalenderEinstellung } from '../kalender/wahl';
import { autoSpeichernLesen, autoSpeichernVorgabe, type AutoSpeichern } from './autospeichern';
import { SEITENBILD_VORGABE, seitenbildPruefen, type Ausrichtung, type Papierformat, type Randart, type Seitenbild } from './seitenbild';
import { OHNE_NETZ_VORGABEN } from '../vorrat/regeln';
import { LESBAR_VORGABE } from './seitenbreite';
import type { Satzort } from '../pdf/wahl';
import { PNG_AUFLOESUNG_VORGABE } from '../export/png';
import { SCHREIBFELD, type Erkennerwahl } from '../handschrift/schreiben/vorgaben';
import { VORGABEN as HANDSCHRIFT } from '../handschrift/vorgaben';
import { STRICHARTEN, type StrichArt } from '../handschrift/modell';
import { alleVorgaben, LIEBLINGE_HOECHSTENS, stifteLesen, stiftListeLesen, ZULETZT_HOECHSTENS, type StiftWahl, type StiftWerte } from '../handschrift/stiftwahl';
import { LAENGEN_RASTER, RASTEN, type LaengenRaster, type Rasten } from '../handschrift/zeichenhilfe';
import { istSortierung, type Sortierung } from './handschrift';
import { ORDNER_SORTIERUNGEN, type OrdnerSortierung } from '../tonnotizen/modell';
import { istFormArt, type FormArt } from '../handschrift/formen/modell';
import { VerzoegertesAblegen } from './verzoegert-ablegen';
import { EINSTELLUNGEN_SCHLUESSEL, istSprachWahl, type SprachWahl } from '../sprachen/sprachen';
import { geraetArt, type GeraetArt } from './geraet';
import { SPRACHDIENST_VORGABE, sprachdienstLesen, type SprachdienstWahl } from '../sprache/einstellung';

/** Was das Gerät für die Zeit ohne Netz vorhält. */
export interface OhneNetz {
  /** So viele zuletzt geöffnete zentrale Bereiche mit allen Texten; 0 hält keine vor. */
  bereiche: number;
  /** Höchstens so viele Bytes Text je Bereich. */
  texteBytes: number;
  /** Höchstens so viele Bytes Bilder und andere Dateien, die einmal angezeigt wurden. */
  bilderBytes: number;
}

/** Teilung des Bildschirms beim Abschreiben: Vorlage neben oder über dem Text. */
export const TEILUNGEN = ['neben', 'unter'] as const;
export type Teilung = (typeof TEILUNGEN)[number];

/** Abschreiben: wie der Bildschirm geteilt ist und wie das Lineal geht, auf diesem Gerät gemerkt. */
export interface Abschreiben {
  teilung: Teilung;
  /** Mitschrift (nur untereinander): Die Zeile mit der Schreibmarke bleibt oben an der Kante unter der Vorlage. */
  mitschrift: boolean;
  /** Lineal über der Vorlage sichtbar. */
  lineal: boolean;
  /** Eingabe (neuer Absatz oder Zeilenumbruch) rückt das Lineal eine Zeile weiter. */
  mitlaufen: boolean;
  /** Maßstab der Vorlage in Prozent der Breite ihres Teils. */
  zoom: number;
  /** Anteil der Vorlage am geteilten Bildschirm in Prozent. */
  anteil: number;
  /** Nebeneinander steht die Vorlage rechts statt links (untereinander steht sie immer oben). */
  vorlageRechts: boolean;
}

/** Schreibseite der Handschrift: Leiste, Maus und zuletzt gewähltes Werkzeug, auf diesem Gerät gemerkt. */
export interface Schreibseite {
  /** Leiste eingeklappt: Nur das Blatt bleibt, der Schalter schwebt an seiner Stelle. */
  leisteZu: boolean;
  /** Stufe "Groß" der Leiste (Werkzeuge mit Namen, größere Tasten); eingeklappt bleibt sie gemerkt. */
  leisteGross: boolean;
  /** Mit der Maus zeichnen (Rechner); sonst rollt sie. */
  mausZeichnet: boolean;
  /** Doppeltippen mit dem Stift wechselt zum Radierer und zurück. */
  doppelTippen: boolean;
  werkzeug: SchreibWerkzeug;
  /**
   * Je Stift Farbe, Breite, Federwinkel und Druckgefühl (`handschrift/stiftwahl.ts`). Vor standen
   * Farbe und Stärke des Füllers hier flach und Bleistift und Marker in eigenen Objekten; das Lesen übernimmt sie.
   */
  stifte: Record<StrichArt, StiftWerte>;
  /** Der zuletzt gewählte Stift: Die Taste "Stift" der Leiste nimmt ihn wieder, das Werkzeug Formen merkt ihn sich. */
  letzterStift: StrichArt;
  /** Lieblinge: Stifte samt Einstellungen, die die eingeklappte Leiste zeigt. */
  lieblinge: StiftWahl[];
  /** Die zuletzt benutzten Stifte (ohne Lieblinge), neueste zuerst; eingeklappt hinter den Lieblingen. */
  zuletzt: StiftWahl[];
  /** Linkshand: Der Federwinkel breiter Spitzen wird spiegelbildlich gezeichnet. */
  linkshand: boolean;
  /** Lineal und Geodreieck rasten frei, auf ganze Grad oder auf 15 Grad ein (`handschrift/zeichenhilfe.ts`). */
  rasten: Rasten;
  /** Ein Strich am Lineal rastet mit Anfang und Ende auf Millimeter, auf ganze Zentimeter oder gar nicht ein. */
  laengenRaster: LaengenRaster;
  /**
   * Profil Mathematik und Geometrie: Ein Strich am Lineal wird eine gerade Linie mit ihrer Länge daneben,
   * sehr dünn geschrieben. Aus, zeichnet der Stift am Lineal wie sonst.
   */
  mathematik: boolean;
  /** Durchmesser des Radierers in Pixeln der Fläche. */
  radierer: number;
  /** Der Radierer nimmt nur Marker (die Schrift darüber bleibt). */
  nurMarker: boolean;
  /** Werkzeug Formen: Art ("auto" begradigt) und ob neue Formen gefüllt sind. */
  formArt: 'auto' | FormArt;
  formFuellung: boolean;
  /** Halten mit Füller oder Bleistift macht aus dem Strich eine Form. */
  formenHalten: boolean;
  /** Sortierung der Übersicht des Bereichs Handschrift je Gerät (Stufe 3); "eigene" ist die gemerkte Reihenfolge. */
  sortierung: Sortierung;
}

/** Werkzeuge der Schreibseite: jeder Stift, Radierer, Lasso und Formen. */
export const SCHREIB_WERKZEUGE = [...STRICHARTEN, 'radierer', 'lasso', 'formen'] as const;
export type SchreibWerkzeug = (typeof SCHREIB_WERKZEUGE)[number];

export interface Einstellungen {
  /** Sprache der Oberfläche: wie im System oder fest; gilt ab dem nächsten Laden (`sprachen/sprachen.ts`). */
  sprache: SprachWahl;
  farbschema: 'system' | SchemaId;
  systemHell: SchemaId;
  systemDunkel: SchemaId;
  dichte: Dichte;
  schriftart: Schriftart;
  /**
   * Gewählte Grundschrift in Pixeln; alle Maße wachsen mit. null: nichts gewählt, es gilt die Vorgabe des Geräts
   * (`SCHRIFT_VORGABE`). Die geltende Größe liefert `wirksameSchrift`.
   */
  schriftgroesse: number | null;
  textbreite: Textbreite;
  /**
   * Gut lesbare Zeilenlänge in Zeichen: Doppelklick auf einen Griff des Reglers der angepassten Breite setzt
   * die Seite darauf zurück.
   */
  lesbareZeichen: number;
  /** Feste Werkzeugleiste über dem Text. */
  werkzeugleiste: boolean;
  /** Fußzeile mit Wörtern, Zeichen und Lesezeit. */
  statusleiste: boolean;
  /** Lesetempo für die Lesezeit in der Statusleiste. */
  woerterJeMinute: number;
  /** Fokus: Seitenleiste, Gliederung, Kopf und Werkzeugleiste treten zurück, nur der Text bleibt. */
  fokus: boolean;
  /** Im Fokus treten alle Absätze außer dem mit der Schreibmarke zurück. */
  fokusDimmen: boolean;
  /** Schreibmaschine: Die Zeile mit der Schreibmarke bleibt beim Tippen in der Mitte des Fensters. */
  schreibmaschine: boolean;
  /** Seiten in Tabs öffnen; am Telefon gibt es keine Tabs. */
  tabs: boolean;
  /** Ansicht beim Öffnen einer Seite. */
  startModus: 'bearbeiten' | 'lesen';
  /** Ordner für Bilder und Anhänge relativ zur Seite; `{seite}` steht für den Dateinamen ohne Endung. */
  anhangOrdner: string;
  /** Adresse der Zeichnungs-Anwendung; leer = mitgelieferte. */
  zeichnungQuelle: string;
  /** Alle Dateien im Baum zeigen, nicht nur Markdown. */
  alleDateien: boolean;
  /** Startseite: so viele zuletzt geöffnete Einträge je Speicher, der Rest unter "Alle zeigen". */
  startAnzahl: number;
  /** Gesamtsicherung: nach so vielen Tagen ohne Sicherung erinnert die Startseite; 0 nie. */
  sicherungErinnernTage: number;
  /** Breite der Seitenleiste in rem. */
  leisteBreite: number;
  leisteOffen: boolean;
  gliederungOffen: boolean;
  /** Spalte der Kommentare offen, wo sie fest neben dem Text steht. */
  kommentareOffen: boolean;
  /** Name an neuen Kommentaren; leer: Konto aus der Anmeldung bzw. Name des Geräts. */
  kommentarName: string;
  /** Automatisch speichern: Vorgabe und Abweichungen je Speicherort (`kern/autospeichern.ts`). */
  autoSpeichern: AutoSpeichern;
  /** Dateien ab dieser Größe öffnen in der Quelltextansicht (Bytes). */
  quelltextAbBytes: number;
  /** Dateien ab dieser Größe lädt die App nur ausschnittweise, zum Lesen (Bytes, 0 = nie). */
  ausschnittAbBytes: number;
  /** SVG-Dateien bis zu dieser Größe werden beim Ablegen und Einfügen ein SVG-Block (Bytes, 0 = nie). */
  svgBlockBisBytes: number;
  /** Bekannte Seitentitel und Begriffe beim Schreiben als Link vorschlagen. */
  linkVorschlaege: boolean;
  /** Seitenbild für Drucken und PDF (kern/seitenbild.ts): Ränder, Schriftgröße in Punkt, Seitenzahlen. */
  druckRaender: Randart;
  druckSchriftgroesse: number;
  druckSeitenzahlen: boolean;
  /** Papier und Ausrichtung des PDF (der Browserdruck nimmt sie aus seinem Dialog). */
  pdfFormat: Papierformat;
  pdfAusrichtung: Ausrichtung;
  /**
   * Größte Seite, die der Browser selbst zum PDF setzt (Bytes aus Text, Bildern und Diagrammen). Der Satz braucht
   * im Browser viel Speicher (Recherche 13, 5.7); darüber gibt es eine klare Meldung statt eines Abbruchs.
   */
  pdfBrowserGrenze: number;
  /** Wo das PDF gesetzt wird: nach der Regel der Plattform oder eine Umsetzung zuerst (`pdf/wahl.ts`). */
  pdfSatzort: Satzort;
  /** Auflösung beim Export als PNG in dpi (`export/seitenbilder.ts`). */
  pngAufloesung: number;
  /** Ohne Netz: vorgehaltene Bereiche und Grenzen. */
  ohneNetz: OhneNetz;
  /** Schreibfeld: Schreibpause bis zum Umsetzen in ms, Erkenner und ob die Werkzeuge aufgeklappt sind. */
  stiftPauseMs: number;
  stiftErkenner: Erkennerwahl;
  stiftWerkzeuge: boolean;
  schreibseite: Schreibseite;
  abschreiben: Abschreiben;
  /** Papier: Favoriten, Papier neuer Seiten, eigene Vorlagen. */
  papierwahl: Papierwahl;
  /** Kamera der Scanmappe: automatisch auslösen, Doppelseite teilen. */
  scan: ScanWahl;
  /** Malfläche: Arbeitsplätze, Finger und Gesten, eigene Pinsel und Paletten. */
  malerei: MalereiWahl;
  /** Notizkalender: Werkzeug und Farben der Kalenderseite, Kennwort zum Löschen (nur als Fingerabdruck). */
  kalender: KalenderEinstellung;
  /** Sortierung der Ordner der Tonnotizen. */
  tonOrdner: OrdnerSortierung;
  /** Übersetzen und Vorlesen: Übersetzer, Ersatz, Zielsprache, Stimmen, Tempo, Mitlesen. */
  sprachdienste: SprachdienstWahl;
  /**
   * Stand der abgelegten Form (`FORMAT_STAND`). Vor Stand 2 gab es keine Vorgabe je Gerät: Eine abgelegte 17 war die
   * damalige Vorgabe und gilt beim Lesen als "nichts gewählt".
   */
  formatStand: number;
}

/** Grenzen und Vorgaben des Abschreibens. */
export const ABSCHREIBEN_GRENZEN = { zoom: { min: 50, max: 250, schritt: 25 }, anteil: { min: 25, max: 75 } } as const;
const ABSCHREIBEN_VORGABE: Abschreiben = { teilung: 'unter', mitschrift: true, lineal: true, mitlaufen: true, zoom: 100, anteil: 45, vorlageRechts: false };

export const VORGABEN: Einstellungen = {
  sprache: 'system',
  farbschema: 'system',
  systemHell: 'hell',
  systemDunkel: 'dunkel',
  dichte: 'standard',
  schriftart: 'sans',
  schriftgroesse: null,
  textbreite: 'normal',
  lesbareZeichen: LESBAR_VORGABE,
  werkzeugleiste: false,
  statusleiste: false,
  tonOrdner: 'name',
  woerterJeMinute: 200,
  fokus: false,
  fokusDimmen: true,
  schreibmaschine: false,
  tabs: false,
  startModus: 'bearbeiten',
  anhangOrdner: 'assets',
  zeichnungQuelle: '',
  alleDateien: false,
  startAnzahl: 5,
  sicherungErinnernTage: 7,
  leisteBreite: 17.5,
  leisteOffen: true,
  gliederungOffen: false,
  kommentareOffen: false,
  kommentarName: '',
  autoSpeichern: autoSpeichernVorgabe(),
  quelltextAbBytes: 2 * 1024 * 1024,
  ausschnittAbBytes: 10 * 1024 * 1024,
  svgBlockBisBytes: 256 * 1024,
  linkVorschlaege: true,
  druckRaender: SEITENBILD_VORGABE.raender,
  druckSchriftgroesse: SEITENBILD_VORGABE.schriftgroesse,
  druckSeitenzahlen: SEITENBILD_VORGABE.seitenzahlen,
  pdfFormat: SEITENBILD_VORGABE.format,
  pdfAusrichtung: SEITENBILD_VORGABE.ausrichtung,
  pdfBrowserGrenze: 8 * 1024 * 1024,
  pdfSatzort: 'automatisch',
  pngAufloesung: PNG_AUFLOESUNG_VORGABE,
  ohneNetz: { ...OHNE_NETZ_VORGABEN },
  stiftPauseMs: SCHREIBFELD.pauseMs,
  stiftErkenner: SCHREIBFELD.erkenner,
  stiftWerkzeuge: true,
  schreibseite: {
    leisteZu: false,
    leisteGross: false,
    mausZeichnet: false,
    doppelTippen: true,
    werkzeug: 'fueller',
    stifte: alleVorgaben(),
    letzterStift: 'fueller',
    lieblinge: [],
    zuletzt: [],
    linkshand: false,
    rasten: 'grad',
    laengenRaster: 'mm',
    mathematik: false,
    radierer: HANDSCHRIFT.radierer.staerke,
    nurMarker: false,
    formArt: 'auto',
    formFuellung: false,
    formenHalten: true,
    sortierung: 'eigene',
  },
  abschreiben: { ...ABSCHREIBEN_VORGABE },
  papierwahl: PAPIERWAHL_VORGABE,
  scan: { ...SCAN_VORGABE },
  malerei: MALEREI_VORGABE,
  kalender: { ...KALENDER_EINSTELLUNG_VORGABE },
  sprachdienste: { ...SPRACHDIENST_VORGABE },
  formatStand: 2,
};

/** Wahl für `svgBlockBisBytes`; 0 heißt, SVG-Dateien bleiben immer Bilddateien. */
export const SVG_BLOCK_STUFEN = [0, 64, 256, 1024].map((kb) => kb * 1024);

/** Wahl für `ausschnittAbBytes`; 0 heißt, jede Datei lädt ganz. */
export const AUSSCHNITT_STUFEN = [0, 5, 10, 25, 50, 100].map((mb) => mb * 1024 * 1024);

/** Wahl für `woerterJeMinute`: langsam, üblich, zügig, schnell. */
export const LESETEMPO_STUFEN = [150, 200, 250, 300] as const;

/** Wahl für `sicherungErinnernTage`; 0 heißt nie erinnern. */
export const SICHERUNG_ERINNERN_STUFEN = [7, 30, 0] as const;

/** Wahl für `startAnzahl`. */
export const START_ANZAHL_STUFEN = [3, 5, 10, 20] as const;

export const SCHRIFT_MIN = 13;
export const SCHRIFT_MAX = 26;

/**
 * Grundschrift in Pixeln, solange nichts gewählt ist, je Art des Geräts: Auf dem Tablet ist der Bildschirm
 * näher an der Lesegröße eines Buchs als am Rechner, 17 px waren dort zu klein. Ein Telefon bleibt bei 17 px, damit die
 * Zeile nicht zu kurz wird.
 */
export const SCHRIFT_VORGABE: Record<GeraetArt, number> = { rechner: 17, telefon: 17, tablet: 20 };

/** Stand der abgelegten Form der Einstellungen (`Einstellungen.formatStand`). */
const FORMAT_STAND = 2;
/** Vorgabe der Schriftgröße vor Stand 2: so abgelegt heißt "nichts gewählt". */
const ALTE_SCHRIFT_VORGABE = 17;

/** Vorgabe der Schriftgröße auf diesem Gerät. */
export function schriftVorgabe(art: GeraetArt = geraetArt()): number {
  return SCHRIFT_VORGABE[art];
}

/** Geltende Grundschrift in Pixeln: die gewählte, sonst die Vorgabe des Geräts. */
export function wirksameSchrift(e: Pick<Einstellungen, 'schriftgroesse'> = einstellungen): number {
  return e.schriftgroesse ?? schriftVorgabe();
}

/** Gewählte Schriftgröße aus der Ablage: eine Zahl im erlaubten Bereich, sonst null (Vorgabe des Geräts). */
function schriftLesen(wert: unknown, formatStand: unknown): number | null {
  if (typeof wert !== 'number' || !Number.isFinite(wert)) return null;
  const alt = typeof formatStand !== 'number' || formatStand < FORMAT_STAND;
  if (alt && wert === ALTE_SCHRIFT_VORGABE) return null;
  return Math.min(SCHRIFT_MAX, Math.max(SCHRIFT_MIN, Math.round(wert)));
}

const SCHLUESSEL = EINSTELLUNGEN_SCHLUESSEL;

/** Frische Vorgaben (verschachtelte Werte als eigene Kopie, damit Änderungen nie die Vorgaben treffen). */
export function vorgaben(): Einstellungen {
  return structuredClone(VORGABEN);
}

/** Gespeicherte Einstellungen über den Vorgaben; ältere Fassungen werden übernommen (`speichernNach` vor). */
export function einstellungenLesen(roh: string | null): Einstellungen {
  if (!roh) return vorgaben();
  try {
    const gelesen = JSON.parse(roh) as Partial<Einstellungen> & { speichernNach?: unknown };
    const { speichernNach, autoSpeichern, ohneNetz, schreibseite, abschreiben, papierwahl, scan, malerei, kalender, sprachdienste, schriftgroesse, formatStand, ...rest } = gelesen;
    const v = vorgaben();
    return {
      ...v,
      ...bekannteFelder(v, rest),
      sprache: istSprachWahl(rest.sprache) ? rest.sprache : v.sprache,
      tonOrdner: (ORDNER_SORTIERUNGEN as readonly unknown[]).includes(rest.tonOrdner) ? (rest.tonOrdner as OrdnerSortierung) : v.tonOrdner,
      schriftgroesse: schriftLesen(schriftgroesse, formatStand),
      formatStand: FORMAT_STAND,
      autoSpeichern: autoSpeichernLesen(autoSpeichern, speichernNach),
      ohneNetz: { ...v.ohneNetz, ...ohneNetz },
      schreibseite: schreibseiteLesen(v.schreibseite, schreibseite),
      abschreiben: abschreibenLesen(v.abschreiben, abschreiben),
      papierwahl: papierwahlLesen(papierwahl),
      scan: scanWahlLesen(scan),
      malerei: malereiWahlLesen(malerei),
      kalender: kalenderEinstellungLesen(kalender),
      sprachdienste: sprachdienstLesen(sprachdienste),
    };
  } catch {
    return vorgaben();
  }
}

/**
 * Nur Felder, die es in den Vorgaben gibt, und nur mit deren Typ: Gespeicherte Einstellungen können aus
 * einer fremden Sicherung stammen. Unbekannte Schlüssel wie `__proto__` fallen weg, falsche Typen nehmen die Vorgabe.
 */
function bekannteFelder(v: Einstellungen, gelesen: Record<string, unknown>): Partial<Einstellungen> {
  const aus: Record<string, unknown> = {};
  for (const [schluessel, wert] of Object.entries(gelesen)) {
    if (!Object.hasOwn(v, schluessel)) continue;
    const vorgabe = (v as unknown as Record<string, unknown>)[schluessel];
    if (typeof wert !== typeof vorgabe || Array.isArray(wert) !== Array.isArray(vorgabe)) continue;
    if (typeof wert === 'number' && !Number.isFinite(wert)) continue;
    aus[schluessel] = wert;
  }
  // Pfade und Adressen: der Anhangordner bleibt ein Name im Bereich, die Zeichnungsanwendung nur aus dem Netz.
  const ordner = aus.anhangOrdner;
  if (typeof ordner === 'string' && (!ordner.trim() || /(^|[\\/])\.\.([\\/]|$)|^[\\/]|[\u0000-\u001f]/.test(ordner))) delete aus.anhangOrdner;
  const quelle = aus.zeichnungQuelle;
  if (typeof quelle === 'string' && quelle !== '' && !['http', 'https'].includes(schemaVonAdresse(quelle) ?? '')) delete aus.zeichnungQuelle;
  return aus as Partial<Einstellungen>;
}

function schemaVonAdresse(adresse: string): string | null {
  try {
    return new URL(adresse).protocol.replace(/:$/, '').toLowerCase();
  } catch {
    return null;
  }
}

/** Felder der Stiftwahl vor (`stifteLesen` übernimmt sie). */
interface AlteStiftwahl {
  farbe?: unknown;
  staerke?: unknown;
  bleistift?: unknown;
  marker?: unknown;
}

/** Gespeicherte Wahl der Schreibseite über den Vorgaben; eine unbekannte Sortierung gilt als "eigene". */
function schreibseiteLesen(vorgabe: Schreibseite, gelesen: (Partial<Schreibseite> & AlteStiftwahl) | undefined): Schreibseite {
  const { farbe, staerke, bleistift, marker, ...rest } = gelesen ?? {};
  const s: Schreibseite = {
    ...vorgabe,
    ...rest,
    stifte: stifteLesen(rest.stifte, { farbe, staerke, bleistift, marker }),
    lieblinge: stiftListeLesen(rest.lieblinge, LIEBLINGE_HOECHSTENS),
    zuletzt: stiftListeLesen(rest.zuletzt, ZULETZT_HOECHSTENS),
    linkshand: rest.linkshand === true,
    doppelTippen: rest.doppelTippen !== false,
    rasten: (RASTEN as readonly unknown[]).includes(rest.rasten) ? (rest.rasten as Rasten) : vorgabe.rasten,
    laengenRaster: (LAENGEN_RASTER as readonly unknown[]).includes(rest.laengenRaster) ? (rest.laengenRaster as LaengenRaster) : vorgabe.laengenRaster,
    mathematik: typeof rest.mathematik === 'boolean' ? rest.mathematik : vorgabe.mathematik,
    letzterStift: (STRICHARTEN as readonly unknown[]).includes(rest.letzterStift) ? (rest.letzterStift as StrichArt) : vorgabe.letzterStift,
  };
  if (!(SCHREIB_WERKZEUGE as readonly string[]).includes(s.werkzeug)) s.werkzeug = vorgabe.werkzeug;
  if ((STRICHARTEN as readonly string[]).includes(s.werkzeug)) s.letzterStift = s.werkzeug as StrichArt;
  if (s.formArt !== 'auto' && !istFormArt(s.formArt)) s.formArt = vorgabe.formArt;
  return istSortierung(s.sortierung) ? s : { ...s, sortierung: vorgabe.sortierung };
}

/** Gespeicherte Wahl des Abschreibens über den Vorgaben; Zahlen in ihren Grenzen, Unbekanntes als Vorgabe. */
export function abschreibenLesen(vorgabe: Abschreiben, gelesen: Partial<Abschreiben> | undefined): Abschreiben {
  const g = gelesen ?? {};
  const schalter = (wert: unknown, sonst: boolean) => (typeof wert === 'boolean' ? wert : sonst);
  const zahl = (wert: unknown, grenzen: { min: number; max: number }, sonst: number) =>
    typeof wert === 'number' && Number.isFinite(wert) ? Math.min(grenzen.max, Math.max(grenzen.min, Math.round(wert))) : sonst;
  return {
    teilung: (TEILUNGEN as readonly unknown[]).includes(g.teilung) ? (g.teilung as Teilung) : vorgabe.teilung,
    mitschrift: schalter(g.mitschrift, vorgabe.mitschrift),
    lineal: schalter(g.lineal, vorgabe.lineal),
    mitlaufen: schalter(g.mitlaufen, vorgabe.mitlaufen),
    zoom: zahl(g.zoom, ABSCHREIBEN_GRENZEN.zoom, vorgabe.zoom),
    anteil: zahl(g.anteil, ABSCHREIBEN_GRENZEN.anteil, vorgabe.anteil),
    vorlageRechts: schalter(g.vorlageRechts, vorgabe.vorlageRechts),
  };
}

function laden(): Einstellungen {
  try {
    return einstellungenLesen(localStorage.getItem(SCHLUESSEL));
  } catch {
    /* Speicher nicht verfügbar: Vorgaben */
    return vorgaben();
  }
}

export const einstellungen: Einstellungen = $state(laden());

/** Ruhe nach der letzten Änderung, bevor die Einstellungen abgelegt werden (ein Regler ändert sie oft hintereinander). */
const ABLEGEN_NACH_MS = 150;

/**
 * Legt die Einstellungen ab. Scheitert es (Speicher voll oder gesperrt), gelten sie für diese Sitzung, und das verzögerte
 * Ablegen versucht es beim nächsten Anlass wieder.
 */
async function ablegen(kopie: string): Promise<void> {
  localStorage.setItem(SCHLUESSEL, kopie);
}

// Abgelegt wird nach der Ruhe oder beim Verlassen der Seite sofort: Wer gleich nach einer Änderung neu lädt
// oder schließt, behält sie. Die Einstellungen leben so lange wie die Seite, einen Abbau gibt es hier nicht.
const ablage = new VerzoegertesAblegen(ablegen, ABLEGEN_NACH_MS, typeof window === 'undefined' ? undefined : window);
/** Merkt den geltenden Stand zum Ablegen vor; jede Änderung tut das von selbst, `einstellungenAngleichen` immer. */
const standVormerken = () => ablage.vormerken(JSON.stringify(einstellungen));
$effect.root(() => {
  $effect(standVormerken);
});

/** Legt die Einstellungen sofort ab, etwa bevor die Seite für eine andere Sprache neu lädt. */
export function einstellungenSofortAblegen(): Promise<void> {
  standVormerken();
  return ablage.jetzt();
}

export function schriftAendern(schritt: number): void {
  einstellungen.schriftgroesse = Math.min(SCHRIFT_MAX, Math.max(SCHRIFT_MIN, wirksameSchrift() + schritt));
}

/** Zurück zur Vorgabe des Geräts: Danach folgt die Schrift ihr wieder. */
export function schriftZuruecksetzen(): void {
  einstellungen.schriftgroesse = null;
}

export function zuruecksetzen(): void {
  const neu = vorgaben();
  // Der Löschschutz der Kalender bleibt: Zurücksetzen darf ihn nicht aufheben.
  const kennwort = einstellungen.kalender.kennwort;
  neu.kalender.kennwort = kennwort ? { ...kennwort } : null;
  einstellungenAngleichen(neu);
}

/**
 * Übernimmt `neu` in die geltenden Einstellungen, ohne ein verschachteltes Objekt zu ersetzen: Nur ihre Felder
 * ändern sich, Fehlendes fällt weg. Ansichten halten solche Objekte fest (Schreibseite und Schreibleiste:
 * `const wahl = einstellungen.schreibseite`); ein neues Objekt an derselben Stelle hängte sie ab, ihre Wahl danach käme
 * nicht mehr an. Jeder Weg, der die Einstellungen als Ganzes setzt, geht hierüber.
 *
 * Danach wird der Stand immer abgelegt, auch wenn sich kein Feld geändert hat: Die Ablage kann einen anderen Stand haben
 * als dieses Fenster (ein zweites Fenster hat abgelegt), und wer die Einstellungen als Ganzes setzt, will genau diese.
 */
export function einstellungenAngleichen(neu: Einstellungen): void {
  felderAngleichen(einstellungen as unknown as Record<string, unknown>, neu as unknown as Record<string, unknown>);
  // Ohne Abhängigkeit: Ruft ein Effekt das Angleichen, hängt er dadurch nicht an allen Einstellungen.
  untrack(standVormerken);
}

/** Papier neuer Seiten (Papierwahl): angeglichen wie alle Einstellungen, damit Ansichten, die es halten, folgen. */
export function papierNeuerSeitenSetzen(papier: Papier): void {
  felderAngleichen(einstellungen.papierwahl.neue as unknown as Record<string, unknown>, structuredClone($state.snapshot(papier)) as unknown as Record<string, unknown>);
  untrack(standVormerken);
}

/** Nur solche Objekte werden angeglichen; Listen, Datum, Map, Set und Klassen sind Werte und werden ersetzt. */
function istEinfachesObjekt(wert: unknown): wert is Record<string, unknown> {
  if (wert === null || typeof wert !== 'object') return false;
  const art = Object.getPrototypeOf(wert);
  return art === Object.prototype || art === null;
}

/** Gleicht `ziel` an `neu` an: Einfache Objekte auf beiden Seiten bleiben und werden ihrerseits angeglichen. */
function felderAngleichen(ziel: Record<string, unknown>, neu: Record<string, unknown>): void {
  for (const name of Object.keys(ziel)) if (!(name in neu)) delete ziel[name];
  for (const [name, wert] of Object.entries(neu)) {
    const bisher = ziel[name];
    if (istEinfachesObjekt(bisher) && istEinfachesObjekt(wert)) felderAngleichen(bisher, wert);
    else ziel[name] = wert;
  }
}

/** Seitenbild aus den Einstellungen (Drucken und PDF), mit gültigen Werten. */
export function seitenbildAus(e: Einstellungen): Seitenbild {
  return seitenbildPruefen({
    raender: e.druckRaender,
    schriftgroesse: e.druckSchriftgroesse,
    seitenzahlen: e.druckSeitenzahlen,
    format: e.pdfFormat,
    ausrichtung: e.pdfAusrichtung,
  });
}

/** Stufen der Größengrenze für den PDF-Satz im Browser (Einstellungen, Tab Drucken). */
export const PDF_GRENZEN = [2, 4, 8, 16, 32].map((mb) => mb * 1024 * 1024);

/** Stufen für "Ohne Netz" (Einstellungen, Tab Speichern). */
export const OHNE_NETZ_STUFEN = {
  bereiche: [0, 1, 2, 3, 5, 10],
  texteBytes: [10, 25, 50, 100, 250].map((mb) => mb * 1024 * 1024),
  bilderBytes: [0, 50, 100, 200, 500, 1000].map((mb) => mb * 1024 * 1024),
} as const;
