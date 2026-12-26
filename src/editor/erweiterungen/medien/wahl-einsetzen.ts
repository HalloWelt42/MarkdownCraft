/**
 * Einträge im Menü "/", die erst etwas wählen lassen (Tonnotiz, Textstellen): Der getippte Befehl verschwindet gleich, die
 * Wahl kommt später an dieselbe Stelle. Sie wandert mit, wenn inzwischen jemand weiterschreibt.
 */
import type { Editor, JSONContent, Range } from '@tiptap/core';
import type { Transaction } from '@tiptap/pm/state';

export async function wahlEinsetzen<W>(editor: Editor, bereich: Range, holen: () => Promise<W | null>, inhalt: (wahl: W) => JSONContent | JSONContent[]): Promise<void> {
  editor.chain().focus().deleteRange(bereich).run();
  let pos = bereich.from;
  const mitwandern = ({ transaction }: { transaction: Transaction }) => (pos = transaction.mapping.map(pos));
  editor.on('transaction', mitwandern);
  try {
    const wahl = await holen();
    if (editor.isDestroyed) return;
    if (wahl) editor.chain().focus().insertContentAt(Math.min(pos, editor.state.doc.content.size), inhalt(wahl)).run();
    else editor.commands.focus();
  } finally {
    editor.off('transaction', mitwandern);
  }
}
