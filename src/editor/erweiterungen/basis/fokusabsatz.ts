/**
 * Absatz im Fokus: Ist der Fokus der Hülle an und sollen Absätze zurücktreten, bleibt der Block mit der
 * Schreibmarke hell und alle anderen treten zurück (`inhalt.css`, Klasse `kt-fokus-absatz` an der Fläche). Absatz heißt
 * hier der oberste Block; in einer Liste zusätzlich ihr oberster Punkt, damit eine lange Liste nicht ganz hell bleibt.
 *
 * Nur Dekorationen: Das Dokument und der Verlauf bleiben unberührt. Der Schalter liegt im Speicher der Erweiterung, so
 * übersteht er neuen Inhalt (`setzeMarkdown` baut einen frischen Zustand); die Hülle schaltet über `fokusAbsatzSetzen`.
 */
import { Extension } from '@tiptap/core';
import type { Node as PMKnoten } from '@tiptap/pm/model';
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';

/** Klasse am Block mit der Schreibmarke (und am Listenpunkt darin). */
export const FOKUS_HIER = 'kt-fokus-hier';
/** Klasse an der Fläche, solange Absätze zurücktreten. */
export const FOKUS_FLAECHE = 'kt-fokus-absatz';

export interface FokusAbsatzSpeicher {
  an: boolean;
}

declare module '@tiptap/core' {
  interface Storage {
    ktFokusAbsatz: FokusAbsatzSpeicher;
  }
}

const SCHLUESSEL = new PluginKey('ktFokusAbsatz');

/** Liste heißt: Ihre Kinder sind Punkte (Aufzählung, Nummerierung, Aufgaben). */
function istListe(knoten: PMKnoten): boolean {
  return knoten.childCount > 0 && /item$/i.test(knoten.firstChild?.type.name ?? '');
}

/** Dekorationen für den obersten Block an der Schreibmarke und, in einer Liste, ihren obersten Punkt. */
export function fokusDekorationen(state: EditorState): DecorationSet {
  const { $from } = state.selection;
  if ($from.depth < 1) {
    // Ganzer Block gewählt (Bild, Tabelle): Er selbst ist der Absatz.
    const knoten = state.doc.nodeAt($from.pos);
    if (!knoten || !knoten.isBlock) return DecorationSet.empty;
    return DecorationSet.create(state.doc, [Decoration.node($from.pos, $from.pos + knoten.nodeSize, { class: FOKUS_HIER })]);
  }
  const start = $from.before(1);
  const block = $from.node(1);
  const liste = [Decoration.node(start, start + block.nodeSize, { class: FOKUS_HIER })];
  if (istListe(block) && $from.depth >= 2) {
    const punkt = $from.before(2);
    liste.push(Decoration.node(punkt, punkt + $from.node(2).nodeSize, { class: FOKUS_HIER }));
  }
  return DecorationSet.create(state.doc, liste);
}

export const FokusAbsatz = Extension.create<Record<string, never>, FokusAbsatzSpeicher>({
  name: 'ktFokusAbsatz',
  addStorage: () => ({ an: false }),
  addProseMirrorPlugins() {
    const speicher = this.storage;
    return [
      new Plugin({
        key: SCHLUESSEL,
        props: {
          decorations: (state) => (speicher.an ? fokusDekorationen(state) : DecorationSet.empty),
          attributes: (): Record<string, string> => (speicher.an ? { class: FOKUS_FLAECHE } : {}),
        },
      }),
    ];
  },
});

/** Schaltet das Zurücktreten an oder aus; zeichnet sofort neu, ohne Schritt im Verlauf. */
export function fokusAbsatzSetzen(view: EditorView, speicher: FokusAbsatzSpeicher, an: boolean): void {
  if (speicher.an === an) return;
  speicher.an = an;
  view.dispatch(view.state.tr.setMeta(SCHLUESSEL, an).setMeta('addToHistory', false));
}
