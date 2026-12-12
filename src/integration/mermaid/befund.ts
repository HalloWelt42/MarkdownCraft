/**
 * Fehler beim Zeichnen eines Diagramms als Befund für den Code-Editor: Zeile aus der Meldung des Parsers, auf den
 * Quelltext umgerechnet. Mermaid zählt die Zeilen des Textes, den es vor dem Parsen aufbereitet: ohne Vorspann
 * (`---` ... `---` samt Leerzeilen danach), ohne Stil-Anweisungen (`%%{init}%%`, ihre Zeile bleibt leer stehen), ohne
 * Kommentarzeilen (`%% ...`, auch `%% kt-scale %%`, samt Leerraum davor) und ohne Leerraum am Anfang. Dieselben
 * Schritte laufen hier nach, wobei jedes Zeichen seine Stelle im Quelltext behält. Meldungen hinter der letzten Zeile
 * (Ende des Textes) zeigen auf die letzte Zeile, die der Parser sah.
 */
import type { Befund } from '../befund';
import { TEXTE_MERMAID_PRUEFUNG as T } from '../../texte/code-editor';
import { artZeile } from './sprache';

// Wie in Mermaid 12 (diagram-api/regexes.ts, diagram-api/comments.ts); tests/code-editor-mermaid.test.ts prüft die
// Zeilen gegen den echten Parser.
const ANWEISUNG = /%{2}{\s*(?:(\w+)\s*:|(\w+))\s*(?:(\w+)|((?:(?!}%{2}).|\r?\n)*))?\s*(?:}%{2})?/gi;
const KOMMENTAR = /^\s*%%(?!{)[^\n]+\n?/gm;
const LEERRAUM_AM_ANFANG = /^\s+/g;

/** Text mit der Stelle jedes Zeichens im Quelltext; `quelle` hat ein Element mehr (Ende des Textes). */
interface Abbild {
  text: string;
  quelle: number[];
}

function abbild(code: string): Abbild {
  return { text: code, quelle: Array.from({ length: code.length + 1 }, (_, i) => i) };
}

/** Nimmt die Bereiche `[von, bis)` heraus; die übrigen Zeichen behalten ihre Stelle im Quelltext. */
function herausnehmen(a: Abbild, bereiche: readonly { von: number; bis: number }[]): Abbild {
  let text = '';
  const quelle: number[] = [];
  let weiter = 0;
  for (const { von, bis } of bereiche) {
    if (von < weiter) continue;
    text += a.text.slice(weiter, von);
    quelle.push(...a.quelle.slice(weiter, von));
    weiter = bis;
  }
  text += a.text.slice(weiter);
  quelle.push(...a.quelle.slice(weiter));
  return { text, quelle };
}

function treffer(a: Abbild, muster: RegExp): { von: number; bis: number }[] {
  return [...a.text.matchAll(muster)].filter((t) => t[0].length > 0).map((t) => ({ von: t.index, bis: t.index + t[0].length }));
}

const istLeerraum = (zeichen: string | undefined) => zeichen !== undefined && /\s/.test(zeichen);
const istZeilenende = (zeichen: string | undefined) => zeichen === '\n' || zeichen === '\r';

/** Letztes Zeilenende im Leerraum ab `ab`, sonst -1. */
function letztesZeilenende(text: string, ab: number): number {
  let ende = -1;
  for (let i = ab; i < text.length && istLeerraum(text[i]); i++) if (istZeilenende(text[i])) ende = i;
  return ende;
}

/** Länge des Vorspanns (`---` ... `---` samt Leerraum bis zum letzten Zeilenende danach), 0 ohne. */
export function vorspannLaenge(text: string): number {
  let einzug = 0;
  while (istLeerraum(text[einzug]) && !istZeilenende(text[einzug])) einzug++;
  if (!text.startsWith('---', einzug)) return 0;
  let koerper = -1;
  for (let i = einzug + 3; i < text.length && istLeerraum(text[i]); i++) {
    if (istZeilenende(text[i])) {
      koerper = i + 1;
      break;
    }
  }
  if (koerper < 0) return 0;
  const zaun = `${text.slice(0, einzug)}---`;
  for (let i = koerper; i < text.length; i++) {
    if (!istZeilenende(text[i]) || !text.startsWith(zaun, i + 1)) continue;
    const ende = letztesZeilenende(text, i + 1 + zaun.length);
    if (ende >= 0) return ende + 1;
  }
  return 0;
}

/** Der Text, den der Parser sieht, mit den Stellen im Quelltext. */
function wieDerParser(code: string): Abbild {
  let a = abbild(code);
  a = herausnehmen(a, [{ von: 0, bis: vorspannLaenge(a.text) }]);
  a = herausnehmen(a, treffer(a, ANWEISUNG));
  a = herausnehmen(a, treffer(a, KOMMENTAR));
  return herausnehmen(a, treffer(a, LEERRAUM_AM_ANFANG));
}

/** Nummer (ab 0) der Zeile im Quelltext zur Zeilennummer (ab 1) des Parsers. */
export function quelltextZeile(code: string, parserZeile: number): number {
  const a = wieDerParser(code);
  const anfaenge = [0];
  for (let i = 0; i < a.text.length; i++) if (a.text[i] === '\n' && i + 1 < a.text.length) anfaenge.push(i + 1);
  const anfang = anfaenge[Math.min(Math.max(parserZeile, 1), anfaenge.length) - 1];
  const stelle = a.quelle[anfang] ?? code.length;
  return code.slice(0, stelle).split('\n').length - 1;
}

function zeilenBereich(zeilen: readonly string[], nummer: number): { von: number; bis: number } {
  let von = 0;
  for (let i = 0; i < nummer; i++) von += zeilen[i].length + 1;
  return { von, bis: von + zeilen[nummer].length };
}

/** Befund zum Fehler beim Zeichnen; ohne Zeile markiert er die Zeile mit der Diagrammart. Die Zeile nennt die Liste der Befunde. */
export function mermaidBefund(code: string, parserZeile: number | null, unbekannteArt: boolean): Befund {
  const zeilen = code.split('\n');
  const art = artZeile(zeilen) ?? 0;
  const nummer = unbekannteArt || parserZeile === null ? art : quelltextZeile(code, parserZeile);
  const { von, bis } = zeilenBereich(zeilen, nummer);
  const meldung = unbekannteArt ? T.unbekannteArt : parserZeile === null ? T.allgemein : T.hier;
  return { von, bis, schwere: 'fehler', meldung };
}
