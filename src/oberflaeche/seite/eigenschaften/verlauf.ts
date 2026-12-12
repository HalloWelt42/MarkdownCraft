/**
 * Rückgängig und Wiederholen in der Karte "Eigenschaften". Eine geänderte Eigenschaft ist ein Schritt im
 * Verlauf des Editors (`textErsetzen` setzt dann nur den Vorspann). Steht der Fokus in der Karte und ist dort kein
 * Entwurf offen, wirken Mod+Z sowie Mod+Umschalt+Z und Mod+Y darum auf diesen Verlauf, wie im Text.
 */
import { sitzung } from '../../zustand/sitzung.svelte';

/** Nimmt einen Schritt zurück oder wieder vor, wenn die Taste das verlangt; liefert, ob sie so wirkte. */
export function verlaufTaste(e: KeyboardEvent): boolean {
  if (!(e.metaKey || e.ctrlKey) || e.altKey) return false;
  const taste = e.key.toLowerCase();
  const wiederholen = (taste === 'z' && e.shiftKey) || (taste === 'y' && !e.shiftKey);
  if (taste !== 'z' && !wiederholen) return false;
  const editor = sitzung.editor?.tiptap;
  if (!editor) return false;
  e.preventDefault();
  if (wiederholen) editor.commands.redo();
  else editor.commands.undo();
  return true;
}
