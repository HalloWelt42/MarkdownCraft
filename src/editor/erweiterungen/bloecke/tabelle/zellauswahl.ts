/**
 * Strg/Cmd+A in einer Tabellenzelle: Der erste Druck wählt den Inhalt der Zelle, der zweite wie gewohnt das
 * ganze Dokument. In einer leeren Zelle gibt es nichts zu wählen, dort gilt sofort das ganze Dokument.
 */
import type { EditorState, Transaction } from '@tiptap/pm/state';
import { TextSelection } from '@tiptap/pm/state';
import { CellSelection } from '@tiptap/pm/tables';
import { inhaltLeer } from './groesse';

function istZelle(rolle: unknown): boolean {
  return rolle === 'cell' || rolle === 'header_cell';
}

export function zellinhaltWaehlen(state: EditorState, dispatch?: (tr: Transaction) => void): boolean {
  const { selection, doc } = state;
  if (selection instanceof CellSelection) return false;
  const { $from, $to } = selection;
  for (let tiefe = $from.depth; tiefe > 0; tiefe--) {
    const zelle = $from.node(tiefe);
    if (!istZelle(zelle.type.spec.tableRole)) continue;
    if ($to.pos > $from.end(tiefe) || inhaltLeer(zelle)) return false;
    const inhalt = TextSelection.between(doc.resolve($from.start(tiefe)), doc.resolve($from.end(tiefe)));
    if (selection.from <= inhalt.from && selection.to >= inhalt.to) return false;
    dispatch?.(state.tr.setSelection(inhalt));
    return true;
  }
  return false;
}
