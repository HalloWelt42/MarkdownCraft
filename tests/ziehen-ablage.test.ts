/**
 * Ziehen und Ablegen im Editor. Die Ablage folgte der Regel von ProseMirror (Hälfte nach Zeichen, nicht nach
 * Höhe): Bei zwei Blöcken landete der zweite über dem ersten nur, wenn der Zeiger links im Text stand, sonst wieder an
 * seinem Platz. Jetzt zählt die Höhe des Zeigers, der innerste passende Block, Listeneinträge als Einträge, und ein
 * Ablegen ist ein Schritt für Rückgängig. Formeln im Text: tests/formel-ziehen.test.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// Der Griff ist eine Svelte-Komponente; im Test die Fassung für den Browser.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import type { Editor } from '@tiptap/core';
import { NodeSelection, TextSelection, type Selection } from '@tiptap/pm/state';
import { erstelleEditor } from '../src/editor';
import type { MarkdownCraftEditor } from '../src/editor/vertrag';
import { kontext } from './bloecke-hilfe';
import { blockStelle, bleibtStehen, inhaltAn, istBlockInhalt, verschiebung, type Ablage } from '../src/editor/ziehen/ablage';
import { langdruckAnbinden, LANGDRUCK } from '../src/editor/langdruck';
import { StatusKnoten } from '../src/editor/erweiterungen/medien/knoten/status';

const offen: MarkdownCraftEditor[] = [];
const datei = new Map<Editor, MarkdownCraftEditor>();
/** Der ganze Editor der App (alle Pakete) mit `md` als Datei. */
function editor(md: string): Editor {
  const ziel = document.createElement('div');
  document.body.append(ziel);
  const k = erstelleEditor(ziel, md, kontext);
  offen.push(k);
  datei.set(k.tiptap, k);
  return k.tiptap;
}
/** Markdown, wie es in die Datei ginge. */
const md = (e: Editor): string => datei.get(e)!.markdown();
afterEach(() => {
  while (offen.length) offen.pop()!.zerstoeren();
  document.body.replaceChildren();
});

/** Anfang des `nr`-ten Knotens vom Typ `typ` (in Dokumentreihenfolge). */
function posVon(e: Editor, typ: string, nr = 0): number {
  const treffer: number[] = [];
  e.state.doc.descendants((n, p) => {
    if (n.type.name === typ) treffer.push(p);
  });
  return treffer[nr];
}

function knotenAuswahl(e: Editor, pos: number): Selection {
  return NodeSelection.create(e.state.doc, pos);
}

/** Zieht den Knoten an `von` zu `nach` (vorher/nachher eines Blocks) und liefert das Markdown, null ohne Änderung. */
function ziehen(e: Editor, von: number, nach: { pos: number; vorher: boolean }[]): string | null {
  const quelle = knotenAuswahl(e, von);
  const slice = quelle.content();
  const pos = blockStelle(e.state.doc, nach, slice);
  if (pos === null) return null;
  const tr = verschiebung(e.state, quelle, slice, { pos, art: 'block' });
  if (!tr) return null;
  e.view.dispatch(tr);
  return md(e);
}

describe('Ablage nach der Höhe des Zeigers', () => {
  it('zwei Absätze: der zweite über den ersten und zurück, fünfmal', () => {
    const e = editor('Eins.\n\nZwei.');
    for (let runde = 0; runde < 5; runde++) {
      const zweiter = posVon(e, 'paragraph', 1);
      expect(ziehen(e, zweiter, [{ pos: 0, vorher: true }])).toBe(runde % 2 === 0 ? 'Zwei.\n\nEins.' : 'Eins.\n\nZwei.');
    }
  });

  it('der erste unter den zweiten', () => {
    const e = editor('Eins.\n\nZwei.');
    expect(ziehen(e, 0, [{ pos: posVon(e, 'paragraph', 1), vorher: false }])).toBe('Zwei.\n\nEins.');
  });

  it('Ablegen auf sich selbst und direkt daneben tut nichts', () => {
    const e = editor('Eins.\n\nZwei.');
    const zweiter = posVon(e, 'paragraph', 1);
    const quelle = knotenAuswahl(e, zweiter);
    for (const pos of [zweiter, zweiter + quelle.content().size, zweiter + 2]) {
      const ablage: Ablage = { pos, art: 'block' };
      expect(bleibtStehen(ablage, quelle)).toBe(true);
      expect(verschiebung(e.state, quelle, quelle.content(), ablage)).toBeNull();
    }
    // Hinter dem ersten Block steht der zweite schon.
    expect(ziehen(e, zweiter, [{ pos: 0, vorher: false }])).toBeNull();
  });

  it('ein Ablegen ist ein Schritt für Rückgängig', () => {
    const e = editor('Eins.\n\nZwei.');
    e.commands.insertContentAt(1, 'x');
    ziehen(e, posVon(e, 'paragraph', 1), [{ pos: 0, vorher: true }]);
    expect(md(e)).toBe('Zwei.\n\nxEins.');
    e.commands.undo();
    expect(md(e)).toBe('xEins.\n\nZwei.');
  });

  it('zwei Listeneinträge tauschen; ein Absatz zwischen Einträgen wird ein Eintrag', () => {
    const e = editor('- Eins\n- Zwei\n\nDraußen.');
    const zweiterEintrag = posVon(e, 'listItem', 1);
    expect(ziehen(e, zweiterEintrag, [{ pos: posVon(e, 'listItem', 0), vorher: true }])).toBe('- Zwei\n- Eins\n\nDraußen.');
    const absatz = posVon(e, 'paragraph', 2);
    const quelle = knotenAuswahl(e, absatz);
    const zwischen = posVon(e, 'listItem', 1);
    expect(inhaltAn(e.state.doc, zwischen, quelle.content())?.firstChild?.type.name).toBe('listItem');
    expect(ziehen(e, absatz, [{ pos: posVon(e, 'listItem', 0), vorher: false }])).toBe('- Zwei\n- Draußen.\n- Eins');
  });

  it('innerster passender Block zuerst: Absatz an den Anfang und das Ende einer Hinweisbox', () => {
    const e = editor('Draußen.\n\n> [!NOTE]\n> Innen.');
    const innen = posVon(e, 'paragraph', 1);
    const box = posVon(e, 'hinweisbox');
    expect(ziehen(e, 0, [{ pos: innen, vorher: true }, { pos: box, vorher: false }])).toBe('> [!NOTE]\n> Draußen.\n>\n> Innen.');
    const e2 = editor('Draußen.\n\n> [!NOTE]\n> Innen.');
    expect(ziehen(e2, 0, [{ pos: posVon(e2, 'paragraph', 1), vorher: false }, { pos: posVon(e2, 'hinweisbox'), vorher: false }])).toBe('> [!NOTE]\n> Innen.\n>\n> Draußen.');
  });

  it('passt der Inhalt innen nicht, gilt der umgebende Block (Titel eines Aufklappers)', () => {
    const e = editor('Draußen.\n\n<details>\n<summary>Titel</summary>\n\nInnen.\n\n</details>');
    const titel = posVon(e, 'detailsSummary');
    const aufklapper = posVon(e, 'details');
    const slice = knotenAuswahl(e, 0).content();
    expect(blockStelle(e.state.doc, [{ pos: titel, vorher: false }, { pos: aufklapper, vorher: false }], slice)).toBe(aufklapper + e.state.doc.nodeAt(aufklapper)!.nodeSize);
  });

  it('hinter dem leeren Absatz am Ende landet der Block davor', () => {
    const e = editor('Text.\n\n```js\nx\n```');
    // Hinter dem Codeblock steht nach der ersten Änderung der leere Absatz zum Weiterschreiben.
    e.commands.insertContentAt(1, 'x');
    expect(e.state.doc.lastChild?.type.name).toBe('paragraph');
    expect(e.state.doc.lastChild?.content.size).toBe(0);
    const leer = e.state.doc.content.size - e.state.doc.lastChild!.nodeSize;
    const slice = knotenAuswahl(e, 0).content();
    expect(blockStelle(e.state.doc, [{ pos: leer, vorher: false }], slice)).toBe(leer);
  });

  it('markierter Text mit Begriff und Emoji landet an der Textstelle, Auszeichnung bleibt', () => {
    const e = editor('Eins [[Begriff]] 😀 hier.\n\nZwei dort.');
    const von = 1 + 'Eins '.length;
    const bis = von + 'Begriff 😀'.length;
    const quelle = TextSelection.create(e.state.doc, von, bis);
    expect(quelle.content().content.textBetween(0, quelle.content().content.size)).toBe('Begriff 😀');
    const ziel = posVon(e, 'paragraph', 1) + 1 + 'Zwei '.length;
    e.view.dispatch(verschiebung(e.state, quelle, quelle.content(), { pos: ziel, art: 'text' })!);
    expect(md(e)).toBe('Eins  hier.\n\nZwei [[Begriff]] 😀dort.');
  });

  it('Status im Text ist ziehbar wie Formel und Bild im Text', () => {
    expect(StatusKnoten.config.draggable).toBe(true);
  });

  it('Text als Auswahl ist kein Blockinhalt', () => {
    const e = editor('Eins zwei.');
    expect(istBlockInhalt(TextSelection.create(e.state.doc, 1, 4).content())).toBe(false);
    expect(istBlockInhalt(knotenAuswahl(e, 0).content())).toBe(true);
  });
});

/** Zeigerereignis ohne PointerEvent (jsdom kennt es nicht vollständig). */
function zeiger(art: string, x: number, y: number): Event {
  const e = new MouseEvent(art, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y });
  for (const [k, v] of Object.entries({ pointerId: 1, pointerType: 'touch' })) Object.defineProperty(e, k, { value: v });
  return e;
}

describe('langes Drücken, dann ziehen', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function aufbau() {
    const el = document.createElement('div');
    document.body.append(el);
    const protokoll: string[] = [];
    langdruckAnbinden(el, () => protokoll.push('gehalten'), {
      ziehen: {
        beginnen: () => (protokoll.push('beginnen'), true),
        bewegen: (x, y) => protokoll.push(`bewegen ${x},${y}`),
        ende: (ablegen) => protokoll.push(ablegen ? 'ablegen' : 'abbrechen'),
      },
    });
    return { el, protokoll };
  }

  it('Halten, weiterziehen und loslassen legt ab; kein Klick danach', () => {
    const { el, protokoll } = aufbau();
    el.dispatchEvent(zeiger('pointerdown', 10, 10));
    vi.advanceTimersByTime(LANGDRUCK.dauerMs);
    el.dispatchEvent(zeiger('pointermove', 12, 12));
    el.dispatchEvent(zeiger('pointermove', 10, 60));
    el.dispatchEvent(zeiger('pointermove', 10, 90));
    el.dispatchEvent(zeiger('pointerup', 10, 90));
    expect(protokoll).toEqual(['gehalten', 'beginnen', 'bewegen 10,60', 'bewegen 10,90', 'ablegen']);
    const klick = new MouseEvent('click', { bubbles: true, cancelable: true });
    el.dispatchEvent(klick);
    expect(klick.defaultPrevented).toBe(true);
  });

  it('ohne Halten ist Bewegen Rollen, abgebrochen wird nichts abgelegt', () => {
    const { el, protokoll } = aufbau();
    el.dispatchEvent(zeiger('pointerdown', 10, 10));
    el.dispatchEvent(zeiger('pointermove', 10, 60));
    el.dispatchEvent(zeiger('pointerup', 10, 60));
    expect(protokoll).toEqual([]);
    el.dispatchEvent(zeiger('pointerdown', 10, 10));
    vi.advanceTimersByTime(LANGDRUCK.dauerMs);
    el.dispatchEvent(zeiger('pointermove', 10, 60));
    el.dispatchEvent(zeiger('pointercancel', 10, 60));
    expect(protokoll).toEqual(['gehalten', 'beginnen', 'bewegen 10,60', 'abbrechen']);
  });
});
