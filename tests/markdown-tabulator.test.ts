/**
 * Ein Tabulator im Text bleibt ein Tabulator, in jedem Block. marked 17 löste ihn in Listenpunkten zu
 * Leerzeichen auf (`- a\tb` kam als `- a b` zurück, Code in einem Punkt verlor ihn ebenso); src/markdown/liste.ts liest
 * Listen wie marked ab 18.0.14: Als Leerraum zählt ein Tabulator nur im Einzug am Zeilenanfang. Belegt mit Dateien, die
 * MarkdownCraft neu schreibt, mit einem Rundlauf über alle Behälter und gegen CommonMark (remark-parse).
 * Steht ein Tabulator nur im Einzug, liest MarkdownCraft eine Liste wie marked 17, außer hinter der Marke eines Unterpunkts:
 * Dort zählt die Spalte ab dem Text des Punkts darüber (wie marked 18), nicht ab dem Zeilenanfang der Datei. Die ganze
 * Lesart samt den Abweichungen von CommonMark steht in docs/FORMAT.md (Grundregeln, Tabulator).
 * Gelesen und geschrieben wird mit der Brücke des Editors (src/editor/dateiform.ts), ohne Ansicht.
 */
import { describe, expect, it } from 'vitest';
import { Editor, type JSONContent } from '@tiptap/core';
import { EditorState } from '@tiptap/pm/state';
import { Markdown } from '@tiptap/markdown';
import { Marked, type marked, type Tokens } from 'marked';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import { erstelleMarkedKern } from '../src/markdown';
import markedPaket from 'marked/package.json';
import { einzugAufloesen, MARKED_FASSUNG, tabsAufloesen } from '../src/markdown/liste';
import { basisPaket } from '../src/editor/erweiterungen/basis';
import { bloeckePaket } from '../src/editor/erweiterungen/bloecke';
import { medienPaket } from '../src/editor/erweiterungen/medien';
import { markdownBruecke } from '../src/editor/dateiform';
import { kontext } from './bloecke-hilfe';

const editor = (() => {
  const kern = erstelleMarkedKern();
  const pakete = [basisPaket(kontext), bloeckePaket(kontext), medienPaket(kontext)];
  const e = new Editor({
    element: null,
    extensions: [...pakete.flatMap((p) => p.erweiterungen), Markdown.configure({ marked: kern.instanz as unknown as typeof marked, indentation: { style: 'space', size: 2 } })],
  });
  return { schema: e.schema, bruecke: markdownBruecke(e, kern) };
})();

const dokument = (inhalt: JSONContent[]) => editor.schema.nodeFromJSON({ type: 'doc', content: inhalt });
const schreiben = (inhalt: JSONContent[]) => editor.bruecke.frischSchreiben(dokument(inhalt));
const lesen = (markdown: string) => editor.bruecke.laden(markdown).toJSON().content as JSONContent[];
const normal = (inhalt: JSONContent[]) => dokument(inhalt).toJSON().content as JSONContent[];

/** Schreiben und wieder Lesen ergibt dasselbe Dokument, ein zweites Schreiben dieselbe Datei; liefert die Datei. */
function rundlauf(inhalt: JSONContent[]): string {
  const datei = schreiben(inhalt);
  expect(lesen(datei), datei).toEqual(normal(inhalt));
  expect(schreiben(lesen(datei)), datei).toBe(datei);
  return datei;
}

/** Alle Texte des Dokuments (Text in Absätzen, Überschriften, Zellen und Code) in Dokumentreihenfolge. */
function texte(markdown: string): string[] {
  const doc = editor.bruecke.laden(markdown);
  const aus: string[] = [];
  doc.descendants((knoten) => {
    if (!knoten.isTextblock) return true;
    aus.push(knoten.textContent);
    return false;
  });
  return aus.filter((t) => t !== '');
}

// ---------- CommonMark ----------

interface MdKnoten {
  type: string;
  value?: string;
  children?: MdKnoten[];
}

/** Kästchen einer Aufgabe: CommonMark ohne GFM liest es als Text, es zählt hier nicht. */
const KAESTCHEN = /^\[[ xX]\] /;

/** Texte, wie CommonMark sie liest: Absätze und Überschriften (Text samt Auszeichnung) und Code. */
function cmTexte(markdown: string): string[] {
  const aus: string[] = [];
  const textVon = (k: MdKnoten): string => (k.value !== undefined && !k.children ? k.value : (k.children ?? []).map(textVon).join(''));
  const gehen = (k: MdKnoten) => {
    if (k.type === 'code') aus.push(textVon(k));
    else if (k.type === 'paragraph' || k.type === 'heading') aus.push(textVon(k).replace(KAESTCHEN, ''));
    else (k.children ?? []).forEach(gehen);
  };
  gehen(unified().use(remarkParse).parse(markdown) as unknown as MdKnoten);
  return aus;
}

// ---------- Bausteine ----------

const text = (t: string, ...marks: string[]): JSONContent => ({ type: 'text', text: t, ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}) });
const absatz = (...inhalt: (JSONContent | string)[]): JSONContent => ({
  type: 'paragraph',
  content: inhalt.map((t) => (typeof t === 'string' ? text(t) : t)),
});
const punkt = (...inhalt: JSONContent[]): JSONContent => ({ type: 'listItem', content: inhalt });

type Behaelter = (...inhalt: JSONContent[]) => JSONContent[];
const BEHAELTER: Record<string, Behaelter> = {
  'oberste Ebene': (...inhalt) => inhalt,
  'erster Absatz im Punkt': (...inhalt) => [{ type: 'bulletList', content: [punkt(...inhalt)] }],
  Listenpunkt: (...inhalt) => [{ type: 'bulletList', content: [punkt(absatz('Punkt'), ...inhalt)] }],
  'nummerierter Punkt': (...inhalt) => [{ type: 'orderedList', content: [punkt(absatz('Punkt'), ...inhalt)] }],
  Unterpunkt: (...inhalt) => [{ type: 'bulletList', content: [punkt(absatz('Punkt'), { type: 'bulletList', content: [punkt(...inhalt)] })] }],
  Aufgabe: (...inhalt) => [{ type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: false }, content: inhalt }] }],
  Zitat: (...inhalt) => [{ type: 'blockquote', content: inhalt }],
  'Liste im Zitat': (...inhalt) => [{ type: 'blockquote', content: [{ type: 'bulletList', content: [punkt(...inhalt)] }] }],
  Hinweisbox: (...inhalt) => [{ type: 'hinweisbox', attrs: { typ: 'note', schreibweise: 'note', titel: 'Titel' }, content: inhalt }],
  Aufklapper: (...inhalt) => [{ type: 'details', content: [{ type: 'detailsSummary', content: [text('Titel')] }, { type: 'detailsContent', content: inhalt }] }],
  'Liste im Aufklapper': (...inhalt) => [
    { type: 'details', content: [{ type: 'detailsSummary', content: [text('Titel')] }, { type: 'detailsContent', content: [{ type: 'bulletList', content: [punkt(...inhalt)] }] }] },
  ],
  Spalten: (...inhalt) => [{ type: 'spalten', content: [{ type: 'spalte', content: inhalt }, { type: 'spalte', content: [absatz('B')] }] }],
};

/** Absätze mit Tabulatoren im Text: mitten im Wort, mehrere, nach Auszeichnung, vor einem Link. */
const ABSAETZE: JSONContent[] = [
  absatz('a\tb'),
  absatz('Name\tWert\t\tEnde'),
  absatz(text('fett', 'bold'), '\tdanach'),
  absatz('vorher\t', text('kursiv', 'italic')),
  absatz('a\t\t\tb'),
];

// ---------- Dateien ----------

describe('Tabulator im Text einer Datei', () => {
  /** Datei, Texte im Dokument, Datei neu geschrieben. */
  const DATEIEN: [string, string[], string][] = [
    ['- a\tb', ['a\tb'], '- a\tb\n'],
    ['1. a\tb', ['a\tb'], '1. a\tb\n'],
    ['* a\tb\n* c\td', ['a\tb', 'c\td'], '- a\tb\n- c\td\n'],
    ['- a\n  b\tc', ['a\nb\tc'], '- a\n  b\tc\n'],
    ['- a\n\n  b\tc', ['a', 'b\tc'], '- a\n\n  b\tc\n'],
    ['- a\tb\n  - c\td', ['a\tb', 'c\td'], '- a\tb\n  - c\td\n'],
    ['- **a**\tb', ['a\tb'], '- **a**\tb\n'],
    ['-\ta\tb', ['a\tb'], '- a\tb\n'],
    ['> - a\tb', ['a\tb'], '> - a\tb\n'],
    ['- a\n\n  > b\tc', ['a', 'b\tc'], '- a\n\n  > b\tc\n'],
    ['- a\n\n  ```\n  x\ty\n  ```', ['a', 'x\ty'], '- a\n\n  ```\n  x\ty\n  ```\n'],
    ['- a\n\n      x\ty', ['a', 'x\ty'], '- a\n\n  ```\n  x\ty\n  ```\n'],
    ['- a\n- [ ] b\tc', ['a', 'b\tc'], '- a\n- [ ] b\tc\n'],
    ['- [ ] a\tb\n  - c\td', ['a\tb', 'c\td'], '- [ ] a\tb\n  - c\td\n'],
    [':::details Titel\n\n- a\tb\n\n:::', ['Titel', 'a\tb'], ':::details Titel\n\n- a\tb\n\n:::\n'],
    ['a\tb', ['a\tb'], 'a\tb\n'],
    ['# a\tb', ['a\tb'], '# a\tb\n'],
    ['> a\tb', ['a\tb'], '> a\tb\n'],
    ['| x |\n| --- |\n| a\tb |', ['x', 'a\tb'], '| x   |\n| --- |\n| a\tb |\n'],
  ];

  it('bleibt im Dokument und beim neuen Schreiben erhalten', () => {
    for (const [datei, imDokument, neu] of DATEIEN) {
      expect(texte(datei), datei).toEqual(imDokument);
      expect(editor.bruecke.frischSchreiben(editor.bruecke.laden(datei)), datei).toBe(neu);
      expect(texte(neu), neu).toEqual(imDokument);
    }
  });

  it('CommonMark liest dieselben Texte', () => {
    // Tabellen kennt CommonMark ohne GFM nicht, den Titel eines Aufklappers liest es als Text der Zaunzeile.
    for (const [datei, imDokument] of DATEIEN.filter(([d]) => !d.startsWith('|'))) {
      const ohneTitel = datei.startsWith(':::') ? imDokument.slice(1) : imDokument;
      expect(cmTexte(datei), datei).toEqual(expect.arrayContaining(ohneTitel));
    }
  });

  it('der Einzug am Zeilenanfang zählt weiter als Leerzeichen', () => {
    // Tabulator hinter der Marke, vor einer Folgezeile und hinter dem Kästchen einer Aufgabe: Aufbau, kein Text.
    expect(texte('-\ta')).toEqual(['a']);
    expect(texte('- a\n\t- b\tc')).toEqual(['a', 'b\tc']);
    expect(texte('- a\n- [ ]\tb\tc')).toEqual(['a', 'b\tc']);
    expect(editor.bruecke.frischSchreiben(editor.bruecke.laden('- a\n- [ ]\tb\tc'))).toBe('- a\n- [ ] b\tc\n');
    // Zwei Tabulatoren hinter der Marke reichen bis Spalte 8: ein Codeblock im Punkt, der Rest des Einzugs bleibt
    // darin als Leerzeichen (CommonMark, Beispiele 5 und 7 der Spezifikation).
    for (const datei of ['-\t\tx', '- a\n\n\t\tx']) {
      expect(texte(datei).at(-1), datei).toBe('  x');
      expect(cmTexte(datei).at(-1), datei).toBe('  x');
    }
  });

  it('eine unveränderte Datei bleibt byte-genau, eine geänderte Liste behält den Tabulator', () => {
    const datei = '* a\tb\n* c\n';
    const doc = editor.bruecke.laden(datei);
    expect(editor.bruecke.schreiben(doc)).toBe(datei);
    let hinterC = -1;
    doc.descendants((knoten, pos) => {
      if (knoten.isText && knoten.text === 'c') hinterC = pos + 1;
    });
    const geaendert = EditorState.create({ doc }).tr.insertText('d', hinterC).doc;
    expect(editor.bruecke.schreiben(geaendert)).toBe('- a\tb\n- cd\n');
  });
});

// ---------- Rundlauf ----------

describe('Tabulator im Text: Rundlauf über alle Behälter', () => {
  for (const [name, behaelter] of Object.entries(BEHAELTER)) {
    it(`${name}: Absätze behalten ihre Tabulatoren, auch für CommonMark`, () => {
      for (const a of ABSAETZE) {
        const datei = rundlauf(behaelter(a));
        const erwartet = (a.content ?? []).map((t) => t.text ?? '').join('');
        if (name === 'Hinweisbox') expect(cmTexte(datei).some((t) => t.endsWith(erwartet)), datei).toBe(true);
        else expect(cmTexte(datei), datei).toContain(erwartet);
      }
    });
  }

  it('Code in einem Listenpunkt behält die Tabulatoren in seinen Zeilen', () => {
    const inhalt = 'wenn x\tdann\ty\n  sonst\t\tz';
    const code: JSONContent = { type: 'codeBlock', attrs: { language: null }, content: [text(inhalt)] };
    for (const name of ['Listenpunkt', 'nummerierter Punkt', 'Unterpunkt', 'Liste im Zitat', 'Liste im Aufklapper']) {
      const datei = rundlauf(BEHAELTER[name](absatz('Punkt'), code));
      expect(cmTexte(datei), datei).toContain(inhalt);
    }
  });

  it('Tabellenzelle: Tabulator im Text bleibt', () => {
    const tabelle: JSONContent = {
      type: 'table',
      content: [
        { type: 'tableRow', content: [{ type: 'tableHeader', content: [absatz('Kopf\tA')] }] },
        { type: 'tableRow', content: [{ type: 'tableCell', content: [absatz('a\tb')] }] },
      ],
    };
    const datei = rundlauf([tabelle]);
    expect(datei).toContain('| Kopf\tA |');
    expect(datei).toContain('| a\tb ');
  });
});

// ---------- Lesen wie marked ----------

describe('liste.ts und die Fassung von marked', () => {
  it('liste.ts folgt der installierten Fassung von marked', () => {
    // Schlägt das fehl, wurde marked aktualisiert: src/markdown/liste.ts mit dem neuen `Tokenizer.list` abgleichen und
    // MARKED_FASSUNG nachziehen; ab marked 18.0.14 bleiben Tabulatoren im Listenpunkt von selbst, dann entfällt die Datei.
    expect(markedPaket.version).toBe(MARKED_FASSUNG);
  });
});

describe('Tabulatoren nur im Einzug, nicht hinter der Marke eines Unterpunkts: MarkdownCraft liest wie marked 17', () => {
  /** Listen mit Tabulatoren nur im Einzug und allerlei Aufbau (locker, Aufgaben, Code, faule Fortsetzung). */
  const LISTEN = [
    '- a\n- b',
    '-\ta\n-\tb',
    '\t- a',
    '- a\n\tb',
    '- a\n\n\tb',
    '- a\n\n\t\tcode',
    '1.\ta\n2.\tb',
    '3) a\n4) b',
    '- [ ]\ta\n- [x] b',
    '- a\n- [x]\tb',
    '- a\n\n- b',
    '- a\n  - b\n    - c',
    '- a\n \t- b',
    '-\n  a',
    '-\n\n  a',
    '- a\nb',
    '- a\n> b',
    '* a\n+ b',
    '- a\n***',
    '- ```\n  x\n  ```',
    '-     code',
    '- a\n\n      code',
    '- a\n\n  > b',
    '- # a',
    '- a\n  ---',
  ];

  it('dieselben Tokens', () => {
    const kern = erstelleMarkedKern();
    const original = new Marked({ gfm: true, breaks: false });
    for (const liste of LISTEN) {
      expect(kern.bloecke(liste), JSON.stringify(liste)).toEqual(original.lexer(liste));
    }
  });

  it('steht ein Tabulator im Text, behält ihn der Text des Punkts', () => {
    const [liste] = erstelleMarkedKern().bloecke('- a\tb\n- c\n\n  d\te') as Tokens.Generic[];
    expect(liste.type).toBe('list');
    expect((liste as Tokens.List).items.map((p) => p.text)).toEqual(['a\tb', 'c\n\nd\te']);
  });
});

describe('Tabulator hinter der Marke eines Unterpunkts: Lesart wie marked 18 (docs/FORMAT.md)', () => {
  const kern = erstelleMarkedKern();
  /** Aufbau als Text: Listen mit ihren Punkten, sonst Art und Text der Blöcke. */
  const aufbau = (tokens: readonly Tokens.Generic[]): string =>
    tokens
      .filter((t) => t.type !== 'space')
      .map((t) => (t.type === 'list' ? `[${(t as Tokens.List).items.map((p) => aufbau(p.tokens)).join(' | ')}]` : `${t.type}:${t.text}`))
      .join(' ');

  it('mit Tabulatoren eingerückte Unterpunkte werden Unterpunkte wie in CommonMark (marked 17 las Code)', () => {
    expect(aufbau(kern.bloecke('-\tObst\n\t-\tApfel\n\t\t-\tBoskop') as Tokens.Generic[])).toBe('[text:Obst [text:Apfel [text:Boskop]]]');
  });

  it('ein Tabulator hinter der Marke eines Unterpunkts zählt ab dem Text des Punkts darüber: Absatz statt Code', () => {
    // CommonMark zählt ab dem Zeilenanfang der Datei und liest hier Code, ebenso marked 17.
    expect(aufbau(kern.bloecke('- a\n  - \tb') as Tokens.Generic[])).toBe('[text:a [text:b]]');
    expect(aufbau(kern.bloecke('- - \tb') as Tokens.Generic[])).toBe('[[text:b]]');
  });

  it('Folgezeilen: jeder Tabulator im Einzug zählt 4 Spalten, auch hinter Leerzeichen (CommonMark: bis zur nächsten durch 4 teilbaren)', () => {
    expect(aufbau(kern.bloecke('- a\n\n  \tb') as Tokens.Generic[])).toBe('[paragraph:a code:b]');
  });
});

describe('Hilfen für den Einzug', () => {
  it('tabsAufloesen springt zur nächsten Spalte, die ein Vielfaches von 4 ist', () => {
    expect(tabsAufloesen('\ta')).toBe('    a');
    expect(tabsAufloesen(' \ta')).toBe('    a');
    expect(tabsAufloesen('\ta', 1)).toBe('   a');
    expect(tabsAufloesen('ab\tc')).toBe('ab  c');
  });

  it('einzugAufloesen ändert nur den Einzug', () => {
    const vier = (einzug: string) => tabsAufloesen(einzug);
    expect(einzugAufloesen('\ta\tb', vier)).toBe('    a\tb');
    expect(einzugAufloesen(' \t a\tb', vier)).toBe('     a\tb');
    expect(einzugAufloesen('a\tb', vier)).toBe('a\tb');
    expect(einzugAufloesen('\t\t', vier)).toBe('        ');
  });
});
