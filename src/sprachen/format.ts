/**
 * Zahlen, Listen, Datum und Sortierung in der Sprache der Sitzung. Statt fester Kennungen wie `'de-DE'` gehen
 * alle Stellen hierüber, damit Englisch "1.5 s", "A, B, and C" und "12/02/2026" zeigt.
 */
import { sprache } from './sprachen';

/** Zahl im Format der Sprache ("1.234,5" bzw. "1,234.5"). */
export function zahl(n: number, optionen?: Intl.NumberFormatOptions): string {
  return n.toLocaleString(sprache(), optionen);
}

const listen = new Map<string, Intl.ListFormat>();

/** "A", "A und B", "A, B und C"; mit `art` "oder": "A, B oder C". */
export function liste(teile: readonly string[], art: 'und' | 'oder' = 'und'): string {
  const schluessel = `${sprache()}:${art}`;
  let format = listen.get(schluessel);
  if (!format) {
    format = new Intl.ListFormat(sprache(), { style: 'long', type: art === 'und' ? 'conjunction' : 'disjunction' });
    listen.set(schluessel, format);
  }
  return format.format(teile);
}

/** Vergleicher für Namen und Titel in der Sprache der Sitzung (Umlaute an ihrem Platz, Zahlen der Größe nach). */
export function vergleicher(optionen?: Intl.CollatorOptions): Intl.Collator {
  return new Intl.Collator(sprache(), optionen);
}

/** `a.localeCompare(b)` in der Sprache der Sitzung. */
export function vergleichen(a: string, b: string, optionen?: Intl.CollatorOptions): number {
  return a.localeCompare(b, sprache(), optionen);
}

/** Kleinschreibung nach den Regeln der Sprache (für Suche und Vergleich). */
export function klein(text: string): string {
  return text.toLocaleLowerCase(sprache());
}

/** Datum ohne Uhrzeit. */
export function datum(d: Date | number, optionen: Intl.DateTimeFormatOptions): string {
  return new Date(d).toLocaleDateString(sprache(), optionen);
}

/** Uhrzeit ohne Datum. */
export function uhrzeit(d: Date | number, optionen: Intl.DateTimeFormatOptions): string {
  return new Date(d).toLocaleTimeString(sprache(), optionen);
}

/** Datum mit Uhrzeit. */
export function zeitpunkt(d: Date | number, optionen: Intl.DateTimeFormatOptions): string {
  return new Date(d).toLocaleString(sprache(), optionen);
}

/** Wiederverwendbares Format für Datum und Uhrzeit (wenn viele Werte gleich formatiert werden). */
export function zeitFormat(optionen: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat(sprache(), optionen);
}
