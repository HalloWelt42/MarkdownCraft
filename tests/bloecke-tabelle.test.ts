import { describe, expect, test } from 'vitest';
import { editorMit, lesen, rundlauf, zelleAnsteuern } from './bloecke-hilfe';
import * as aktion from '../src/editor/erweiterungen/bloecke/tabelle/aktionen';
import { htmlTabelleLesen, strichMaskieren } from '../src/editor/erweiterungen/bloecke/tabelle/markdown';
import { CellSelection } from '@tiptap/pm/tables';
import type { Editor } from '@tiptap/core';

function ziel(e: Editor) {
  const z = aktion.zielAusPosition(e.state.doc, e.state.selection.from);
  if (!z) throw new Error('kein Ziel');
  return z;
}

describe('Tabellen: GFM', () => {
  test('Ausrichtung bleibt erhalten', () => {
    const text = '| Links | Mitte | Rechts | Ohne |\n| :---- | :---: | -----: | ---- |\n| a     | b     | c      | d    |';
    expect(rundlauf(text)).toBe(text);
    const tabelle = lesen(text).content![0];
    expect(tabelle.content![1].content!.map((z) => z.attrs?.align ?? null)).toEqual(['left', 'center', 'right', null]);
  });

  test('Striche in Zellen werden maskiert und gelesen', () => {
    const text = '| a |\n| --- |\n| 1 \\| 2 |';
    const doc = lesen(text);
    expect(doc.content![0].content![1].content![0].content![0].content![0].text).toBe('1 | 2');
    expect(rundlauf(text)).toBe('| a      |\n| ------ |\n| 1 \\| 2 |');
    expect(strichMaskieren('a|b\\|c')).toBe('a\\|b\\|c');
  });

  test('Strich in Code und Formel einer Zelle', () => {
    const text = '| a |\n| --- |\n| `x\\|y` |';
    expect(rundlauf(text)).toBe(text.replace('| a |\n| --- |', '| a      |\n| ------ |'));
    const formel = '| f |\n| --- |\n| $a\\|b$ |';
    const doc = lesen(formel);
    expect(doc.content![0].content![1].content![0].content![0].content![0]).toMatchObject({ type: 'inlineMath', attrs: { latex: 'a|b' } });
    expect(rundlauf(rundlauf(formel))).toBe(rundlauf(formel));
  });

  test('Zeilenumbruch in der Zelle als <br>', () => {
    const text = '| a |\n| --- |\n| eins<br>zwei |';
    const doc = lesen(text);
    const inhalt = doc.content![0].content![1].content![0].content![0].content!;
    expect(inhalt.map((t) => t.type)).toEqual(['text', 'hardBreak', 'text']);
    expect(rundlauf(text)).toBe('| a            |\n| ------------ |\n| eins<br>zwei |');
  });

  test('leere Zellen und Idempotenz', () => {
    const text = '| a | b |\n| - | - |\n|  | x |';
    const einmal = rundlauf(text);
    expect(einmal).toBe('| a   | b   |\n| --- | --- |\n|     | x   |');
    expect(rundlauf(einmal)).toBe(einmal);
  });
});

describe('Tabellen: Notiz unter der GFM-Tabelle', () => {
  const MIT_NOTIZ = [
    '| Kopf                  |       |',
    '| --------------------- | ----: |',
    '| **fett** und *schräg* | b & c |',
    '',
    '<!-- kt:tabelle {"farben":[[],["blau"]],"verbunden":[[0,0,1,2]]} -->',
  ].join('\n');

  test('verbundene Zellen und Farbe stehen in der Notiz, die Tabelle bleibt GFM', () => {
    const doc = lesen(MIT_NOTIZ);
    const [kopf, zeile] = doc.content![0].content!;
    expect(kopf.content).toHaveLength(1);
    expect(kopf.content![0].attrs).toMatchObject({ colspan: 2, rowspan: 1 });
    expect(zeile.content![0].attrs).toMatchObject({ farbe: 'blau' });
    expect(zeile.content![1].attrs).toMatchObject({ align: 'right' });
    expect(rundlauf(MIT_NOTIZ).split('\n')).toEqual([
      '| Kopf                  |           |',
      '| --------------------- | --------: |',
      '| **fett** und *schräg* | b &amp; c |',
      '',
      '<!-- kt:tabelle {"farben":[[],["blau"]],"verbunden":[[0,0,1,2]]} -->',
    ]);
  });

  test('ohne Notiz bleibt nichts zu notieren, mit Notiz ohne Leerzeile davor wird sie ebenso gelesen', () => {
    const ohneLeerzeile = '| a | b |\n| --- | --- |\n| 1 | 2 |\n<!-- kt:tabelle {"kopfspalte":true} -->\n\nDanach';
    const doc = lesen(ohneLeerzeile);
    expect(doc.content!.map((b) => b.type)).toEqual(['table', 'paragraph']);
    expect(doc.content![0].content![1].content!.map((z) => z.type)).toEqual(['tableHeader', 'tableCell']);
    expect(rundlauf(ohneLeerzeile)).toBe('| a   | b   |\n| --- | --- |\n| 1   | 2   |\n\n<!-- kt:tabelle {"kopfspalte":true} -->\n\nDanach');
  });

  test('ohne Kopfzeile, mit Kopfspalte', () => {
    expect(rundlauf('| a | b |\n| --- | --- |\n\n<!-- kt:tabelle {"kopfzeile":false} -->')).toBe('| a   | b   |\n| --- | --- |\n\n<!-- kt:tabelle {"kopfzeile":false} -->');
    const beides = lesen('| a | b |\n| --- | --- |\n| c | d |\n\n<!-- kt:tabelle {"kopfzeile":false,"kopfspalte":true} -->');
    expect(beides.content![0].content!.map((z) => z.content!.map((c) => c.type))).toEqual([['tableHeader', 'tableCell'], ['tableHeader', 'tableCell']]);
  });

  test('Unpassendes in der Notiz bleibt ungenutzt, kein Inhalt geht verloren', () => {
    // Ein anderes Programm hat in die verdeckte Zelle geschrieben: die Verbindung entfällt, der Text bleibt.
    const text = '| a | x |\n| --- | --- |\n| 1 | 2 |\n\n<!-- kt:tabelle {"verbunden":[[0,0,1,2],[5,5,2,2]],"farben":[[null,"lila","rot","gruen"]]} -->';
    const doc = lesen(text);
    expect(doc.content![0].content![0].content!.map((z) => z.content![0].content![0].text)).toEqual(['a', 'x']);
    expect(rundlauf(text)).toBe('| a   | x   |\n| --- | --- |\n| 1   | 2   |\n\n<!-- kt:tabelle {"farben":[[null,"lila"]]} -->');
    expect(rundlauf('| a |\n| --- |\n\n<!-- kt:tabelle {kaputt} -->')).toBe('| a   |\n| --- |');
  });

  test('alte HTML-Tabelle wird beim Schreiben GFM mit Notiz', () => {
    const html = [
      '<table class="kt-tabelle">',
      '  <tr>',
      '    <th colspan="2">Kopf</th>',
      '  </tr>',
      '  <tr>',
      '    <td class="kt-zelle-blau">',
      '',
      '**fett** und *schräg*',
      '',
      '</td>',
      '    <td align="right">b &amp; c</td>',
      '  </tr>',
      '</table>',
    ].join('\n');
    const neu = rundlauf(html);
    expect(neu).not.toContain('<table');
    expect(neu).toContain('<!-- kt:tabelle {"farben":[[],["blau"]],"verbunden":[[0,0,1,2]]} -->');
    expect(rundlauf(neu)).toBe(neu);
  });

  test('Blöcke in alten Zellen werden zu Text der Zelle mit <br>', () => {
    const text = '<table class="kt-tabelle">\n  <tr>\n    <th>K</th>\n  </tr>\n  <tr>\n    <td>\n\n- eins\n- zwei\n\nAbsatz\n\n</td>\n  </tr>\n</table>';
    expect(rundlauf(text)).toBe('| K                          |\n| -------------------------- |\n| - eins<br>- zwei<br>Absatz |');
    const absaetze = '<table class="kt-tabelle">\n  <tr>\n    <th>K</th>\n  </tr>\n  <tr>\n    <td>\n\n**eins**\n\nzwei\n\n</td>\n  </tr>\n</table>';
    const zelle = lesen(absaetze).content![0].content![1].content![0];
    expect(zelle.content).toHaveLength(1);
    expect(zelle.content![0].content!.map((t) => t.type)).toEqual(['text', 'hardBreak', 'text']);
    expect(rundlauf(absaetze)).toBe('| K                |\n| ---------------- |\n| **eins**<br>zwei |');
  });

  test('fremde HTML-Tabellen mit thead und tbody werden gelesen', () => {
    const fremd = '<table>\n<thead><tr><th>a</th></tr></thead>\n<tbody><tr><td style="text-align: center">b</td></tr></tbody>\n</table>';
    const tabelle = htmlTabelleLesen(fremd);
    expect(tabelle?.zeilen.map((z) => z.map((c) => [c.kopf, c.inhalt, c.align]))).toEqual([[[true, 'a', null]], [[false, 'b', 'center']]]);
  });

  test('Unbekanntes bleibt dem Rohblock überlassen', () => {
    expect(htmlTabelleLesen('<table border="1"><tr><td>a</td></tr></table>')).toBeNull();
    expect(htmlTabelleLesen('<table><tr><td>a</td></tr></table> danach')).toBeNull();
    expect(htmlTabelleLesen('<table><caption>x</caption><tr><td>a</td></tr></table>')).toBeNull();
    expect(htmlTabelleLesen('<table class="fremd"><tr><td>a</td></tr></table>')).toBeNull();
  });

  test('raw endet nach der Tabellenzeile', () => {
    const tabelle = htmlTabelleLesen('<table><tr><td>a</td></tr></table>\n\nWeiter');
    expect(tabelle?.raw).toBe('<table><tr><td>a</td></tr></table>\n');
  });
});

describe('Tabellen: Bedienung', () => {
  test('neue Tabelle 3 x 3 mit Kopfzeile', () => {
    const e = editorMit('');
    e.commands.insertTable({ rows: 3, cols: 3, withHeaderRow: true });
    expect(e.getMarkdown().trim()).toBe('|     |     |     |\n| --- | --- | --- |\n|     |     |     |\n|     |     |     |');
    e.destroy();
  });

  test('Ausrichtung je Spalte erscheint als GFM-Trenner', () => {
    const e = editorMit('| a | b |\n| - | - |\n| 1 | 2 |');
    zelleAnsteuern(e, 1, 1);
    aktion.ausrichten(e, ziel(e), 'right');
    expect(e.getMarkdown().trim()).toBe('| a   | b   |\n| --- | --: |\n| 1   | 2   |');
    aktion.ausrichten(e, ziel(e), null);
    expect(e.getMarkdown().trim()).toBe('| a   | b   |\n| --- | --- |\n| 1   | 2   |');
    e.destroy();
  });

  test('neue Zeilen übernehmen die Ausrichtung der Spalte, die Tabelle bleibt Markdown', () => {
    const e = editorMit('| a | b | c |\n| - | - | - |\n| 1 | 2 | 3 |');
    zelleAnsteuern(e, 1, 1);
    aktion.ausrichten(e, ziel(e), 'right');
    zelleAnsteuern(e, 1, 2);
    aktion.ausrichten(e, ziel(e), 'center');
    zelleAnsteuern(e, 1, 0);
    aktion.einfuegen(e, ziel(e), 'unten');
    zelleAnsteuern(e, 1, 0);
    aktion.einfuegen(e, ziel(e), 'oben');
    // Tab in der letzten Zelle: die Tabellenerweiterung ruft genau diese Kette auf
    zelleAnsteuern(e, 3, 2);
    expect(e.commands.goToNextCell()).toBe(false);
    e.chain().addRowAfter().goToNextCell().run();
    const md = e.getMarkdown().trim();
    expect(md).not.toContain('<table');
    expect(md.split('\n')).toHaveLength(6);
    expect(md.split('\n')[1]).toBe('| --- | --: | :-: |');
    e.destroy();
  });

  test('Zeile über der Kopfzeile oder unter einer verbundenen Zelle bleibt heil', () => {
    const e = editorMit('| a | b |\n| --: | --- |\n| 1 | 2 |\n|  | 3 |\n\n<!-- kt:tabelle {"verbunden":[[1,0,2,1]]} -->');
    zelleAnsteuern(e, 1, 1);
    aktion.einfuegen(e, ziel(e), 'unten');
    expect(aktion.zeilenAnzahl(ziel(e))).toBe(4);
    expect(e.getMarkdown()).toContain('"verbunden":[[1,0,3,1]]');
    expect(e.getMarkdown().split('\n')[1]).toBe('| --: | --- |');
    e.destroy();
  });

  test('Zellfarbe steht in der Notiz und geht wieder weg', () => {
    const e = editorMit('| a | b |\n| - | - |\n| 1 | 2 |');
    zelleAnsteuern(e, 1, 0);
    aktion.einfaerben(e, ziel(e), 'zeile', 'gruen');
    expect(e.getMarkdown().trim()).toBe('| a   | b   |\n| --- | --- |\n| 1   | 2   |\n\n<!-- kt:tabelle {"farben":[[],["gruen","gruen"]]} -->');
    aktion.einfaerben(e, ziel(e), 'zeile', null);
    expect(e.getMarkdown().trim()).toBe('| a   | b   |\n| --- | --- |\n| 1   | 2   |');
    e.destroy();
  });

  test('Zeilen und Spalten verschieben', () => {
    const e = editorMit('| a | b |\n| - | - |\n| 1 | 2 |\n| 3 | 4 |');
    zelleAnsteuern(e, 1, 0);
    expect(aktion.kannVerschieben(ziel(e), 'zeile', 1)).toBe(true);
    aktion.verschieben(e, ziel(e), 'zeile', 1);
    expect(e.getMarkdown().trim()).toBe('| a   | b   |\n| --- | --- |\n| 3   | 4   |\n| 1   | 2   |');
    zelleAnsteuern(e, 0, 0);
    aktion.verschieben(e, ziel(e), 'spalte', 1);
    expect(e.getMarkdown().trim()).toBe('| b   | a   |\n| --- | --- |\n| 4   | 3   |\n| 2   | 1   |');
    zelleAnsteuern(e, 0, 1);
    expect(aktion.kannVerschieben(ziel(e), 'spalte', 1)).toBe(false);
    e.destroy();
  });

  test('Sortieren A-Z und Z-A, Kopfzeile bleibt, leere Zellen ans Ende', () => {
    const e = editorMit('| Name |\n| --- |\n| b10 |\n|  |\n| B2 |\n| a |');
    zelleAnsteuern(e, 1, 0);
    aktion.sortieren(e, ziel(e), 'auf');
    expect(e.getMarkdown().trim().split('\n').map((z) => z.replace(/[| ]/g, ''))).toEqual(['Name', '----', 'a', 'B2', 'b10', '']);
    zelleAnsteuern(e, 1, 0);
    aktion.sortieren(e, ziel(e), 'ab');
    expect(e.getMarkdown().trim().split('\n').map((z) => z.replace(/[| ]/g, ''))).toEqual(['Name', '----', 'b10', 'B2', 'a', '']);
    e.destroy();
  });

  test('Einfügen, Leeren, Löschen', () => {
    const e = editorMit('| a | b |\n| - | - |\n| 1 | 2 |');
    zelleAnsteuern(e, 1, 0);
    aktion.einfuegen(e, ziel(e), 'rechts');
    aktion.einfuegen(e, ziel(e), 'unten');
    expect(aktion.spaltenAnzahl(ziel(e))).toBe(3);
    expect(aktion.zeilenAnzahl(ziel(e))).toBe(3);
    zelleAnsteuern(e, 1, 0);
    aktion.leeren(e, ziel(e), 'zeile');
    zelleAnsteuern(e, 1, 0);
    aktion.loeschen(e, ziel(e), 'spalte');
    expect(e.getMarkdown().trim()).toBe('|     | b   |\n| --- | --- |\n|     |     |\n|     |     |');
    zelleAnsteuern(e, 0, 0);
    aktion.tabelleLoeschen(e, ziel(e));
    expect(e.getMarkdown()).not.toContain('|');
    e.destroy();
  });

  test('Kopfzeile und Kopfspalte umschalten', () => {
    const e = editorMit('| a | b |\n| - | - |\n| 1 | 2 |');
    zelleAnsteuern(e, 0, 0);
    expect(aktion.kopfzeileAn(ziel(e))).toBe(true);
    aktion.kopfUmschalten(e, ziel(e), 'spalte');
    expect(aktion.kopfspalteAn(ziel(e))).toBe(true);
    expect(e.getMarkdown()).toContain('<!-- kt:tabelle {"kopfspalte":true} -->');
    aktion.kopfUmschalten(e, ziel(e), 'spalte');
    aktion.kopfUmschalten(e, ziel(e), 'zeile');
    expect(aktion.kopfzeileAn(ziel(e))).toBe(false);
    expect(e.getMarkdown()).toContain('<!-- kt:tabelle {"kopfzeile":false} -->');
    expect(e.getMarkdown()).not.toContain('<table');
    e.destroy();
  });

  test('Zellen verbinden und teilen', () => {
    const e = editorMit('| a | b |\n| - | - |\n| 1 | 2 |');
    zelleAnsteuern(e, 1, 0);
    const z = ziel(e);
    const zweite = aktion.zielAusPosition(e.state.doc, z.zellePos + e.state.doc.nodeAt(z.zellePos)!.nodeSize + 1)!;
    e.view.dispatch(e.state.tr.setSelection(CellSelection.create(e.state.doc, z.zellePos, zweite.zellePos)));
    expect(aktion.kannVerbinden(e)).toBe(true);
    aktion.verbinden(e);
    // Der Text beider Zellen steht in der verbundenen, getrennt durch einen Umbruch.
    expect(e.getMarkdown().trim()).toBe('| a      | b   |\n| ------ | --- |\n| 1<br>2 |     |\n\n<!-- kt:tabelle {"verbunden":[[1,0,1,2]]} -->');
    e.commands.undo();
    expect(e.getMarkdown().trim()).toBe('| a   | b   |\n| --- | --- |\n| 1   | 2   |');
    e.commands.redo();
    zelleAnsteuern(e, 1, 0);
    expect(aktion.kannTeilen(e, ziel(e))).toBe(true);
    aktion.teilen(e, ziel(e));
    expect(e.getMarkdown()).not.toContain('kt:tabelle');
    e.destroy();
  });

  test('Tab springt zur nächsten Zelle', () => {
    const e = editorMit('| a | b |\n| - | - |\n| 1 | 2 |');
    zelleAnsteuern(e, 0, 0);
    const vorher = ziel(e);
    e.commands.goToNextCell();
    const nachher = ziel(e);
    expect([vorher.spalte, nachher.spalte]).toEqual([0, 1]);
    e.destroy();
  });
});

describe('Tabellen: Menüs und Slash', () => {
  test('Kopfspalte nur im Menü der ersten Spalte, Grenzen gesperrt', async () => {
    const { spaltenMenue, zeilenMenue, zellenMenue } = await import('../src/editor/erweiterungen/bloecke/tabelle/griffe');
    const e = editorMit('| a | b |\n| - | - |\n| 1 | 2 |');
    zelleAnsteuern(e, 0, 0);
    const titel = (teile: ReturnType<typeof spaltenMenue>) => teile.flatMap((t) => (t.art === 'eintrag' ? [t.titel] : []));
    expect(titel(spaltenMenue(e, ziel(e)))).toContain('Kopfspalte');
    expect(spaltenMenue(e, ziel(e)).find((t) => t.art === 'eintrag' && t.titel === 'Nach links')).toMatchObject({ gesperrt: true });
    zelleAnsteuern(e, 1, 1);
    expect(titel(spaltenMenue(e, ziel(e)))).not.toContain('Kopfspalte');
    expect(titel(zeilenMenue(e, ziel(e)))).not.toContain('Kopfzeile');
    expect(zellenMenue(e, ziel(e)).find((t) => t.art === 'eintrag' && t.titel === 'Zellen verbinden')).toMatchObject({ gesperrt: true });
    e.destroy();
  });

  test('Slash-Einträge', async () => {
    const { bloeckeSlash } = await import('../src/editor/erweiterungen/bloecke/slash');
    const eintraege = bloeckeSlash();
    expect(eintraege.map((s) => [s.id, s.gruppe])).toEqual([
      ['tabelle', 'bloecke'], ['code', 'bloecke'], ['formel-text', 'bloecke'], ['formel-block', 'bloecke'], ['formel-werkstatt', 'bloecke'],
      ['diagramm', 'diagramme'], ['svg', 'diagramme'],
    ]);
    // Die Tabelle entsteht über das Raster: Es öffnet sich mit der Vorwahl 3 x 3, Enter bzw. Klick legt an.
    const e = editorMit('/tab');
    eintraege[0].ausfuehren(e, { from: 1, to: 5 });
    const zelle = document.querySelector<HTMLButtonElement>('.kt-tabellen-raster-zelle[data-zeile="3"][data-spalte="3"]');
    expect(zelle?.classList.contains('gewaehlt')).toBe(true);
    zelle!.click();
    expect(document.querySelector('.kt-tabellen-raster')).toBeNull();
    expect(e.getMarkdown().trim().split('\n')[1]).toBe('| --- | --- | --- |');
    e.destroy();
  });
});
