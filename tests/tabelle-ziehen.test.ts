/**
 * Zeilen und Spalten ziehen: Die Befehle von prosemirror-tables lasen die Tabelle aus der Auswahl statt aus
 * dem Ziel, und eine Uhr des vorigen Zugs hob die Klicksperre des nächsten auf (danach stand das Menü offen und sperrte
 * jedes weitere Ziehen).
 */
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Editor } from '@tiptap/core';
import type { Node as PmNode } from '@tiptap/pm/model';
import { TextSelection } from '@tiptap/pm/state';
import { CellSelection } from '@tiptap/pm/tables';
import { editorMit, zelleAnsteuern } from './bloecke-hilfe';
import * as aktion from '../src/editor/erweiterungen/bloecke/tabelle/aktionen';
import { griffZiehenAnbinden, ziehZiele, type Verschieben } from '../src/editor/erweiterungen/bloecke/tabelle/verschieben';

const ZWEI = '| A | B |\n| :-- | --: |\n| 1 | 2 |';
const DREI = '| K1 | K2 | K3 |\n| --- | :-: | --- |\n| a | b | c |\n| d | e | f |';

function tabellen(e: Editor): number[] {
  const lagen: number[] = [];
  e.state.doc.descendants((n, p) => (n.type.name === 'table' ? (lagen.push(p), false) : true));
  return lagen;
}

/** Ziel der Zelle `zeile`, `spalte` der Tabelle `nr`, ohne die Auswahl zu berühren. */
function zelle(e: Editor, nr: number, zeile: number, spalte: number): aktion.ZellZiel {
  const tabellePos = tabellen(e)[nr];
  const tabelle = e.state.doc.nodeAt(tabellePos)!;
  const zellePos = tabellePos + 1 + versatz(tabelle, zeile, spalte);
  const z = aktion.zielAusPosition(e.state.doc, zellePos + 1);
  if (!z) throw new Error('kein Ziel');
  return z;
}

/** Abstand der Zelle vom Anfang des Tabelleninhalts. */
function versatz(tabelle: PmNode, zeile: number, spalte: number): number {
  let pos = 0;
  for (let i = 0; i < zeile; i++) pos += tabelle.child(i).nodeSize;
  pos += 1;
  for (let i = 0; i < spalte; i++) pos += tabelle.child(zeile).child(i).nodeSize;
  return pos;
}

function schreibmarkeVorn(e: Editor): void {
  e.view.dispatch(e.state.tr.setSelection(TextSelection.atStart(e.state.doc)));
}

const zeilen = (e: Editor) => e.getMarkdown().trim().split('\n');

describe('Verschieben hängt nicht an der Auswahl', () => {
  test('Schreibmarke vor der Tabelle: Spalte wandert samt Ausrichtung', () => {
    const e = editorMit(`Vorher.\n\n${ZWEI}`);
    schreibmarkeVorn(e);
    const z = zelle(e, 0, 0, 0);
    expect(aktion.verschiebbarNach(e, z, 'spalte', 1)).toBeNull();
    expect(aktion.verschiebenNach(e, z, 'spalte', 1)).toBe(true);
    expect(zeilen(e).slice(2)).toEqual(['| B   | A   |', '| --: | :-- |', '| 2   | 1   |']);
    e.destroy();
  });

  test('Schreibmarke in einer anderen Tabelle: verschoben wird die Zieltabelle, die andere bleibt', () => {
    const e = editorMit(`${ZWEI}\n\nZwischen.\n\n${DREI}`);
    zelleAnsteuern(e, 1, 1);
    const vorher = e.state.doc.nodeAt(tabellen(e)[0])!;
    // Zeile 1 der zweiten Tabelle (drei Zeilen) nach unten; die erste Tabelle hat nur zwei.
    const z = zelle(e, 1, 1, 0);
    expect(aktion.verschiebbarNach(e, z, 'zeile', 2)).toBeNull();
    expect(aktion.verschiebenNach(e, z, 'zeile', 2)).toBe(true);
    expect(e.state.doc.nodeAt(tabellen(e)[0])!.eq(vorher)).toBe(true);
    expect(zeilen(e).slice(-3)).toEqual(['| --- | :-: | --- |', '| d   | e   | f   |', '| a   | b   | c   |']);
    e.destroy();
  });

  test('danach ist die verschobene Linie gewählt, und Rückgängig stellt alles in einem Schritt her', () => {
    const e = editorMit(`Vorher.\n\n${DREI}`);
    schreibmarkeVorn(e);
    const vorher = e.getMarkdown();
    aktion.verschiebenNach(e, zelle(e, 0, 0, 2), 'spalte', 0);
    const auswahl = e.state.selection;
    expect(auswahl).toBeInstanceOf(CellSelection);
    expect(aktion.zielAusPosition(e.state.doc, (auswahl as CellSelection).$headCell.pos + 1)?.spalte).toBe(0);
    e.commands.undo();
    expect(e.getMarkdown()).toBe(vorher);
    e.destroy();
  });

  test('zehnmal hintereinander, auch nach Rückgängig, ohne Ausfall', () => {
    const e = editorMit(`Vorher.\n\n${DREI}`);
    for (let i = 0; i < 10; i++) {
      if (i % 3 === 2) {
        e.commands.undo();
        schreibmarkeVorn(e);
      }
      const z = zelle(e, 0, 1, i % 3);
      expect(aktion.verschiebenNach(e, z, 'spalte', (i % 3) === 2 ? 0 : 2)).toBe(true);
      expect(aktion.verschiebenNach(e, zelle(e, 0, 1, 0), 'zeile', 2)).toBe(true);
    }
    // Kopfzeile bleibt erste Zeile, Trennzeile bleibt zweite.
    expect(zeilen(e)[2]).toMatch(/^\| K/);
    expect(zeilen(e)[3]).toMatch(/^\| -/);
    e.destroy();
  });
});

describe('Ziele beim Ziehen', () => {
  test('2x2 mit Kopfzeile: keine Zeile hat ein Ziel, die Spalten tauschen', () => {
    const e = editorMit(`Vorher.\n\n${ZWEI}`);
    schreibmarkeVorn(e);
    expect(ziehZiele(e, zelle(e, 0, 0, 0), 'zeile')).toEqual([false, false, false]);
    expect(ziehZiele(e, zelle(e, 0, 1, 0), 'zeile')).toEqual([false, false, false]);
    expect(ziehZiele(e, zelle(e, 0, 1, 0), 'spalte')).toEqual([false, false, true]);
    expect(ziehZiele(e, zelle(e, 0, 1, 1), 'spalte')).toEqual([true, false, false]);
    e.destroy();
  });

  test('3x3: Rumpfzeilen tauschen untereinander, nie über die Kopfzeile', () => {
    const e = editorMit(`Vorher.\n\n${DREI}`);
    schreibmarkeVorn(e);
    expect(ziehZiele(e, zelle(e, 0, 1, 0), 'zeile')).toEqual([false, false, false, true]);
    expect(ziehZiele(e, zelle(e, 0, 2, 0), 'zeile')).toEqual([false, true, false, false]);
    expect(ziehZiele(e, zelle(e, 0, 1, 1), 'spalte')).toEqual([true, false, false, true]);
    e.destroy();
  });

  test('leere Zellen wandern mit', () => {
    const e = editorMit('| a | |\n| --- | --- |\n| | 2 |');
    schreibmarkeVorn(e);
    expect(aktion.verschiebenNach(e, zelle(e, 0, 1, 1), 'spalte', 0)).toBe(true);
    expect(zeilen(e)[0].replace(/ +/g, ' ')).toBe('| | a |');
    expect(zeilen(e)[2].replace(/ +/g, ' ')).toBe('| 2 | |');
    e.destroy();
  });
});

/** Zeigerereignis ohne PointerEvent (jsdom kennt es nicht vollständig). */
function zeiger(art: string, werte: Record<string, unknown> = {}): Event {
  const e = new MouseEvent(art, { bubbles: true, cancelable: true, button: 0, clientX: 0, clientY: 0, ...werte });
  for (const [k, v] of Object.entries({ pointerId: 1, pointerType: 'mouse', ...werte })) Object.defineProperty(e, k, { value: v });
  return e;
}

describe('Klicksperre nach dem Ziehen', () => {
  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  function griff() {
    HTMLElement.prototype.setPointerCapture ??= vi.fn();
    HTMLElement.prototype.hasPointerCapture ??= vi.fn(() => false);
    HTMLElement.prototype.releasePointerCapture ??= vi.fn();
    const knopf = document.createElement('button');
    document.body.append(knopf);
    const klicks: number[] = [];
    knopf.addEventListener('click', () => klicks.push(1));
    const zug = { bewegen: vi.fn(), loslassen: vi.fn(), abbrechen: vi.fn() } as unknown as Verschieben;
    const abbau = new AbortController();
    griffZiehenAnbinden(knopf, () => zug, abbau.signal);
    const ab = () => abbau.abort();
    const ziehen = (bis: number) => {
      knopf.dispatchEvent(zeiger('pointerdown', { clientX: 0 }));
      knopf.dispatchEvent(zeiger('pointermove', { clientX: bis }));
      knopf.dispatchEvent(zeiger('pointerup', { clientX: bis }));
    };
    return { knopf, klicks, ziehen, ab };
  }

  test('zwei schnelle Züge: beide Klicks danach sind verschluckt, das Menü bleibt zu', () => {
    vi.useFakeTimers();
    const { knopf, klicks, ziehen, ab } = griff();
    ziehen(50);
    knopf.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    vi.advanceTimersByTime(300);
    ziehen(80);
    // Früher hob hier die Uhr des ersten Zugs (400 ms) die Sperre des zweiten auf.
    vi.advanceTimersByTime(200);
    knopf.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(klicks).toEqual([]);
    ab();
  });

  test('ohne Klick nach dem Zug (Finger) öffnet der nächste kurze Klick das Menü', () => {
    const { knopf, klicks, ziehen, ab } = griff();
    ziehen(50);
    knopf.dispatchEvent(zeiger('pointerdown'));
    knopf.dispatchEvent(zeiger('pointerup'));
    knopf.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(klicks).toEqual([1]);
    ab();
  });
});
