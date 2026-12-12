/**
 * Rundlauf der Blockformen durch die echte Markdown-Brücke zusammen mit dem Basis-Paket:
 * richtige Knotenart, unverändert byte-genau, nach dem Neuschreiben wieder dieselbe Form.
 */
import { describe, expect, test } from 'vitest';
import { Editor } from '@tiptap/core';
import { Markdown } from '@tiptap/markdown';
import { erstelleMarkedKern, MarkdownBruecke } from '../src/markdown';
import { basisPaket } from '../src/editor/erweiterungen/basis';
import { bloeckePaket } from '../src/editor/erweiterungen/bloecke';
import { kontext } from './bloecke-hilfe';

function aufbauen() {
  const kern = erstelleMarkedKern();
  const pakete = [basisPaket(kontext), bloeckePaket(kontext)];
  const tiptap = new Editor({
    element: document.createElement('div'),
    extensions: [
      ...pakete.flatMap((p) => p.erweiterungen),
      Markdown.configure({ marked: kern.instanz as never, indentation: { style: 'space', size: 2 } }),
    ],
  });
  const bruecke = new MarkdownBruecke({ manager: tiptap.markdown!, kern, schema: tiptap.schema, rohblock: 'rohblock' });
  return { tiptap, bruecke };
}

const FORMEN: [string, string, string][] = [
  ['GFM-Tabelle', '| a      | b   |\n| :----- | --: |\n| 1 \\| 2 | x   |\n', 'table'],
  ['GFM-Tabelle mit Notiz', '| Kopf |     |\n| ---- | --- |\n| a    | b   |\n\n<!-- kt:tabelle {"farben":[[],["blau"]],"verbunden":[[0,0,1,2]]} -->\n', 'table'],
  ['Codeblock', '```js title="x"\nconst a = 1;\n```\n', 'codeBlock'],
  ['Diagramm', '```mermaid\n%% kt-scale: 1.5 %%\ngraph TD\nA-->B\n```\n', 'diagramm'],
  ['SVG', '```svg w=300 align=left bg=#fff foo\n<svg viewBox="0 0 10 10"></svg>\n```\n', 'svgBlock'],
  ['Formelblock', '$$\na+b\n$$\n', 'blockMath'],
  ['Formel im Text', 'Text $x^2$ und $$y$$ hier.\n', 'paragraph'],
];

describe('Blöcke durch die Markdown-Brücke', () => {
  test.each(FORMEN)('%s', (_name, text, typ) => {
    const { tiptap, bruecke } = aufbauen();
    const doc = bruecke.laden(text);
    expect(doc.firstChild?.type.name).toBe(typ);
    expect(doc.childCount).toBe(1);
    expect(bruecke.planen(doc).text).toBe(text);
    const neu = `${tiptap.markdown!.serialize(doc.toJSON())}\n`;
    expect(neu).toBe(text);
    tiptap.destroy();
  });

  test('alte HTML-Tabelle bleibt unverändert byte-genau und wird neu geschrieben GFM mit Notiz', () => {
    const { tiptap, bruecke } = aufbauen();
    const alt = '<table class="kt-tabelle">\n  <tr>\n    <th colspan="2">Kopf</th>\n  </tr>\n  <tr>\n    <td class="kt-zelle-blau">a</td>\n    <td>b</td>\n  </tr>\n</table>\n';
    const doc = bruecke.laden(alt);
    expect(doc.firstChild?.type.name).toBe('table');
    expect(bruecke.planen(doc).text).toBe(alt);
    expect(`${tiptap.markdown!.serialize(doc.toJSON())}\n`).toBe(FORMEN[1][1]);
    tiptap.destroy();
  });

  test('fremde HTML-Tabelle wird zur Tabelle, unbekannte Attribute bleiben Rohblock', () => {
    const { tiptap, bruecke } = aufbauen();
    expect(bruecke.laden('<table>\n<tr><td>a</td></tr>\n</table>\n').firstChild?.type.name).toBe('table');
    expect(bruecke.laden('<table border="1">\n<tr><td>a</td></tr>\n</table>\n').firstChild?.type.name).toBe('rohblock');
    tiptap.destroy();
  });
});
