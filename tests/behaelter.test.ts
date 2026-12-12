/**
 * Behälter aus `:::`-Zäunen (docs/FORMAT.md, "Behälter", "Aufklapper", "Spalten"). Je Form neu geschrieben
 * genau so, gelesen dasselbe Dokument; Zäune paaren sich auch verschachtelt und neben Code; andere Programme
 * (remark-parse) zeigen die Zäune als kurze Absätze und den Inhalt wie sonst.
 */
import { describe, expect, it } from 'vitest';
import { Editor, type JSONContent } from '@tiptap/core';
import { Markdown } from '@tiptap/markdown';
import type { marked } from 'marked';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import { erstelleMarkedKern, MarkdownBruecke } from '../src/markdown';
import { findeBehaelter, zaunLaenge } from '../src/markdown/behaelter';
import { basisPaket } from '../src/editor/erweiterungen/basis';
import { wikiTextKodieren } from '../src/editor/erweiterungen/basis/links';
import { bloeckePaket } from '../src/editor/erweiterungen/bloecke';
import { medienPaket } from '../src/editor/erweiterungen/medien';
import { kontext } from './bloecke-hilfe';

function bruecke(): MarkdownBruecke {
  const kern = erstelleMarkedKern();
  const pakete = [basisPaket(kontext), bloeckePaket(kontext), medienPaket(kontext)];
  const editor = new Editor({
    element: null,
    extensions: [
      ...pakete.flatMap((p) => p.erweiterungen),
      Markdown.configure({ marked: kern.instanz as unknown as typeof marked, indentation: { style: 'space', size: 2 } }),
    ],
  });
  return new MarkdownBruecke({ manager: editor.markdown!, kern, schema: editor.schema, rohblock: 'rohblock', textKodierung: wikiTextKodieren });
}

const b = bruecke();
const doc = (markdown: string) => b.laden(markdown).toJSON() as JSONContent;
const frisch = (markdown: string) => b.frischSchreiben(b.laden(markdown));
const Z = (...zeilen: string[]) => zeilen.join('\n');

function rundlauf(markdown: string): void {
  const eingabe = `${markdown}\n`;
  expect(frisch(eingabe)).toBe(eingabe);
  expect(doc(frisch(eingabe))).toEqual(doc(eingabe));
  expect(b.schreiben(b.laden(eingabe))).toBe(eingabe);
}

const arten = (k: JSONContent): string[] => [k.type ?? '', ...(k.content ?? []).flatMap(arten)];

describe('Zäune', () => {
  it('paaren sich verschachtelt, Zäune im Code zählen nicht', () => {
    const src = Z(':::details A', '', '```', ':::', '```', '', ':::warning', 'x', ':::', '', ':::', 'danach');
    expect(findeBehaelter(src, ['details'])?.inhalt).toBe(Z('```', ':::', '```', '', ':::warning', 'x', ':::'));
    expect(findeBehaelter(':::details A\nohne Ende\n', ['details'])).toBeNull();
    expect(findeBehaelter('::: details A\n\nx\n\n:::\n', ['details'])?.angabe).toBe('A');
  });

  it('ein Behälter ist einen Doppelpunkt länger als der längste Zaun darin', () => {
    expect(zaunLaenge('Text')).toBe(3);
    expect(zaunLaenge(':::spalte\n\nx\n\n:::')).toBe(4);
    expect(zaunLaenge('- a\n\n  ::::details x\n\n  ::::')).toBe(5);
  });
});

describe('Aufklapper', () => {
  it('Titel, Überschrift, Auszeichnung, offen', () => {
    rundlauf(Z(':::details Titel', '', 'Inhalt mit **fett**', '', ':::'));
    rundlauf(Z(':::details ### Zahlen 2026', '', 'Inhalt', '', ':::'));
    rundlauf(Z(':::details **Wichtig:** siehe [[Seite#Ziele]] <!-- kt:offen -->', '', '- eins', '- zwei', '', ':::'));
    rundlauf(Z(':::details <!-- kt:offen -->', '', ':::'));
    rundlauf(Z(':::details \\# keine Überschrift', '', 'x', '', ':::'));
    const k = doc(Z(':::details ## T <!-- kt:offen -->', '', 'x', '', ':::', '')).content?.[0];
    expect(k).toMatchObject({ type: 'details', attrs: { offenInDatei: true }, content: [{ type: 'detailsSummary', attrs: { ebene: 2 } }, {}] });
  });

  it('verschachtelt mit längerem Zaun außen', () => {
    rundlauf(Z('::::details Außen', '', ':::details Innen', '', 'x', '', ':::', '', '::::'));
    rundlauf(Z('- Punkt', '', '  :::details Im Punkt', '', '  x', '', '  :::'));
    rundlauf(Z('> [!info] Box', '> :::details In der Box', '>', '> x', '>', '> :::'));
  });

  it('gelesen auch ohne Leerzeilen, geschrieben mit', () => {
    expect(frisch(Z(':::details T', 'x', ':::', ''))).toBe(Z(':::details T', '', 'x', '', ':::', ''));
  });

  it('ohne Endzaun bleibt Text, Text mit ::: am Anfang wird maskiert', () => {
    const md = Z(':::details T', '', 'x', '');
    expect(b.schreiben(b.laden(md))).toBe(md);
    expect(arten(doc(md))).not.toContain('details');
    expect(frisch('\\:::details kein Behälter\n')).toBe('\\:::details kein Behälter\n');
  });

  it('ältere Form wird gelesen und neu als Behälter geschrieben', () => {
    const alt = Z('<details open>', '  <summary><h2>Alt</h2></summary>', '', 'Inhalt', '', '</details>', '');
    expect(frisch(alt)).toBe(Z(':::details ## Alt <!-- kt:offen -->', '', 'Inhalt', '', ':::', ''));
    expect(b.schreiben(b.laden(alt))).toBe(alt);
  });

  it('andere Programme zeigen Titel und Inhalt als Text', () => {
    const baum = unified().use(remarkParse).parse(Z(':::details Titel', '', 'Inhalt', '', ':::', ''));
    expect(baum.children.map((k) => k.type)).toEqual(['paragraph', 'paragraph', 'paragraph']);
  });
});

describe('Spalten', () => {
  const zwei = Z('::::spalten gleich', '', ':::spalte', '', 'Links', '', ':::', '', ':::spalte', '', 'Rechts', '', ':::', '', '::::');

  it('Rundlauf mit Layouts, leeren Spalten und unbekanntem Layout', () => {
    rundlauf(zwei);
    rundlauf(zwei.replace('gleich', 'links-schmal'));
    rundlauf(zwei.replace('gleich', 'neu-erfunden'));
    rundlauf(Z('::::spalten gleich', '', ':::spalte', '', ':::', '', ':::spalte', '', 'b', '', ':::', '', '::::'));
    expect(doc(`${zwei}\n`).content?.[0]).toMatchObject({ type: 'spalten', attrs: { layout: 'gleich' } });
  });

  it('Aufklapper in einer Spalte verlängert die Zäune', () => {
    rundlauf(Z(':::::spalten gleich', '', '::::spalte', '', ':::details T', '', 'x', '', ':::', '', '::::', '', ':::spalte', '', 'b', '', ':::', '', ':::::'));
  });

  it('falsche Zahl oder Text zwischen den Spalten bleibt wörtlich', () => {
    const eine = Z('::::spalten gleich', '', ':::spalte', '', 'a', '', ':::', '', '::::', '');
    expect(doc(eine).content?.[0].type).toBe('rohblock');
    expect(b.schreiben(b.laden(eine))).toBe(eine);
    const dazwischen = zwei.replace(':::\n\n:::spalte', ':::\n\nText\n\n:::spalte');
    expect(doc(`${dazwischen}\n`).content?.[0].type).toBe('rohblock');
  });

  it('ältere Form wird gelesen und neu als Behälter geschrieben', () => {
    const alt = Z('<div class="kt-spalten" data-layout="gleich">', '  <div class="kt-spalte">', '', 'Links', '', '</div>', '  <div class="kt-spalte">', '', 'Rechts', '', '</div>', '</div>', '');
    expect(frisch(alt)).toBe(`${zwei}\n`);
  });
});
