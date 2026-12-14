/**
 *, Gegenprüfung: Rundlauf von GFM-Tabellen mit dem ganzen Editor. Jede Zelle kommt nach Schreiben und Lesen
 * gleich zurück (Striche, Rückstriche, Wiki-Links, Code, Formeln, Umbrüche), die Notiz auch in Behältern, und alte
 * HTML-Tabellen verlieren beim ersten Schreiben keinen Text.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf; die Menüs brauchen die Browser-Fassung.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import type { JSONContent } from '@tiptap/core';
import { erstelleEditor } from '../src/editor';
import type { EditorKontext, MarkdownCraftEditor } from '../src/editor/vertrag';
import { erstelleMarkedKern, MarkdownBruecke } from '../src/markdown';

const kontext: EditorKontext = {
  seitenPfad: () => 'Seite.md',
  anhangSpeichern: async () => 'assets/datei',
  anhangSchreiben: async () => {},
  anhangLesen: async () => null,
  anzeigeUrl: async (v) => v,
  seitenSuchen: () => [],
  linkAufSeite: (pfad) => pfad,
  linkOeffnen: () => {},
  seiteAnlegen: async () => null,
  unterseiten: () => [],
  melden: () => {},
  dunkel: () => false,
  zeichnungQuelle: () => '',
};

const offen: MarkdownCraftEditor[] = [];
afterEach(() => offen.splice(0).forEach((e) => e.zerstoeren()));

function editor(markdown: string): MarkdownCraftEditor {
  const e = erstelleEditor(document.createElement('div'), markdown, kontext);
  offen.push(e);
  return e;
}

/** Schreibt das Dokument ohne Rückgriff auf Originaltexte, wie nach einer Bearbeitung. */
function frisch(e: MarkdownCraftEditor): string {
  const bruecke = new MarkdownBruecke({ manager: e.tiptap.markdown!, kern: erstelleMarkedKern(), schema: e.tiptap.schema, rohblock: 'rohblock' });
  return bruecke.frischSchreiben(e.tiptap.state.doc);
}

const json = (e: MarkdownCraftEditor): string => JSON.stringify(e.tiptap.getJSON());

function tabellen(doc: JSONContent): JSONContent[] {
  const gefunden: JSONContent[] = [];
  const gehe = (k: JSONContent) => (k.type === 'table' ? gefunden.push(k) : k.content?.forEach(gehe));
  gehe(doc);
  return gefunden;
}

describe('Zellen im Rundlauf', () => {
  const ZELLEN = [
    'a \\| b', 'a\\\\\\|b', '`a \\| b`', '``a ` \\| b``', '`` ` ``', '[[Seite\\|Alias]]', '[[Seite]]', '[[A\\|B \\| C]]',
    '$a \\| b$', '$x^2$', 'a<br>b', 'a<br>b<br>', '**fett** *kursiv*', '[Link](https://x.de/a?b=1)', '![Bild](assets/a.png)',
    '\\*kein\\*', 'C:\\\\Pfad', '&lt;br&gt;', '# kein', '- kein', '~~weg~~', 'H~2~O', 'x^2^', '<kbd>K</kbd>', '\\`kein\\`', '',
  ];
  for (const zelle of ZELLEN) {
    it(JSON.stringify(zelle), () => {
      const e = editor(`| K | L |\n| --- | :-: |\n| ${zelle} | y |\n`);
      const datei = frisch(e);
      expect(json(editor(datei))).toBe(json(e));
      expect(frisch(editor(datei))).toBe(datei);
    });
  }
});

describe('Zelle mit zwei Absätzen, der zweite beginnt mit einem Blockzeichen', () => {
  const text = (t: string, ...marken: string[]): JSONContent => ({ type: 'text', text: t, ...(marken.length ? { marks: marken.map((m) => ({ type: m })) } : {}) });
  /** Zeichen der Zelle mit ihren Marken, Absätze und Umbrüche als Trenner. */
  const zeichen = (zelle: JSONContent | undefined): string[] =>
    (zelle?.content ?? []).flatMap((absatz, i) => [
      ...(i ? ['|'] : []),
      ...(absatz.content ?? []).flatMap((k) => (k.type === 'text' ? [...(k.text ?? '')].map((z) => `${z}${(k.marks ?? []).map((m) => m.type).sort().join(',')}`) : ['|'])),
    ]);
  const FAELLE: [JSONContent[], JSONContent[]][] = [
    [[text('# a')], [text('- b')]],
    [[text('a')], [text('1. b')]],
    [[text('a')], [text('> b')]],
    [[text('a')], [text('---')]],
    [[text('a')], [text('```')]],
    [[text('a')], [text('<div>')]],
    [[text('a')], [text('| b')]],
    [[text('# '), text('a', 'bold')], [text('- '), text('b', 'italic')]],
  ];
  for (const [eins, zwei] of FAELLE) {
    it(JSON.stringify([eins, zwei].map((a) => a.map((k) => k.text).join(''))), () => {
      const e = editor('| K |\n| --- |\n| x |\n');
      const zelle: JSONContent = { type: 'tableCell', content: [{ type: 'paragraph', content: eins }, { type: 'paragraph', content: zwei }] };
      e.tiptap.commands.setContent({ type: 'doc', content: [{ type: 'table', content: [
        { type: 'tableRow', content: [{ type: 'tableHeader', content: [{ type: 'paragraph', content: [text('K')] }] }] },
        { type: 'tableRow', content: [zelle] },
      ] }] });
      const datei = frisch(e);
      const zurueck = editor(datei);
      const gelesen = tabellen(zurueck.tiptap.getJSON())[0]?.content?.[1]?.content?.[0];
      expect(zeichen(gelesen)).toEqual(zeichen(zelle));
      expect(frisch(zurueck)).toBe(datei);
    });
  }
});

describe('Notiz in Behältern und neben anderen Tabellen', () => {
  const TABELLE = '| A   | B   |\n| --- | --- |\n| 1   |     |\n\n<!-- kt:tabelle {"kopfspalte":true,"farben":[[null,"rot"]],"verbunden":[[1,0,1,2]]} -->';
  const einruecken = (text: string, vorne: string) => text.split('\n').map((z) => (z ? vorne + z : vorne.trimEnd())).join('\n');
  const FAELLE: Record<string, string> = {
    'oben': `${TABELLE}\n\nText\n`,
    'Hinweisbox': `> [!info]\n${einruecken(TABELLE, '> ')}\n\nText\n`,
    'Listenpunkt': `- Punkt\n\n${einruecken(TABELLE, '  ')}\n\nText\n`,
    // Behälter ohne HTML.
    'Spalte': `::::spalten gleich\n\n:::spalte\n\n${TABELLE}\n\n:::\n\n:::spalte\n\nB\n\n:::\n\n::::\n\nText\n`,
    'Aufklapper': `:::details Titel\n\n${TABELLE}\n\n:::\n\nText\n`,
    'zwei Tabellen': `${TABELLE}\n\n${TABELLE.replace('| A  ', '| X  ')}\n\nText\n`,
  };
  for (const [name, datei] of Object.entries(FAELLE)) {
    it(name, () => {
      const e = editor(datei);
      const t = tabellen(e.tiptap.getJSON());
      expect(t.length).toBeGreaterThan(0);
      for (const tabelle of t) {
        expect(tabelle.content![1].content).toHaveLength(1);
        expect(tabelle.content![1].content![0]).toMatchObject({ type: 'tableHeader', attrs: { colspan: 2 } });
        expect(tabelle.content![0].content![1].attrs?.farbe).toBe('rot');
      }
      expect(frisch(e)).toBe(datei);
    });
  }
});

describe('alte HTML-Tabelle beim ersten Schreiben', () => {
  it('Blöcke werden Text, Absätze behalten ihre Auszeichnung, kein Text geht verloren', () => {
    const alt = [
      '<table class="kt-tabelle">',
      '<tr><th>A</th><th>B</th></tr>',
      '<tr><td>\n\n**Hinweis** zuerst\n\n- eins\n- zwei | drei\n\n</td><td>\n\n```js\nlet a = `x|y`;\n```\n\n</td></tr>',
      '<tr><td>\n\n> [!info]\n> Box **fett**\n\n</td><td>\n\nAbsatz 1\n\nAbsatz 2 mit [[Seite|Alias]]\n\n</td></tr>',
      '</table>',
      '',
      'Text',
      '',
    ].join('\n');
    const e = editor(alt);
    const datei = frisch(e);
    expect(datei).not.toContain('<table');
    const zeilen = datei.split('\n');
    expect(zeilen[2]).toContain('| **Hinweis** zuerst<br>- eins<br>- zwei \\| drei ');
    expect(zeilen[2]).toContain('\\`\\`\\`js<br>let a = \\`x\\|y\\`;<br>\\`\\`\\`');
    expect(zeilen[3]).toContain('> \\[!info\\]<br>> Box \\*\\*fett\\*\\*');
    expect(zeilen[3]).toContain('Absatz 1<br>Absatz 2 mit [[Seite\\|Alias]]');
    // Danach stabil: Gelesen und neu geschrieben bleibt alles, wie es ist.
    const neu = editor(datei);
    expect(frisch(neu)).toBe(datei);
    const zelle = tabellen(neu.tiptap.getJSON())[0].content![1].content![0].content![0].content!;
    expect(zelle[0]).toMatchObject({ type: 'text', text: 'Hinweis', marks: [{ type: 'bold' }] });
  });
});
