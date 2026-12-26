/**
 * Bilder aus einem eigenen Dienst fest in die Seite legen (Bildarchiv): Die Hülle holt das Original und legt es
 * ab wie eine eingefügte Datei; im Dokument steht danach ein gewöhnliches Bild mit Griffen, Ausrichtung und
 * Bildunterschrift. Genutzt vom Menü "/", vom Angebot an einer eingefügten Adresse und von einer vorhandenen Dienstkarte.
 *
 * Während geholt wird, lässt sich weiterschreiben: Die Stelle wandert mit. Ein Absatz wird nur ersetzt, wenn er dann noch
 * genau der ist, um den es ging. Das Einsetzen ist ein Schritt im Verlauf.
 */
import type { Editor, EditorEvents, JSONContent } from '@tiptap/core';
import type { Node as PMKnoten } from '@tiptap/pm/model';
import type { DienstkartenWahl, DienstbildAnbindung } from '../../vertrag';
import { TEXTE_MEDIEN } from '../../../texte/editor-medien';
import { KNOTEN } from './knoten/namen';

/** Was die Funktion vom Kontext braucht; so nutzen sie auch Bausteine außerhalb der Medien (Karte der Linkvorschau). */
export interface DienstbildUmgebung {
  bilder: DienstbildAnbindung;
  melden(text: string, art: 'fehler'): void;
}

/** Wohin das Bild kommt: an eine Textstelle oder an die Stelle eines Absatzes, solange `passt` für ihn noch gilt. */
export type DienstbildZiel = { art: 'stelle'; pos: number } | { art: 'absatz'; pos: number; passt: (absatz: PMKnoten) => boolean };

/** Bild als Block, wo der Behälter ihn anstelle des Absatzes fasst; sonst (Tabellenzelle, Listenpunkt) im Text. */
function absatzErsetzen(editor: Editor, pos: number, absatz: PMKnoten, attrs: { src: string; alt: string }): boolean {
  const { doc, schema } = editor.state;
  const $pos = doc.resolve(pos);
  const block = $pos.parent.canReplaceWith($pos.index(), $pos.index() + 1, schema.nodes[KNOTEN.bild]);
  const bild: JSONContent = block
    ? { type: KNOTEN.bild, attrs }
    : { type: 'paragraph', content: [{ type: KNOTEN.bildImText, attrs: { ...attrs, titel: '' } }] };
  const auswahl = editor.state.selection;
  const ende = pos + absatz.nodeSize;
  const anderswo = auswahl.to < pos || auswahl.from > ende;
  const kette = editor.chain().insertContentAt({ from: pos, to: ende }, bild);
  // Wer inzwischen anderswo schreibt, behält seine Schreibmarke.
  if (anderswo) kette.command(({ tr }) => !!tr.setSelection(auswahl.map(tr.doc, tr.mapping)));
  return kette.run();
}

/**
 * Holt das Bild und setzt es ein. Liefert false, wenn nichts eingesetzt wurde: Das Holen scheiterte (Meldung ist
 * erfolgt) oder den Absatz gibt es so nicht mehr.
 */
export async function dienstbildEinsetzen(editor: Editor, u: DienstbildUmgebung, wahl: DienstkartenWahl, ziel: DienstbildZiel): Promise<boolean> {
  let pos = ziel.pos;
  const nachfuehren = ({ transaction }: EditorEvents['transaction']) => (pos = transaction.mapping.map(pos));
  editor.on('transaction', nachfuehren);
  let src: string;
  try {
    src = (await u.bilder.speichern(wahl)).verweis;
  } catch (fehler) {
    if (!editor.isDestroyed) u.melden(fehler instanceof Error && fehler.message ? fehler.message : TEXTE_MEDIEN.meldung.netzbildFehler, 'fehler');
    return false;
  } finally {
    editor.off('transaction', nachfuehren);
  }
  if (editor.isDestroyed) return false;
  const attrs = { src, alt: wahl.titel.trim() };
  const { doc } = editor.state;
  pos = Math.min(Math.max(0, pos), doc.content.size);
  if (ziel.art === 'absatz') {
    const absatz = doc.nodeAt(pos);
    return absatz?.type.name === 'paragraph' && ziel.passt(absatz) ? absatzErsetzen(editor, pos, absatz, attrs) : false;
  }
  const $pos = doc.resolve(pos);
  if ($pos.depth > 0 && $pos.parent.type.name === 'paragraph' && $pos.parent.content.size === 0) {
    return absatzErsetzen(editor, $pos.before(), $pos.parent, attrs);
  }
  return editor.commands.insertContentAt(pos, { type: KNOTEN.bild, attrs });
}
