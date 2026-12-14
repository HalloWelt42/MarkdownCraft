/**
 * Suche im Notizkalender: getippte Einträge, deren Text das Suchwort enthält (ohne Groß und Klein). Die
 * Handschrift ist Tinte und wird nicht durchsucht. Treffer nach Tag und Uhrzeit sortiert.
 */
import type { Eintrag, KalenderAngaben } from './angaben';

export interface Treffer {
  id: string;
  eintrag: Eintrag;
}

/** Höchstens so viele Treffer zeigt die Suche (mehr sind kein Überblick mehr). */
export const SUCHE_GRENZE = 200;

export function eintraegeSuchen(k: KalenderAngaben, wort: string, sprache = 'de'): Treffer[] {
  const w = wort.trim().toLocaleLowerCase(sprache);
  if (!w) return [];
  return Object.entries(k.eintraege)
    .filter(([, e]) => e.text.toLocaleLowerCase(sprache).includes(w))
    .map(([id, eintrag]) => ({ id, eintrag }))
    .sort((a, b) => a.eintrag.tag.localeCompare(b.eintrag.tag) || (a.eintrag.von ?? '').localeCompare(b.eintrag.von ?? ''));
}
