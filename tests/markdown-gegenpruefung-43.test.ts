/**
 * und, Gegenprüfung nach dem Zusammenführen: `>` und `&` stehen wörtlich, aber nie dort, wo ein Leser sie anders
 * läse. Nach einem weichen Zeilenwechsel beginnt eine Zeile (sonst Zitat), MarkdownCrafts eigener Leser nimmt nur echte
 * Tags als HTML (sonst Rohtext statt Text), und hinter einer nackten Adresse bleibt die Adresse, wie sie ist, auch mit
 * Auszeichnung oder Satzzeichen dazwischen. Auszeichnung um einen Knoten im Text setzt nie Sternchen in den
 * Text und macht keinen Absatz zum Rohblock. Jeder Fall: geschrieben und wieder gelesen ergibt dasselbe Text.
 */
import { describe, expect, it } from 'vitest';
import { Editor, type JSONContent } from '@tiptap/core';
import { Markdown } from '@tiptap/markdown';
import type { marked } from 'marked';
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
const lesen = (markdown: string) => JSON.stringify(editor.bruecke.laden(markdown).toJSON().content);
const normal = (inhalt: JSONContent[]) => JSON.stringify(dokument(inhalt).toJSON().content);
const rundlauf = (inhalt: JSONContent[]) => expect(lesen(schreiben(inhalt)), schreiben(inhalt)).toBe(normal(inhalt));

const text = (t: string, ...marken: string[]): JSONContent => ({ type: 'text', text: t, ...(marken.length ? { marks: marken.map((type) => ({ type })) } : {}) });
const absatz = (...inhalt: JSONContent[]): JSONContent => ({ type: 'paragraph', content: inhalt });
const nackt = (href: string): JSONContent => ({ type: 'text', text: href, marks: [{ type: 'link', attrs: { href, schreibweise: 'nackt' } }] });

describe('> am Anfang einer weichen Zeile', () => {
  it('nach einer Änderung im Absatz bleibt er ein Absatz, das > bleibt Text', () => {
    const doc = editor.bruecke.laden('Zeile eins\n\\> Zeile zwei\n');
    const a = doc.child(0);
    const geaendert = doc.copy(doc.content.replaceChild(0, a.copy(a.content.addToEnd(editor.schema.text(' neu')))));
    const datei = editor.bruecke.schreiben(geaendert);
    expect(datei).toBe('Zeile eins\n\\> Zeile zwei neu\n');
    expect(lesen(datei), datei).toBe(normal([absatz(text('Zeile eins\n> Zeile zwei neu'))]));
  });

  it.each(['> Zitat', '# Titel', '- Punkt', '1. Nummer'])('auch "%s" nach einem weichen Zeilenwechsel bleibt Text', (zeile) => {
    rundlauf([absatz(text(`Zeile eins\n${zeile}`))]);
  });
});

describe('spitze Klammer, die nur wie ein Tag aussieht', () => {
  it.each(['Menü <Datei öffnen> wählen', 'Feld <Name (Pflicht)> hier', 'Aufruf <tool [optionen]> hier', '1 <x <y> 2'])('%s bleibt Text', (t) => {
    rundlauf([absatz(text(t))]);
    rundlauf([{ type: 'heading', attrs: { level: 2 }, content: [text(t)] }]);
    rundlauf([absatz({ type: 'text', text: t, marks: [{ type: 'link', attrs: { href: 'https://beispiel.de' } }] })]);
  });

  it('wird auch als Text gelesen, nicht als Rohtext', () => {
    expect(lesen('Menü <Datei öffnen> wählen\n')).toBe(normal([absatz(text('Menü <Datei öffnen> wählen'))]));
  });
});

describe('> und & hinter einer nackten Adresse', () => {
  it.each<[string, JSONContent[]]>([
    ['fett >', [text('>', 'bold')]],
    ['kursiv > x', [text('> x', 'italic')]],
    ['fett & Co', [text('& Co', 'bold')]],
    ['durchgestrichen >', [text('>', 'strike')]],
    ['"> und', [text('"> und')]],
    ['.> mehr', [text('.> mehr')]],
    [')& mehr', [text(')& mehr')]],
  ])('%s: die Adresse bleibt, wie sie ist', (_, danach) => rundlauf([absatz(nackt('https://beispiel.de'), ...danach)]));

  it('nach Leerraum steht > wieder wörtlich', () => {
    expect(schreiben([absatz(nackt('https://beispiel.de'), text(' a > b'))])).toBe('https://beispiel.de a > b\n');
  });
});

type M = string | { type: string; attrs?: Record<string, unknown> };
const mit = (m: M[]) => (m.length ? { marks: m.map((x) => (typeof x === 'string' ? { type: x } : x)) } : {});
const bild = (...m: M[]): JSONContent => ({ type: 'bildImText', attrs: { src: 'b.png', alt: 'x', titel: '' }, ...mit(m) });
const formel = (...m: M[]): JSONContent => ({ type: 'inlineMath', attrs: { latex: 'x', doppelt: false }, ...mit(m) });
const status = (...m: M[]): JSONContent => ({ type: 'status', attrs: { farbe: 'gruen', text: 'FERTIG' }, ...mit(m) });

/** Erster Absatz nach Schreiben und Lesen, ohne Marken: Text bleibt Text, ein Knoten steht als `[art]`. */
const ohneMarken = (inhalt: JSONContent[]) =>
  (JSON.parse(lesen(schreiben([absatz(...inhalt)])))[0].content as JSONContent[]).map((k) => (k.type === 'text' ? k.text : `[${k.type}]`)).join('');

describe('Auszeichnung um einen Knoten direkt an einem Buchstaben', () => {
  it.each<[string, JSONContent[], string]>([
    ['a + fettes Bild + b', [text('a'), bild('bold'), text('b')], 'a[bildImText]b'],
    ['a + kursives Bild + b', [text('a'), bild('italic'), text('b')], 'a[bildImText]b'],
    ['a + fette Formel + b', [text('a'), formel('bold'), text('b')], 'a[inlineMath]b'],
    ['Klick + fett [Bild, " hier"]', [text('Klick'), bild('bold'), text(' hier', 'bold')], 'Klick[bildImText] hier'],
    ['fett ["Bild ", Bild] + s', [text('Bild ', 'bold'), bild('bold'), text('s')], 'Bild [bildImText]s'],
    ['kursiver Status + fetter Text', [status('italic'), text('x', 'bold')], '[status]x'],
    ['fett und kursiv überlappend um ein Bild', [text('a', 'bold'), bild('bold', 'italic'), text('b', 'italic')], 'a[bildImText]b'],
  ])('%s: keine Sternchen im Text, kein Rohblock', (_, inhalt, erwartet) => {
    expect(ohneMarken(inhalt), schreiben([absatz(...inhalt)])).toBe(erwartet);
    // Und so geschrieben bleibt es beim nächsten Mal Zeichen für Zeichen gleich.
    const einmal = schreiben([absatz(...inhalt)]);
    expect(editor.bruecke.frischSchreiben(editor.bruecke.laden(einmal))).toBe(einmal);
  });

  it('wo die Begrenzung wirkt, bleibt die Auszeichnung am Knoten', () => {
    rundlauf([absatz(text('a '), bild('bold'), text(' b'))]);
    rundlauf([absatz(text('a', 'bold'), bild('bold'), text('b', 'bold'))]);
    rundlauf([absatz(text('Siehe ('), bild('italic'), text(').'))]);
  });

  it('Zeichen der Platzhalter im Text werden nicht ersetzt', () => {
    expect(ohneMarken([text('x \ufdd20\ufdd3 y '), bild('bold')])).toBe('x \ufdd20\ufdd3 y [bildImText]');
  });
});

describe('MarkdownCrafts eigenes &nbsp; im leeren Listenpunkt', () => {
  const punkt = (...inhalt: JSONContent[]): JSONContent => ({ type: 'listItem', content: inhalt });
  const liste = (...punkte: JSONContent[]): JSONContent => ({ type: 'bulletList', content: punkte });

  it('ein leerer Punkt mit Unterliste liest sich wieder leer und bleibt byte-gleich', () => {
    const inhalt = [liste(punkt(absatz(text('a')), liste(punkt({ type: 'paragraph' }, liste(punkt(absatz(text('b'))))))))];
    const datei = schreiben(inhalt);
    expect(datei).toBe('- a\n  - &nbsp;\n    - b\n');
    rundlauf(inhalt);
    expect(editor.bruecke.frischSchreiben(editor.bruecke.laden(datei))).toBe(datei);
  });

  it('der Text "&nbsp;" in einem Punkt bleibt Text', () => {
    rundlauf([liste(punkt(absatz(text('a')), liste(punkt(absatz(text('&nbsp;')), liste(punkt(absatz(text('b'))))))))]);
  });
});
