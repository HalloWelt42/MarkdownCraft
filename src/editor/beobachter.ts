/**
 * Änderungen am DOM des Editors, die ProseMirror nicht als Eingabe lesen soll: Zeilenfolge einer sortierten Tabelle
 * beim Lesen, tabindex der Bedienelemente. Ohne das deutete der Beobachter von ProseMirror sie als
 * Änderung im Dokument und läse den betroffenen Knoten neu, manche Ansicht entstünde dabei frisch.
 * `domObserver` ist nicht Teil der öffentlichen Typen, wird aber auch von Tiptap selbst so genutzt.
 */
import type { EditorView } from '@tiptap/pm/view';

export function ohneBeobachter(view: EditorView, f: () => void): void {
  const beobachter = (view as unknown as { domObserver?: { stop(): void; start(): void } }).domObserver;
  beobachter?.stop();
  try {
    f();
  } finally {
    beobachter?.start();
  }
}
