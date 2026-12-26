/**
 * Übersetzung einsetzen. Prüft, dass Ersetzen und Darunter einfügen die Seite richtig ändern, ein Schritt
 * im Verlauf sind und dass `bruecke.lesen` die Herkunft der Datei nicht verstellt (unveränderte Blöcke bleiben wörtlich).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { erstelleEditor } from '../src/editor';
import type { MarkdownCraftEditor } from '../src/editor/vertrag';
import { bereichAlsMarkdown, uebersetzungEinsetzen } from '../src/editor/menues/sprache';
import { kontext } from './bloecke-hilfe';

const LEER = { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON: () => ({}) } as DOMRect;
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => LEER;

const offen: MarkdownCraftEditor[] = [];
function editor(md: string): MarkdownCraftEditor {
  const ziel = document.createElement('div');
  document.body.append(ziel);
  const k = erstelleEditor(ziel, md, kontext);
  offen.push(k);
  return k;
}
afterEach(() => {
  while (offen.length) offen.pop()!.zerstoeren();
  document.body.replaceChildren();
});

/** Bereich des Textes `text` im Dokument. */
function stelle(k: MarkdownCraftEditor, text: string): { from: number; to: number } {
  let gefunden: { from: number; to: number } | null = null;
  k.tiptap.state.doc.descendants((n, p) => {
    if (gefunden || !n.isText) return !gefunden;
    const i = n.text!.indexOf(text);
    if (i >= 0) gefunden = { from: p + i, to: p + i + text.length };
    return false;
  });
  if (!gefunden) throw new Error(`nicht gefunden: ${text}`);
  return gefunden;
}

describe('Übersetzung einsetzen', () => {
  it('ersetzt ein Wort im Absatz, der Rest bleibt', () => {
    const k = editor('Ein **kurzer** Satz mit Haus.\n');
    expect(uebersetzungEinsetzen(k.tiptap, stelle(k, 'Haus'), 'house', 'ersetzen')).toBe(true);
    expect(k.markdown()).toBe('Ein **kurzer** Satz mit house.\n');
  });

  it('fügt die Übersetzung als neuen Absatz unter den Block', () => {
    const k = editor('# Titel\n\nErster Absatz.\n\nZweiter Absatz.\n');
    uebersetzungEinsetzen(k.tiptap, stelle(k, 'Erster Absatz.'), 'First paragraph.', 'darunter');
    expect(k.markdown()).toBe('# Titel\n\nErster Absatz.\n\nFirst paragraph.\n\nZweiter Absatz.\n');
  });

  it('ersetzt mehrere Absätze und behält Auszeichnung und Seitenverweis', () => {
    const k = editor('Eins.\n\nZwei mit [[Packliste]].\n\nDrei.\n');
    const von = stelle(k, 'Eins.').from;
    // Bis ans Ende des zweiten Absatzes; der Seitenverweis ist ein eigener Knoten, deshalb über den Absatz gemessen.
    const bis = k.tiptap.state.doc.resolve(stelle(k, 'Zwei mit ').from).end();
    uebersetzungEinsetzen(k.tiptap, { from: von, to: bis }, 'One.\n\nTwo with *[[Packliste]]*.', 'ersetzen');
    expect(k.markdown()).toBe('One.\n\nTwo with *[[Packliste]]*.\n\nDrei.\n');
  });

  it('ist ein Schritt, den Rückgängig zurücknimmt', () => {
    const k = editor('Guten Morgen.\n');
    uebersetzungEinsetzen(k.tiptap, stelle(k, 'Guten Morgen.'), 'Good morning.', 'ersetzen');
    expect(k.markdown()).toBe('Good morning.\n');
    k.tiptap.commands.undo();
    expect(k.markdown()).toBe('Guten Morgen.\n');
  });

  it('lässt unveränderte Blöcke wörtlich stehen (Herkunft bleibt)', () => {
    // Eigenwillige Schreibweisen, die frisches Schreiben vereinheitlichen würde.
    const md = 'Erster   Absatz.\n\n*   Punkt eins\n*   Punkt zwei\n\nLetzter Absatz.\n';
    const k = editor(md);
    uebersetzungEinsetzen(k.tiptap, stelle(k, 'Letzter Absatz.'), 'Last paragraph.', 'ersetzen');
    expect(k.markdown()).toBe('Erster   Absatz.\n\n*   Punkt eins\n*   Punkt zwei\n\nLast paragraph.\n');
  });
});

describe('Markierung als Markdown', () => {
  it('schreibt einen Teil eines Absatzes mit seiner Auszeichnung', () => {
    const k = editor('Ein **fetter** Satz.\n');
    const b = stelle(k, 'fetter');
    expect(bereichAlsMarkdown(k.tiptap, { from: b.from, to: b.to + ' Satz'.length })).toBe('**fetter** Satz');
  });

  it('schreibt mehrere Absätze mit Leerzeile dazwischen', () => {
    const k = editor('Eins.\n\nZwei.\n');
    expect(bereichAlsMarkdown(k.tiptap, { from: stelle(k, 'Eins.').from - 1, to: stelle(k, 'Zwei.').to + 1 })).toBe('Eins.\n\nZwei.');
  });
});
