/**
 * Reine Hilfen der Hülle zu Begriffen und Erwähnungen: Filter der Liste, Art eines Ziels,
 * Varianten lesen und Erwähnungen ohne Link in einem Text verlinken.
 */
import type { Begriff } from '../../kern/vertrag';
import { Erkenner, type ErkennungsEintrag } from '../../kern/begriffe/erkennen';
import { wikiLinkSchreiben } from '../../markdown/dialekt';
import { bewertung } from './palette';
import { sprache } from '../../sprachen/sprachen';

export type ZielArt = 'seite' | 'extern' | 'weiterleitung';

export function zielArt(ziel: string): ZielArt {
  const z = ziel.trim();
  if (z.startsWith('->')) return 'weiterleitung';
  return /^[a-z][a-z0-9+.-]*:/i.test(z) || z.startsWith('//') ? 'extern' : 'seite';
}

/** Name des Begriffs hinter `-> Name`. */
export function weiterleitungsZiel(ziel: string): string {
  return ziel.trim().replace(/^->\s*/, '');
}

export function variantenLesen(text: string): string[] {
  return [...new Set(text.split(',').map((v) => v.trim()).filter(Boolean))];
}

/** Begriffe nach Suche: Name, Varianten, Ziel und Beschreibung zählen; ohne Suche alphabetisch. */
export function begriffeFiltern(liste: Begriff[], anfrage: string): Begriff[] {
  const sortiert = [...liste].sort((a, b) => a.name.localeCompare(b.name, sprache(), { sensitivity: 'base' }));
  const a = anfrage.trim();
  if (!a) return sortiert;
  return sortiert
    .map((b) => ({ b, wert: bewertung(b.name, [...b.varianten, b.ziel, b.beschreibung], a) }))
    .filter((x) => x.wert > 0)
    .sort((x, y) => y.wert - x.wert)
    .map((x) => x.b);
}

/**
 * Verlinkt alle freien Erwähnungen in `text` mit der Erkennung des Kerns (ganze Wörter, Groß/Klein egal, nie in
 * Code, Links oder HTML; dieselbe Regel wie "Erwähnungen ohne Link"). Steht im Text eine andere Schreibweise als das
 * Ziel, bleibt sie als sichtbarer Text: `[[Ziel|Schreibweise]]`.
 */
export function erwaehnungenVerlinken(text: string, woerter: readonly ErkennungsEintrag[]): { text: string; anzahl: number } {
  const treffer = new Erkenner(woerter.filter((w) => w.wort.trim() && w.ziel.trim())).erkennen(text);
  let aus = text;
  for (const t of [...treffer].reverse()) {
    const gesehen = aus.slice(t.start, t.ende);
    aus = `${aus.slice(0, t.start)}${wikiLinkSchreiben(t.ziel, gesehen)}${aus.slice(t.ende)}`;
  }
  return { text: aus, anzahl: treffer.length };
}
