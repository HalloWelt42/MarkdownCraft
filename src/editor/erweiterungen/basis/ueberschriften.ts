/**
 * Überschriften: Gliederung und Anker-IDs im DOM (GitHub-Regel). Zur Gliederung zählen auch Aufklapper, deren
 * Titel eine Überschrift ist: Sie erscheinen in Gliederung und Inhaltsverzeichnis und haben einen Anker.
 * Einklappen und Springen stehen in klappen.ts.
 */
import { Extension } from '@tiptap/core';
import type { Node as PMKnoten } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { AnkerVergabe } from '../../../markdown/anker';
import { BASIS_KNOTEN } from './knotennamen';

export interface Ueberschrift {
  ebene: number;
  text: string;
  anker: string;
  /** Stelle der Überschrift bzw. des Aufklapper-Titels. */
  pos: number;
}

/** Ebene eines Textblocks, der in die Gliederung gehört (Überschrift oder Aufklapper-Titel als Überschrift), sonst null. */
export function gliederungsEbene(knoten: PMKnoten): number | null {
  if (knoten.type.name === BASIS_KNOTEN.ueberschrift) return knoten.attrs.level as number;
  if (knoten.type.name === BASIS_KNOTEN.aufklapperTitel) return (knoten.attrs.ebene as number | null) ?? null;
  return null;
}

/** Alle Überschriften in Dokumentreihenfolge mit eindeutigen Ankern. */
export function ueberschriftenListe(doc: PMKnoten): Ueberschrift[] {
  const vergabe = new AnkerVergabe();
  const liste: Ueberschrift[] = [];
  doc.descendants((knoten, pos) => {
    const ebene = knoten.isTextblock ? gliederungsEbene(knoten) : null;
    if (ebene !== null) liste.push({ ebene, text: knoten.textContent, anker: vergabe.anker(knoten.textContent), pos });
    return !knoten.isTextblock;
  });
  return liste;
}

const ankerSchluessel = new PluginKey<DecorationSet>('ktAnker');

function ankerDekorationen(doc: PMKnoten): DecorationSet {
  return DecorationSet.create(
    doc,
    ueberschriftenListe(doc).map((u) => Decoration.node(u.pos, u.pos + doc.nodeAt(u.pos)!.nodeSize, { id: u.anker, 'data-anker': u.anker })),
  );
}

export const Ueberschriften = Extension.create({
  name: 'ueberschriften',
  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key: ankerSchluessel,
        state: {
          init: (_, state) => ankerDekorationen(state.doc),
          apply: (tr, alt) => (tr.docChanged ? ankerDekorationen(tr.doc) : alt),
        },
        props: { decorations: (state) => ankerSchluessel.getState(state) },
      }),
    ];
  },
});
