/**
 * Schnittstelle PdfErzeuger (Recherche 13, 5.2): ein Druckauftrag rein, ein PDF samt Bericht raus. Wo gesetzt wird,
 * entscheidet die Umsetzung: im Browser (`typst-wasm`), in der App (`typst-tauri`) oder im Sync-Dienst
 * (`typst-dienst`). Alle nehmen dieselbe Vorlage, dieselben Schriften und denselben Satzstand.
 */
import type { Exportbericht } from './bericht';
import type { Druckauftrag } from './modell';

/** Die Umsetzungen: im Browser, in der App, im Sync-Dienst. */
export const ERZEUGER = ['typst-wasm', 'typst-tauri', 'typst-dienst'] as const;
export type ErzeugerKennung = (typeof ERZEUGER)[number];

/** Normen des PDF: barrierefrei (PDF/UA-1) und Archiv (PDF/A-2a), in dieser Reihenfolge des Vorrangs. */
export const NORMEN = ['ua-1', 'a-2a'] as const;
export type Norm = (typeof NORMEN)[number];

/** Schritte eines Exports, wie der Dialog sie zeigt. */
export type Schritt = 'aufbereiten' | 'laden' | 'setzen' | 'vorschau';

export interface PdfLauf {
  signal: AbortSignal;
  fortschritt(schritt: Schritt): void;
}

export interface PdfErgebnis {
  pdf: Uint8Array;
  /** Normen, die das PDF erfüllt (nach allen Ersatzwegen). */
  normen: Norm[];
  /** Ersatzwege des Satzes (Formeln, Zeichen, Norm); die Aufbereitung meldet ihre eigenen. */
  bericht: Exportbericht;
}

export interface PdfErzeuger {
  readonly kennung: ErzeugerKennung;
  /** Normen, die dieser Erzeuger in einem Lauf zugleich schreibt (der Browser nur eine). */
  readonly normen: readonly Norm[];
  /** Kann dieser Erzeuger hier setzen (Fähigkeiten des Geräts, erreichbarer Dienst)? */
  verfuegbar(): Promise<boolean>;
  /** Größter Auftrag in Bytes (siehe `auftragsUmfang`), den dieser Erzeuger annimmt; null ohne Grenze. */
  grenze(): number | null;
  erzeuge(auftrag: Druckauftrag, lauf: PdfLauf): Promise<PdfErgebnis>;
}

/** Fehler eines Satzes, mit den Meldungen des Satzes für den Bericht. */
export class SatzFehler extends Error {
  constructor(readonly meldungen: string[]) {
    super(meldungen.join('\n'));
    this.name = 'SatzFehler';
  }
}

/** Der Satzkern ließ sich nicht laden (Netz, Speicher). */
export class LadeFehler extends Error {
  constructor(meldung: string) {
    super(meldung);
    this.name = 'LadeFehler';
  }
}

/** Abbruch durch die Nutzerin oder den Nutzer. */
export function abgebrochen(): DOMException {
  return new DOMException('abgebrochen', 'AbortError');
}

export function istAbbruch(fehler: unknown): boolean {
  return fehler instanceof DOMException && fehler.name === 'AbortError';
}

/**
 * Umfang eines Auftrags in Bytes: Text des Druckdokuments und alle Dateien. Maß für den Speicher des Satzes im
 * Browser (Recherche 13, 5.7: rund 1 GB für 500 Seiten Text); Grundlage der Größengrenze.
 */
export function auftragsUmfang(auftrag: Druckauftrag): number {
  let summe = new TextEncoder().encode(JSON.stringify(auftrag.dokument)).length;
  for (const daten of auftrag.anhaenge.values()) summe += daten.length;
  for (const daten of auftrag.schriften) summe += daten.length;
  return summe;
}

/** Der erste verfügbare Erzeuger in der Reihenfolge der Plattform, der den Auftrag annimmt. */
export async function erzeugerWaehlen(kandidaten: PdfErzeuger[], umfang: number): Promise<PdfErzeuger | null> {
  for (const erzeuger of kandidaten) {
    const grenze = erzeuger.grenze();
    if ((grenze === null || umfang <= grenze) && (await erzeuger.verfuegbar())) return erzeuger;
  }
  return null;
}
