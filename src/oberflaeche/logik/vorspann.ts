/**
 * Schlagwörter im Vorspann (YAML zwischen `---` am Dateianfang) und der Text darunter. Die Schlagwörter sind die
 * Eigenschaft `tags`: Lesen und Schreiben gehen über `markdown/eigenschaften.ts`, so gilt für den Vorspann
 * nur eine Regel. Geschrieben werden nur die Zeilen von `tags`, der Rest des Vorspanns bleibt Zeichen für Zeichen.
 * Wo der Vorspann steht, sagt dieselbe Regel wie im Editor (`vorspannFinden`); zerlegt wird er hier nicht.
 */
import { schlagwoerterFeldLesen, schlagwoerterSchreiben, type SchlagwortFeld } from '../../markdown/eigenschaften';
import { zerlegeText } from '../../markdown/textform';
import { vorspannFinden } from '../../markdown/vorspann';

const BOM = '﻿';

/** Text ohne Vorspann (für Statistik und Leer-Erkennung), ohne BOM. */
export function rumpf(text: string): string {
  return text.slice(vorspannFinden(text)?.laenge ?? (text.startsWith(BOM) ? BOM.length : 0));
}

/**
 * Ersetzt den Text unter dem Vorspann; der Vorspann bleibt Zeichen für Zeichen. Der neue Text bekommt die Zeilenenden
 * der Datei, und endet der Vorspann ohne Zeilenende am Dateiende, kommt eines dazwischen.
 */
export function rumpfErsetzen(text: string, neuerRumpf: string): string {
  const gefunden = vorspannFinden(text);
  const vorne = gefunden ? text.slice(0, gefunden.laenge) : text.startsWith(BOM) ? BOM : '';
  const zeilenende = zerlegeText(text).zeilenende;
  const rumpfText = zeilenende === '\r\n' ? neuerRumpf.replace(/\r?\n/g, '\r\n') : neuerRumpf;
  const fuge = gefunden && rumpfText !== '' && !/[\r\n]$/.test(vorne) ? zeilenende : '';
  return vorne + fuge + rumpfText;
}

/** Schlagwörter der Seite und ob `schlagwoerterSetzen` sie ändern kann (`markdown/eigenschaften.ts`). */
export type Schlagwoerter = SchlagwortFeld;

/**
 * Schlagwörter der Seite: eine Liste (`tags: [a, b]` oder Zeilen mit `- a`) oder ein einzelner Wert, schlicht mit Kommas
 * getrennt (`tags: a, b`); gelesen wie überall (`schlagwoerterFeldLesen`).
 */
export function schlagwoerterLesen(text: string): Schlagwoerter {
  return schlagwoerterFeldLesen(text);
}

/**
 * Setzt die Schlagwörter über dieselbe Stelle wie die Eigenschaften (`schlagwoerterSchreiben`); ohne Schlagwörter
 * entfällt der Eintrag (und ein dann leerer Vorspann). Ist der Vorspann kein gültiges YAML, bleibt der Text, wie er ist.
 */
export function schlagwoerterSetzen(text: string, schlagwoerter: string[]): string {
  return schlagwoerterSchreiben(text, [...new Set(schlagwoerter.map((s) => s.trim()).filter(Boolean))]);
}
