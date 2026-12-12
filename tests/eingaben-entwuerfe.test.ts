/**
 * Wohin ein gemerkter Entwurf im Editor zurückkommt (`entwuerfeEinsetzen`). Nur an denselben Knoten: gleicher
 * Typ an derselben Stelle mit demselben Umfeld davor und dahinter. Ein Knoten, der leer nicht in die Datei kommt, wird
 * an seiner Stelle wieder angelegt. Geprüft an einem kleinen Schema ohne Tiptap: zwei Knoten ohne Text, die sich nur im
 * Typ unterscheiden.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { Schema, type Node as PmNode } from '@tiptap/pm/model';
import { EditorState, type Transaction } from '@tiptap/pm/state';
import { EditorView } from '@tiptap/pm/view';
import { ENTWURF_EREIGNIS, angelegtenEntfernen, entwuerfeEinsetzen, eingabenEntwuerfePruefen, type EingabeEntwurf, type EntwurfZustellung, type KnotenEntwurf } from '../src/editor/eingaben';

const schema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: { group: 'block', content: 'inline*', toDOM: () => ['p', 0] },
    text: { group: 'inline' },
    eins: { group: 'inline', inline: true, atom: true, toDOM: () => ['span', { class: 'eins' }] },
    zwei: { group: 'inline', inline: true, atom: true, toDOM: () => ['span', { class: 'zwei' }] },
  },
});

/** Ein Absatz aus Text und Knoten (`[eins]`, `[zwei]`). */
function absatz(teile: (string | 'eins' | 'zwei')[]): PmNode {
  const inhalt = teile.map((t) => (t === 'eins' || t === 'zwei' ? schema.nodes[t].create() : schema.text(t)));
  return schema.nodes.doc.create(null, schema.nodes.paragraph.create(null, inhalt));
}

let view: EditorView | null = null;

function ansicht(doc: PmNode): { view: EditorView; empfangen: { klasse: string; entwurf: KnotenEntwurf }[] } {
  view = new EditorView(document.createElement('div'), { state: EditorState.create({ doc }) });
  const empfangen: { klasse: string; entwurf: KnotenEntwurf }[] = [];
  view.dom.querySelectorAll('span').forEach((s) =>
    s.addEventListener(ENTWURF_EREIGNIS, (e) => empfangen.push({ klasse: s.className, entwurf: (e as CustomEvent<EntwurfZustellung>).detail.entwurf })),
  );
  return { view, empfangen };
}

/** Entwurf für den Knoten an `pos`, so wie er bei `doc` gemerkt würde. */
function gemerkt(doc: PmNode, pos: number, typ: string, mehr: Partial<EingabeEntwurf> = {}): EingabeEntwurf {
  const groesse = doc.nodeAt(pos)?.nodeSize ?? 0;
  return {
    art: 'feld', pos, vorher: '', text: 'neu', typ,
    davor: doc.textBetween(Math.max(0, pos - 64), pos, '\n', '￼'),
    danach: doc.textBetween(pos + groesse, Math.min(doc.content.size, pos + groesse + 64), '\n', '￼'),
    ...mehr,
  };
}

afterEach(() => {
  view?.destroy();
  view = null;
});

describe('Entwürfe zurück an ihren Knoten', () => {
  it('derselbe Knoten an derselben Stelle mit demselben Umfeld bekommt den Entwurf', () => {
    const doc = absatz(['ab ', 'eins', ' cd']);
    const { view, empfangen } = ansicht(doc);
    entwuerfeEinsetzen(view, [gemerkt(doc, 4, 'eins')]);
    expect(empfangen.map((e) => e.klasse)).toEqual(['eins']);
    expect(empfangen[0].entwurf.text).toBe('neu');
  });

  it('ein Knoten anderen Typs an derselben Stelle mit demselben Umfeld bekommt ihn nicht', () => {
    const vorher = absatz(['ab ', 'eins', ' cd']);
    const { view, empfangen } = ansicht(absatz(['ab ', 'zwei', ' cd']));
    entwuerfeEinsetzen(view, [gemerkt(vorher, 4, 'eins')]);
    expect(empfangen).toEqual([]);
  });

  it('ein gleicher Knoten an derselben Stelle mit anderem Umfeld bekommt ihn nicht', () => {
    const vorher = absatz(['ab ', 'eins', ' cd']);
    const { view, empfangen } = ansicht(absatz(['QQ ', 'eins', ' ab ', 'eins', ' cd']));
    entwuerfeEinsetzen(view, [gemerkt(vorher, 4, 'eins')]);
    expect(empfangen).toEqual([]);
  });

  it('fehlt ein ungeschriebener Knoten an seiner Stelle, wird er dort angelegt und bekommt den Entwurf', () => {
    const vorher = absatz(['Text hier.', 'eins']);
    const { view } = ansicht(absatz(['Text hier.']));
    const empfangen: string[] = [];
    view.dom.addEventListener(ENTWURF_EREIGNIS, (e) => empfangen.push((e.target as HTMLElement).className), true);
    entwuerfeEinsetzen(view, [gemerkt(vorher, 11, 'eins', { ungeschrieben: true })]);
    expect(view.state.doc.eq(vorher)).toBe(true);
    expect(empfangen).toEqual(['eins']);
  });

  it('ein ungeschriebener Knoten wird nicht angelegt, wenn das Umfeld nicht stimmt oder er dort nicht stehen darf', () => {
    const vorher = absatz(['Text hier.', 'eins']);
    const { view } = ansicht(absatz(['Text dort.']));
    entwuerfeEinsetzen(view, [gemerkt(vorher, 11, 'eins', { ungeschrieben: true })]);
    expect(view.state.doc.textContent).toBe('Text dort.');
    const amAnfang = gemerkt(vorher, 0, 'eins', { ungeschrieben: true, davor: '', danach: view.state.doc.textBetween(0, 12, '\n', '￼') });
    entwuerfeEinsetzen(view, [amAnfang]);
    expect(view.state.doc.childCount).toBe(1);
    expect(view.state.doc.firstChild?.childCount).toBe(1);
  });

  it('ein angelegter Knoten ist keine Änderung (außerhalb des Verlaufs, ohne Meldung), und seine Ansicht erfährt es', () => {
    const vorher = absatz(['Text hier.', 'eins']);
    const leer = absatz(['Text hier.']);
    const schritte: Transaction[] = [];
    const v = new EditorView(document.createElement('div'), {
      state: EditorState.create({ doc: leer }),
      dispatchTransaction: (tr) => {
        schritte.push(tr);
        v.updateState(v.state.apply(tr));
      },
    });
    view = v;
    const angelegt: boolean[] = [];
    v.dom.addEventListener(ENTWURF_EREIGNIS, (e) => angelegt.push((e as CustomEvent<EntwurfZustellung>).detail.angelegt), true);
    entwuerfeEinsetzen(v, [gemerkt(vorher, 11, 'eins', { ungeschrieben: true })]);
    entwuerfeEinsetzen(v, [gemerkt(vorher, 11, 'eins', { ungeschrieben: true })]);
    expect(angelegt).toEqual([true, false]);
    angelegtenEntfernen(v, 11);
    expect(v.state.doc.eq(leer)).toBe(true);
    expect(schritte.map((t) => [t.getMeta('addToHistory'), t.getMeta('preventUpdate')])).toEqual([[false, true], [false, true]]);
  });

  it('ein angelegter Knoten rückt die Stellen dahinter zurecht: Entwürfe werden von vorn nach hinten eingesetzt', () => {
    const vorher = absatz(['a', 'eins', 'b', 'zwei', 'c']);
    const { view } = ansicht(absatz(['a', 'b', 'zwei', 'c']));
    const empfangen: string[] = [];
    view.dom.addEventListener(ENTWURF_EREIGNIS, (e) => empfangen.push((e.target as HTMLElement).className), true);
    entwuerfeEinsetzen(view, [gemerkt(vorher, 4, 'zwei'), gemerkt(vorher, 2, 'eins', { ungeschrieben: true })]);
    expect(view.state.doc.eq(vorher)).toBe(true);
    expect(empfangen).toEqual(['eins', 'zwei']);
  });

  it('gemerkte Entwürfe ohne Umfeld (ältere Fassung) gelten als unbrauchbar', () => {
    expect(eingabenEntwuerfePruefen([{ art: 'feld', pos: 1, vorher: '', text: 'x', typ: 'eins' }])).toBeNull();
    const voll = { art: 'feld', pos: 1, vorher: '', text: 'x', typ: 'eins', davor: '', danach: '', ungeschrieben: true };
    expect(eingabenEntwuerfePruefen([voll])).toEqual([voll]);
  });
});
