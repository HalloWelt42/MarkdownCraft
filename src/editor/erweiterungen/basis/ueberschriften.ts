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
import { dekorationenNachfuehren, geaenderteBloecke } from './dekorationsfolge';
import { BASIS_KNOTEN } from './knotennamen';

export interface Ueberschrift {
  ebene: number;
  text: string;
  anker: string;
  /** Stelle der Überschrift bzw. des Aufklapper-Titels. */
  pos: number;
  /** Länge des Knotens an `pos`. */
  groesse: number;
}

/** Ebene eines Textblocks, der in die Gliederung gehört (Überschrift oder Aufklapper-Titel als Überschrift), sonst null. */
export function gliederungsEbene(knoten: PMKnoten): number | null {
  if (knoten.type.name === BASIS_KNOTEN.ueberschrift) return knoten.attrs.level as number;
  if (knoten.type.name === BASIS_KNOTEN.aufklapperTitel) return (knoten.attrs.ebene as number | null) ?? null;
  return null;
}

const gemerkt = new WeakMap<PMKnoten, readonly Ueberschrift[]>();

/** Alle Überschriften in Dokumentreihenfolge mit eindeutigen Ankern; je Dokument einmal bestimmt (Anker, Klappen, Gliederung). */
export function ueberschriftenListe(doc: PMKnoten): readonly Ueberschrift[] {
  let liste = gemerkt.get(doc);
  if (!liste) gemerkt.set(doc, (liste = ueberschriftenBestimmen(doc)));
  return liste;
}

function ueberschriftenBestimmen(doc: PMKnoten): Ueberschrift[] {
  const vergabe = new AnkerVergabe();
  const liste: Ueberschrift[] = [];
  doc.descendants((knoten, pos) => {
    const ebene = knoten.isTextblock ? gliederungsEbene(knoten) : null;
    if (ebene !== null) liste.push({ ebene, text: knoten.textContent, anker: vergabe.anker(knoten.textContent), pos, groesse: knoten.nodeSize });
    return !knoten.isTextblock;
  });
  return liste;
}

const ankerSchluessel = new PluginKey<DecorationSet>('ktAnker');

const ankerDekoration = (u: Ueberschrift): Decoration => Decoration.node(u.pos, u.pos + u.groesse, { id: u.anker, 'data-anker': u.anker });

function ankerDekorationen(doc: PMKnoten): DecorationSet {
  return DecorationSet.create(doc, ueberschriftenListe(doc).map(ankerDekoration));
}

/** Nur die geänderten Blöcke neu, solange die Nummern gleicher Anker dahinter dieselben sind (`titel-1`, `titel-2`). */
function ankerNachfuehren(menge: DecorationSet, alt: PMKnoten, neu: PMKnoten): DecorationSet {
  const b = geaenderteBloecke(alt, neu);
  const dahinterAlt = ueberschriftenListe(alt).filter((u) => u.pos >= b.bisAlt);
  const dahinterNeu = ueberschriftenListe(neu).filter((u) => u.pos >= b.bisNeu);
  if (dahinterAlt.length !== dahinterNeu.length || dahinterAlt.some((u, i) => u.anker !== dahinterNeu[i].anker)) return ankerDekorationen(neu);
  return dekorationenNachfuehren(menge, neu, b, (von, bis) => ueberschriftenListe(neu).filter((u) => u.pos >= von && u.pos < bis).map(ankerDekoration));
}

export const Ueberschriften = Extension.create({
  name: 'ueberschriften',
  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key: ankerSchluessel,
        state: {
          init: (_, state) => ankerDekorationen(state.doc),
          apply: (tr, alt) => (tr.docChanged ? ankerNachfuehren(alt, tr.before, tr.doc) : alt),
        },
        props: { decorations: (state) => ankerSchluessel.getState(state) },
      }),
    ];
  },
});
