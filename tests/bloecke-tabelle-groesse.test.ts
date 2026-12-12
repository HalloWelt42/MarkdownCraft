/** Tabellen komfortabler bearbeiten: anhängen, Größe ziehen, schnell löschen, Ziehen, Raster, Strg/Cmd+A. */
import { describe, expect, test } from 'vitest';
import type { Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import { CellSelection } from '@tiptap/pm/tables';
import { editorMit, zelleAnsteuern } from './bloecke-hilfe';
import * as aktion from '../src/editor/erweiterungen/bloecke/tabelle/aktionen';
import { entbehrlichAmEnde, groesseVon, kleinsteGroesse, machbareGroesse, zellePosition } from '../src/editor/erweiterungen/bloecke/tabelle/groesse';
import { anzahlAusZeiger } from '../src/editor/erweiterungen/bloecke/tabelle/rand';
import { erlaubteLuecken, zielAusLuecke } from '../src/editor/erweiterungen/bloecke/tabelle/verschieben';
import { rasterSchritt, startWahl, tabelleEinfuegen } from '../src/editor/erweiterungen/bloecke/tabelle/raster';
import { zellinhaltWaehlen } from '../src/editor/erweiterungen/bloecke/tabelle/zellauswahl';
import { zeilenMenue } from '../src/editor/erweiterungen/bloecke/tabelle/griffe';

function ziel(e: Editor): aktion.ZellZiel {
  const z = aktion.zielAusPosition(e.state.doc, e.state.selection.from);
  if (!z) throw new Error('kein Ziel');
  return z;
}

function md(e: Editor): string {
  return e.getMarkdown().trim();
}

const EINFACH = '| a | b |\n| --- | --: |\n| 1 | 2 |';
const EINFACH_MD = '| a   | b   |\n| --- | --: |\n| 1   | 2   |';

describe('Anhängen über die Plus-Leisten', () => {
  test('Zeile unten behält die Ausrichtung, Spalte rechts wird in der Kopfzeile Kopfzelle', () => {
    const e = editorMit(EINFACH);
    zelleAnsteuern(e, 1, 1);
    const z = ziel(e);
    aktion.anhaengen(e, z.tabellePos, 'zeile', { zeile: z.zeile, spalte: z.spalte });
    // Die Schreibmarke steht in der neuen Zeile, in derselben Spalte.
    expect([ziel(e).zeile, ziel(e).spalte]).toEqual([2, 1]);
    aktion.anhaengen(e, z.tabellePos, 'spalte', { zeile: 2, spalte: 1 });
    expect([ziel(e).zeile, ziel(e).spalte]).toEqual([2, 2]);
    expect(md(e)).toBe('| a   | b   |     |\n| --- | --: | --- |\n| 1   | 2   |     |\n|     |     |     |');
    e.destroy();
  });

  test('Tabelle nur aus der Kopfzeile: die neue Spalte bleibt Kopf, die neue Zeile wird normal', () => {
    const e = editorMit('| a | b |\n| --- | --- |');
    zelleAnsteuern(e, 0, 0);
    aktion.anhaengen(e, ziel(e).tabellePos, 'spalte');
    expect(md(e)).toBe('| a   | b   |     |\n| --- | --- | --- |');
    aktion.anhaengen(e, ziel(e).tabellePos, 'zeile');
    expect(md(e).split('\n')).toHaveLength(3);
    expect(md(e)).not.toContain('<table');
    e.destroy();
  });

  test('jedes Anhängen ist ein Rückgängig-Schritt', () => {
    const e = editorMit(EINFACH);
    zelleAnsteuern(e, 1, 0);
    aktion.anhaengen(e, ziel(e).tabellePos, 'zeile');
    e.commands.undo();
    expect(md(e)).toBe(EINFACH_MD);
    e.destroy();
  });
});

describe('Größe ziehen an der Ecke', () => {
  test('wachsen und wieder schrumpfen, ein Schritt', () => {
    const e = editorMit(EINFACH);
    zelleAnsteuern(e, 0, 0);
    const pos = ziel(e).tabellePos;
    expect(aktion.groesseAendern(e, pos, { zeilen: 5, spalten: 4 })).toEqual({ zeilen: 5, spalten: 4 });
    expect(groesseVon(e.state.doc.nodeAt(pos)!)).toEqual({ zeilen: 5, spalten: 4 });
    const lines = md(e).split('\n');
    expect(lines[1]).toBe('| --- | --: | --- | --- |');
    expect(lines).toHaveLength(6);
    e.commands.undo();
    expect(md(e)).toBe(EINFACH_MD);
    e.commands.redo();
    expect(aktion.groesseAendern(e, pos, { zeilen: 2, spalten: 2 })).toEqual({ zeilen: 2, spalten: 2 });
    expect(md(e)).toBe(EINFACH_MD);
    e.destroy();
  });

  test('Zellauswahl mit einem Ende in entfernten Zellen bleibt eine Zellauswahl über die verbliebenen', () => {
    const e = editorMit(EINFACH);
    zelleAnsteuern(e, 0, 0);
    const pos = ziel(e).tabellePos;
    aktion.groesseAendern(e, pos, { zeilen: 3, spalten: 3 });
    const zelle = (zeile: number, spalte: number) => zellePosition(e.state.doc.nodeAt(pos)!, pos, zeile, spalte)!;
    const waehlen = (anker: number, kopf: number) => e.view.dispatch(e.state.tr.setSelection(CellSelection.create(e.state.doc, anker, kopf)));
    // Anker in der neuen Ecke, Kopf in der Kopfzeile: Die Auswahl schrumpft mit, es entsteht keine Textauswahl.
    waehlen(zelle(2, 2), zelle(0, 0));
    aktion.groesseAendern(e, pos, { zeilen: 2, spalten: 2 });
    const auswahl = e.state.selection;
    expect(auswahl).toBeInstanceOf(CellSelection);
    expect([(auswahl as CellSelection).$anchorCell.pos, (auswahl as CellSelection).$headCell.pos]).toEqual([zelle(1, 1), zelle(0, 0)]);
    expect(md(e)).toBe(EINFACH_MD);
    // Bleibt nur eine Zelle der Auswahl, steht dort die Schreibmarke.
    aktion.groesseAendern(e, pos, { zeilen: 3, spalten: 3 });
    waehlen(zelle(2, 2), zelle(1, 2));
    aktion.groesseAendern(e, pos, { zeilen: 2, spalten: 2 });
    expect(e.state.selection).toBeInstanceOf(TextSelection);
    expect([ziel(e).zeile, ziel(e).spalte]).toEqual([1, 1]);
    e.destroy();
  });

  test('volle Zeilen und Spalten bleiben, nur leere am Ende gehen', () => {
    const e = editorMit('| a | b | |\n| - | - | - |\n| 1 | | |\n| | x | |\n| | | |');
    const tabelle = e.state.doc.child(0);
    expect(entbehrlichAmEnde(tabelle, 'zeile')).toBe(1);
    expect(entbehrlichAmEnde(tabelle, 'spalte')).toBe(1);
    expect(kleinsteGroesse(tabelle)).toEqual({ zeilen: 3, spalten: 2 });
    expect(machbareGroesse(tabelle, { zeilen: 1, spalten: 0 })).toEqual({ zeilen: 3, spalten: 2 });
    zelleAnsteuern(e, 0, 0);
    expect(aktion.groesseAendern(e, ziel(e).tabellePos, { zeilen: 1, spalten: 1 })).toEqual({ zeilen: 3, spalten: 2 });
    expect(md(e)).toBe('| a   | b   |\n| --- | --- |\n| 1   |     |\n|     | x   |');
    e.destroy();
  });

  test('eine leere, aber gefärbte Zelle und verbundene Zellen zählen nicht als leer', () => {
    const farbig = editorMit('<table class="kt-tabelle">\n<tr>\n<th>a</th>\n<th>b</th>\n</tr>\n<tr>\n<td>1</td>\n<td class="kt-zelle-rot"></td>\n</tr>\n</table>');
    expect(kleinsteGroesse(farbig.state.doc.child(0))).toEqual({ zeilen: 2, spalten: 2 });
    farbig.destroy();
    const verbunden = editorMit('<table class="kt-tabelle">\n<tr>\n<th>a</th>\n<th>b</th>\n</tr>\n<tr>\n<td colspan="2"></td>\n</tr>\n</table>');
    expect(kleinsteGroesse(verbunden.state.doc.child(0))).toEqual({ zeilen: 1, spalten: 2 });
    verbunden.destroy();
  });

  test('Anzahl aus der Zeigerlage: nächste Grenze, jenseits in Schritten der letzten Linie', () => {
    const grenzen = [0, 30, 60, 90];
    expect(anzahlAusZeiger(grenzen, 2)).toBe(1);
    expect(anzahlAusZeiger(grenzen, 50)).toBe(2);
    expect(anzahlAusZeiger(grenzen, 95)).toBe(3);
    expect(anzahlAusZeiger(grenzen, 106)).toBe(4);
    expect(anzahlAusZeiger(grenzen, 160)).toBe(5);
  });
});

describe('Schnell löschen am Griff', () => {
  test('Zeile und Spalte löschen, Rückgängig stellt her', () => {
    const e = editorMit('| a | b |\n| --- | --- |\n| 1 | 2 |\n| 3 | 4 |');
    zelleAnsteuern(e, 1, 1);
    expect(aktion.loeschen(e, ziel(e), 'zeile')).toBe(true);
    expect(md(e)).toBe('| a   | b   |\n| --- | --- |\n| 3   | 4   |');
    // Die Schreibmarke bleibt in der Tabelle, an der Stelle der gelöschten Zeile.
    expect([ziel(e).zeile, ziel(e).spalte]).toEqual([1, 1]);
    aktion.loeschen(e, ziel(e), 'spalte');
    expect(md(e)).toBe('| a   |\n| --- |\n| 3   |');
    e.commands.undo();
    e.commands.undo();
    expect(md(e)).toBe('| a   | b   |\n| --- | --- |\n| 1   | 2   |\n| 3   | 4   |');
    e.destroy();
  });

  test('Kopfzeile: die Zeile darunter rückt als Kopf nach, die Tabelle bleibt Markdown', () => {
    const e = editorMit('| a | b |\n| :-- | --- |\n| 1 | 2 |\n| 3 | 4 |');
    zelleAnsteuern(e, 0, 0);
    expect(aktion.kopfRueckt(ziel(e), 'zeile')).toBe(true);
    const menue = zeilenMenue(e, ziel(e)).find((t) => t.art === 'eintrag' && t.titel === 'Zeile löschen');
    expect(menue).toMatchObject({ hinweis: 'Die Zeile darunter wird Kopfzeile' });
    aktion.loeschen(e, ziel(e), 'zeile');
    expect(md(e)).toBe('| 1   | 2   |\n| :-- | --- |\n| 3   | 4   |');
    e.commands.undo();
    expect(md(e)).toBe('| a   | b   |\n| :-- | --- |\n| 1   | 2   |\n| 3   | 4   |');
    e.destroy();
  });

  test('Kopfspalte rückt ebenso nach; die letzte Zeile bzw. Spalte bleibt', () => {
    const e = editorMit('<table class="kt-tabelle">\n<tr>\n<th>a</th>\n<th>b</th>\n</tr>\n<tr>\n<th>c</th>\n<td>d</td>\n</tr>\n</table>');
    zelleAnsteuern(e, 1, 0);
    expect(aktion.kopfRueckt(ziel(e), 'spalte')).toBe(true);
    aktion.loeschen(e, ziel(e), 'spalte');
    expect(aktion.kopfspalteAn(ziel(e))).toBe(true);
    expect(aktion.kannEntfernen(ziel(e), 'spalte')).toBe(false);
    expect(aktion.loeschen(e, ziel(e), 'spalte')).toBe(false);
    const menue = zeilenMenue(e, ziel(e)).find((t) => t.art === 'eintrag' && t.titel === 'Zeile löschen');
    expect(menue).toBeDefined();
    expect(menue).not.toMatchObject({ gesperrt: true });
    e.destroy();
    const eineZeile = editorMit('| a | b |\n| --- | --- |');
    zelleAnsteuern(eineZeile, 0, 0);
    // Die letzte Zeile lässt sich nicht einzeln löschen: kein toter Eintrag, "Tabelle löschen" bleibt.
    const teile = zeilenMenue(eineZeile, ziel(eineZeile));
    expect(teile.find((t) => t.art === 'eintrag' && t.titel === 'Zeile löschen')).toBeUndefined();
    expect(teile.find((t) => t.art === 'eintrag' && t.titel === 'Tabelle löschen')).toBeDefined();
    eineZeile.destroy();
  });
});

describe('Verschieben per Ziehen', () => {
  test('Lücke wird Ziel, die eigenen Ränder sind keins', () => {
    expect([0, 1, 2, 3, 4].map((l) => zielAusLuecke(1, l))).toEqual([0, 1, 1, 2, 3]);
    expect(erlaubteLuecken(4, 1, () => true)).toEqual([true, false, false, true, true]);
    expect(erlaubteLuecken(4, 1, (nach) => nach !== 0)).toEqual([false, false, false, true, true]);
  });

  test('über mehrere Plätze in einem Schritt, Kopfzeile gesperrt', () => {
    const e = editorMit('| k |\n| --- |\n| 1 |\n| 2 |\n| 3 |');
    zelleAnsteuern(e, 1, 0);
    const z = ziel(e);
    expect(aktion.verschiebbarNach(e, z, 'zeile', 0)).toBe('kopf');
    expect(aktion.verschiebbarNach(e, z, 'zeile', 3)).toBeNull();
    aktion.verschiebenNach(e, z, 'zeile', 3);
    expect(md(e).split('\n').map((l) => l.replace(/[| ]/g, ''))).toEqual(['k', '---', '2', '3', '1']);
    e.commands.undo();
    expect(md(e).split('\n').map((l) => l.replace(/[| ]/g, ''))).toEqual(['k', '---', '1', '2', '3']);
    e.destroy();
  });

  test('verbundene Zellen sperren, was die Tabellenbefehle nicht schaffen', () => {
    const e = editorMit('| a | b |\n| --- | --- |\n| 1 | 2 |\n|  | 3 |\n| 4 | 5 |\n\n<!-- kt:tabelle {"verbunden":[[1,0,2,1]]} -->');
    // Zeile 2 steckt in der verbundenen Zelle aus Zeile 1: allein lässt sie sich nicht herauslösen.
    zelleAnsteuern(e, 2, 0);
    expect(ziel(e).zeile).toBe(2);
    expect(aktion.verschiebbarNach(e, ziel(e), 'zeile', 1)).toBe('verbunden');
    // Zeile 3 darf über den verbundenen Block, der dabei heil bleibt.
    zelleAnsteuern(e, 3, 0);
    expect(aktion.verschiebbarNach(e, ziel(e), 'zeile', 1)).toBeNull();
    aktion.verschiebenNach(e, ziel(e), 'zeile', 1);
    // Der verbundene Block rückt geschlossen nach unten: Zeile mit 4 und 5 zuerst, dann 1 über zwei Zeilen.
    expect(md(e).split('\n').slice(2)).toEqual(['| 4   | 5   |', '| 1   | 2   |', '|     | 3   |', '', '<!-- kt:tabelle {"verbunden":[[2,0,2,1]]} -->']);
    e.destroy();
  });
});

describe('Raster beim Anlegen', () => {
  test('Pfeiltasten im Raster, begrenzt', () => {
    const grenzen = { zeilen: 8, spalten: 6 };
    const start = startWahl(grenzen);
    expect(start).toEqual({ zeilen: 3, spalten: 3, kopfzeile: true });
    expect(rasterSchritt(start, 'ArrowRight', grenzen)).toMatchObject({ zeilen: 3, spalten: 4 });
    expect(rasterSchritt({ ...start, zeilen: 1 }, 'ArrowUp', grenzen)).toMatchObject({ zeilen: 1 });
    expect(rasterSchritt({ ...start, spalten: 6 }, 'ArrowRight', grenzen)).toMatchObject({ spalten: 6 });
    expect(rasterSchritt(start, 'a', grenzen)).toBeNull();
    expect(startWahl({ zeilen: 2, spalten: 2 })).toMatchObject({ zeilen: 2, spalten: 2 });
  });

  test('anlegen mit und ohne Kopfzeile', () => {
    const e = editorMit('');
    tabelleEinfuegen(e, { zeilen: 2, spalten: 4, kopfzeile: true });
    expect(md(e)).toBe('|     |     |     |     |\n| --- | --- | --- | --- |\n|     |     |     |     |');
    e.destroy();
    const wieder = editorMit('Text');
    wieder.commands.setTextSelection(5);
    tabelleEinfuegen(wieder, { zeilen: 3, spalten: 3, kopfzeile: true });
    expect(md(wieder)).toContain('| --- |');
    wieder.commands.undo();
    expect(md(wieder)).toBe('Text');
    const ohne = editorMit('');
    tabelleEinfuegen(ohne, { zeilen: 1, spalten: 1, kopfzeile: false });
    expect(md(ohne)).toBe('|     |\n| --- |\n\n<!-- kt:tabelle {"kopfzeile":false} -->');
    ohne.destroy();
  });

  test('Tastatur im Raster: Pfeile, Kopfzeile aus, Escape legt nichts an', async () => {
    const { bloeckeSlash } = await import('../src/editor/erweiterungen/bloecke/slash');
    const e = editorMit('/tab');
    bloeckeSlash()[0].ausfuehren(e, { from: 1, to: 5 });
    const feld = document.querySelector<HTMLElement>('.kt-tabellen-raster-feld')!;
    feld.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    feld.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(document.querySelector('.kt-tabellen-raster-groesse')?.textContent).toBe('4 x 4');
    expect((document.activeElement as HTMLElement).dataset.zeile).toBe('4');
    document.querySelector<HTMLButtonElement>('.kt-tabellen-raster-kopf')!.click();
    (document.activeElement as HTMLButtonElement).click();
    expect(md(e)).toContain('<!-- kt:tabelle {"kopfzeile":false} -->');
    expect(md(e).split('\n').filter((z) => z.startsWith('|'))).toHaveLength(5);
    e.commands.clearContent();
    bloeckeSlash()[0].ausfuehren(e, { from: 1, to: 1 });
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.querySelector('.kt-tabellen-raster')).toBeNull();
    expect(md(e)).toBe('');
    e.destroy();
  });
});

describe('Strg/Cmd+A in einer Zelle', () => {
  test('erst der Zellinhalt, dann das Dokument; in einer leeren Zelle sofort das Dokument', () => {
    const e = editorMit('Davor\n\n| a | b |\n| --- | --- |\n| Inhalt | |');
    zelleAnsteuern(e, 1, 0);
    expect(zellinhaltWaehlen(e.state, e.view.dispatch)).toBe(true);
    expect(e.state.doc.textBetween(e.state.selection.from, e.state.selection.to)).toBe('Inhalt');
    expect(zellinhaltWaehlen(e.state, e.view.dispatch)).toBe(false);
    zelleAnsteuern(e, 1, 1);
    expect(zellinhaltWaehlen(e.state, e.view.dispatch)).toBe(false);
    const z = ziel(e);
    e.view.dispatch(e.state.tr.setSelection(CellSelection.create(e.state.doc, z.zellePos, z.zellePos)));
    expect(zellinhaltWaehlen(e.state, e.view.dispatch)).toBe(false);
    e.destroy();
  });
});
