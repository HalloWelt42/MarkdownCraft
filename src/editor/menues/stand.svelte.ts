/**
 * Zähler, der bei jeder Editor-Transaktion steigt. Komponenten lesen ihn in `$derived`,
 * damit aktive Formate und Blocktypen neu bewertet werden. Nur bei der Initialisierung einer Komponente aufrufen.
 */
import type { Editor } from '@tiptap/core';
import { untrack } from 'svelte';

export function editorStand(holeEditor: () => Editor | null | undefined): { readonly wert: number } {
  const zustand = $state({ wert: 0 });
  $effect(() => {
    const editor = holeEditor();
    if (!editor) return;
    // Ohne untrack würde ein Effekt, der gerade eine Transaktion auslöst, den Zähler als Abhängigkeit lesen (Endlosschleife).
    const erhoehen = () => untrack(() => zustand.wert++);
    editor.on('transaction', erhoehen);
    editor.on('focus', erhoehen);
    editor.on('blur', erhoehen);
    return () => {
      editor.off('transaction', erhoehen);
      editor.off('focus', erhoehen);
      editor.off('blur', erhoehen);
    };
  });
  return zustand;
}
