/**
 * Vorspann (YAML zwischen `---` am Dateianfang): wo er steht. MarkdownCraft gibt ihn wörtlich zurück. Was darin steht, liest
 * und schreibt allein `eigenschaften.ts`, auch Titel, Symbol und Schlagwörter.
 */
import { zerlegeText } from './textform';

/**
 * Attribut des Dokumentknotens im Editor, das den Vorspann wörtlich hält. So ist eine Änderung am Vorspann
 * ein Schritt im Verlauf wie eine Änderung am Text.
 */
export const VORSPANN_ATTRIBUT = 'vorspann';

const BOM = '\uFEFF';

/**
 * Länge des Vorspanns im einheitlichen Text (nur `\n`), samt Zeilenumbruch nach der Schlusszeile; 0 ohne Vorspann.
 * Die Zeile nach dem öffnenden `---` darf nicht leer sein, sonst ist es eine Trennlinie. Ein Vorspann nur aus
 * Kommentaren und Leerzeilen ist ein leeres YAML-Dokument und damit ein Vorspann ohne Eigenschaften: Die
 * Kommentare gehören dem Nutzer und werden nicht zur Überschrift. Das gilt überall, wo MarkdownCraft den Vorspann sucht.
 */
export function vorspannLaenge(einheitlich: string): number {
  const treffer = /^---[ \t]*\n(?:(?![ \t]*\n)[^\n]*\n(?:[^\n]*\n)*?)?(?:---|\.\.\.)[ \t]*(?:\n|$)/.exec(einheitlich);
  if (!treffer) return 0;
  const zeilen = treffer[0].replace(/\n$/, '').split('\n').slice(1, -1);
  const gueltig = zeilen.every(istYamlZeile) && (zeilen.some(istYamlEintrag) || zeilen.every(istLeerOderKommentar));
  return gueltig ? treffer[0].length : 0;
}

/** `schlüssel:` oder ein Listeneintrag auf oberster Ebene. */
function istYamlEintrag(zeile: string): boolean {
  return /^(?:-(?:[ \t]|$)|[^\s:#][^:]*:(?:[ \t]|$))/.test(zeile);
}

/** Leerzeile oder Kommentar, auch eingerückt. */
function istLeerOderKommentar(zeile: string): boolean {
  return /^[ \t]*(?:#|$)/.test(zeile);
}

/**
 * Zeile, die in einem YAML-Vorspann stehen kann: leer, eingerückt, Kommentar, Listeneintrag oder `schlüssel:`.
 * So wird eine Trennlinie am Dateianfang mit Text und einer späteren Trennlinie nicht zum Vorspann.
 */
function istYamlZeile(zeile: string): boolean {
  return /^(?:$|[ \t]|#|-(?:[ \t]|$)|[^\s:#][^:]*:(?:[ \t]|$))/.test(zeile);
}

/** Lage des Vorspanns im Dateitext (mit BOM und Zeilenenden wie gelesen). */
export interface Vorspann {
  /** Vorspann samt Trennzeilen, wörtlich. */
  text: string;
  /** Stelle im Dateitext, an der der Vorspann beginnt (1 bei BOM). */
  start: number;
  /** Stelle im Dateitext direkt nach dem Vorspann. */
  laenge: number;
}

export function vorspannFinden(text: string): Vorspann | null {
  // Ohne `---` am Anfang gibt es keinen; lange Texte fragen das bei jeder Änderung.
  if (!text.startsWith('---', text.startsWith(BOM) ? 1 : 0)) return null;
  const zerlegt = zerlegeText(text);
  const laenge = vorspannLaenge(zerlegt.einheitlich);
  if (laenge === 0) return null;
  const start = zerlegt.bom ? 1 : 0;
  const ende = start + zerlegt.originalStelle(laenge);
  return { text: text.slice(start, ende), start, laenge: ende };
}

/**
 * Unterscheiden sich zwei Dateitexte nur im Vorspann, liefert das den neuen Vorspann (leer, wenn er wegfällt), sonst
 * null. BOM und alles nach dem Vorspann müssen Zeichen für Zeichen gleich sein.
 */
export function nurVorspannNeu(alt: string, neu: string): string | null {
  const bom = alt.startsWith(BOM);
  if (neu.startsWith(BOM) !== bom) return null;
  const vorher = vorspannFinden(alt);
  const nachher = vorspannFinden(neu);
  const ohne = bom ? 1 : 0;
  return alt.slice(vorher?.laenge ?? ohne) === neu.slice(nachher?.laenge ?? ohne) ? (nachher?.text ?? '') : null;
}
