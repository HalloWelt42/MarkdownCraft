/**
 * Tabellen im Lesemodus: Sortieren per Klick auf die Kopfzelle ändert nur die Anzeige,
 * nie das Dokument; beim Bearbeiten kehrt die Reihenfolge der Datei zurück.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import { naechsteRichtung, reihenfolge, zellenVergleichen } from '../src/editor/erweiterungen/bloecke/tabelle/sortieren';
import { erweiterungen } from './bloecke-hilfe';

const TABELLE = '| Name | Menge |\n|---|---|\n| Birne | 10 |\n| Apfel | 2 |\n| Zitrone |  |\n| Äpfelchen | 1 |\n';

let editor: Editor | null = null;
afterEach(() => {
  editor?.destroy();
  editor = null;
  document.body.innerHTML = '';
});

function lesend(text: string): Editor {
  const ziel = document.createElement('div');
  document.body.append(ziel);
  editor = new Editor({ element: ziel, extensions: erweiterungen(), content: text, contentType: 'markdown', editable: false });
  return editor;
}

/** Der Beobachter von ProseMirror meldet DOM-Änderungen verzögert. */
const warten = () => new Promise((fertig) => setTimeout(fertig, 40));

const namen = (e: Editor) => [...e.view.dom.querySelectorAll('tr')].slice(1).map((z) => z.cells[0].textContent);
const kopf = (e: Editor, spalte: number) => e.view.dom.querySelectorAll('th')[spalte] as HTMLElement;

describe('Vergleich', () => {
  it('Zahlen der Größe nach, Umlaute wie Grundbuchstaben, leere ans Ende', () => {
    expect(reihenfolge(['10', '2', '', '1'], 'auf')).toEqual([3, 1, 0, 2]);
    expect(reihenfolge(['10', '2', '', '1'], 'ab')).toEqual([0, 1, 3, 2]);
    expect(zellenVergleichen('Äpfel', 'Birne', 'auf')).toBeLessThan(0);
  });

  it('Klickfolge: auf, ab, wie in der Datei; andere Spalte beginnt neu', () => {
    expect(naechsteRichtung(null, null, 0)).toBe('auf');
    expect(naechsteRichtung(0, 'auf', 0)).toBe('ab');
    expect(naechsteRichtung(0, 'ab', 0)).toBeNull();
    expect(naechsteRichtung(0, 'ab', 1)).toBe('auf');
  });
});

describe('Sortieren im Lesemodus', () => {
  it('Klick auf die Kopfzelle ordnet nur die Anzeige', () => {
    const e = lesend(TABELLE);
    const vorher = e.getJSON();
    expect(e.view.dom.querySelector('table')?.classList.contains('kt-tabelle-sortierbar')).toBe(true);
    kopf(e, 0).click();
    expect(namen(e)).toEqual(['Apfel', 'Äpfelchen', 'Birne', 'Zitrone']);
    expect(kopf(e, 0).getAttribute('aria-sort')).toBe('ascending');
    kopf(e, 0).click();
    expect(namen(e)).toEqual(['Zitrone', 'Birne', 'Äpfelchen', 'Apfel']);
    kopf(e, 0).click();
    expect(namen(e)).toEqual(['Birne', 'Apfel', 'Zitrone', 'Äpfelchen']);
    expect(kopf(e, 0).hasAttribute('aria-sort')).toBe(false);
    kopf(e, 1).click();
    expect(namen(e)).toEqual(['Äpfelchen', 'Apfel', 'Birne', 'Zitrone']);
    expect(e.getJSON()).toEqual(vorher);
  });

  it('Bearbeiten stellt die Reihenfolge der Datei wieder her, ohne Änderung', () => {
    const e = lesend(TABELLE);
    const vorher = e.getJSON();
    kopf(e, 1).click();
    e.setEditable(true);
    expect(namen(e)).toEqual(['Birne', 'Apfel', 'Zitrone', 'Äpfelchen']);
    expect(kopf(e, 1).hasAttribute('aria-sort')).toBe(false);
    expect(kopf(e, 1).hasAttribute('tabindex')).toBe(false);
    expect(e.view.dom.querySelector('.kt-tabelle-sortierbar')).toBeNull();
    expect(e.getJSON()).toEqual(vorher);
    kopf(e, 0).click();
    expect(namen(e)).toEqual(['Birne', 'Apfel', 'Zitrone', 'Äpfelchen']);
  });

  it('Wechsel ins Bearbeiten gilt nicht als Änderung, auch nach dem Beobachter', async () => {
    const e = lesend(TABELLE);
    let aenderungen = 0;
    e.on('update', () => aenderungen++);
    kopf(e, 0).click();
    await warten();
    e.setEditable(true, false);
    await warten();
    expect(aenderungen).toBe(0);
    expect(namen(e)).toEqual(['Birne', 'Apfel', 'Zitrone', 'Äpfelchen']);
  });

  it('Auswahl im Lesemodus lässt die Sortierung stehen', () => {
    // Mit Absatz dahinter, sonst ergänzt die erste Transaktion einen (Änderung des Dokuments).
    const e = lesend(`${TABELLE}\nDanach\n`);
    kopf(e, 0).click();
    e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, e.state.doc.content.size - 2)));
    expect(e.state.doc.lastChild?.textContent).toBe('Danach');
    expect(namen(e)).toEqual(['Apfel', 'Äpfelchen', 'Birne', 'Zitrone']);
    expect(kopf(e, 0).getAttribute('aria-sort')).toBe('ascending');
    kopf(e, 0).click();
    expect(namen(e)).toEqual(['Zitrone', 'Birne', 'Äpfelchen', 'Apfel']);
  });

  it('Änderung von außen im Lesemodus zeigt die neue Folge der Datei', () => {
    const e = lesend(TABELLE);
    kopf(e, 0).click();
    const tabelle = e.state.doc.firstChild!;
    let nachApfel = 1;
    for (let i = 0; i < 3; i++) nachApfel += tabelle.child(i).nodeSize;
    const { tableRow, tableCell, paragraph } = e.state.schema.nodes;
    const zeile = tableRow.create(null, [tableCell.create(null, paragraph.create(null, e.state.schema.text('Neu'))), tableCell.createAndFill()!]);
    e.view.dispatch(e.state.tr.insert(nachApfel, zeile));
    expect(namen(e)).toEqual(['Birne', 'Apfel', 'Neu', 'Zitrone', 'Äpfelchen']);
    expect(kopf(e, 0).hasAttribute('aria-sort')).toBe(false);
    kopf(e, 0).click();
    expect(namen(e)).toEqual(['Apfel', 'Äpfelchen', 'Birne', 'Neu', 'Zitrone']);
  });

  it('Tastatur: Enter auf der Kopfzelle sortiert', () => {
    const e = lesend(TABELLE);
    kopf(e, 0).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(namen(e)[0]).toBe('Apfel');
  });

  it('ohne Kopfzeile oder mit verbundenen Zellen nicht sortierbar', () => {
    const e = lesend('<table class="kt-tabelle"><tr><td>b</td></tr><tr><td>a</td></tr><tr><td>c</td></tr></table>\n');
    expect(e.view.dom.querySelector('.kt-tabelle-sortierbar')).toBeNull();
  });
});
