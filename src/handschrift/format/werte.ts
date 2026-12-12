/**
 * Kleine Werkzeuge des Formats `.handschrift.svg` (docs/FORMAT.md, Abschnitt Handschrift), gemeinsam für Striche
 * (`svg.ts`), Formen (`formen.ts`) und den Export (`inkml.ts`): Zahlen, Maskierung, Farbwerte für fremde Betrachter.
 */
import { SCHEMATA, type Farben } from '../../themen/schemata';

export const SVG_NAMENSRAUM = 'http://www.w3.org/2000/svg';
export const KT_NAMENSRAUM = 'urn:klartext:handschrift';

/** Farben in der Datei: Werte des Schemas Hell, damit fremde Betrachter die Schrift wie auf Papier zeigen. */
export const HELL: Farben = (SCHEMATA.find((s) => s.id === 'hell') ?? SCHEMATA[0]).farben;

/** Zahl mit höchstens zwei Nachkommastellen, ohne -0. */
export function zahl(wert: number): string {
  const r = Number(wert.toFixed(2));
  return Object.is(r, -0) ? '0' : r.toString();
}

/** Text zwischen Tags: nur `&` und `<` müssen maskiert werden (der Kopf bleibt lesbares JSON). */
export function xmlInhalt(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
}

export function xml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Wert einer Farbe in der Datei; unbekannte Namen bleiben schwarz. */
export function farbWert(name: string): string {
  return Object.hasOwn(HELL, name) ? (HELL as Record<string, string>)[name] : HELL.text;
}

/**
 * Fremdes Element auf eine Zeile, ohne wiederholte Namensraumangaben, die schon am `<svg>` stehen. Manche Serialisierer
 * geben dem Namensraum von MarkdownCraft im Ausschnitt einen erfundenen Namen (`ns1`); er heißt wieder `kt`, wie am `<svg>`.
 */
export function fremdText(text: string): string {
  let t = text;
  const erfunden = new RegExp(`\\s+xmlns:(ns\\d+)="${KT_NAMENSRAUM}"`).exec(t)?.[1];
  if (erfunden && !t.includes('xmlns:kt=')) t = t.replace(new RegExp(`\\s+xmlns:${erfunden}="${KT_NAMENSRAUM}"`, 'g'), '').replace(new RegExp(`(\\s)${erfunden}:`, 'g'), '$1kt:');
  return t
    .replace(/\s+xmlns="http:\/\/www\.w3\.org\/2000\/svg"/g, '')
    .replace(/\s+xmlns:kt="urn:klartext:handschrift"/g, '')
    .replace(/\r?\n/g, ' ');
}
