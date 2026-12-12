/**
 *, Gegenprobe zu tests/markdown-htmlblock.test.ts mit eigenen Fällen: Verschachtelungen (Tabelle in
 * Spalte und Aufklapper, Spalten im Aufklapper). Ältere HTML-Tabellen mit Listen, Code, Zitat, Überschrift und
 * Aufgabenliste in Zellen, verbundenen Zellen und Farben werden als GFM mit Notiz geschrieben. Maßstab sind zwei CommonMark-Leser: remark-parse (Baum der
 * Darstellung) und der Markdown-Leser der Quelltextansicht (welche Zeile HTML, Liste oder Code ist). Dazu fremde
 * Einrückung beim Lesen und der byte-genaue Erhalt älterer Spalten und Aufklapper.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf; die Menüs brauchen die Browser-Fassung.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import { EditorState } from '@codemirror/state';
import { ensureSyntaxTree } from '@codemirror/language';
import { markdown } from '@codemirror/lang-markdown';
import { erstelleEditor } from '../src/editor';
import type { MarkdownCraftEditor } from '../src/editor/vertrag';
import { erstelleMarkedKern, MarkdownBruecke } from '../src/markdown';
import { htmlInneresLesen } from '../src/markdown/htmlblock';
import { kontext } from './bloecke-hilfe';

const offen: MarkdownCraftEditor[] = [];
afterEach(() => offen.splice(0).forEach((e) => e.zerstoeren()));

function editor(md: string): MarkdownCraftEditor {
  const e = erstelleEditor(document.createElement('div'), md, kontext);
  offen.push(e);
  return e;
}

function frisch(md: string): string {
  const e = editor(md);
  return new MarkdownBruecke({ manager: e.tiptap.markdown!, kern: erstelleMarkedKern(), schema: e.tiptap.schema, rohblock: 'rohblock' }).frischSchreiben(
    e.tiptap.state.doc,
  );
}

const dokument = (md: string) => editor(md).tiptap.getJSON();
const Z = (...zeilen: string[]) => zeilen.join('\n');

// ---------- Maßstäbe ----------

interface MdKnoten {
  type: string;
  value?: string;
  children?: MdKnoten[];
  position?: unknown;
}

/** Baum der Darstellung; Leerraum zwischen Tags zeigt kein Programm an. */
function darstellung(md: string): unknown {
  const ohne = (k: MdKnoten): unknown => {
    const { position: _p, children, ...rest } = k;
    const aus: Record<string, unknown> = { ...rest };
    if (k.type === 'html' && k.value !== undefined) aus.value = k.value.replace(/>\s+</g, '><').replace(/\s+/g, ' ').trim();
    if (children) aus.children = children.map(ohne);
    return aus;
  };
  return ohne(unified().use(remarkParse).parse(md) as unknown as MdKnoten);
}

interface Quelltext {
  arten: string;
  /** Tag-Zeilen, die nicht als HTML gelten oder in Liste oder Code geraten. */
  fehlZeilen: string[];
}

/** Liest wie die Quelltextansicht (CodeMirror, CommonMark): Art jeder Zeile. */
function quelltext(md: string): Quelltext {
  const state = EditorState.create({ doc: md, extensions: [markdown()] });
  const baum = ensureSyntaxTree(state, md.length, 5000)!;
  const arten: string[] = [];
  const jeZeile = new Map<number, string[]>();
  baum.iterate({
    enter: (k) => {
      if (k.type.isTop) return;
      arten.push(k.name);
      if (!['HTMLBlock', 'CodeBlock', 'ListItem'].includes(k.name)) return;
      for (let z = state.doc.lineAt(k.from).number; z <= state.doc.lineAt(k.to).number; z++) jeZeile.set(z, [...(jeZeile.get(z) ?? []), k.name]);
    },
  });
  const fehlZeilen: string[] = [];
  for (let z = 1; z <= state.doc.lines; z++) {
    const zeile = state.doc.line(z).text;
    const art = jeZeile.get(z) ?? [];
    if (/^\s*<\/?(table|tr|td|th|div|details|summary)\b/.test(zeile) && (!art.includes('HTMLBlock') || art.some((a) => a !== 'HTMLBlock'))) fehlZeilen.push(zeile);
  }
  return { arten: arten.join(' '), fehlZeilen };
}

// ---------- Ältere Form ohne Einrückung ----------

const TABELLE_IN_ZELLEN = Z(
  '<table class="kt-tabelle">',
  '<tr>',
  '<td>',
  '',
  '- a',
  '  - b',
  '',
  '</td>',
  '<td>',
  '',
  '10. zehn',
  '11. elf',
  '',
  '</td>',
  '<td>kurz</td>',
  '</tr>',
  '<tr>',
  '<td>',
  '',
  '> Zitat',
  '',
  '</td>',
  '<td>',
  '',
  '```',
  '  eingerückter Code',
  '```',
  '',
  '</td>',
  '<td>',
  '',
  '## Überschrift',
  '',
  'Absatz **fett**',
  '',
  '</td>',
  '</tr>',
  '</table>',
);

const GFM = Z('| A   | B   |', '| --- | :-: |', '| x   | y   |', '', '<!-- kt:tabelle {"farben":[[],["rot"]]} -->');

/** Ältere HTML-Tabellen; werden sie gelesen und als GFM mit Notiz geschrieben. */
const ALTE_TABELLEN: Record<string, string> = {
  'verbundene Zellen, Farben, Ausrichtung': Z(
    '<table class="kt-tabelle">',
    '<tr>',
    '<th>A</th>',
    '<th>B</th>',
    '<th>C</th>',
    '</tr>',
    '<tr>',
    '<td rowspan="2" class="kt-zelle-rot">x</td>',
    '<td colspan="2" align="center">y &amp; z</td>',
    '</tr>',
    '<tr>',
    '<td align="right">1</td>',
    '<td class="kt-zelle-gruen">2</td>',
    '</tr>',
    '</table>',
  ),
  'Kopfspalte': Z('<table class="kt-tabelle">', '<tr>', '<th>K1</th>', '<td>a</td>', '</tr>', '<tr>', '<th>K2</th>', '<td>b</td>', '</tr>', '</table>'),
  'Listen, Code, Zitat und Überschrift in Zellen, Blockzelle zuerst': TABELLE_IN_ZELLEN,
  'Hinweisbox und Aufgabenliste in Zellen': Z(
    '<table class="kt-tabelle">',
    '<tr>',
    '<td class="kt-zelle-blau">',
    '',
    '> [!warning] Achtung',
    '> Text',
    '',
    '</td>',
    '<td>',
    '',
    '- [ ] offen',
    '- [x] fertig',
    '',
    '</td>',
    '</tr>',
    '</table>',
  ),
  'Tabelle im Zitat': Z('> <table class="kt-tabelle">', '> <tr>', '> <td>', '>', '> - a', '>', '> </td>', '> <td>k</td>', '> </tr>', '> </table>'),
};

const ALT: Record<string, string> = {
  'Tabelle in Spalte': Z(
    '<div class="kt-spalten" data-layout="rechts-schmal">',
    '<div class="kt-spalte">',
    '',
    GFM,
    '',
    '</div>',
    '<div class="kt-spalte">',
    '',
    '- rechts',
    '',
    '</div>',
    '</div>',
  ),
  'Tabelle im Aufklapper': Z('<details open>', '<summary>Tabelle</summary>', '', GFM, '', '</details>'),
  'Aufklapper in mittlerer Spalte': Z(
    '<div class="kt-spalten" data-layout="mitte-breit">',
    '<div class="kt-spalte">',
    '',
    'l',
    '',
    '</div>',
    '<div class="kt-spalte">',
    '',
    '<details>',
    '<summary>Mitte</summary>',
    '',
    '- x',
    '',
    '</details>',
    '',
    '</div>',
    '<div class="kt-spalte">',
    '',
    'r',
    '',
    '</div>',
    '</div>',
  ),
  'Spalten im Aufklapper': Z('<details>', '<summary>S</summary>', '', '<div class="kt-spalten" data-layout="gleich">', '<div class="kt-spalte">', '', '- a', '', '</div>', '<div class="kt-spalte">', '', '- b', '', '</div>', '</div>', '', '</details>'),
  'leerer Aufklapper': Z('<details>', '<summary>Leer</summary>', '', '</details>'),
};

const mitRahmen = (block: string) => `Vorher\n\n${block}\n\nNachher\n`;

describe('Darstellung: neue Form wie ältere Form', () => {
  for (const [name, alt] of Object.entries(ALT)) {
    it(`${name}: remark-parse und Quelltextansicht lesen beide Formen gleich`, () => {
      const altDatei = mitRahmen(alt);
      const neu = frisch(altDatei);
      expect(neu).not.toBe(altDatei);
      const q = quelltext(neu);
      if (/<details|kt-spalten/.test(alt)) {
        // Spalten und Aufklapper werden Behälter ohne HTML, Tabellen darin GFM; es bleiben nur Notizen.
        const html = (unified().use(remarkParse).parse(neu).children as MdKnoten[]).filter((k) => k.type === 'html');
        expect(html.filter((k) => !(k.value ?? '').startsWith('<!--'))).toEqual([]);
      } else {
        expect(darstellung(neu)).toEqual(darstellung(altDatei));
        expect(q.arten).toBe(quelltext(altDatei).arten);
      }
      expect(q.arten.split(' ')).not.toContain('CodeBlock');
      expect(q.fehlZeilen).toEqual([]);
    });
  }
});

describe('Lesen und Schreiben', () => {
  for (const [name, alt] of Object.entries(ALT)) {
    it(`${name}: gleich gelesen, stabil, unverändert byte-genau`, () => {
      const neu = frisch(mitRahmen(alt));
      expect(dokument(neu)).toEqual(dokument(mitRahmen(alt)));
      expect(frisch(neu)).toBe(neu);
      expect(editor(neu).markdown()).toBe(neu);
      expect(editor(mitRahmen(alt)).markdown()).toBe(mitRahmen(alt));
    });
  }

  it('ältere Spalten und Aufklapper bleiben byte-genau, wenn dahinter getippt wird', () => {
    for (const block of [ALT['Aufklapper in mittlerer Spalte'], ALT['Spalten im Aufklapper']]) {
      const datei = `${block}\n\nNachher\n`;
      const e = editor(datei);
      e.tiptap.view.dispatch(e.tiptap.state.tr.insertText('X', e.tiptap.state.doc.content.size - 1));
      expect(e.markdown()).toBe(datei.replace('Nachher', 'NachherX'));
    }
  });
});

describe('Ältere HTML-Tabellen werden GFM mit Notiz', () => {
  /** Alle Texte der Zellen, ohne Auszeichnung und Leerraum: Nichts darf beim Umschreiben verloren gehen. */
  const zellTexte = (md: string): string[] => {
    const texte: string[] = [];
    const doc = dokument(md);
    const lauf = (k: { type?: string; text?: string; content?: unknown[] }) => {
      if (k.text) texte.push(...k.text.split(/\s+/).filter(Boolean));
      (k.content as typeof k[] | undefined)?.forEach(lauf);
    };
    lauf(doc);
    return texte;
  };

  for (const [name, alt] of Object.entries(ALTE_TABELLEN)) {
    it(`${name}: kein HTML mehr, nichts verloren, stabil, unverändert byte-genau`, () => {
      const altDatei = mitRahmen(alt);
      const neu = frisch(altDatei);
      expect(neu).not.toContain('<table');
      expect(neu).not.toContain('<td');
      const woerter = zellTexte(altDatei).join(' ');
      for (const wort of ['x', 'y', 'z', 'K1', 'K2', 'a', 'b', 'Zitat', 'Überschrift', 'Achtung', 'offen', 'fertig', 'eingerückter']) {
        if (woerter.includes(wort)) expect(neu).toContain(wort);
      }
      expect(frisch(neu)).toBe(neu);
      expect(editor(neu).markdown()).toBe(neu);
      expect(editor(altDatei).markdown()).toBe(altDatei);
    });
  }
});

describe('Fremde Einrückung', () => {
  it('Tags mit Tabulator oder 4 Leerzeichen lesen wie Spalte 0', () => {
    expect(dokument('<div class="kt-spalten" data-layout="gleich">\n    <div class="kt-spalte">\n\n- a\n\n    </div>\n\t<div class="kt-spalte">\n\nb\n\n</div>\n</div>')).toEqual(
      dokument('<div class="kt-spalten" data-layout="gleich">\n<div class="kt-spalte">\n\n- a\n\n</div>\n<div class="kt-spalte">\n\nb\n\n</div>\n</div>'),
    );
    expect(dokument('<details>\n    <summary>T</summary>\n\n- a\n\n  </details>')).toEqual(dokument('<details>\n<summary>T</summary>\n\n- a\n\n</details>'));
  });

  it('eingerückter Inhalt ohne Leerzeile wird in Aufklapper und Spalte kein Codeblock', () => {
    expect(frisch('<details>\n  <summary>T</summary>\n    Text\n    mehr\n</details>')).toBe(':::details T\n\nText\nmehr\n\n:::\n');
    expect(frisch('<div class="kt-spalten" data-layout="gleich">\n  <div class="kt-spalte">\n    a\n    zwei\n  </div>\n  <div class="kt-spalte">\n    b\n  </div>\n</div>')).toBe(
      '::::spalten gleich\n\n:::spalte\n\na\nzwei\n\n:::\n\n:::spalte\n\nb\n\n:::\n\n::::\n',
    );
  });

  it('nach einer Leerzeile bleibt die Einrückung, wie CommonMark sie liest', () => {
    expect(htmlInneresLesen('\n    Code\n')).toBe('\n    Code\n');
    expect(htmlInneresLesen('    a\n\n      b\n')).toBe('a\n\n  b\n');
    expect(frisch('<details>\n  <summary>T</summary>\n\n    Code\n\n</details>')).toBe(':::details T\n\n```\nCode\n```\n\n:::\n');
  });
});
