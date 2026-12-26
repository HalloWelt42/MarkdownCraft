/**
 * Spalten (FORMAT.md, "Spalten"): Behälter `spalten` mit dem Layout in der Zaunzeile und darin 2 bis 4
 * Behältern `spalte`, Schreibweise der Zäune in src/markdown/behaelter.ts:
 *
 *   ::::spalten gleich
 *
 *   :::spalte
 *
 *   Markdown
 *
 *   :::
 *
 *   :::spalte
 *   ...
 *   :::
 *
 *   ::::
 *
 * Layouts gleich, links-schmal, rechts-schmal, mitte-breit. Unbekannte Layoutnamen bleiben beim Speichern erhalten
 * und werden wie "gleich" gezeigt. Steht zwischen den Spalten etwas anderes oder passt die Zahl nicht, bleibt der
 * Block als Rohblock wörtlich erhalten.
 *
 * Gelesen wird auch die ältere Form `<div class="kt-spalten" data-layout="gleich">` mit `<div class="kt-spalte">`, mit
 * jeder Einrückung der Tags; eingerückter Inhalt ohne Leerzeile nach `<div class="kt-spalte">` wird ausgerückt.
 */
import { Node, type JSONContent, type MarkdownLexerConfiguration, type MarkdownToken, type MarkdownTokenizer } from '@tiptap/core';
import { ansichtAus, type MedienOptionen } from './medienknoten';
import { KNOTEN } from './namen';
import { tagAttributeLesen } from '../schreibweise';
import { behaelterAnfangVon, behaelterSchreiben, BEHAELTER_NAMEN, findeBehaelter } from '../../../../markdown/behaelter';
import { htmlInneresLesen } from '../../../../markdown/htmlblock';
import { bloeckeVerbinden } from '../../../../markdown/blockfolge';
import { innereBloecke } from '../../../../markdown/marked';
import { startImLauf, startVorwaerts } from '../../../../markdown/startsuche';
import { Rohblock } from '../../basis/rohblock';

export const LAYOUTS = ['gleich', 'links-schmal', 'rechts-schmal', 'mitte-breit'] as const;
export type Layout = (typeof LAYOUTS)[number];
export const SPALTEN_MIN = 2;
export const SPALTEN_MAX = 4;
export const STANDARD_LAYOUT: Layout = 'gleich';

/** Welche Layouts zu welcher Spaltenzahl passen. */
const LAYOUT_ANZAHL: Record<Layout, readonly number[]> = {
  gleich: [2, 3, 4],
  'links-schmal': [2, 3, 4],
  'rechts-schmal': [2, 3, 4],
  'mitte-breit': [3, 4],
};

export function layoutsFuer(anzahl: number): Layout[] {
  return LAYOUTS.filter((layout) => LAYOUT_ANZAHL[layout].includes(anzahl));
}

export function istLayout(wert: unknown): wert is Layout {
  return (LAYOUTS as readonly unknown[]).includes(wert);
}

/** Anteile der Spaltenbreiten; schmale Spalten haben halbe Breite (auch für das PDF). */
export function spaltenAnteile(layout: string, anzahl: number): number[] {
  const anteile = Array.from({ length: anzahl }, () => 1);
  const passend = istLayout(layout) && LAYOUT_ANZAHL[layout].includes(anzahl) ? layout : STANDARD_LAYOUT;
  if (passend === 'links-schmal') anteile.fill(2, 1);
  if (passend === 'rechts-schmal') anteile.fill(2, 0, anzahl - 1);
  if (passend === 'mitte-breit') anteile.fill(2, 1, anzahl - 1);
  return anteile;
}

/** Spaltenbreiten als Raster-Vorlage. */
export function raster(layout: string, anzahl: number): string {
  return spaltenAnteile(layout, anzahl).map((teil) => `minmax(0, ${teil}fr)`).join(' ');
}

// ---------- Lesen ----------

const SPALTEN_TOKEN = 'ktSpalten';
const KOPF = /^<div\b[^>]*>[ \t]*(?:\n|$)/;
const ZAUN = /^ {0,3}(`{3,}|~{3,})/;

interface SpaltenToken extends MarkdownToken {
  type: typeof SPALTEN_TOKEN;
  layout: string;
  spalten: MarkdownToken[][];
  /** Behälter, der keine gültigen Spalten ergibt: bleibt als Rohblock wörtlich. */
  roh?: boolean;
}

function hatKlasse(tag: string, klasse: string): boolean {
  return (tagAttributeLesen(tag).class ?? '').split(/\s+/).includes(klasse);
}

/** Code im Text (`<div>`) zählt nicht als Tag. */
function ohneCodeImText(zeile: string): string {
  return zeile.replace(/(`+)[^`]*?\1/g, '');
}

/** Zählt öffnende und schließende div-Tags einer Zeile. */
export function divBilanz(zeile: string): number {
  const rein = ohneCodeImText(zeile);
  return (rein.match(/<div\b/gi)?.length ?? 0) - (rein.match(/<\/div\s*>/gi)?.length ?? 0);
}

interface Zerlegung {
  raw: string;
  layout: string;
  spalten: string[];
  roh?: false;
}

/** Layout eines Namens in der Zaunzeile: ein Wort aus Kleinbuchstaben, Ziffern und Bindestrich. */
const LAYOUT_WORT = /^[a-z0-9][a-z0-9-]*$/;

/**
 * Zerlegt einen Behälter `spalten` in die Markdown-Texte der Spalten. null: kein Behälter `spalten`;
 * `roh`: der Behälter passt nicht (Text zwischen den Spalten, falsche Zahl, mehr als ein Layout).
 */
export function spaltenBehaelterZerlegen(src: string): Zerlegung | { raw: string; roh: true } | null {
  const aussen = findeBehaelter(src, [BEHAELTER_NAMEN.spalten]);
  if (!aussen) return null;
  const roh = { raw: aussen.raw, roh: true as const };
  const layout = aussen.angabe || STANDARD_LAYOUT;
  if (!LAYOUT_WORT.test(layout)) return roh;
  const spalten: string[] = [];
  let rest = aussen.inhalt;
  while ((rest = rest.replace(/^(?:[ \t]*\n)+/, '')).trim()) {
    const spalte = findeBehaelter(rest, [BEHAELTER_NAMEN.spalte]);
    if (!spalte || spalte.angabe) return roh;
    spalten.push(spalte.inhalt);
    rest = rest.slice(spalte.raw.length);
  }
  if (spalten.length < SPALTEN_MIN || spalten.length > SPALTEN_MAX) return roh;
  return { raw: aussen.raw, layout, spalten };
}

/** Zerlegt einen Spaltenblock der älteren HTML-Form in die Markdown-Texte der Spalten; null, wenn die Form nicht passt. */
export function spaltenZerlegen(src: string): Zerlegung | null {
  const kopf = KOPF.exec(src);
  if (!kopf || !hatKlasse(kopf[0].trim(), 'kt-spalten')) return null;
  const layout = tagAttributeLesen(kopf[0].trim())['data-layout'] ?? STANDARD_LAYOUT;
  const zeilen = src.slice(kopf[0].length).split('\n');
  const spalten: string[] = [];
  let laenge = kopf[0].length;
  let aktuell: string[] | null = null;
  let tiefe = 0;
  let zaun: string | null = null;
  for (const zeile of zeilen) {
    laenge += zeile.length + 1;
    if (aktuell) {
      const zaunTreffer = ZAUN.exec(zeile);
      if (zaun) {
        if (zaunTreffer && zaunTreffer[1][0] === zaun[0] && zaunTreffer[1].length >= zaun.length) zaun = null;
        aktuell.push(zeile);
        continue;
      }
      if (zaunTreffer) {
        zaun = zaunTreffer[1];
        aktuell.push(zeile);
        continue;
      }
      if (tiefe === 0 && /^\s*<\/div\s*>\s*$/i.test(zeile)) {
        spalten.push(htmlInneresLesen(aktuell.join('\n')).trim());
        aktuell = null;
        continue;
      }
      tiefe += divBilanz(zeile);
      aktuell.push(zeile);
      continue;
    }
    const sauber = zeile.trim();
    if (sauber === '') continue;
    if (/^<div\b[^>]*>$/i.test(sauber) && hatKlasse(sauber, 'kt-spalte')) {
      aktuell = [];
      tiefe = 0;
      continue;
    }
    if (/^<\/div\s*>$/i.test(sauber)) {
      if (spalten.length < SPALTEN_MIN || spalten.length > SPALTEN_MAX) return null;
      return { raw: src.slice(0, Math.min(laenge, src.length)), layout, spalten };
    }
    return null;
  }
  return null;
}

/** Nächste Zeile, die Spalten beginnt, als Behälter oder in der älteren HTML-Form. */
const spaltenZeile = startImLauf(
  startVorwaerts((src: string): number => {
    const html = src.indexOf('\n<div') < 0 ? null : /\n<div\s+class="kt-spalten"/.exec(src);
    const stellen = [behaelterAnfangVon(src, [BEHAELTER_NAMEN.spalten]), html ? html.index + 1 : -1].filter((s) => s >= 0);
    return stellen.length ? Math.min(...stellen) : -1;
  }),
);

export const spaltenTokenizer: MarkdownTokenizer = {
  name: SPALTEN_TOKEN,
  level: 'block',
  // Direkt am Anfang des Rests zählt die HTML-Form auch; nur die Suche dahinter wird je Leselauf gemerkt.
  start(this: { lexer?: object } | void, src: string) {
    return /^<div\s+class="kt-spalten"/.test(src) ? 0 : spaltenZeile.call(this as never, src);
  },
  tokenize(src: string, _tokens: MarkdownToken[], lexer: MarkdownLexerConfiguration): SpaltenToken | undefined {
    const zerlegt = spaltenBehaelterZerlegen(src) ?? spaltenZerlegen(src);
    if (!zerlegt) return undefined;
    if (zerlegt.roh) return { type: SPALTEN_TOKEN, raw: zerlegt.raw, layout: STANDARD_LAYOUT, spalten: [], roh: true };
    return { type: SPALTEN_TOKEN, raw: zerlegt.raw, layout: zerlegt.layout, spalten: zerlegt.spalten.map((text) => innereBloecke(lexer, text)) };
  },
};

const LEERER_ABSATZ: JSONContent = { type: 'paragraph' };

/** Layout für die Zaunzeile; ein Name, der dort kein Wort wäre (aus einer älteren Datei), wird die Vorgabe. */
function layoutWort(layout: string): string {
  return LAYOUT_WORT.test(layout) ? layout : STANDARD_LAYOUT;
}

// ---------- Schema ----------

export const SpaltenKnoten = Node.create<MedienOptionen>({
  name: KNOTEN.spalten,
  group: 'block',
  content: `${KNOTEN.spalte}{${SPALTEN_MIN},${SPALTEN_MAX}}`,
  defining: true,
  isolating: true,
  addOptions: () => ({ ansicht: null }),
  addAttributes: () => ({
    layout: { default: STANDARD_LAYOUT, parseHTML: (el) => el.getAttribute('data-layout') ?? STANDARD_LAYOUT, renderHTML: (attrs) => ({ 'data-layout': attrs.layout }) },
  }),
  // Nur gültige Formen (2 bis 4 Spalten); andere bleiben unbekanntes HTML und damit wörtlich erhalten.
  parseHTML: () => [{ tag: 'div.kt-spalten:has(> div.kt-spalte + div.kt-spalte):not(:has(> div.kt-spalte ~ div.kt-spalte ~ div.kt-spalte ~ div.kt-spalte ~ div.kt-spalte))' }],
  renderHTML: ({ HTMLAttributes, node }) => ['div', { ...HTMLAttributes, class: 'kt-spalten', style: `--kt-spalten-raster: ${raster(String(node.attrs.layout), node.childCount)}` }, 0],
  markdownTokenName: SPALTEN_TOKEN,
  markdownTokenizer: spaltenTokenizer,
  parseMarkdown: (token, helpers) => {
    if ((token as SpaltenToken).roh) return helpers.createNode(Rohblock.name, { quelle: (token.raw ?? '').replace(/\n+$/, '') });
    const spalten = (token as SpaltenToken).spalten.map((tokens) => {
      const inhalt = (helpers.parseBlockChildren ?? helpers.parseChildren)(tokens);
      return helpers.createNode(KNOTEN.spalte, undefined, inhalt.length > 0 ? inhalt : [LEERER_ABSATZ]);
    });
    return helpers.createNode(KNOTEN.spalten, { layout: (token as SpaltenToken).layout }, spalten);
  },
  renderMarkdown: (knoten, helpers) => {
    const spalten = (knoten.content ?? []).map((spalte) =>
      behaelterSchreiben(BEHAELTER_NAMEN.spalte, '', bloeckeVerbinden((spalte.content ?? []).map((kind) => ({ typ: kind.type, text: helpers.renderChildren([kind]) })))),
    );
    return behaelterSchreiben(BEHAELTER_NAMEN.spalten, layoutWort(String(knoten.attrs?.layout ?? '')), spalten.join('\n\n'));
  },
  addNodeView() {
    return ansichtAus(this.options);
  },
});

export const SpalteKnoten = Node.create({
  name: KNOTEN.spalte,
  content: 'block+',
  isolating: true,
  defining: true,
  // Nur innerhalb von Spalten; eine einzelne Spalte erzeugt keinen Spaltenblock.
  parseHTML: () => [{ tag: 'div.kt-spalte', context: `${KNOTEN.spalten}/` }],
  renderHTML: () => ['div', { class: 'kt-spalte' }, 0],
});

/** Neue Spalten mit leerem Absatz. */
export function spaltenInhalt(anzahl: number, layout: Layout = STANDARD_LAYOUT): JSONContent {
  return {
    type: KNOTEN.spalten,
    attrs: { layout },
    content: Array.from({ length: anzahl }, () => ({ type: KNOTEN.spalte, content: [{ type: 'paragraph' }] })),
  };
}
