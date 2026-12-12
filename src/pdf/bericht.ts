/**
 * Exportbericht (Prüfliste Nr. 30): jeder Ersatzweg des Exports wird gemeldet, nie still verloren.
 * Reine Daten, damit der Bericht aus jedem Erzeuger (Browser, App, Dienst) gleich zurückkommt.
 */

export type BerichtArt =
  | 'formel-ersatz'
  | 'formel-alt'
  | 'alt-ersatz'
  | 'bild-fehlt'
  | 'bild-extern'
  | 'bild-gewandelt'
  | 'diagramm-fehler'
  | 'diagramm-klein'
  | 'beschriftung-aufgeloest'
  | 'schrift-ersetzt'
  | 'zeichen-ersatz'
  | 'zeichen-fehlt'
  | 'medium'
  | 'quelltext'
  | 'norm';

/** Reihenfolge im Bericht: was Inhalt kostet, zuerst. */
export const BERICHT_ARTEN: readonly BerichtArt[] = [
  'formel-ersatz',
  'diagramm-fehler',
  'bild-fehlt',
  'diagramm-klein',
  'bild-extern',
  'zeichen-fehlt',
  'quelltext',
  'norm',
  'alt-ersatz',
  'formel-alt',
  'beschriftung-aufgeloest',
  'schrift-ersetzt',
  'zeichen-ersatz',
  'bild-gewandelt',
  'medium',
];

export interface BerichtEintrag {
  art: BerichtArt;
  /** Wo es passiert ist, kurz und lesbar (Formel, Dateiname, Zeichen). */
  stelle: string;
}

export interface Exportbericht {
  eintraege: BerichtEintrag[];
}

export function leererBericht(): Exportbericht {
  return { eintraege: [] };
}

const STELLE_MAX = 80;

/** Kürzt eine Stelle auf eine Zeile. */
export function stelleKuerzen(text: string): string {
  const eine = text.replace(/\s+/g, ' ').trim();
  return eine.length > STELLE_MAX ? `${eine.slice(0, STELLE_MAX - 3)}...` : eine;
}

export function melden(bericht: Exportbericht, art: BerichtArt, stelle: string): void {
  bericht.eintraege.push({ art, stelle: stelleKuerzen(stelle) });
}

export interface BerichtGruppe {
  art: BerichtArt;
  stellen: string[];
}

/** Einträge nach Art gebündelt, in der Reihenfolge von `BERICHT_ARTEN`, gleiche Stellen einmal. */
export function berichtGruppen(bericht: Exportbericht): BerichtGruppe[] {
  return BERICHT_ARTEN.map((art) => ({
    art,
    stellen: [...new Set(bericht.eintraege.filter((e) => e.art === art).map((e) => e.stelle))],
  })).filter((g) => g.stellen.length > 0);
}
