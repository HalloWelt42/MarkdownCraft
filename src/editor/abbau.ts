/**
 * Abbau über Signale: Jede Ansicht hält einen AbortController, ihr destroy ruft nur abort().
 * Was die Ansicht anmeldet (Listener an document und window, Beobachter, schwebende Menüs,
 * laufende Aufträge), hängt am Signal und räumt sich beim Abbruch selbst ab. So gibt es keine
 * Liste von Hand, die beim nächsten Menü vergessen werden kann.
 */
import type { Editor } from '@tiptap/core';

/**
 * Führt `aufraeumen` aus, sobald `signal` abbricht, sofort, wenn es schon abgebrochen ist.
 * `solange` beendet die Bindung vorher (etwa wenn das Menü von selbst schließt), damit der Rückruf
 * nicht am langlebigen Signal hängen bleibt.
 */
export function beimAbbau(signal: AbortSignal | undefined, aufraeumen: () => void, solange?: AbortSignal): void {
  if (!signal) return;
  if (signal.aborted) {
    aufraeumen();
    return;
  }
  signal.addEventListener('abort', aufraeumen, { once: true, signal: solange });
}

/**
 * Eigener Controller, der mit `eltern` abbricht, aber auch allein abbrechen darf (ein Auftrag,
 * ein offenes Menü). Bricht er allein ab, löst er seine Bindung an die Eltern.
 */
export function abgeleitet(eltern: AbortSignal | undefined): AbortController {
  const kind = new AbortController();
  beimAbbau(eltern, () => kind.abort(), kind.signal);
  return kind;
}

/**
 * Zeitgeber am Signal: `rueckruf` läuft nach `ms`, außer `signal` bricht vorher ab. Ein ausstehender Zeitgeber hielte
 * sonst den abgebauten Besitzer und liefe danach gegen ihn.
 */
export function spaeter(signal: AbortSignal, rueckruf: () => void, ms = 0): void {
  if (signal.aborted) return;
  const gelaufen = new AbortController();
  const uhr = setTimeout(() => {
    gelaufen.abort();
    rueckruf();
  }, ms);
  beimAbbau(signal, () => clearTimeout(uhr), gelaufen.signal);
}

const editorAbbau = new WeakMap<Editor, AbortController>();

/**
 * Signal des Editors: bricht ab, sobald der Editor abgebaut wird. Für Schwebendes, das nicht an
 * einer Ansicht hängt (Einfüge-Raster, Link-Fenster). Tiptap meldet `destroy`, bevor die Ansichten
 * abgebaut werden; `editorAbbauen` bricht schon vorher ab, am Anfang von `zerstoeren()`.
 */
export function editorSignal(editor: Editor): AbortSignal {
  let controller = editorAbbau.get(editor);
  if (!controller) {
    const neu = new AbortController();
    controller = neu;
    editorAbbau.set(editor, neu);
    if (editor.isDestroyed) neu.abort();
    else editor.on('destroy', () => neu.abort());
  }
  return controller.signal;
}

/** Bricht das Signal des Editors ab; erster Schritt seines Abbaus. */
export function editorAbbauen(editor: Editor): void {
  const controller = editorAbbau.get(editor);
  if (controller) controller.abort();
  else editorAbbau.set(editor, abgebrochen());
}

function abgebrochen(): AbortController {
  const controller = new AbortController();
  controller.abort();
  return controller;
}
