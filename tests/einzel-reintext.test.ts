/**
 * Wörtlicher Text im schlichten Texteditor bleibt Zeichen für Zeichen, wie er war (Zeilenenden, BOM,
 * Schlusszeilenumbruch), auch mit Zeichen, die in Markdown etwas bedeuten würden.
 */
import { describe, expect, it } from 'vitest';
import { EditorState } from '@codemirror/state';
import { textAus, textForm, textZustand, zeilenendenAngleichen } from '../src/oberflaeche/seite/reintext';
import { dateinameFuer, namensVorschlag } from '../src/oberflaeche/start/dateiname';
import { ansichtenFuer, ansichtGesperrt, bearbeitenAnsicht, gezeigteAnsicht } from '../src/oberflaeche/kopf/ansichten';

const MARKDOWN_ZEICHEN = '# Keine Überschrift\n* kein Punkt *\n**nicht fett** _nicht kursiv_\n[[kein Link]] [x](y) ![b](c.png)\n---\n> kein Zitat\n| a | b |\n1. keine Liste\n<u>roh</u> $x$ ==x== ~x~ ^x^\n';

function rundlauf(text: string): string {
  const { state, form } = textZustand(text);
  return textAus(state, form);
}

describe('Text: Form der Datei', () => {
  it('erkennt BOM und CRLF nur, wenn jede Zeile so endet', () => {
    expect(textForm('a\nb\n')).toEqual({ bom: false, trenner: '\n' });
    expect(textForm('a\r\nb\r\n')).toEqual({ bom: false, trenner: '\r\n' });
    expect(textForm('﻿a\r\nb')).toEqual({ bom: true, trenner: '\r\n' });
    expect(textForm('a\r\nb\nc')).toEqual({ bom: false, trenner: '\n' });
    expect(textForm('a\rb')).toEqual({ bom: false, trenner: '\n' });
    expect(textForm('')).toEqual({ bom: false, trenner: '\n' });
  });
});

describe('Text: Rundlauf durch den Editor', () => {
  const faelle: Record<string, string> = {
    'Sternchen, Rauten, eckige Klammern': MARKDOWN_ZEICHEN,
    CRLF: MARKDOWN_ZEICHEN.replace(/\n/g, '\r\n'),
    'BOM mit CRLF': `﻿${MARKDOWN_ZEICHEN.replace(/\n/g, '\r\n')}`,
    'ohne Schlusszeilenumbruch': 'eine Zeile ohne Ende',
    'mehrere Schlusszeilenumbrüche': 'a\n\n\n',
    'gemischte Zeilenenden': 'a\r\nb\nc\rd\r\n',
    'Tabulatoren und Leerzeichen am Ende': '\tEinzug  \n  \t\n',
    leer: '',
    'nur BOM': '﻿',
    Vorspann: '---\ntitle: Kein Vorspann\n---\nText\n',
  };
  for (const [name, text] of Object.entries(faelle)) {
    it(`unverändert: ${name}`, () => expect(rundlauf(text)).toBe(text));
  }

  it('neue Zeilen und Eingefügtes nehmen das Zeilenende der Datei', () => {
    const { state, form } = textZustand('﻿eins\r\nzwei\r\n');
    const zeile = state.doc.line(1);
    const neu = state.update({ changes: { from: zeile.to, insert: `${state.lineBreak}drei` } }).state;
    expect(textAus(neu, form)).toBe('﻿eins\r\ndrei\r\nzwei\r\n');
    expect(zeilenendenAngleichen('a\nb\r\nc\rd', state.lineBreak)).toBe('a\r\nb\r\nc\r\nd');
    expect(neu.doc.lines).toBe(4);
  });

  it('Tippen am Zeilenende einer CRLF-Datei landet vor dem Zeilenende', () => {
    const { state, form } = textZustand('a\r\nb');
    const neu = state.update({ changes: { from: state.doc.line(1).to, insert: '*' } }).state;
    expect(textAus(neu, form)).toBe('a*\r\nb');
  });

  it('der ganze Dateitext samt BOM von außen (Konflikt "Datei übernehmen") ergibt kein doppeltes BOM', () => {
    const datei = '﻿eins\r\nzwei\r\n';
    const { state, form } = textZustand(datei);
    const neu = state.update({ changes: { from: 0, to: state.doc.length, insert: state.toText(datei) } }).state;
    expect(textAus(neu, form)).toBe(datei);
    const getippt = neu.update({ changes: { from: 0, insert: '﻿x' } }).state;
    expect(textAus(getippt, form)).toBe('﻿xeins\r\nzwei\r\n');
  });

  it('doc.toString verlöre CRLF, sliceDoc nicht', () => {
    const { state } = textZustand('a\r\nb');
    expect(state.doc.toString()).toBe('a\nb');
    expect(state.sliceDoc()).toBe('a\r\nb');
    expect(EditorState.create({ doc: 'a\r\nb' }).sliceDoc()).toBe('a\nb');
  });
});

describe('Text: Ansichten', () => {
  it('Text kennt Bearbeiten (intern Quelltext) und Lesen, Markdown alle drei', () => {
    expect(ansichtenFuer({ art: 'text' }).map((a) => a.id)).toEqual(['bearbeiten', 'lesen']);
    expect(ansichtenFuer({ art: 'markdown' }).map((a) => a.id)).toEqual(['bearbeiten', 'lesen', 'quelltext']);
    expect(bearbeitenAnsicht('text')).toBe('quelltext');
    expect(gezeigteAnsicht({ art: 'text' }, 'quelltext')).toBe('bearbeiten');
    expect(gezeigteAnsicht({ art: 'text' }, 'lesen')).toBe('lesen');
    expect(gezeigteAnsicht({ art: 'markdown' }, 'quelltext')).toBe('quelltext');
    expect(ansichtGesperrt({ art: 'text', nurQuelltext: true }, 'lesen')).toBe(false);
    expect(ansichtGesperrt({ art: 'markdown', nurQuelltext: true }, 'lesen')).toBe(true);
  });
});

describe('Text: Dateinamen für "Speichern unter"', () => {
  it('ergänzt die Endung nach Art und behält eine eigene Seitenendung', () => {
    expect(dateinameFuer('Einkauf', 'text', 'Ohne Titel')).toBe('Einkauf.txt');
    expect(dateinameFuer('Plan', 'markdown', 'Ohne Titel')).toBe('Plan.md');
    expect(dateinameFuer('Plan.markdown', 'markdown', 'Ohne Titel')).toBe('Plan.markdown');
    expect(dateinameFuer('notiz.txt', 'markdown', 'Ohne Titel')).toBe('notiz.txt');
    expect(dateinameFuer('a/b:c', 'text', 'Ohne Titel')).toBe('a-b-c.txt');
    expect(dateinameFuer('   ', 'text', 'Ohne Titel')).toBe('Ohne Titel.txt');
  });

  it('schlägt die erste Zeile vor (Markdown ohne Vorspann und Zeichen am Anfang)', () => {
    expect(namensVorschlag('---\ntitle: x\n---\n\n# Reise nach Rom\nText', 'markdown', 'Ohne Titel')).toBe('Reise nach Rom.md');
    expect(namensVorschlag('﻿\n  # bleibt\n', 'text', 'Ohne Titel')).toBe('- bleibt.txt');
    expect(namensVorschlag('', 'text', 'Ohne Titel')).toBe('Ohne Titel.txt');
  });

  it('nimmt im Markdown den ersten lesbaren Text, nie die Auszeichnung', () => {
    const v = (md: string) => namensVorschlag(md, 'markdown', 'Ohne Titel');
    expect(v('<table class="kt-tabelle">\n<tr><td>Einkauf</td><td>Preis</td></tr>\n</table>\n')).toBe('Einkauf Preis.md');
    expect(v('<div align="center">\n\n**Protokoll** vom [[Treffen|Montag]]\n\n</div>')).toBe('Protokoll vom Montag.md');
    expect(v('| Name | Wert |\n| --- | --- |\n| a | 1 |')).toBe('Name Wert.md');
    expect(v('---\n\n```js\nlet x = 1;\n```\n\n- [ ] Milch kaufen')).toBe('Milch kaufen.md');
    expect(v('> [!note] Hinweis\n> Text')).toBe('Hinweis.md');
    expect(v('![Grundriss](a.png)\n\n[Seite](https://example.org)')).toBe('Grundriss.md');
    expect(v('<hr>\n\n***\n')).toBe('Ohne Titel.md');
  });

  it('lässt auch mehrzeilige und als Zeichenreferenz geschriebene Auszeichnung aus dem Namen', () => {
    const v = (md: string) => namensVorschlag(md, 'markdown', 'Ohne Titel');
    // Früher: "-table class=-kt-tabelle--.md" aus der Zeichenreferenz, "-table.md" aus dem mehrzeiligen Tag.
    expect(v('&lt;table class="kt-tabelle"&gt;\n&lt;tr&gt;&lt;td&gt;Einkauf&lt;/td&gt;&lt;/tr&gt;\n')).toBe('Einkauf.md');
    expect(v('<table\n  class="kt-tabelle">\n<tr><td>Wochenplan</td></tr></table>')).toBe('Wochenplan.md');
    expect(v('<table class="kt-tabelle">\n  <tr>\n    <th></th>\n    <th>Montag</th>\n  </tr>\n</table>')).toBe('Montag.md');
  });
});
