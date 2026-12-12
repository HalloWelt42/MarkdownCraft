/**
 * Formel im Text greifen und verschieben. Ursache: Die Formel im Text ließ sich nur greifen, wenn sie schon
 * ausgewählt war (ein Klick vorher, der das Feld öffnet), mit dem Finger nie. Ihr Knoten war nicht ziehbar, und ihre
 * Ansicht ersetzt die Darstellung der Auswahl von ProseMirror, die einem ausgewählten Knoten sonst `draggable` gibt; das
 * setzte nur das mousedown der Maus nachträglich. Ein offenes Feld blieb beim Ziehen stehen, lag über dem Ziel und nahm
 * die Formel dort als Text auf.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
// Der Griff ist eine Svelte-Komponente; im Test die Fassung für den Browser.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import type { Editor } from '@tiptap/core';
import { NodeSelection, type Selection } from '@tiptap/pm/state';
import { erstelleEditor } from '../src/editor';
import type { MarkdownCraftEditor } from '../src/editor/vertrag';
import { formelFeld, formelFeldSetzen, kontext } from './bloecke-hilfe';
import { istBlockInhalt, verschiebung } from '../src/editor/ziehen/ablage';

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

describe('Formel im Text greifen', () => {
  it('Formel im Text ist ziehbar wie Bild im Text, ohne vorherige Auswahl', () => {
    const e = editor('Text $\\sqrt{3}$ und mehr.');
    expect(e.schema.nodes.inlineMath.spec.draggable).toBe(true);
    const dom = e.view.dom.querySelector<HTMLElement>('.kt-formel-text')!;
    // ProseMirror setzt `draggable` an der Ansicht eines ziehbaren Knotens: Das Gerät kann sie sofort greifen,
    // auch mit dem Finger (dort gibt es vor dem Ziehen kein mousedown, das es nachträglich setzen könnte).
    expect(dom.draggable).toBe(true);
  });

  it('Klick öffnet weiter das Feld; Ziehen schließt es und übernimmt die Eingabe', () => {
    const e = editor('Text $x$ und mehr.');
    const dom = e.view.dom.querySelector<HTMLElement>('.kt-formel-text')!;
    dom.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(formelFeld()).not.toBeNull();
    formelFeldSetzen('y^2');
    dom.dispatchEvent(new Event('dragstart', { bubbles: true }));
    expect(document.querySelector('.kt-formel-feld')).toBeNull();
    expect(md(e)).toBe('Text $y^2$ und mehr.');
  });

  it('Formel im Text in einen anderen Absatz und zurück, mehrmals', () => {
    const e = editor('Eins $a$ hier.\n\nZwei dort.');
    for (let runde = 0; runde < 5; runde++) {
      const quelle = knotenAuswahl(e, posVon(e, 'inlineMath'));
      const slice = quelle.content();
      expect(istBlockInhalt(slice)).toBe(false);
      const zweiter = posVon(e, 'paragraph', 1);
      const ziel = runde % 2 === 0 ? zweiter + 1 + 'Zwei '.length : 1 + 'Eins '.length;
      e.view.dispatch(verschiebung(e.state, quelle, slice, { pos: ziel, art: 'text' })!);
      expect(md(e)).toBe(runde % 2 === 0 ? 'Eins  hier.\n\nZwei $a$dort.' : 'Eins $a$ hier.\n\nZwei dort.');
      expect(e.state.selection).toBeInstanceOf(NodeSelection);
    }
  });
});

