/**
 * Fehler, die erst in Kombinationen auftraten, je als eigener Fall. Jeder Fall baut den Inhalt so, wie ihn der
 * Editor anlegt (Dokument als JSON), schreibt ihn, liest ihn wieder und erwartet dasselbe Dokument; dazu die Datei,
 * wie sie geschrieben wird.
 */
import { describe, expect, it } from 'vitest';
import { Editor, type JSONContent } from '@tiptap/core';
import { Markdown } from '@tiptap/markdown';
import type { marked } from 'marked';
import { erstelleMarkedKern, MarkdownBruecke } from '../src/markdown';
import { basisPaket } from '../src/editor/erweiterungen/basis';
import { wikiTextKodieren } from '../src/editor/erweiterungen/basis/links';
import { bloeckePaket } from '../src/editor/erweiterungen/bloecke';
import { medienPaket } from '../src/editor/erweiterungen/medien';
import { kontext } from './bloecke-hilfe';

const editor = (() => {
  const kern = erstelleMarkedKern();
  const pakete = [basisPaket(kontext), bloeckePaket(kontext), medienPaket(kontext)];
  const e = new Editor({
    element: null,
    extensions: [...pakete.flatMap((p) => p.erweiterungen), Markdown.configure({ marked: kern.instanz as unknown as typeof marked, indentation: { style: 'space', size: 2 } })],
  });
  return { schema: e.schema, bruecke: new MarkdownBruecke({ manager: e.markdown!, kern, schema: e.schema, rohblock: 'rohblock', textKodierung: wikiTextKodieren }) };
})();

/** Schreibt ein Dokument (wie im Editor angelegt) neu. */
function schreiben(inhalt: JSONContent[]): string {
  return editor.bruecke.frischSchreiben(editor.schema.nodeFromJSON({ type: 'doc', content: inhalt }));
}

/** Liest eine Datei; ohne Attribute, die beim Anlegen fehlen (Vorgaben des Schemas). */
function lesen(markdown: string): JSONContent[] {
  return editor.bruecke.laden(markdown).toJSON().content as JSONContent[];
}

/** Dokument nach dem Schema normalisiert (Vorgaben der Attribute ergänzt). */
function normal(inhalt: JSONContent[]): JSONContent[] {
  return editor.schema.nodeFromJSON({ type: 'doc', content: inhalt }).toJSON().content as JSONContent[];
}

const text = (t: string): JSONContent => ({ type: 'text', text: t });
const absatz = (t?: string): JSONContent => ({ type: 'paragraph', content: t ? [text(t)] : [] });
const punkt = (...inhalt: JSONContent[]): JSONContent => ({ type: 'bulletList', content: [{ type: 'listItem', content: [absatz('Punkt'), ...inhalt] }] });
const nummer = (...inhalt: JSONContent[]): JSONContent => ({ type: 'orderedList', content: [{ type: 'listItem', content: [absatz('Punkt'), ...inhalt] }] });
const aufgabe = (...inhalt: JSONContent[]): JSONContent => ({ type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: false }, content: [absatz('Aufgabe'), ...inhalt] }] });
const box = (...inhalt: JSONContent[]): JSONContent => ({ type: 'hinweisbox', attrs: { typ: 'note', schreibweise: 'note', titel: 'Titel' }, content: inhalt });
const zelle = (...inhalt: JSONContent[]): JSONContent => ({ type: 'tableCell', content: inhalt });
const tabelle = (...zellen: JSONContent[]): JSONContent => ({ type: 'table', content: [{ type: 'tableRow', content: zellen }] });
const aufklapper = (...inhalt: JSONContent[]): JSONContent => ({
  type: 'details',
  content: [{ type: 'detailsSummary', content: [text('Titel')] }, { type: 'detailsContent', content: inhalt }],
});
const spalten = (...inhalt: JSONContent[]): JSONContent => ({ type: 'spalten', content: [{ type: 'spalte', content: inhalt }, { type: 'spalte', content: [absatz('B')] }] });
const bild: JSONContent = { type: 'bild', attrs: { src: 'assets/bild.png', alt: 'Alt', breite: 60, unterschrift: 'Text' } };
const trennlinie: JSONContent = { type: 'horizontalRule' };
const verzeichnis: JSONContent = { type: 'inhaltsverzeichnis' };
const formel: JSONContent = { type: 'blockMath', attrs: { latex: 'E = mc^2' } };
const gfm: JSONContent = { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableHeader', content: [absatz('A')] }] }, { type: 'tableRow', content: [zelle(absatz('1'))] }] };

/** Schreiben und wieder Lesen ergibt dasselbe Dokument; liefert die geschriebene Datei. */
function rundlauf(inhalt: JSONContent[]): string {
  const datei = schreiben(inhalt);
  expect(lesen(datei), datei).toEqual(normal(inhalt));
  return datei;
}

describe('Listenpunkte: Blöcke nach dem ersten Absatz', () => {
  it('stehen nach einer Leerzeile, sonst würden sie Teil des Absatzes', () => {
    for (const block of [trennlinie, verzeichnis, formel, gfm, bild]) {
      for (const liste of [punkt, nummer, aufgabe]) rundlauf([liste(block)]);
    }
    expect(rundlauf([punkt(absatz('Davor'), trennlinie)])).toBe('- Punkt\n\n  Davor\n\n  ---\n');
  });

  it('eine Unterliste folgt ihrem Absatz direkt, Leerzeilen bleiben ohne Einrückung', () => {
    expect(rundlauf([punkt({ type: 'bulletList', content: [{ type: 'listItem', content: [absatz('unter')] }] })])).toBe('- Punkt\n  - unter\n');
    expect(rundlauf([punkt({ type: 'codeBlock', attrs: { language: 'js' }, content: [text('a\n\nb')] })])).toBe('- Punkt\n\n  ```js\n  a\n\n  b\n  ```\n');
  });

  it('Behälter in einem Listenpunkt bleiben Behälter, ihre Absätze Absätze', () => {
    for (const behaelter of [aufklapper(absatz('Innen')), spalten(absatz('Innen')), tabelle(zelle(absatz('a')), zelle(absatz('b'))), box(absatz('Innen'))]) {
      for (const liste of [punkt, nummer, aufgabe]) {
        const datei = rundlauf([liste(behaelter)]);
        expect(JSON.stringify(lesen(datei))).not.toContain('rohblock');
      }
    }
  });

  it('eine Aufgabe in einem Listenpunkt behält ihre Absätze', () => {
    rundlauf([punkt(aufgabe(absatz('zweiter Absatz')))]);
  });
});

describe('Nummerierte Listen', () => {
  it('Inhalt unter einer Nummer bekommt kein Leerzeichen dazu, auch nicht nach mehrmaligem Speichern', () => {
    const datei = '1. Punkt\n\n   ```python\n   print("hallo")\n   ```\n\n   Noch ein Absatz\n';
    expect(schreiben(lesen(datei))).toBe(datei);
    expect(lesen(datei)[0].content![0].content![1]).toMatchObject({ type: 'codeBlock', content: [text('print("hallo")')] });
  });

  it('Aufgaben unter einer Nummer bleiben nebeneinander, Auszeichnungen bleiben', () => {
    const datei = '1. **fett** und [[Seite]]\n   - [ ] eins\n   - [x] zwei\n';
    expect(schreiben(lesen(datei))).toBe(datei);
    expect(lesen(datei)[0].content![0].content![1].content).toHaveLength(2);
  });
});

describe('Listen aus fremden Dateien (Gegenprüfung)', () => {
  /** Liest die Datei, schreibt sie unverändert und neu; beides muss die Datei bzw. dasselbe Dokument ergeben. */
  function fremd(datei: string): { inhalt: JSONContent[]; neu: string } {
    const inhalt = lesen(datei);
    expect(editor.bruecke.schreiben(editor.bruecke.laden(datei))).toBe(datei);
    const neu = schreiben(inhalt);
    expect(lesen(neu), neu).toEqual(inhalt);
    return { inhalt, neu };
  }

  it('ein Punkt, der mit einer Überschrift beginnt, hält die ganze Liste wörtlich als Rohblock', () => {
    for (const datei of ['- # Kapitel\n', '1. # Kapitel\n   Text\n', '- a\n- ## B\n- c\n', '- a\n  ---\n', '3. a\n   ===\n']) {
      const { inhalt, neu } = fremd(datei);
      expect(inhalt, datei).toEqual([{ type: 'rohblock', attrs: { quelle: datei.trimEnd() } }]);
      expect(neu).toBe(datei);
    }
  });

  it('auch in einem Behälter oder als Unterliste; nur die betroffene Liste wird Rohblock', () => {
    expect(fremd('- a\n  - # K\n').inhalt[0].content![0].content![1]).toEqual({ type: 'rohblock', attrs: { quelle: '- # K' } });
    expect(fremd('> [!note]\n> - # K\n').inhalt[0]).toMatchObject({ type: 'hinweisbox', content: [{ type: 'rohblock', attrs: { quelle: '- # K' } }] });
    expect(fremd('<details>\n  <summary>T</summary>\n\n- # K\n\n</details>\n').inhalt[0].content![1].content).toEqual([{ type: 'rohblock', attrs: { quelle: '- # K' } }]);
  });

  it('Gegenprobe: eine Überschrift weiter unten im Punkt bleibt eine Überschrift, schlichte Listen bleiben Listen', () => {
    expect(fremd('- a\n\n  # K\n').inhalt[0]).toMatchObject({ type: 'bulletList', content: [{ content: [{ type: 'paragraph' }, { type: 'heading' }] }] });
    expect(fremd('- a\n- b\n').inhalt[0].type).toBe('bulletList');
    expect(fremd('1. #x und # y\n').inhalt[0].type).toBe('orderedList');
  });

  it('ein Punkt ohne Text in der ersten Zeile wird neu ohne Leerzeichen hinter der Marke geschrieben', () => {
    expect(fremd('- > Zitat\n').neu).toBe('-\n  > Zitat\n');
    expect(fremd('1. ```\n   code\n   ```\n').neu).toBe('1.\n   ```\n   code\n   ```\n');
    expect(fremd('1.\n2. b\n').neu).toBe('1.\n2. b\n');
    expect(fremd('-\n  a\n').inhalt).toEqual(lesen('- a\n'));
  });

  it('eine Liste ab 0 behält ihre Nummern', () => {
    const { inhalt, neu } = fremd('0. null\n1. eins\n');
    expect(inhalt[0].attrs?.start).toBe(0);
    expect(neu).toBe('0. null\n1. eins\n');
  });

  it('Leerzeilen zwischen Punkten machen keinen leeren Absatz', () => {
    for (const datei of ['1. a\n2. b\n\n\n3. c\n', '- a\n\n\n- b\n', '> [!note]\n> - a\n>\n>\n> - b\n']) {
      expect(JSON.stringify(fremd(datei).inhalt), datei).not.toMatch(/"type":"paragraph","attrs":\{[^}]*\}\}/);
    }
  });
});

describe('Hinweisbox: Blöcke direkt unter der Kopfzeile', () => {
  it('bleiben Blöcke (Verzeichnis, Bild, Formel)', () => {
    for (const block of [verzeichnis, bild, formel]) {
      const datei = rundlauf([box(block)]);
      expect(datei.split('\n')[1]).not.toBe('>');
    }
  });

  it('die Linkvorschau-Marke gilt auch dort', () => {
    const [inhalt] = lesen('> [!note] Titel\n> [Bericht](https://beispiel.de/bericht) <!-- kt:vorschau -->\n');
    expect(inhalt.content![0]).toMatchObject({ type: 'paragraph', attrs: { vorschau: true } });
  });

  it('eingerückter Text direkt unter der Kopfzeile bleibt Text wie in CommonMark, kein Codeblock', () => {
    const datei = '> [!note] Titel\n>     eingerückt\n';
    const [inhalt] = lesen(datei);
    expect(inhalt).toMatchObject({ type: 'hinweisbox', content: [{ type: 'paragraph' }] });
    // Unverändert byte-genau; neu geschrieben steht der Leerraum am Zeilenanfang als Zeichenreferenz.
    expect(editor.bruecke.schreiben(editor.bruecke.laden(datei))).toBe(datei);
    const neu = schreiben([inhalt]);
    expect(neu).toBe('> [!note] Titel\n> &#32;   eingerückt\n');
    expect(lesen(neu)).toEqual([inhalt]);
  });

  it('eine Zeile ohne > direkt danach liest das Zitat weiter wie CommonMark', () => {
    const [inhalt] = lesen('> [!note] Titel\n> Text\nfaul\n');
    expect(inhalt).toMatchObject({ type: 'hinweisbox', content: [{ type: 'paragraph', content: [text('Text\nfaul')] }] });
  });
});

