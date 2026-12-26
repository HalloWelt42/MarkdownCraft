/**
 * Medien als eigene Zeile: ein Absatz, der nur aus einem Bild (`![..](..)`), einem `<img>`-Tag (gelesen) oder einem Link
 * mit Titel `anhang`, `tonnotiz` bzw. `embed` besteht. Lesen (Tokenizer und Umwandlung in Knoten) und Schreiben stehen hier
 * gemeinsam, damit die Schreibweise aus FORMAT.md genau eine Stelle hat.
 */
import { Extension, type JSONContent, type MarkdownLexerConfiguration, type MarkdownToken, type MarkdownTokenizer } from '@tiptap/core';
import { KNOTEN } from './namen';
import { artAusPfad } from '../dateiarten';
import {
  SCHLUESSEL_ANHANG,
  SCHLUESSEL_EINBETTUNG,
  SCHLUESSEL_TONNOTIZ,
  titelLesen,
  titelMitSchluessel,
  titelNachSchluessel,
  titelSchluessel,
  titelSchreiben,
  type MedienTitel,
} from '../medientitel';
import { tonnotizKennung } from '../../../../tonnotizen/modell';
import { attributeAusTitel, titelAusAttributen } from './attribute';
import { bildSchreiben, linkSchreiben, tagAttributeLesen } from '../schreibweise';

export const MEDIENZEILE = 'ktMedienzeile';

type Zeile =
  | { form: 'bild'; ziel: string; titel: string; text: string }
  | { form: 'link'; ziel: string; titel: string; text: string }
  | { form: 'img'; attribute: Record<string, string> };

export type MedienzeilenToken = MarkdownToken & { type: typeof MEDIENZEILE; zeile: Zeile };

function ersteZeile(src: string): { zeile: string; rest: string } {
  const ende = src.indexOf('\n');
  return ende < 0 ? { zeile: src, rest: '' } : { zeile: src.slice(0, ende), rest: src.slice(ende + 1) };
}

/** Zeilen, die einen Absatz unterbrechen (CommonMark): Überschrift, Zitat, Liste, Zaun, HTML, Trennlinie. */
const UNTERBRICHT = /^ {0,3}(?:#{1,6}(?:\s|$)|>|[-*+]\s+\S|\d{1,9}[.)]\s+\S|`{3,}|~{3,}|<|(?:\*\s*){3,}$|(?:_\s*){3,}$)/;
/** Unterstreichung einer Setext-Überschrift: macht die Zeile davor zur Überschrift. */
const SETEXT = /^ {0,3}(?:=+|-+)\s*$/;

/**
 * Steht die Zeile allein? Danach folgt eine Leerzeile, das Ende oder ein Block, der einen Absatz
 * unterbricht. Bewusst ohne Rückfrage beim Lexer: die Probe dort verbiegt dessen Zustand.
 */
export function stehtAllein(rest: string): boolean {
  if (rest === '') return true;
  const naechste = ersteZeile(rest).zeile;
  if (naechste.trim() === '') return true;
  return !SETEXT.test(naechste) && UNTERBRICHT.test(naechste);
}

/**
 * In Listenpunkten lexen Absätze als "text" (state.top ist dort aus). Ein Bild allein als erster Block eines
 * Listenpunkts bleibt deshalb ein Bild im Text, sonst schöbe der Listenpunkt einen leeren Absatz davor. Weiter unten
 * im Punkt und in Behältern (`innereBloecke`, mit Leerzeile vorweg) wird es ein Block wie außerhalb, sonst
 * käme ein Bild, das dort eingefügt wurde, nach dem Speichern als Bild im Text zurück.
 */
function ersterImListenpunkt(tokens: MarkdownToken[], lexer: MarkdownLexerConfiguration): boolean {
  return tokens.length === 0 && lexer.blockTokens('a')[0]?.type === 'text';
}

function ohneLeerText(tokens: MarkdownToken[]): MarkdownToken[] {
  return tokens.filter((t) => !(t.type === 'text' && (t.raw ?? '').trim() === ''));
}

function zeileErkennen(kandidat: string, lexer: MarkdownLexerConfiguration): Zeile | null {
  if (/^<img\b[^>]*>$/i.test(kandidat)) {
    const attribute = tagAttributeLesen(kandidat);
    return attribute.src ? { form: 'img', attribute } : null;
  }
  if (!kandidat.startsWith('![') && !kandidat.startsWith('[')) return null;
  const tokens = ohneLeerText(lexer.inlineTokens(kandidat));
  if (tokens.length !== 1) return null;
  const [token] = tokens;
  const ziel = String(token.href ?? '');
  const titel = String(token.title ?? '');
  const text = String(token.text ?? '');
  if (token.type === 'image') return { form: 'bild', ziel, titel, text };
  const schluessel = token.type === 'link' ? titelSchluessel(titel) : null;
  // Ohne Kennung ist es keine Tonnotiz, sondern ein Link wie jeder andere.
  if (schluessel === SCHLUESSEL_TONNOTIZ && !tonnotizKennung(ziel)) return null;
  if (schluessel) return { form: 'link', ziel, titel, text };
  return null;
}

export const medienzeilenTokenizer: MarkdownTokenizer = {
  name: MEDIENZEILE,
  level: 'block',
  // Nie mitten in einen Absatz schneiden: Medienzeilen beginnen nur dort, wo ohnehin ein Block beginnt.
  start: () => -1,
  tokenize(src, tokens, lexer) {
    const { zeile, rest } = ersteZeile(src);
    if (/^ {4,}|^\t/.test(zeile)) return undefined;
    const kandidat = zeile.trim();
    if (!kandidat || !stehtAllein(rest)) return undefined;
    const erkannt = zeileErkennen(kandidat, lexer);
    if (!erkannt || ersterImListenpunkt(tokens, lexer)) return undefined;
    const raw = src.length > zeile.length ? `${zeile}\n` : zeile;
    return { type: MEDIENZEILE, raw, zeile: erkannt } as MedienzeilenToken;
  },
};

/** Pixelbreite eines Bildes im Titel (`width=300px`); die Breite ohne Einheit ist in Prozent. */
const PIXEL_BREITE = /^width\s*=\s*(\d+(?:\.\d+)?)\s*px$/i;

function medienKnoten(ziel: string, alt: string, titel: MedienTitel, extra: Record<string, unknown> = {}): JSONContent {
  const art = artAusPfad(ziel);
  const typ = art === 'video' ? KNOTEN.video : art === 'audio' ? KNOTEN.audio : art === 'pdf' ? KNOTEN.pdf : KNOTEN.bild;
  const textAttribut = typ === KNOTEN.bild ? { alt } : { titel: alt };
  const pixel = typ === KNOTEN.bild ? titel.weitere.find((teil) => PIXEL_BREITE.test(teil)) : undefined;
  const eigene = pixel ? { ...titel, weitere: titel.weitere.filter((teil) => teil !== pixel) } : titel;
  const pixelBreite = pixel ? { pixelBreite: PIXEL_BREITE.exec(pixel)![1] } : {};
  return { type: typ, attrs: { src: ziel, ...textAttribut, ...attributeAusTitel(eigene), ...pixelBreite, ...extra } };
}

function imgKnoten(attribute: Record<string, string>): JSONContent {
  const titel = titelLesen(attribute.title);
  const breite = attribute.width ?? null;
  const prozent = breite && /^\s*\d+(?:\.\d+)?\s*%\s*$/.test(breite) ? Math.round(parseFloat(breite)) : null;
  if (prozent !== null && prozent >= 1 && prozent <= 100) titel.breite = prozent;
  return medienKnoten(attribute.src, attribute.alt ?? '', titel, { pixelBreite: prozent === null ? breite : null });
}

/** Wandelt eine erkannte Medienzeile in den passenden Knoten. */
export function zeileZuKnoten(zeile: Zeile): JSONContent {
  if (zeile.form === 'img') return imgKnoten(zeile.attribute);
  if (zeile.form === 'bild') return medienKnoten(zeile.ziel, zeile.text, titelLesen(zeile.titel));
  const rest = titelNachSchluessel(zeile.titel);
  if (titelSchluessel(zeile.titel) === SCHLUESSEL_ANHANG) {
    return { type: KNOTEN.anhang, attrs: { href: zeile.ziel, name: zeile.text, weitere: rest.weitere } };
  }
  if (titelSchluessel(zeile.titel) === SCHLUESSEL_TONNOTIZ) {
    return { type: KNOTEN.tonnotiz, attrs: { ziel: zeile.ziel, name: zeile.text, weitere: rest.weitere } };
  }
  return { type: KNOTEN.einbettung, attrs: { url: zeile.ziel, titel: zeile.text, ...attributeAusTitel(rest) } };
}

/** Liest Medienzeilen; als eigene Erweiterung, damit genau ein Handler diese Zeilen umwandelt. */
export const Medienzeile = Extension.create({
  name: 'medienzeile',
  markdownTokenName: MEDIENZEILE,
  markdownTokenizer: medienzeilenTokenizer,
  parseMarkdown: (token) => zeileZuKnoten((token as MedienzeilenToken).zeile),
});

// ---------- Schreiben ----------

function text(wert: unknown): string {
  return typeof wert === 'string' ? wert : '';
}

/**
 * Bild, Video, Audio und PDF in Bild-Schreibweise (nie als `<img>`). Eine Pixelbreite steht als
 * `width=300px` im Titel; eine Breite aus `<img width>`, die keine Zahl ist, bleibt als Teil des Titels wörtlich.
 */
export function medienSchreiben(knoten: JSONContent): string {
  const attrs = knoten.attrs ?? {};
  const titel = titelAusAttributen(attrs);
  const alt = knoten.type === KNOTEN.bild ? text(attrs.alt) : text(attrs.titel);
  const pixel = knoten.type === KNOTEN.bild ? text(attrs.pixelBreite).trim() : '';
  if (pixel && titel.breite === null) {
    const zahl = /^(\d+(?:\.\d+)?)\s*(?:px)?$/i.exec(pixel);
    titel.weitere = [zahl ? `width=${zahl[1]}px` : `width=${pixel}`, ...titel.weitere];
  }
  return bildSchreiben(alt, text(attrs.src), titelSchreiben(titel));
}

export function anhangSchreiben(knoten: JSONContent): string {
  const attrs = knoten.attrs ?? {};
  const weitere = Array.isArray(attrs.weitere) ? (attrs.weitere as string[]) : [];
  return linkSchreiben(text(attrs.name), text(attrs.href), titelMitSchluessel(SCHLUESSEL_ANHANG, { weitere }));
}

export function tonnotizSchreiben(knoten: JSONContent): string {
  const attrs = knoten.attrs ?? {};
  const weitere = Array.isArray(attrs.weitere) ? (attrs.weitere as string[]) : [];
  return linkSchreiben(text(attrs.name), text(attrs.ziel), titelMitSchluessel(SCHLUESSEL_TONNOTIZ, { weitere }));
}

export function einbettungSchreiben(knoten: JSONContent): string {
  const attrs = knoten.attrs ?? {};
  const url = text(attrs.url);
  if (!url) return '';
  return linkSchreiben(text(attrs.titel), url, titelMitSchluessel(SCHLUESSEL_EINBETTUNG, titelAusAttributen(attrs)));
}
