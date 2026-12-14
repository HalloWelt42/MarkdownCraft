/**
 * Vorschauen von Links und Karten: Ablage im Bereich und ihr Inhalt, reine Logik ohne Oberfläche.
 *
 * Der Sync-Dienst holt das Material und legt es unter `.klartext/vorschau/<schlüssel>.json` ab, das Bild daneben
 * (FORMAT.md). Der Schlüssel ist der Anfang der SHA-256-Prüfsumme von Art und Adresse, genau wie im Dienst
 * (`dienst/markdowncraft_sync/vorschau/ablage.py`). Der Editor liest nur diese Dateien, nie die fremde Seite.
 */

import { angabenAus, type DienstAngaben } from './dienstkarten';

export const VORSCHAU_ORDNER = '.klartext/vorschau';
const SCHLUESSEL_LAENGE = 32;

/**
 * `seite`: Vorschau eines Links (aus der Seite selbst oder als Dienstkarte aus einem eigenen Dienst); `karte`:
 * Kartenbild einer Einbettung von openstreetmap.org.
 */
export type VorschauArt = 'seite' | 'karte';

export interface Ort {
  breite: number;
  laenge: number;
}

/** Linkvorschau, wie sie abgelegt ist; `bild` ist hier schon die Anzeigeadresse (oder null). */
export interface SeitenVorschau {
  art: 'seite';
  adresse: string;
  endadresse: string;
  titel: string;
  beschreibung: string;
  seitenname: string;
  wirt: string;
  bild: string | null;
  geholt: Date | null;
}

/** Kartenbild, wie es abgelegt ist; `bild` ist die Anzeigeadresse. */
export interface KartenVorschau {
  art: 'karte';
  adresse: string;
  zoom: number;
  mitte: Ort;
  markierung: Ort | null;
  bild: string | null;
  bildBreite: number;
  bildHoehe: number;
  /** Pflichtvermerk der Kachelquelle, etwa "© OpenStreetMap-Mitwirkende". */
  vermerk: string;
  geholt: Date | null;
}

/** Dienstkarte: Eintrag eines eigenen Dienstes mit Titel, kurzen Angaben und Vorschaubild. */
export interface DienstVorschau {
  art: 'dienst';
  adresse: string;
  /** Kennung der Anbindung, die geholt hat (videoarchiv, cloud-dateien, bildarchiv). */
  anbindung: string;
  /** Name des Dienstes zur Anzeige. */
  dienst: string;
  titel: string;
  angaben: DienstAngaben;
  bild: string | null;
  bildBreite: number | null;
  bildHoehe: number | null;
  geholt: Date | null;
}

export type Vorschau = SeitenVorschau | KartenVorschau | DienstVorschau;

/** Die Vorschau einer Art; ein Link zeigt die Seite oder eine Dienstkarte, je nachdem, wer geholt hat. */
export type VorschauVon<A extends VorschauArt> = A extends 'seite' ? SeitenVorschau | DienstVorschau : KartenVorschau;

function hex(puffer: ArrayBuffer): string {
  return [...new Uint8Array(puffer)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Schlüssel einer Vorschau; null, wenn die Umgebung keine Prüfsummen bilden kann (unsicherer Ursprung). */
export async function vorschauSchluessel(art: VorschauArt, adresse: string): Promise<string | null> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return null;
  const summe = await subtle.digest('SHA-256', new TextEncoder().encode(`${art}\n${adresse.trim()}`));
  return hex(summe).slice(0, SCHLUESSEL_LAENGE);
}

export function vorschauPfad(schluessel: string): string {
  return `${VORSCHAU_ORDNER}/${schluessel}.json`;
}

/** Pfad des Bilds neben der JSON-Datei; nur ein schlichter Dateiname wird angenommen. */
export function vorschauBildPfad(name: unknown): string | null {
  return typeof name === 'string' && /^[0-9a-f]{8,64}\.(webp|png|jpe?g)$/.test(name) ? `${VORSCHAU_ORDNER}/${name}` : null;
}

function text(wert: unknown, hoechstens = 600): string {
  return typeof wert === 'string' ? wert.slice(0, hoechstens) : '';
}

function zahl(wert: unknown): number | null {
  return typeof wert === 'number' && Number.isFinite(wert) ? wert : null;
}

function zeit(wert: unknown): Date | null {
  if (typeof wert !== 'string') return null;
  const d = new Date(wert);
  return Number.isNaN(d.getTime()) ? null : d;
}

function ort(roh: unknown): Ort | null {
  const o = roh as { breite?: unknown; laenge?: unknown } | null;
  const breite = zahl(o?.breite);
  const laenge = zahl(o?.laenge);
  return breite === null || laenge === null ? null : { breite, laenge };
}

/**
 * Vorschau, wie sie in der JSON-Datei steht: statt der Anzeigeadresse der Pfad des Bilds im Bereich. Verteilt sich
 * über Vereinigungen, damit `art` die Form weiter unterscheidet (Seite oder Dienst).
 */
export type Abgelegt<V extends Vorschau> = V extends Vorschau ? Omit<V, 'bild'> & { bildDatei: string | null } : never;

function seiteLesen(d: Record<string, unknown>, adresse: string): Abgelegt<SeitenVorschau> {
  return {
    art: 'seite',
    adresse,
    endadresse: text(d.endadresse, 2048) || adresse,
    titel: text(d.titel, 300),
    beschreibung: text(d.beschreibung),
    seitenname: text(d.seitenname, 120),
    wirt: text(d.wirt, 255),
    geholt: zeit(d.geholt),
    bildDatei: vorschauBildPfad(d.bild),
  };
}

/** Kennung einer Anbindung, wie der Sync-Dienst sie vergibt (`videoarchiv`, `cloud-dateien`); sie wird Teil eines Wegs. */
const ANBINDUNG_KENNUNG = /^[a-z][a-z0-9-]{0,63}$/;

function dienstLesen(d: Record<string, unknown>, adresse: string): Abgelegt<DienstVorschau> | null {
  const anbindung = text(d.anbindung, 64);
  if (!ANBINDUNG_KENNUNG.test(anbindung)) return null;
  return {
    art: 'dienst',
    adresse,
    anbindung,
    dienst: text(d.dienst, 64) || anbindung,
    titel: text(d.titel, 300),
    angaben: angabenAus(d.angaben),
    bildBreite: zahl(d.bild_breite),
    bildHoehe: zahl(d.bild_hoehe),
    geholt: zeit(d.geholt),
    bildDatei: vorschauBildPfad(d.bild),
  };
}

function karteLesen(d: Record<string, unknown>, adresse: string): Abgelegt<KartenVorschau> | null {
  const mitte = ort(d);
  const zoom = zahl(d.zoom);
  if (!mitte || zoom === null) return null;
  return {
    art: 'karte',
    adresse,
    zoom,
    mitte,
    markierung: ort(d.markierung),
    bildBreite: zahl(d.bild_breite) ?? 640,
    bildHoehe: zahl(d.bild_hoehe) ?? 320,
    vermerk: text(d.vermerk, 200),
    geholt: zeit(d.geholt),
    bildDatei: vorschauBildPfad(d.bild),
  };
}

/** Abgelegte Vorschau aus der JSON-Datei; null, wenn sie fehlt, kaputt ist oder nicht zur Art passt. */
export function vorschauLesen<A extends VorschauArt>(art: A, roh: unknown): Abgelegt<VorschauVon<A>> | null {
  const d = roh as Record<string, unknown> | null;
  if (!d || typeof d !== 'object' || typeof d.adresse !== 'string') return null;
  let gelesen: Abgelegt<Vorschau> | null = null;
  if (art === 'seite' && d.art === 'seite') gelesen = seiteLesen(d, d.adresse);
  else if (art === 'seite' && d.art === 'dienst') gelesen = dienstLesen(d, d.adresse);
  else if (art === 'karte' && d.art === 'karte') gelesen = karteLesen(d, d.adresse);
  return gelesen as unknown as Abgelegt<VorschauVon<A>> | null;
}

/**
 * Lokal abgelegte Vorschauen für den Editor (über `EditorKontext.vorschauen`). Lesen geht in jeder Ablage, in der die
 * Dateien liegen; Holen nur, wenn der Sync-Dienst den Bereich führt und die Anbindung bereit ist.
 *
 * `anbindung` nennt die Anbindung einer Dienstkarte: beim Auffrischen die der abgelegten Karte (`DienstVorschau.anbindung`),
 * bei "Als Karte" die angebotene. Dann holt allein sie, nie die Linkvorschau. Ist sie aus, kann niemand holen,
 * und die Seite bleibt, wie sie ist.
 */
export interface VorschauAblage {
  /** Liest die abgelegte Vorschau; null, wenn keine da ist. */
  lesen<A extends VorschauArt>(art: A, adresse: string): Promise<VorschauVon<A> | null>;
  /**
   * Kann der Sync-Dienst für diesen Bereich jetzt holen? Mit Adresse für genau diesen Link (eine Adresse eines
   * eigenen Dienstes holt dessen Anbindung). Ohne Können zeigt der Editor keinen Schalter.
   */
  kannHolen(art: VorschauArt, adresse?: string, anbindung?: string): boolean;
  /**
   * Gibt es in dieser Ausgabe überhaupt einen Weg zu holen? In Basic nie: Dort verspricht der Editor kein
   * Bild, das später käme, und nennt nichts, was fehlt. Ohne Angabe ja.
   */
  readonly holenGibtEs?: boolean;
  /** Holt neu und legt ab; wirft einen Fehler mit verständlicher Meldung. */
  holen<A extends VorschauArt>(art: A, adresse: string, anbindung?: string): Promise<VorschauVon<A>>;
}

/** Adresse der Karte auf openstreetmap.org (Klick auf das Kartenbild): mit Markierung und Ausschnitt. */
export function kartenSeite(karte: Pick<KartenVorschau, 'zoom' | 'mitte' | 'markierung'>): string {
  const ziel = new URL('https://www.openstreetmap.org/');
  const runden = (wert: number) => String(Math.round(wert * 1e5) / 1e5);
  if (karte.markierung) {
    ziel.searchParams.set('mlat', runden(karte.markierung.breite));
    ziel.searchParams.set('mlon', runden(karte.markierung.laenge));
  }
  ziel.hash = `map=${karte.zoom}/${runden(karte.mitte.breite)}/${runden(karte.mitte.laenge)}`;
  return ziel.toString();
}
