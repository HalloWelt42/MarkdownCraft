/**
 * Seitenwechsel bei offenem Schreibfeld. Öffnet man eine andere Seite, baut die Hülle den Editor der alten
 * Seite ab (EditorFlaeche: abmelden, zerstören), bevor das Schreibfeld zur neuen Seite wechselt oder zugeht. Dabei gibt
 * das Feld dem alten Editor die Bildschirmtastatur zurück. Ein abgebauter Editor nimmt das hin: Brach der Abbau mit
 * einer Ausnahme ab, erschien die neue Seite nicht (Kopf der alten Seite, leere Fläche ohne Editor, bis zum Neuladen).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf; mount braucht die Browser-Fassung.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { erstelleEditor } from '../src/editor';
import type { MarkdownCraftEditor } from '../src/editor/vertrag';
import { kontext } from './bloecke-hilfe';

const offen: MarkdownCraftEditor[] = [];
afterEach(() => offen.splice(0).forEach((e) => e.zerstoeren()));

/** Editor wie in EditorFlaeche; `abbauen` zerstört ihn wie deren Abbau (nur einmal). */
function editor(markdown: string): { e: MarkdownCraftEditor; abbauen: () => void } {
  const ziel = document.createElement('div');
  document.body.append(ziel);
  const e = erstelleEditor(ziel, markdown, kontext);
  offen.push(e);
  return {
    e,
    abbauen: () => {
      offen.splice(offen.indexOf(e), 1);
      e.zerstoeren();
    },
  };
}

const eingabeart = (e: MarkdownCraftEditor) => e.tiptap.view.dom.getAttribute('inputmode');

describe('Schreibfeld und Seitenwechsel', () => {
  it('ein abgebauter Editor nimmt die Tastaturart hin', () => {
    const { e, abbauen } = editor('Text\n');
    e.setzeTastatur!('keine');
    expect(eingabeart(e)).toBe('none');
    abbauen();
    expect(() => e.setzeTastatur!('fliesstext')).not.toThrow();
  });

  it('der Editor der alten Seite geht vor dem Feld: kein Abbruch, der Editor der neuen Seite bekommt das Feld', async () => {
    // Das Feld misst Breite und Werkzeuge (bind:clientWidth); jsdom kennt keinen ResizeObserver.
    vi.stubGlobal('ResizeObserver', class {
      observe() {}
      unobserve() {}
      disconnect() {}
    });
    const { mount, unmount, flushSync } = await import('svelte');
    const Schreibfeld = (await import('../src/oberflaeche/seite/Schreibfeld.svelte')).default;
    const { sitzung } = await import('../src/oberflaeche/zustand/sitzung.svelte');
    const alt = editor('# Einkauf\n\nErste Zeile.\n');
    sitzung.editor = alt.e;
    const ziel = document.createElement('div');
    document.body.append(ziel);
    const feld = mount(Schreibfeld, { target: ziel });
    try {
      flushSync();
      expect(eingabeart(alt.e)).toBe('none');
      // Abbau der alten Seite wie in EditorFlaeche: abmelden, zerstören; danach baut die neue Seite ihren Editor.
      sitzung.editor = null;
      alt.abbauen();
      expect(() => flushSync()).not.toThrow();
      const neu = editor('# Zweite\n\nNichts hier.\n');
      sitzung.editor = neu.e;
      flushSync();
      expect(eingabeart(neu.e)).toBe('none');
      // Geht das Feld zu, nachdem auch dieser Editor abgebaut ist (Wechsel zu einer Notiz, Begriffe): ebenso.
      sitzung.editor = null;
      neu.abbauen();
    } finally {
      expect(() => unmount(feld)).not.toThrow();
      sitzung.editor = null;
      vi.unstubAllGlobals();
    }
  });
});
