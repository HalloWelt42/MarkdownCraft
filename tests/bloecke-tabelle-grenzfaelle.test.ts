/** Grenzfälle der Tabellenbedienung (Gegenprüfung): Kopf, Kopfspalte, verbundene Zellen, Strg/Cmd+A. */
import { describe, expect, test } from 'vitest';
import type { Editor } from '@tiptap/core';
import { editorMit, zelleAnsteuern } from './bloecke-hilfe';
import * as aktion from '../src/editor/erweiterungen/bloecke/tabelle/aktionen';
import { groesseVon, kleinsteGroesse, kopfAn } from '../src/editor/erweiterungen/bloecke/tabelle/groesse';
import { zellinhaltWaehlen } from '../src/editor/erweiterungen/bloecke/tabelle/zellauswahl';

function ziel(e: Editor): aktion.ZellZiel {
  const z = aktion.zielAusPosition(e.state.doc, e.state.selection.from);
  if (!z) throw new Error('kein Ziel');
  return z;
}

const KOPFSPALTE = [
  '<table class="kt-tabelle">',
  '  <tr>',
  '    <th></th>',
  '    <th>Mo</th>',
  '  </tr>',
  '  <tr>',
  '    <th>Früh</th>',
  '    <td>Sport</td>',
  '  </tr>',
  '</table>',
].join('\n');

describe('Hinweis "rückt als Kopf nach"', () => {
  test('Tabelle nur aus der Kopfzeile: die erste Spalte löschen kündigt keine Kopfspalte an', () => {
    const e = editorMit('| a | b |\n| --- | --- |\n\nText danach');
    zelleAnsteuern(e, 0, 0);
    expect(aktion.kopfRueckt(ziel(e), 'spalte')).toBe(false);
    // Die Kopfzeile selbst lässt sich nicht löschen (letzte Zeile), also auch kein Hinweis.
    expect(aktion.kopfRueckt(ziel(e), 'zeile')).toBe(false);
    aktion.loeschen(e, ziel(e), 'spalte');
    expect(e.getMarkdown()).toContain('| b   |\n| --- |');
    e.destroy();
  });

  test('einspaltige Tabelle mit Kopfspalte: die erste Zeile löschen kündigt keine Kopfzeile an', () => {
    const e = editorMit('<table class="kt-tabelle">\n  <tr>\n    <th>a</th>\n  </tr>\n  <tr>\n    <th>b</th>\n  </tr>\n</table>');
    zelleAnsteuern(e, 0, 0);
    expect(aktion.kopfRueckt(ziel(e), 'zeile')).toBe(false);
    e.destroy();
  });

  test('Kopfzeile und Kopfspalte: beide kündigen das Nachrücken an', () => {
    const e = editorMit(KOPFSPALTE);
    zelleAnsteuern(e, 0, 0);
    expect(kopfAn(ziel(e).tabelle, 'zeile')).toBe(true);
    expect(kopfAn(ziel(e).tabelle, 'spalte')).toBe(true);
    expect(aktion.kopfRueckt(ziel(e), 'zeile')).toBe(true);
    expect(aktion.kopfRueckt(ziel(e), 'spalte')).toBe(true);
    e.destroy();
  });
});

describe('Anhängen mit Kopfspalte', () => {
  test('die neue Zeile beginnt mit einer Kopfzelle', () => {
    const e = editorMit(KOPFSPALTE);
    zelleAnsteuern(e, 1, 1);
    aktion.anhaengen(e, ziel(e).tabellePos, 'zeile', { zeile: 1, spalte: 1 });
    const tabelle = e.state.doc.nodeAt(ziel(e).tabellePos)!;
    expect(tabelle.child(2).child(0).type.name).toBe('tableHeader');
    expect(tabelle.child(2).child(1).type.name).toBe('tableCell');
    e.destroy();
  });
});

describe('Kopfzeile löschen', () => {
  test('die nächste Zeile wird Kopf, die Tabelle bleibt Markdown, ein Schritt', () => {
    const vorher = '| a | b |\n| --- | :-: |\n| 1 | 2 |\n| 3 | 4 |\n\nText danach';
    const e = editorMit(vorher);
    const original = e.getMarkdown();
    zelleAnsteuern(e, 0, 1);
    expect(aktion.loeschen(e, ziel(e), 'zeile')).toBe(true);
    expect(e.getMarkdown().trim()).toBe('| 1   | 2   |\n| --- | :-: |\n| 3   | 4   |\n\nText danach');
    e.commands.undo();
    expect(e.getMarkdown()).toBe(original);
    e.destroy();
  });

  test('Kopfspalte löschen: die Spalte rechts wird Kopfspalte', () => {
    const e = editorMit(KOPFSPALTE.replace('<th></th>\n    <th>Mo</th>', '<th></th>\n    <th>Mo</th>\n    <th>Di</th>').replace('<td>Sport</td>', '<td>Sport</td>\n    <td>Frei</td>'));
    zelleAnsteuern(e, 1, 0);
    expect(aktion.kopfRueckt(ziel(e), 'spalte')).toBe(true);
    aktion.loeschen(e, ziel(e), 'spalte');
    const tabelle = e.state.doc.nodeAt(ziel(e).tabellePos)!;
    expect(kopfAn(tabelle, 'spalte')).toBe(true);
    expect(groesseVon(tabelle)).toEqual({ zeilen: 2, spalten: 2 });
    e.destroy();
  });
});

describe('Verkleinern mit verbundenen Zellen', () => {
  test('Zeilen, in die eine verbundene Zelle reicht, bleiben stehen, auch wenn sie leer sind', () => {
    const e = editorMit('<table class="kt-tabelle">\n  <tr>\n    <th>a</th>\n    <th>b</th>\n  </tr>\n  <tr>\n    <td rowspan="2"></td>\n    <td></td>\n  </tr>\n  <tr>\n    <td></td>\n  </tr>\n</table>');
    zelleAnsteuern(e, 0, 0);
    const pos = ziel(e).tabellePos;
    expect(kleinsteGroesse(ziel(e).tabelle)).toEqual({ zeilen: 3, spalten: 2 });
    expect(aktion.groesseAendern(e, pos, { zeilen: 1, spalten: 2 })).toEqual({ zeilen: 3, spalten: 2 });
    expect(groesseVon(e.state.doc.nodeAt(pos)!)).toEqual({ zeilen: 3, spalten: 2 });
    e.destroy();
  });
});

describe('Schreibmarke nach dem Verkleinern', () => {
  test('lag sie in einer entfernten Zelle, steht sie danach in der nächsten verbliebenen', () => {
    const e = editorMit('|  |  |  |\n| --- | --- | --- |\n|  |  |  |\n|  |  |  |\n\nText danach');
    zelleAnsteuern(e, 2, 2);
    const pos = ziel(e).tabellePos;
    expect(aktion.groesseAendern(e, pos, { zeilen: 2, spalten: 1 })).toEqual({ zeilen: 2, spalten: 1 });
    expect([ziel(e).tabellePos, ziel(e).zeile, ziel(e).spalte]).toEqual([pos, 1, 0]);
    e.destroy();
  });
});

describe('Strg/Cmd+A', () => {
  test('Text mit Umbruch in einer Zelle wird ganz gewählt', () => {
    const e = editorMit('| a |\n| --- |\n| eins<br>zwei |');
    zelleAnsteuern(e, 1, 0);
    expect(zellinhaltWaehlen(e.state, e.view.dispatch)).toBe(true);
    expect(e.state.doc.textBetween(e.state.selection.from, e.state.selection.to, '|', '|')).toBe('eins|zwei');
    expect(zellinhaltWaehlen(e.state, e.view.dispatch)).toBe(false);
    e.destroy();
  });
});
