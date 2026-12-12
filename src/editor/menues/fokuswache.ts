/**
 * Fokuswache: Tippen mit dem Finger auf Menüs, Griffe, Leisten und Schalter holt die Bildschirmtastatur
 * nicht. Viele Aktionen setzen danach den Fokus zurück in den Editor (`editor.chain().focus()`); am Telefon öffnete
 * das jedes Mal die Tastatur. Liegt der Fokus beim Berühren nicht im Editor und trifft der Finger nicht den Text,
 * bleibt der Editor bis kurz nach dem Loslassen ohne Fokus. Wer in den Text tippt oder schon schreibt, merkt nichts.
 */
import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';

/** So lange nach dem Loslassen gilt die Sperre noch (Aktionen setzen den Fokus oft erst im nächsten Bild). */
export const FOKUSWACHE_NACHLAUF_MS = 600;

/** Trifft der Finger bearbeitbaren Text dieses Editors (nicht eine Insel wie Bild, Kästchen oder Knopf)? */
export function trifftText(view: EditorView, ziel: EventTarget | null): boolean {
  if (!(ziel instanceof Node) || !view.dom.contains(ziel)) return false;
  const el = ziel instanceof Element ? ziel : ziel.parentElement;
  const naechstes = el?.closest('[contenteditable]');
  return !!naechstes && naechstes.getAttribute('contenteditable') !== 'false';
}

export function fokuswacheAnbinden(view: EditorView, jetzt: () => number = () => performance.now()): () => void {
  const dom = view.dom as HTMLElement;
  let gedrueckt = false;
  let bis = 0;
  const gesperrt = () => gedrueckt || jetzt() < bis;

  const echterFokus = view.focus;
  const domFokus = Object.getOwnPropertyDescriptor(dom, 'focus');
  const domFokusFunktion = dom.focus;
  view.focus = () => {
    if (!gesperrt()) echterFokus.call(view);
  };
  dom.focus = (optionen?: FocusOptions) => {
    if (!gesperrt()) domFokusFunktion.call(dom, optionen);
  };

  const runter = (e: PointerEvent) => {
    if (e.pointerType !== 'touch') return;
    // Jede neue Berührung beendet den Nachlauf der vorigen: Wer gleich danach in den Text tippt, schreibt.
    bis = 0;
    gedrueckt = !view.hasFocus() && !trifftText(view, e.target);
  };
  const hoch = () => {
    if (!gedrueckt) return;
    gedrueckt = false;
    bis = jetzt() + FOKUSWACHE_NACHLAUF_MS;
  };
  // Holt sich das Gerät den Fokus doch (Tippen auf eine Insel im Text), gibt der Editor ihn gleich wieder ab.
  const fokusGekommen = () => {
    if (gesperrt()) dom.blur();
  };
  const abbau = new AbortController();
  const { signal } = abbau;
  document.addEventListener('pointerdown', runter, { capture: true, signal });
  document.addEventListener('pointerup', hoch, { capture: true, signal });
  document.addEventListener('pointercancel', hoch, { capture: true, signal });
  dom.addEventListener('focus', fokusGekommen, { signal });
  return () => {
    abbau.abort();
    view.focus = echterFokus;
    if (domFokus) Object.defineProperty(dom, 'focus', domFokus);
    else delete (dom as { focus?: unknown }).focus;
  };
}

export const Fokuswache = Extension.create({
  name: 'ktFokuswache',
  addProseMirrorPlugins() {
    return [new Plugin({ key: new PluginKey('ktFokuswache'), view: (view) => ({ destroy: fokuswacheAnbinden(view) }) })];
  },
});
