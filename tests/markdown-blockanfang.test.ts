/**
 * Befunde der Gegenprüfung, je mit Rundlauf über alle Behälter.
 * 1. Text, der mit einem Blockzeichen beginnt (auch nach einem Zeilenumbruch), bleibt Text: MarkdownCraft maskiert ihn am
 *    Zeilenanfang so knapp wie möglich; CommonMark (remark-parse) liest denselben Absatz.
 * 2. Zwei Listen gleicher Art hintereinander bleiben zwei Listen (Listentrenner `<!-- -->`).
 * 3. Inline-Code behält Leerzeichen am Rand.
 * 4. Aufzählung und Aufgaben gemischt bleiben eine Liste in der Datei; nur der geänderte Punkt ändert sich.
 * Gelesen und geschrieben wird mit der Brücke des Editors (src/editor/dateiform.ts), ohne Ansicht.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { Editor, type JSONContent } from '@tiptap/core';
import { Markdown } from '@tiptap/markdown';
import type { marked } from 'marked';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import { erstelleMarkedKern } from '../src/markdown';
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

// ---------- Bausteine ----------

const text = (t: string, ...marks: string[]): JSONContent => ({ type: 'text', text: t, ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}) });
const br: JSONContent = { type: 'hardBreak' };
const absatz = (...inhalt: (JSONContent | string)[]): JSONContent => ({
  type: 'paragraph',
  content: inhalt.map((t) => (typeof t === 'string' ? text(t) : t)),
});
const liste = (typ: 'bulletList' | 'orderedList' | 'taskList', ...punkte: string[]): JSONContent => ({
  type: typ,
  content: punkte.map((p) => ({ type: typ === 'taskList' ? 'taskItem' : 'listItem', ...(typ === 'taskList' ? { attrs: { checked: false } } : {}), content: [absatz(p)] })),
});

type Behaelter = (...inhalt: JSONContent[]) => JSONContent[];
/** Ein Listenpunkt beginnt im Schema mit einem Absatz; Listen stehen dort erst danach. */
const OHNE_ERSTEN_ABSATZ = 'erster Absatz im Punkt';
const BEHAELTER: Record<string, Behaelter> = {
  'oberste Ebene': (...inhalt) => inhalt,
  Listenpunkt: (...inhalt) => [{ type: 'bulletList', content: [{ type: 'listItem', content: [absatz('Punkt'), ...inhalt] }] }],
  'nummerierter Punkt': (...inhalt) => [{ type: 'orderedList', content: [{ type: 'listItem', content: [absatz('Punkt'), ...inhalt] }] }],
  'erster Absatz im Punkt': (...inhalt) => [{ type: 'bulletList', content: [{ type: 'listItem', content: inhalt }] }],
  Aufgabe: (...inhalt) => [{ type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: false }, content: [absatz('Aufgabe'), ...inhalt] }] }],
  Zitat: (...inhalt) => [{ type: 'blockquote', content: inhalt }],
  Hinweisbox: (...inhalt) => [{ type: 'hinweisbox', attrs: { typ: 'note', schreibweise: 'note', titel: 'Titel' }, content: inhalt }],
  Aufklapper: (...inhalt) => [{ type: 'details', content: [{ type: 'detailsSummary', content: [text('Titel')] }, { type: 'detailsContent', content: inhalt }] }],
  Spalten: (...inhalt) => [{ type: 'spalten', content: [{ type: 'spalte', content: inhalt }, { type: 'spalte', content: [absatz('B')] }] }],
};

// ---------- CommonMark ----------

interface MdKnoten {
  type: string;
  value?: string;
  children?: MdKnoten[];
}

/** Text eines Absatzes wie CommonMark ihn liest; harte Umbrüche als `\n`. */
function mdText(k: MdKnoten): string {
  if (k.type === 'break') return '\n';
  if (k.value !== undefined && !k.children) return k.value;
  return (k.children ?? []).map(mdText).join('');
}

function mdSammeln(k: MdKnoten, typ: string, aus: MdKnoten[] = []): MdKnoten[] {
  if (k.type === typ) aus.push(k);
  (k.children ?? []).forEach((kind) => mdSammeln(kind, typ, aus));
  return aus;
}

const commonmark = (markdown: string) => unified().use(remarkParse).parse(markdown) as unknown as MdKnoten;
const cmAbsaetze = (markdown: string) => mdSammeln(commonmark(markdown), 'paragraph').map(mdText);

// ---------- 1. Blockzeichen am Zeilenanfang ----------

/** Text, der am Anfang eines Absatzes stehen kann und ohne Maskierung ein anderer Block würde. */
const BLOCKZEICHEN = [
  '# Raute',
  '###### Raute 6',
  '#',
  '- Strich',
  '-',
  '+ Plus',
  '* Stern',
  '1. Nummer',
  '2) Klammer',
  '2026. Jahr',
  '> Zitat',
  '---',
  '- - -',
  '***',
  '___',
  '===',
  '--',
  '    vier Leerzeichen',
  '  zwei Leerzeichen',
  '\tTabulator',
  '```js',
  '~~~',
  '| a | b |',
  '<div>',
  '<details>',
  '<!-- kt:unterseiten -->',
  '[^1]: Fußnote',
  '[x]: /ziel',
  '[TOC]',
  '$$',
  '$$x$$',
  ':::info',
  ': Erklärung',
  '> [!note] Titel',
  '![Bild](assets/bild.png)',
];

/**
 * In einer Folgezeile (nach einem harten Umbruch) zusätzlich: Unterstreichung einer Überschrift, Tabellentrenner,
 * Erklärung einer Definitionsliste.
 */
const FOLGEZEICHEN = [...BLOCKZEICHEN, '| --- | --- |', ':-|-:', '-|-', '=', ':', ':x', ''];

describe('1. Absatz beginnt mit Blockzeichen', () => {
  for (const [name, behaelter] of Object.entries(BEHAELTER)) {
    it(`${name}: bleibt derselbe Absatz, auch für CommonMark`, () => {
      for (const zeichen of BLOCKZEICHEN) {
        const datei = rundlauf(behaelter(absatz(zeichen)));
        if (name !== 'Hinweisbox') expect(cmAbsaetze(datei), datei).toContain(zeichen);
      }
    });

    it(`${name}: Folgezeilen nach einem harten Umbruch bleiben im Absatz`, () => {
      for (const zeichen of FOLGEZEICHEN) {
        const inhalt = zeichen ? ['Anfang', br, zeichen, br, 'Ende'] : ['Anfang', br, br, 'Ende'];
        const datei = rundlauf(behaelter(absatz(...inhalt)));
        const erwartet = zeichen ? `Anfang\n${zeichen}\nEnde` : 'Anfang\n\nEnde';
        const cm = cmAbsaetze(datei);
        if (name === 'Hinweisbox') expect(cm.some((t) => t.endsWith(erwartet)), datei).toBe(true);
        else expect(cm, datei).toContain(erwartet);
      }
    });
  }

  it('GFM-Zelle: dort gilt nur Text, nichts wird maskiert', () => {
    for (const zeichen of ['# Raute', '- Strich', '1. Nummer', '---']) {
      const tabelle: JSONContent = {
        type: 'table',
        content: [
          { type: 'tableRow', content: [{ type: 'tableHeader', content: [absatz('Kopf')] }] },
          { type: 'tableRow', content: [{ type: 'tableCell', content: [absatz(zeichen)] }] },
        ],
      };
      expect(rundlauf([tabelle])).toContain(`| ${zeichen}`);
    }
  });

  it('Überschriften behalten Rauten am Ende und Leerzeichen am Anfang', () => {
    for (const t of ['C #', '#', 'Rauten ###', '  eingerückt', '# innen', 'Ende #x']) {
      rundlauf([{ type: 'heading', attrs: { level: 2 }, content: [text(t)] }]);
    }
    expect(schreiben([{ type: 'heading', attrs: { level: 2 }, content: [text('C #')] }])).toBe('## C \\#\n');
    expect(schreiben([{ type: 'heading', attrs: { level: 2 }, content: [text('Ende #x')] }])).toBe('## Ende #x\n');
    // Eine Überschrift ist eine Zeile: Ein harter Umbruch wird ein Leerzeichen.
    expect(schreiben([{ type: 'heading', attrs: { level: 2 }, content: [text('a'), br, text('# b')] }])).toBe('## a # b\n');
    expect(lesen('## a # b\n')).toEqual(normal([{ type: 'heading', attrs: { level: 2 }, content: [text('a # b')] }]));
  });

  it('Titel eines Aufklappers mit Auszeichnung, der mit einem Blockzeichen beginnt', () => {
    for (const zeichen of ['# ', '- ', '1. ', '> ']) {
      rundlauf([{ type: 'details', content: [{ type: 'detailsSummary', content: [text(zeichen), text('fett', 'bold')] }, { type: 'detailsContent', content: [absatz('Inhalt')] }] }]);
    }
  });

  it('maskiert nur, wo es nötig ist', () => {
    expect(schreiben([absatz('# Raute')])).toBe('\\# Raute\n');
    expect(schreiben([absatz('1. Nummer')])).toBe('1\\. Nummer\n');
    expect(schreiben([absatz('    vier')])).toBe('&#32;   vier\n');
    expect(schreiben([absatz('---')])).toBe('\\---\n');
    // Kein Block: Raute ohne Leerzeichen, Nummer ohne Leerzeichen, Raute mitten im Text.
    for (const t of ['#x', '1.x', '-x', 'Text # mit - und 1. darin', '2026 war ein Jahr']) expect(schreiben([absatz(t)])).toBe(`${t}\n`);
    // Nummern auch in Folgezeilen: Im Listenpunkt liest marked dort jede Nummer als neue Liste.
    expect(schreiben([absatz('Am', br, '2. Mai')])).toBe('Am\\\n2\\. Mai\n');
    // Erklärung einer Definitionsliste nur in einer Folgezeile; vorn beginnt sie keine.
    expect(schreiben([absatz('Begriff', br, ': x')])).toBe('Begriff\\\n\\: x\n');
    expect(rundlauf([absatz('Begriff', br, ':\tx')])).toBe('Begriff\\\n\\:\tx\n');
    expect(schreiben([absatz(': x')])).toBe(': x\n');
    expect(schreiben([absatz('Begriff', br, ':x')])).toBe('Begriff\\\n:x\n');
  });

  it('Umbrüche als Rückstrich und Zeilen nur aus Leerraum bleiben, in jedem Behälter', () => {
    // Gegenprüfung: Leerraum vor einem Umbruch entfiele, eine Zeile nur aus Leerraum beendete den Absatz.
    const FAELLE: [(JSONContent | string)[], string][] = [
      [['a', br, ' ', br, 'b'], 'a\\\n&#32;\\\nb\n'],
      [['a', br, '  '], 'a\\\n&#32;&#32;\n'],
      [['  ', br, 'x'], '&#32;&#32;\\\nx\n'],
      [['a', br, br, 'b'], 'a\\\n\\\nb\n'],
      [['a\\', br, 'b'], 'a\\\\\\\nb\n'],
    ];
    for (const [inhalt, erwartet] of FAELLE) {
      expect(rundlauf([absatz(...inhalt)])).toBe(erwartet);
      for (const behaelter of Object.values(BEHAELTER)) rundlauf(behaelter(absatz(...inhalt)));
    }
  });

  it('Umbrüche am Ende eines Absatzes entfallen, ein Absatz nur aus Umbrüchen ebenso', () => {
    // Dort gilt in CommonMark keine Schreibweise ohne HTML, `\\` am Ende eines Absatzes wäre ein Zeichen.
    expect(schreiben([absatz('a', br)])).toBe('a\n');
    expect(schreiben([absatz('a', br, br)])).toBe('a\n');
    expect(schreiben([absatz('# a', br)])).toBe('\\# a\n');
    expect(schreiben([absatz('a'), absatz(br), absatz('b')])).toBe('a\n\nb\n');
    // Ältere Dateien mit `<br>` am Ende lesen sich weiter als Umbruch.
    expect(lesen('a<br>\n')).toEqual(normal([absatz('a', br)]));
  });

  it('Tabellentrenner auch in der ersten Zeile: in der Hinweisbox wäre die Kopfzeile sonst Kopf einer Tabelle', () => {
    for (const zeichen of ['| --- |', '|-|', ':-|-:']) {
      const datei = rundlauf(BEHAELTER.Hinweisbox(absatz(zeichen)));
      expect(datei).toContain(`> \\${zeichen}`);
    }
  });

  it('unveränderte Blöcke bleiben byte-genau, auch ohne Maskierung', () => {
    for (const datei of ['Text  \n#x\n', '\\# Raute\n\nText\n', 'Am  \n2. Mai\n']) {
      expect(editor.bruecke.schreiben(editor.bruecke.laden(datei))).toBe(datei);
    }
  });
});

// ---------- 2. Zwei Listen hintereinander ----------

describe('2. Zwei Listen gleicher Art hintereinander', () => {
  const PAARE: [string, JSONContent, JSONContent, string][] = [
    ['Aufzählung', liste('bulletList', 'a'), liste('bulletList', 'b'), '- a\n\n<!-- -->\n\n- b\n'],
    ['nummeriert', liste('orderedList', 'a'), liste('orderedList', 'b'), '1. a\n\n<!-- -->\n\n1. b\n'],
    ['Aufgaben', liste('taskList', 'a'), liste('taskList', 'b'), '- [ ] a\n\n<!-- -->\n\n- [ ] b\n'],
  ];

  it('stehen mit Listentrenner und bleiben zwei Listen, auch für CommonMark', () => {
    for (const [name, eins, zwei, erwartet] of PAARE) {
      expect(rundlauf([eins, zwei]), name).toBe(erwartet);
      expect(mdSammeln(commonmark(erwartet), 'list'), name).toHaveLength(2);
    }
  });

  it('in jedem Behälter', () => {
    for (const [name, behaelter] of Object.entries(BEHAELTER).filter(([n]) => n !== OHNE_ERSTEN_ABSATZ)) {
      for (const [art, eins, zwei] of PAARE) {
        const datei = rundlauf(behaelter(eins, zwei));
        expect(datei, `${name} ${art}`).toContain('<!-- -->');
        expect(JSON.stringify(lesen(datei)), `${name} ${art}`).not.toContain('rohblock');
      }
    }
  });

  it('drei Listen hintereinander, verschiedene Arten ohne Trenner', () => {
    expect(rundlauf([liste('bulletList', 'a'), liste('bulletList', 'b'), liste('bulletList', 'c')])).toBe('- a\n\n<!-- -->\n\n- b\n\n<!-- -->\n\n- c\n');
    expect(rundlauf([liste('bulletList', 'a'), liste('orderedList', 'b')])).toBe('- a\n\n1. b\n');
  });

  it('fremde Dateien: wechselnde Marke trennt Listen wie in CommonMark', () => {
    for (const datei of ['- a\n* b\n', '1. a\n1) b\n', '- a\n\n+ b\n']) {
      const inhalt = lesen(datei);
      expect(inhalt, datei).toHaveLength(2);
      expect(editor.bruecke.schreiben(editor.bruecke.laden(datei))).toBe(datei);
      expect(lesen(schreiben(inhalt)), datei).toEqual(inhalt);
    }
  });

  it('der Trenner bleibt beim Speichern, eine neue Liste nach einer gelesenen bekommt ihn', () => {
    const datei = '- a\n\n<!-- -->\n\n- b\n';
    const doc = editor.bruecke.laden(datei);
    expect(doc.childCount).toBe(2);
    expect(editor.bruecke.schreiben(doc)).toBe(datei);
    const neu = dokument([liste('bulletList', 'c')]).child(0);
    expect(editor.bruecke.schreiben(doc.copy(doc.content.addToEnd(neu)))).toBe('- a\n\n<!-- -->\n\n- b\n\n<!-- -->\n\n- c\n');
    // Ändert sich die zweite Liste, bleibt der Trenner davor.
    const geaendert = dokument([liste('bulletList', 'b2')]).child(0);
    expect(editor.bruecke.schreiben(doc.copy(doc.content.replaceChild(1, geaendert)))).toBe('- a\n\n<!-- -->\n\n- b2\n');
    // Fällt die erste Liste weg, fällt der Trenner mit.
    expect(editor.bruecke.schreiben(doc.copy(doc.content.cut(doc.child(0).nodeSize)))).toBe('- b\n');
  });

  it('wird zwischen zwei Listen eine gelöscht, die sie trennte, steht der Trenner neu', () => {
    const doc = editor.bruecke.laden('- a\n\nText\n\n- b\n');
    const ohneText = doc.copy(doc.content.cut(0, doc.child(0).nodeSize).append(doc.content.cut(doc.content.size - doc.child(2).nodeSize)));
    expect(editor.bruecke.schreiben(ohneText)).toBe('- a\n\n<!-- -->\n\n- b\n');
  });

  it('ein leerer Kommentar ohne Listen ringsum bleibt, was er war', () => {
    for (const datei of ['Text\n\n<!-- -->\n\nText\n', '- a\n\n<!-- -->\n\nText\n']) {
      expect(JSON.stringify(lesen(datei)), datei).toContain('rohblock');
      expect(editor.bruecke.schreiben(editor.bruecke.laden(datei))).toBe(datei);
    }
  });
});

// ---------- 3. Inline-Code mit Leerzeichen am Rand ----------

describe('3. Inline-Code mit Leerzeichen am Rand', () => {
  const CODES = ['## ', ' x', 'x ', ' x ', '  zwei  ', ' `x` ', '`x ', ' x`', ' ', '  ', ' \tx', 'x\t'];

  it('bleibt im Absatz, in Überschrift und GFM-Zelle erhalten, auch für CommonMark', () => {
    for (const code of CODES) {
      const datei = rundlauf([absatz('vor ', text(code, 'code'), ' nach')]);
      expect(mdSammeln(commonmark(datei), 'inlineCode').map((k) => k.value), JSON.stringify(datei)).toEqual([code]);
      rundlauf([{ type: 'heading', attrs: { level: 3 }, content: [text(code, 'code')] }]);
      rundlauf([
        {
          type: 'table',
          content: [
            { type: 'tableRow', content: [{ type: 'tableHeader', content: [absatz('Kopf')] }] },
            { type: 'tableRow', content: [{ type: 'tableCell', content: [absatz(text(code, 'code'))] }] },
          ],
        },
      ]);
    }
    expect(schreiben([absatz(text('## ', 'code'))])).toBe('`## `\n');
    expect(schreiben([absatz(text(' x ', 'code'))])).toBe('`  x  `\n');
  });

  it('Hilfe-Seiten: Neuschreiben ändert keinen Code', () => {
    for (const name of ['bloecke', 'schreiben']) {
      const datei = readFileSync(`src/inhalte/hilfe/${name}.md`, 'utf-8');
      const inhalt = lesen(datei);
      expect(lesen(schreiben(inhalt)), name).toEqual(inhalt);
    }
  });
});

// ---------- 4. Aufgaben und Punkte gemischt ----------

describe('4. Aufgaben und schlichte Punkte in einer Liste', () => {
  const datei = '- [ ] a\n- b\n- [x] c\n';

  it('liest MarkdownCraft als drei Listen; unverändert bleibt die Datei byte-genau', () => {
    const doc = editor.bruecke.laden(datei);
    expect(doc.toJSON().content.map((k: JSONContent) => k.type)).toEqual(['taskList', 'bulletList', 'taskList']);
    expect(editor.bruecke.schreiben(doc)).toBe(datei);
  });

  it('ändert sich ein Punkt, ändert sich nur seine Zeile', () => {
    const doc = editor.bruecke.laden(datei);
    const geaendert = dokument([liste('bulletList', 'b2')]).child(0);
    expect(editor.bruecke.schreiben(doc.copy(doc.content.replaceChild(1, geaendert)))).toBe('- [ ] a\n- b2\n- [x] c\n');
  });

  it('neu geschrieben bleibt sie eine Liste, in jedem Behälter', () => {
    const gemischt = [liste('taskList', 'a'), liste('bulletList', 'b'), liste('taskList', 'c')];
    expect(rundlauf(gemischt)).toBe('- [ ] a\n- b\n- [ ] c\n');
    expect(mdSammeln(commonmark('- [ ] a\n- b\n- [ ] c\n'), 'list')).toHaveLength(1);
    for (const [name, behaelter] of Object.entries(BEHAELTER).filter(([n]) => n !== OHNE_ERSTEN_ABSATZ)) {
      const geschrieben = rundlauf(behaelter(...gemischt));
      expect(geschrieben, name).not.toMatch(/\[ \] a\n[ >]*\n/);
    }
  });
});
