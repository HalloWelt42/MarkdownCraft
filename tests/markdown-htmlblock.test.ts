/**
 * HTML-Blöcke mit verschachtelten Tags schreibt MarkdownCraft eingerückt (src/markdown/htmlblock.ts,
 * docs/FORMAT.md "HTML-Blöcke"). Jede Regel ist gegen einen CommonMark-Leser (remark-parse) belegt: andere
 * Programme zeigen die eingerückte Form genauso wie die ältere ohne Einrückung. MarkdownCraft liest beide gleich,
 * und eine unveränderte ältere Tabelle bleibt Zeichen für Zeichen stehen; geändert wird sie GFM mit Notiz.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf; die Menüs brauchen die Browser-Fassung.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import { erstelleEditor } from '../src/editor';
import type { MarkdownCraftEditor } from '../src/editor/vertrag';
import { erstelleMarkedKern, MarkdownBruecke } from '../src/markdown';
import { htmlBlockSchreiben, markdownTeil, tagZeile } from '../src/markdown/htmlblock';
import { kontext } from './bloecke-hilfe';

const offen: MarkdownCraftEditor[] = [];
afterEach(() => offen.splice(0).forEach((e) => e.zerstoeren()));

function editor(markdown: string): MarkdownCraftEditor {
  const e = erstelleEditor(document.createElement('div'), markdown, kontext);
  offen.push(e);
  return e;
}

/** Schreibt das ganze Dokument neu, ohne Rückgriff auf die gelesenen Texte. */
function frisch(markdown: string): string {
  const e = editor(markdown);
  return new MarkdownBruecke({ manager: e.tiptap.markdown!, kern: erstelleMarkedKern(), schema: e.tiptap.schema, rohblock: 'rohblock' }).frischSchreiben(
    e.tiptap.state.doc,
  );
}

function dokument(markdown: string): unknown {
  return editor(markdown).tiptap.getJSON();
}

// ---------- CommonMark als Maßstab ----------

interface MdKnoten {
  type: string;
  value?: string;
  children?: MdKnoten[];
  position?: unknown;
  [schluessel: string]: unknown;
}

/** Leerraum zwischen Tags zeigt kein Programm an; alles andere am Baum zählt (Art, Reihenfolge, Listen locker oder eng). */
function ohneLeerraum(knoten: MdKnoten): unknown {
  const { position: _position, children, ...rest } = knoten;
  const aus: Record<string, unknown> = { ...rest };
  if (knoten.type === 'html' && knoten.value !== undefined) aus.value = knoten.value.replace(/>\s+</g, '><').replace(/\s+/g, ' ').trim();
  if (children) aus.children = children.map(ohneLeerraum);
  return aus;
}

function commonmark(markdown: string): unknown {
  return ohneLeerraum(unified().use(remarkParse).parse(markdown) as unknown as MdKnoten);
}

function knotenArten(markdown: string): string[] {
  const arten: string[] = [];
  const sammeln = (k: MdKnoten) => {
    arten.push(k.type);
    k.children?.forEach(sammeln);
  };
  sammeln(unified().use(remarkParse).parse(markdown) as unknown as MdKnoten);
  return arten;
}

// ---------- Dateien in der älteren Form ohne Einrückung ----------

const BLOCKZELLEN = [
  '<table class="kt-tabelle">',
  '<tr>',
  '<th>Name</th>',
  '<th>Notizen</th>',
  '</tr>',
  '<tr>',
  '<td>Alpha</td>',
  '<td>',
  '',
  '- eins',
  '- zwei',
  '  - tiefer',
  '',
  '</td>',
  '</tr>',
  '<tr>',
  '<td>',
  '',
  '1. erst',
  '2. dann',
  '',
  '</td>',
  '<td class="kt-zelle-gelb">',
  '',
  'Absatz',
  '',
  '```js',
  'const a = 1;',
  '```',
  '',
  '</td>',
  '</tr>',
  '</table>',
].join('\n');

/** Ältere HTML-Tabelle mit kurzen Zellen; schreibt MarkdownCraft Tabellen nur noch als GFM mit Notiz. */
const KURZE_ZELLEN = '<table class="kt-tabelle">\n<tr>\n<th colspan="2">Kopf</th>\n</tr>\n<tr>\n<td class="kt-zelle-blau">a</td>\n<td align="right">b &amp; c</td>\n</tr>\n</table>';
const GFM_MIT_NOTIZ = '| Kopf |     |\n| ---- | --- |\n| a    | b   |\n\n<!-- kt:tabelle {"farben":[[],["blau"]],"verbunden":[[0,0,1,2]]} -->';

const ALT: Record<string, string> = {
  'Spalten mit Listen und Tabelle': `<div class="kt-spalten" data-layout="links-schmal">\n<div class="kt-spalte">\n\n- a\n- b\n\n</div>\n<div class="kt-spalte">\n\n${GFM_MIT_NOTIZ}\n\n</div>\n</div>`,
  'verschachtelte Spalten': '<div class="kt-spalten" data-layout="gleich">\n<div class="kt-spalte">\n\n<div class="kt-spalten" data-layout="gleich">\n<div class="kt-spalte">\n\n1. a\n\n</div>\n<div class="kt-spalte">\n\nb\n\n</div>\n</div>\n\n</div>\n<div class="kt-spalte">\n\nc\n\n</div>\n</div>',
  'Aufklapper mit Liste und innerem Aufklapper': '<details>\n<summary>Titel</summary>\n\n- a\n- b\n\n<details open>\n<summary>Innen</summary>\n\nText\n\n</details>\n\n</details>',
};

/** Text vor und nach dem Block, damit auch die Grenzen des HTML-Blocks zählen. */
const mitRahmen = (block: string) => `Vorher\n\n${block}\n\nNachher\n`;

describe('Regeln der Einrückung', () => {
  it('je Ebene 2 Leerzeichen, Markdown zwischen Leerzeilen an Spalte 0, das Tag danach ebenfalls', () => {
    const text = htmlBlockSchreiben([
      tagZeile(0, '<table>'),
      tagZeile(1, '<tr>'),
      tagZeile(2, '<td>kurz</td>'),
      tagZeile(2, '<td>'),
      markdownTeil('\n- eins\n- zwei\n\n'),
      tagZeile(2, '</td>'),
      tagZeile(1, '</tr>'),
      tagZeile(0, '</table>'),
    ]);
    expect(text).toBe('<table>\n  <tr>\n    <td>kurz</td>\n    <td>\n\n- eins\n- zwei\n\n</td>\n  </tr>\n</table>');
  });

  it('leeres Markdown ergibt genau eine Leerzeile', () => {
    expect(htmlBlockSchreiben([tagZeile(0, '<details>'), tagZeile(1, '<summary>T</summary>'), markdownTeil(''), tagZeile(0, '</details>')])).toBe(
      '<details>\n  <summary>T</summary>\n\n</details>',
    );
  });

  it('Gegenprobe: tiefer gesetzte Tags nach Markdown änderten die Darstellung', () => {
    const richtig = '<div class="kt-spalten">\n  <div class="kt-spalte">\n\n- a\n- b\n\n</div>\n</div>';
    // 2 Leerzeichen nach einer Liste: das Tag gehört zum letzten Listenpunkt, die Liste wird locker.
    expect(commonmark(richtig.replace('\n</div>\n</div>', '\n  </div>\n</div>'))).not.toEqual(commonmark(richtig));
    // 4 Leerzeichen nach einer Leerzeile: ein eingerückter Codeblock.
    expect(knotenArten('<table>\n  <tr>\n    <td>\n\nText\n\n    </td>\n  </tr>\n</table>')).toContain('code');
    expect(knotenArten('<table>\n  <tr>\n    <td>\n\nText\n\n</td>\n  </tr>\n</table>')).not.toContain('code');
  });
});

describe('Neue Form: eingerückt, für CommonMark gleich', () => {
  it('ältere HTML-Tabelle wird GFM mit Notiz', () => {
    expect(frisch(KURZE_ZELLEN)).toBe(
      '| Kopf |       |\n| ---- | ----: |\n| a    | b & c |\n\n<!-- kt:tabelle {"farben":[[],["blau"]],"verbunden":[[0,0,1,2]]} -->\n',
    );
  });

  it('Blöcke in Zellen einer älteren Tabelle werden Text der Zelle mit <br>', () => {
    expect(frisch(BLOCKZELLEN)).toBe(
      [
        '| Name               | Notizen                                      |',
        '| ------------------ | -------------------------------------------- |',
        '| Alpha              | - eins<br>- zwei<br>- tiefer                 |',
        '| 1. erst<br>2. dann | Absatz<br>\\`\\`\\`js<br>const a = 1;<br>\\`\\`\\` |',
        '',
        '<!-- kt:tabelle {"farben":[[],[],[null,"gelb"]]} -->',
        '',
      ].join('\n'),
    );
  });

  it('Spalten und Aufklapper der älteren Form werden Behälter ohne HTML', () => {
    expect(frisch('<div class="kt-spalten" data-layout="gleich">\n<div class="kt-spalte">\n\na\n\n</div>\n<div class="kt-spalte">\n\nb\n\n</div>\n</div>')).toBe(
      '::::spalten gleich\n\n:::spalte\n\na\n\n:::\n\n:::spalte\n\nb\n\n:::\n\n::::\n',
    );
    expect(frisch('<details>\n<summary>T</summary>\n\nA\n\n</details>')).toBe(':::details T\n\nA\n\n:::\n');
    for (const [name, alt] of Object.entries(ALT)) {
      // Auch eine Tabelle darin wird GFM; es bleiben nur Notizen.
      const html = (unified().use(remarkParse).parse(frisch(alt)).children as MdKnoten[]).filter((k) => k.type === 'html');
      expect(html.filter((k) => !(k.value ?? '').startsWith('<!--')), name).toEqual([]);
    }
  });

  for (const [name, alt] of Object.entries(ALT).filter(([n]) => n.startsWith('Tabelle'))) {
    it(`${name}: CommonMark liest neue und ältere Form gleich`, () => {
      const neu = frisch(mitRahmen(alt));
      expect(neu).not.toBe(mitRahmen(alt));
      expect(commonmark(neu)).toEqual(commonmark(mitRahmen(alt)));
    });
  }
});

describe('Lesen und Rundreise', () => {
  for (const [name, alt] of Object.entries(ALT)) {
    it(`${name}: MarkdownCraft liest beide Formen gleich, neues Schreiben ist stabil`, () => {
      const neu = frisch(mitRahmen(alt));
      expect(dokument(neu)).toEqual(dokument(mitRahmen(alt)));
      expect(frisch(neu)).toBe(neu);
      expect(editor(neu).markdown()).toBe(neu);
    });
  }

  it('fremdes, eingerücktes HTML ohne Leerzeilen wird kein Codeblock', () => {
    const fremd = '<table>\n  <tr>\n    <td>\n      Text\n    </td>\n  </tr>\n</table>\n';
    const zelle = (dokument(fremd) as { content: { content: { content: { content: { type: string }[] }[] }[] }[] }).content[0].content[0].content[0];
    expect(zelle.content.map((k) => k.type)).toEqual(['paragraph']);
    expect(frisch(fremd)).toBe('| Text |\n| ---- |\n\n<!-- kt:tabelle {"kopfzeile":false} -->\n');
  });
});

describe('Erhalt unveränderter Blöcke', () => {
  /** Hängt Text an den Anfang des ersten Textes im Block `index` der obersten Ebene. */
  function textEinfuegen(e: MarkdownCraftEditor, index: number, text: string): void {
    let block = -1;
    e.tiptap.state.doc.forEach((_k, pos, i) => {
      if (i === index) block = pos;
    });
    let ziel = -1;
    e.tiptap.state.doc.nodeAt(block)!.descendants((k, pos) => {
      if (ziel < 0 && k.isText) ziel = block + 1 + pos;
      return ziel < 0;
    });
    e.tiptap.view.dispatch(e.tiptap.state.tr.insertText(text, ziel));
  }

  it('eine ältere Tabelle bleibt Zeichen für Zeichen, wenn anderswo etwas geändert wird', () => {
    const datei = `Vorher\n\n${BLOCKZELLEN}\n\nNachher\n`;
    const e = editor(datei);
    textEinfuegen(e, 2, 'Neu ');
    expect(e.markdown()).toBe(datei.replace('Nachher', 'Neu Nachher'));
  });

  it('eine geänderte ältere Tabelle wird GFM mit Notiz', () => {
    const datei = `Vorher\n\n${KURZE_ZELLEN}\n`;
    const e = editor(datei);
    textEinfuegen(e, 1, 'X');
    expect(e.markdown()).toBe(
      'Vorher\n\n| XKopf |       |\n| ----- | ----: |\n| a     | b & c |\n\n<!-- kt:tabelle {"farben":[[],["blau"]],"verbunden":[[0,0,1,2]]} -->\n',
    );
  });
});
