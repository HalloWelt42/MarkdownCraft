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

/**
 * Name einer Mappe zum Anzeigen: die Titel der Ordnerseiten entlang des Pfads, `Astrax / Flotten`. Ohne
 * Titel der letzte Teil des Pfads. `titel` liefert den Titel einer Seite oder eines Ordners.
 */
export function mappeAnzeige(mappe: string, titel: (pfad: string) => string | undefined): string {
  const teile = mappe.split('/').filter(Boolean);
  return teile.map((teil, i) => titel(teile.slice(0, i + 1).join('/')) ?? teil).join(' / ');
}

/** Mappen, in denen es einen gleichnamigen Begriff gibt (ohne die eigene), nach Pfad sortiert. */
export function namensvettern(liste: readonly Begriff[], name: string, mappe: string): string[] {
  const n = name.trim().toLowerCase();
  if (!n) return [];
  const m = mappe.toLowerCase();
  const mappen = liste.filter((b) => b.name.toLowerCase() === n && b.mappe.toLowerCase() !== m).map((b) => b.mappe);
  return [...new Set(mappen)].sort((x, y) => x.localeCompare(y, sprache(), { sensitivity: 'base' }));
}

/** Gruppen der Seite Begriffe: zuerst der ganze Bereich, dann jede Mappe mit eigenen Begriffen, nach Pfad sortiert. */
export function nachMappen(liste: readonly Begriff[]): { mappe: string; begriffe: Begriff[] }[] {
  const gruppen = new Map<string, Begriff[]>();
  for (const b of liste) {
    const schluessel = b.mappe.toLowerCase();
    const g = gruppen.get(schluessel);
    if (g) g.push(b);
    else gruppen.set(schluessel, [b]);
  }
  return [...gruppen.values()]
    .map((begriffe) => ({ mappe: begriffe[0].mappe, begriffe }))
    .sort((x, y) => (x.mappe === '' ? -1 : y.mappe === '' ? 1 : x.mappe.localeCompare(y.mappe, sprache(), { sensitivity: 'base' })));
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
