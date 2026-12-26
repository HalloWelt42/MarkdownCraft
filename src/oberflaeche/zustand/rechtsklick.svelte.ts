/**
 * Rechtsklick in der ganzen App: Jede Stelle zeigt das Menü, das zu ihr passt, nie das des Browsers mit
 * Neu laden und Untersuchen. Wer ein eigenes Menü hat, behandelt den Rechtsklick selbst und sagt das mit
 * `preventDefault` (Text im Editor, Seitenbaum, Tabs, Handschrift); was dann noch ankommt, entscheidet
 * `rechtsklickZiel`:
 *
 * - Browser: wo sein Menü etwas kann, das MarkdownCraft nicht kann. Eingabefelder und Codefelder (Rechtschreibung,
 *   Einsetzen), markierter Text außerhalb des Editors (Kopieren), Links, Bilder und Medien, eingebettete Seiten. Mit
 *   Umschalt bleibt es wie im Editor immer beim Browser, und mit dem Finger beim Gerät (langes Drücken).
 * - Seite: auf der Fläche der offenen Seite (Kopf, Ränder, Lesen) das Seitenmenü am Zeiger, dasselbe wie hinter den
 *   drei Punkten. Die Fläche trägt dafür `data-rechtsklick="seite"`.
 * - Keins: sonst (Dialoge, Leisten, Startseite). Dort gibt es nichts, was ein Menü an dieser Stelle tun könnte.
 */

/** Hier behält der Browser sein Menü (siehe oben). */
const BROWSER_MENUE =
  'input, textarea, select, iframe, [contenteditable="true"], .cm-editor, math-field, [data-eigenes-kontextmenue], a[href], img, video, audio';
/** Fläche, auf der der Rechtsklick das Seitenmenü öffnet. */
const SEITE = '[data-rechtsklick="seite"]';

export type RechtsklickZiel = 'browser' | 'seite' | 'keins';

export interface RechtsklickLage {
  /** Ein Menü der Stelle hat den Rechtsklick schon behandelt (`defaultPrevented`). */
  behandelt: boolean;
  umschalt: boolean;
  /** Langes Drücken mit dem Finger statt Maus oder Tastatur. */
  finger: boolean;
  /** Es ist Text markiert (außerhalb von Feldern). */
  textMarkiert: boolean;
}

/** Was ein Rechtsklick auf `ziel` zeigt; null, wenn schon ein Menü der Stelle ihn behandelt hat. */
export function rechtsklickZiel(ziel: Element | null, lage: RechtsklickLage): RechtsklickZiel | null {
  if (lage.behandelt) return null;
  if (lage.finger || lage.umschalt || lage.textMarkiert || ziel?.closest(BROWSER_MENUE)) return 'browser';
  return ziel?.closest(SEITE) ? 'seite' : 'keins';
}

/** Wo das Seitenmenü nach einem Rechtsklick steht (Zeiger); null, solange keins offen ist. */
export const rechtsklick = $state<{ ort: { x: number; y: number } | null }>({ ort: null });

/** Hört auf Rechtsklicks im Fenster; liefert die Abmeldung. */
export function rechtsklickAnbinden(fenster: Window): () => void {
  let finger = false;
  const zeiger = (e: PointerEvent) => (finger = e.pointerType === 'touch');
  const menue = (e: MouseEvent) => {
    const auswahl = fenster.getSelection();
    const ziel = rechtsklickZiel(e.target instanceof Element ? e.target : null, {
      behandelt: e.defaultPrevented,
      umschalt: e.shiftKey,
      finger: finger || (e as PointerEvent).pointerType === 'touch',
      textMarkiert: !!auswahl && !auswahl.isCollapsed && auswahl.toString().trim() !== '',
    });
    if (ziel === null || ziel === 'browser') return;
    e.preventDefault();
    rechtsklick.ort = ziel === 'seite' ? { x: e.clientX, y: e.clientY } : null;
  };
  fenster.addEventListener('pointerdown', zeiger, { capture: true, passive: true });
  fenster.addEventListener('contextmenu', menue);
  return () => {
    fenster.removeEventListener('pointerdown', zeiger, { capture: true });
    fenster.removeEventListener('contextmenu', menue);
  };
}
