/**
 * Ein Pinsel als reine Daten. `WERTE` beschreibt jede Zahl einmal: Grenzen, Schritt und Gruppe. Daraus
 * prüft `pinselLesen` gespeicherte Pinsel, und das Pinselstudio baut daraus seine Regler.
 */
import { neueKennung } from '../../handschrift/modell';
import { spitzePruefen } from './spitze';

/** Was der Pinsel mit der Ebene macht. Die ersten zwei sind trocken (Strichpuffer), der Rest arbeitet auf der Farbe, die da ist. */
export const WIRKUNGEN = ['farbe', 'radieren', 'nass', 'schmieren', 'abstumpfen', 'weich', 'verfluessigen', 'klonen'] as const;
export type Wirkung = (typeof WIRKUNGEN)[number];

export const SPITZEN = [
  'rund', 'flach', 'kreide', 'kohle', 'borsten', 'trocken', 'schwamm', 'spritzer', 'fleck', 'wolke', 'blatt', 'gras', 'stern', 'punkte', 'faeden', 'bild',
] as const;
export type Spitze = (typeof SPITZEN)[number];

export const KOERNER = ['keins', 'fein', 'papier', 'aquarell', 'leinwand', 'kohle', 'rauschen', 'holz', 'schraffur', 'raster', 'stein'] as const;
export type Korn = (typeof KOERNER)[number];

export const DREHUNGEN = ['fest', 'strich', 'stift', 'zufall'] as const;
export type Drehung = (typeof DREHUNGEN)[number];

export const FAMILIEN = ['zeichnen', 'tinte', 'malen', 'aquarell', 'kreide', 'spruehen', 'struktur', 'wischen', 'radierer', 'eigene'] as const;
export type Familie = (typeof FAMILIEN)[number];

export interface WertAngabe {
  min: number;
  max: number;
  schritt: number;
  vorgabe: number;
  gruppe: WertGruppe;
  /** Anzeige: Prozent, Pixel, Grad oder Faktor. */
  einheit: '%' | 'px' | '°' | 'x';
}
export const WERT_GRUPPEN = ['strich', 'spitze', 'korn', 'dynamik', 'farbe', 'nass'] as const;
export type WertGruppe = (typeof WERT_GRUPPEN)[number];

const w = (gruppe: WertGruppe, min: number, max: number, schritt: number, vorgabe: number, einheit: WertAngabe['einheit'] = '%'): WertAngabe =>
  ({ gruppe, min, max, schritt, vorgabe, einheit });

export const WERTE = {
  // Strich
  groesse: w('strich', 1, 600, 1, 20, 'px'),
  deckkraft: w('strich', 0.01, 1, 0.01, 1),
  /** Deckung, die ein Zug ohne Absetzen erreicht. */
  fluss: w('strich', 0.01, 1, 0.01, 1),
  /** Abstand der Stempel als Anteil des Durchmessers. */
  abstand: w('strich', 0.02, 3, 0.01, 0.08),
  streuung: w('strich', 0, 3, 0.01, 0),
  anzahl: w('strich', 1, 8, 1, 1, 'x'),
  glaettung: w('strich', 0, 1, 0.01, 0.25),
  /** Länge des Auslaufs in Durchmessern. */
  auslaufAnfang: w('strich', 0, 20, 0.5, 0, 'x'),
  auslaufEnde: w('strich', 0, 20, 0.5, 0, 'x'),
  // Spitze
  haerte: w('spitze', 0, 1, 0.01, 0.9),
  rundheit: w('spitze', 0.05, 1, 0.01, 1),
  winkel: w('spitze', 0, 180, 1, 0, '°'),
  zufallWinkel: w('spitze', 0, 1, 0.01, 0),
  zufallGroesse: w('spitze', 0, 1, 0.01, 0),
  zufallDeckung: w('spitze', 0, 1, 0.01, 0),
  // Korn
  kornMass: w('korn', 0.1, 4, 0.05, 1, 'x'),
  kornTiefe: w('korn', 0, 1, 0.01, 0),
  kornKontrast: w('korn', 0, 1, 0.01, 0.5),
  // Dynamik
  druckGroesse: w('dynamik', 0, 1, 0.01, 0.5),
  druckDeckung: w('dynamik', 0, 1, 0.01, 0),
  /** Unter 1 spricht der Pinsel früh an, darüber erst bei festem Druck. */
  druckKurve: w('dynamik', 0.3, 3, 0.05, 1, 'x'),
  neigungGroesse: w('dynamik', 0, 6, 0.1, 0, 'x'),
  neigungDeckung: w('dynamik', 0, 1, 0.01, 0),
  /** Schnelle Züge: unter 0 dünner, über 0 breiter. */
  tempoGroesse: w('dynamik', -1, 1, 0.01, 0),
  // Farbe
  nasskante: w('farbe', 0, 1, 0.01, 0),
  farbTon: w('farbe', 0, 1, 0.01, 0),
  farbSaettigung: w('farbe', 0, 1, 0.01, 0),
  farbHelligkeit: w('farbe', 0, 1, 0.01, 0),
  /** Mit dem Druck wandert die Farbe zur zweiten Farbe. */
  zweitfarbe: w('farbe', 0, 1, 0.01, 0),
  // Nass und Wischen
  /** Anteil der eigenen Farbe am Auftrag. */
  ladung: w('nass', 0, 1, 0.01, 0.6),
  /** Wie lange der Pinsel aufgenommene Farbe mitträgt. */
  zug: w('nass', 0, 0.99, 0.01, 0.6),
  /** Wie schnell die eigene Farbe auf dem Weg zur Neige geht. */
  verbrauch: w('nass', 0, 1, 0.01, 0),
} as const satisfies Record<string, WertAngabe>;

export type WertName = keyof typeof WERTE;
export const WERT_NAMEN = Object.keys(WERTE) as WertName[];

export interface PinselWahl {
  wirkung: Wirkung;
  spitze: Spitze;
  drehung: Drehung;
  korn: Korn;
}
export interface PinselSchalter {
  /** Stempel decken sich im Strich immer weiter zu; aus: der Strich bleibt gleichmäßig. */
  aufbau: boolean;
  /** Korn läuft mit dem Pinsel mit; aus: es liegt fest auf dem Blatt. */
  kornMit: boolean;
  /** Farben mischen sich wie Pigmente. */
  pigment: boolean;
  /** Farbstreuung je Strich statt je Stempel. */
  farbeJeStrich: boolean;
}

export interface Pinsel extends Record<WertName, number>, PinselWahl, PinselSchalter {
  id: string;
  /** Eigener Name; eingebaute Pinsel holen ihren Namen aus den Texten. */
  name?: string;
  familie: Familie;
  /** Graustufen der eigenen Spitze; gilt mit `spitze: 'bild'`. */
  bild?: string;
}

const SCHALTER: PinselSchalter = { aufbau: true, kornMit: false, pigment: false, farbeJeStrich: false };
export const SCHALTER_NAMEN = Object.keys(SCHALTER) as (keyof PinselSchalter)[];
const WAHL: PinselWahl = { wirkung: 'farbe', spitze: 'rund', drehung: 'fest', korn: 'keins' };
const WAHLEN = { wirkung: WIRKUNGEN, spitze: SPITZEN, drehung: DREHUNGEN, korn: KOERNER } as const;

export function pinselAus(id: string, familie: Familie, werte: Partial<Omit<Pinsel, 'id' | 'familie'>> = {}): Pinsel {
  const zahlen = Object.fromEntries(WERT_NAMEN.map((n) => [n, WERTE[n].vorgabe])) as Record<WertName, number>;
  return { id, familie, ...zahlen, ...WAHL, ...SCHALTER, ...werte };
}

/** Zahl auf Grenzen und Schritt der Angabe. */
export function wertPruefen(name: WertName, wert: unknown): number {
  const a: WertAngabe = WERTE[name];
  if (typeof wert !== 'number' || !Number.isFinite(wert)) return a.vorgabe;
  const gestuft = Math.round(wert / a.schritt) * a.schritt;
  return Number(Math.min(a.max, Math.max(a.min, gestuft)).toFixed(3));
}

/** Gespeicherter Pinsel, jede Angabe geprüft; null ohne Kennung. */
export function pinselLesen(roh: unknown): Pinsel | null {
  if (!roh || typeof roh !== 'object') return null;
  const o = roh as Record<string, unknown>;
  if (typeof o.id !== 'string' || !o.id) return null;
  const familie = (FAMILIEN as readonly unknown[]).includes(o.familie) ? (o.familie as Familie) : 'eigene';
  const p = pinselAus(o.id, familie);
  for (const n of WERT_NAMEN) if (n in o) p[n] = wertPruefen(n, o[n]);
  for (const n of SCHALTER_NAMEN) if (typeof o[n] === 'boolean') p[n] = o[n] as boolean;
  if ((WAHLEN.wirkung as readonly unknown[]).includes(o.wirkung)) p.wirkung = o.wirkung as Wirkung;
  if ((WAHLEN.spitze as readonly unknown[]).includes(o.spitze)) p.spitze = o.spitze as Spitze;
  if ((WAHLEN.drehung as readonly unknown[]).includes(o.drehung)) p.drehung = o.drehung as Drehung;
  if ((WAHLEN.korn as readonly unknown[]).includes(o.korn)) p.korn = o.korn as Korn;
  const bild = spitzePruefen(o.bild);
  if (bild) p.bild = bild;
  else if (p.spitze === 'bild') p.spitze = 'rund';
  if (typeof o.name === 'string' && o.name.trim()) p.name = o.name.trim().slice(0, 60);
  return p;
}

/** Kopie als eigener Pinsel. */
export const pinselKopie = (p: Pinsel, name: string): Pinsel => ({ ...p, id: neueKennung('pinsel'), familie: 'eigene', name });

/** Arbeitet der Pinsel auf der Farbe, die schon da ist (statt im Strichpuffer)? */
export const istNass = (p: Pick<Pinsel, 'wirkung'>): boolean => p.wirkung !== 'farbe' && p.wirkung !== 'radieren';

/** Trägt der Pinsel eigene Farbe auf? Dann wirkt die Farbwahl. */
export const hatFarbe = (p: Pick<Pinsel, 'wirkung'>): boolean => p.wirkung === 'farbe' || p.wirkung === 'nass';
