/**
 *, Gegenprobe: Zufallsabsätze, die der Zweig vor der Prüfung durch den Leser schlechter schrieb als vorher
 * (Text verloren, Marke verloren, nicht idempotent). Die Erzeuger sind die der Gegenprobe; mit festem Startwert ergibt
 * jede Nummer denselben Absatz, geprüft werden nur die Nummern dieser Fälle:
 * - Modell `einfach` (Startwert 4711) und `gemischt` (815): Wörter, Satzzeichen, Zeichen ohne Breite, Emoji, bis zu
 *   drei Auszeichnungen aus allen Marken und bis zu zwei Links (auch mit Titel und als Wiki-Link), im Absatz, in der
 *   Überschrift, in Liste, Zitat und Tabellenzelle;
 * - Knoten (99): Bild, Formel, Fußnotenverweis und Zeilenumbruch zwischen ausgezeichneten Wörtern.
 * Geschrieben, wieder gelesen und verglichen: derselbe Text mit denselben Marken (Leerraum darf eine verlieren, nie
 * gewinnen), neu geschrieben genau dasselbe.
 */
import { describe, expect, it, vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf; die Menüs brauchen die Browser-Fassung.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { Editor, type JSONContent } from '@tiptap/core';
import { Markdown } from '@tiptap/markdown';
import type { marked } from 'marked';
import type { Node as PMKnoten } from '@tiptap/pm/model';
import { markdownBruecke } from '../src/editor/dateiform';
import { basisPaket } from '../src/editor/erweiterungen/basis';
import { bloeckePaket } from '../src/editor/erweiterungen/bloecke';
import { medienPaket } from '../src/editor/erweiterungen/medien';
import { erstelleMarkedKern } from '../src/markdown';
import { kontext } from './bloecke-hilfe';
import { zufall } from './kombinationen-generator';

const modell = (() => {
  const kern = erstelleMarkedKern();
  const pakete = [basisPaket(kontext), bloeckePaket(kontext), medienPaket(kontext)];
  const e = new Editor({
    element: null,
    extensions: [...pakete.flatMap((p) => p.erweiterungen), Markdown.configure({ marked: kern.instanz as unknown as typeof marked, indentation: { style: 'space', size: 2 } })],
  });
  return { schema: e.schema, bruecke: markdownBruecke(e, kern) };
})();
const laden = (markdown: string) => modell.bruecke.laden(markdown);
const schreiben = (doc: PMKnoten) => modell.bruecke.frischSchreiben(doc);

type Marke = NonNullable<JSONContent['marks']>[number];

// ---------- Vergleich ----------

/** Zeichen des Dokuments mit ihren Marken (samt Farbe, Linkziel, Titel und Schreibweise), Textblöcke als `¶`. */
function zeichen(doc: PMKnoten): { z: string[]; m: string[] } {
  const ergebnis = { z: [] as string[], m: [] as string[] };
  doc.descendants((k) => {
    if (k.type.name === 'rohblock' || k.type.name === 'rohtext') {
      ergebnis.z.push(`ROH:${k.attrs.quelle}`);
      ergebnis.m.push('');
      return false;
    }
    if (k.isTextblock) {
      ergebnis.z.push('¶');
      ergebnis.m.push('');
    }
    if (!k.isInline) return true;
    const marken = k.marks
      .map((m) => {
        if (m.type.name === 'link') return `link:${m.attrs.schreibweise ?? ''}:${m.attrs.href}:${m.attrs.title ?? ''}`;
        const farbe = m.attrs.color ?? m.attrs.farbe;
        return farbe ? `${m.type.name}:${farbe}` : m.type.name;
      })
      .sort()
      .join('+');
    for (const z of k.isText ? [...(k.text ?? '')] : [`<${k.type.name}>`]) {
      ergebnis.z.push(z);
      ergebnis.m.push(marken);
    }
    return false;
  });
  return ergebnis;
}

/** Rundlauf (siehe oben): die erste Abweichung oder null. */
function abweichung(doc: PMKnoten): string | null {
  const markdown = schreiben(doc);
  const wieder = laden(markdown);
  const [soll, ist] = [zeichen(doc), zeichen(wieder)];
  const name = JSON.stringify(markdown);
  if (soll.z.join('') !== ist.z.join('')) return `${name} liest sich als anderer Text`;
  for (let i = 0; i < soll.z.length; i++) {
    if (soll.m[i] === ist.m[i]) continue;
    if (soll.z[i].trim()) return `${name}: "${soll.z[i]}" an Stelle ${i} hat ${ist.m[i] || 'keine Marke'} statt ${soll.m[i] || 'keine'}`;
    if (!ist.m[i].split('+').filter(Boolean).every((m) => soll.m[i].split('+').includes(m))) return `${name}: Leerraum an Stelle ${i} gewinnt eine Marke`;
  }
  const neu = schreiben(wieder);
  return neu === markdown ? null : `${name} neu geschrieben ${JSON.stringify(neu)}`;
}

/** Prüft die Absätze mit diesen Nummern aus einem Erzeuger, der je Nummer einen Absatz oder null (übersprungen) liefert. */
function pruefen(erzeuger: () => JSONContent | null, nummern: readonly number[]): string[] {
  const fehler: string[] = [];
  const bis = Math.max(...nummern);
  for (let n = 0; n <= bis; n++) {
    const json = erzeuger();
    if (!nummern.includes(n)) continue;
    let doc: PMKnoten;
    try {
      doc = modell.schema.nodeFromJSON(json!);
      doc.check();
    } catch {
      fehler.push(`${n}: kein gültiges Dokument`);
      continue;
    }
    const ergebnis = abweichung(doc);
    if (ergebnis) fehler.push(`${n}: ${ergebnis}`);
  }
  return fehler;
}

// ---------- Modell ----------

const MODELL_MARKEN: Record<string, Marke> = {
  B: { type: 'bold' },
  I: { type: 'italic' },
  S: { type: 'strike' },
  C: { type: 'code' },
  H: { type: 'highlight', attrs: { color: null } },
  K: { type: 'highlight', attrs: { color: 'blau' } },
  P: { type: 'superscript' },
  T: { type: 'subscript' },
  U: { type: 'underline' },
  F: { type: 'textfarbe', attrs: { farbe: 'rot' } },
  L: { type: 'link', attrs: { href: 'u', title: null, schreibweise: null } },
  V: { type: 'link', attrs: { href: 'https://beispiel.de/v', title: 't', schreibweise: null } },
  W: { type: 'link', attrs: { href: 'Ziel', title: null, schreibweise: 'wiki' } },
};
const WORTE_EINFACH = ['a', 'Wort', 'x1', 'über', 'B', 'zwei', '42'];
const WORTE_REICH = [
  ...WORTE_EINFACH,
  ...['\u00e9', 'e\u0301', '\u{1f600}', '\u201ea\u201c', '(a)', 'a.', 'a:', 'a!', '-', 'Do\u00adnau', '\u00adx', 'x\u00ad', '\u200bx', 'x\u200b'],
  ...['*', '_', '~', '=', '^', '`', '[', ']', '\\', '$', '<', '&', '#', '|', '!', '1.', 'a_b', "'s", '\u00aba\u00bb', '\u2026', '\u2013'],
];
const TRENNER_EINFACH = [' ', ' ', ' ', ', ', '. ', ' - ', ': ', ' ('];
const TRENNER_REICH = [...TRENNER_EINFACH, '', '', '\u00a0', '\t', ') ', '  ', '/', '-', '.', '"'];

type Spanne = [art: string, von: number, bis: number];

function absatzAus(woerter: string[], trenner: string[], spannen: Spanne[]): JSONContent[] {
  const marken = (drin: (von: number, bis: number) => boolean) => [...new Set(spannen.filter(([, von, bis]) => drin(von, bis)).map(([art]) => art))].sort();
  const stuecke = woerter.flatMap((wort, i) => [
    { text: wort, marken: marken((von, bis) => von <= i && i < bis) },
    { text: trenner[i] ?? '', marken: marken((von, bis) => von <= i && i + 1 < bis) },
  ]);
  const knoten: { text: string; marken: string[] }[] = [];
  for (const stueck of stuecke.filter((s) => s.text)) {
    const vorher = knoten.at(-1);
    if (vorher?.marken.join() === stueck.marken.join()) vorher.text += stueck.text;
    else knoten.push({ ...stueck });
  }
  return knoten.map((k) => ({ type: 'text', text: k.text, marks: k.marken.map((art) => MODELL_MARKEN[art]) }));
}

function huelle(inhalt: JSONContent[], art: string): JSONContent {
  const absatz = { type: 'paragraph', content: inhalt };
  const zelle = (typ: string, c: JSONContent[]) => ({ type: typ, content: [{ type: 'paragraph', content: c }] });
  const kopf = { type: 'tableRow', content: [zelle('tableHeader', [{ type: 'text', text: 'k' }]), zelle('tableHeader', [{ type: 'text', text: 'l' }])] };
  const inhalte: Record<string, JSONContent> = {
    ueberschrift: { type: 'heading', attrs: { level: 2 }, content: inhalt },
    liste: { type: 'bulletList', content: [{ type: 'listItem', content: [absatz] }] },
    zitat: { type: 'blockquote', content: [absatz] },
    tabelle: { type: 'table', content: [kopf, { type: 'tableRow', content: [zelle('tableCell', inhalt), zelle('tableCell', [{ type: 'text', text: 'd' }])] }] },
  };
  return { type: 'doc', content: [inhalte[art] ?? absatz] };
}

/** Erzeuger der Gegenprobe auf Modellebene; null, wo zwei Links überlappen (übersprungen). */
function modellErzeuger(saat: number, art: 'einfach' | 'gemischt'): () => JSONContent | null {
  const r = zufall(saat);
  const waehle = <T,>(liste: readonly T[]): T => liste[Math.floor(r() * liste.length)];
  const reich = art !== 'einfach';
  return () => {
    const anzahl = 2 + Math.floor(r() * 6);
    const woerter = Array.from({ length: anzahl }, () => waehle(reich && r() < 0.4 ? WORTE_REICH : WORTE_EINFACH));
    const trenner = woerter.slice(1).map(() => waehle(reich && r() < 0.4 ? TRENNER_REICH : TRENNER_EINFACH));
    const spanne = (arten: readonly string[]): Spanne => {
      const von = Math.floor(r() * anzahl);
      return [waehle(arten), von, von + 1 + Math.floor(r() * (anzahl - von))];
    };
    const spannen = Array.from({ length: 1 + Math.floor(r() * 3) }, () => spanne([...'BISHKPTUFC']));
    const links = Array.from({ length: 1 + Math.floor(r() * 2) }, () => spanne(['L', 'L', 'V', 'W']));
    if (links.some(([, von, bis], i) => links.slice(i + 1).some(([, v, b]) => v < bis && von < b))) return null;
    const huellen = ['absatz', 'absatz', 'absatz', 'ueberschrift', 'liste', 'zitat', 'tabelle'];
    return huelle(absatzAus(woerter, trenner, [...spannen, ...links]), waehle(huellen));
  };
}

// ---------- Knoten ----------

/** Inline-Knoten aus einem Stück Markdown (der erste, der kein Text ist). */
function knotenAus(markdown: string): JSONContent {
  const doc = laden(`a ${markdown} b\n`).toJSON() as JSONContent;
  const knoten = (doc.content?.[0]?.content ?? []).find((k) => k.type !== 'text');
  if (!knoten) throw new Error(`kein Knoten in ${markdown}`);
  return { ...knoten, marks: undefined };
}

const KNOTEN_MARKEN: Record<string, Marke> = {
  B: { type: 'bold' },
  I: { type: 'italic' },
  S: { type: 'strike' },
  H: { type: 'highlight', attrs: { color: null } },
  U: { type: 'underline' },
  L: { type: 'link', attrs: { href: 'u', title: null, schreibweise: null } },
  C: { type: 'code' },
};

function knotenErzeuger(saat: number): () => JSONContent {
  const knoten: Record<string, JSONContent> = { bild: knotenAus('![x](b.png)'), formel: knotenAus('$x^2$'), fussnote: knotenAus('[^1]'), umbruch: { type: 'hardBreak' } };
  const r = zufall(saat);
  const waehle = <T,>(liste: readonly T[]): T => liste[Math.floor(r() * liste.length)];
  return () => {
    const laenge = 2 + Math.floor(r() * 6);
    const teile = Array.from({ length: laenge }, () => (r() < 0.3 ? `#${waehle(Object.keys(knoten))}` : waehle(['a', 'Wort', 'x1', '42', '(a)', 'a.'])));
    const trenner = teile.slice(1).map(() => waehle([' ', ' ', '', ', ']));
    const spannen = Array.from({ length: 1 + Math.floor(r() * 3) }, (): Spanne => {
      const von = Math.floor(r() * laenge);
      return [waehle(Object.keys(KNOTEN_MARKEN)), von, von + 1 + Math.floor(r() * (laenge - von))];
    });
    const marken = (drin: (von: number, bis: number) => boolean) => [...new Set(spannen.filter(([, von, bis]) => drin(von, bis)).map(([art]) => art))].sort();
    const inhalt: JSONContent[] = [];
    teile.forEach((teil, i) => {
      const hier = marken((von, bis) => von <= i && i < bis).map((art) => KNOTEN_MARKEN[art]);
      if (teil.startsWith('#')) inhalt.push({ ...knoten[teil.slice(1)], marks: hier.filter((m) => m.type !== 'code') });
      else inhalt.push({ type: 'text', text: teil, marks: hier });
      if (trenner[i]) inhalt.push({ type: 'text', text: trenner[i], marks: marken((von, bis) => von <= i && i + 1 < bis).map((art) => KNOTEN_MARKEN[art]) });
    });
    return { type: 'doc', content: [{ type: 'paragraph', content: inhalt }] };
  };
}

// ---------- Fälle ----------

describe('Gegenprobe: Zufallsfälle, die ohne Prüfung durch den Leser schlechter geschrieben wurden', () => {
  it('Modell einfach, Startwert 4711', () => {
    expect(pruefen(modellErzeuger(4711, 'einfach'), [1567, 1678, 2304, 2530, 4155])).toEqual([]);
  });
  it('Modell gemischt, Startwert 815', () => {
    expect(pruefen(modellErzeuger(815, 'gemischt'), [1774, 2107, 2369, 2506, 2519, 4766, 6577, 6764, 8365, 8678])).toEqual([]);
  });
  it('Knoten, Startwert 99', () => {
    expect(pruefen(knotenErzeuger(99), [2046, 2441, 3949])).toEqual([]);
  });
});
