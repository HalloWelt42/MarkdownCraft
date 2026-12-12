import { afterEach, describe, expect, it, vi } from 'vitest';
import { editorMit } from './bloecke-hilfe';
import { RandAnsicht } from '../src/editor/erweiterungen/bloecke/tabelle/rand';

/** Zeigerereignis ohne PointerEvent (jsdom kennt es nicht vollständig). */
function zeiger(art: string, werte: Record<string, unknown> = {}): Event {
  const e = new MouseEvent(art, { bubbles: true, cancelable: true, button: 0, clientX: 100, clientY: 100 });
  for (const [k, v] of Object.entries({ pointerId: 1, pointerType: 'mouse', ...werte })) Object.defineProperty(e, k, { value: v });
  return e;
}

function aufbau() {
  // jsdom hat keine Zeigerbindung
  HTMLElement.prototype.setPointerCapture ??= vi.fn();
  HTMLElement.prototype.hasPointerCapture ??= vi.fn(() => false);
  HTMLElement.prototype.releasePointerCapture ??= vi.fn();
  const editor = editorMit('| a | b |\n| - | - |\n| 1 | 2 |');
  document.body.append(editor.view.dom);
  const tabelle = editor.view.dom.querySelector('table') as HTMLTableElement;
  let tabellePos = -1;
  editor.state.doc.descendants((n, p) => (n.type.name === 'table' ? ((tabellePos = p), false) : true));
  const ziehen: boolean[] = [];
  const abbau = new AbortController();
  const rand = new RandAnsicht(editor, (aktiv) => ziehen.push(aktiv), { betreten: () => {}, verlassen: () => {} }, abbau.signal);
  rand.zeigen({ tabelle, tabellePos, zelle: { zeile: 0, spalte: 0 } });
  // Der Editor bringt schon einen eigenen Rand mit; geprüft wird der hier angelegte (der zuletzt eingehängte).
  const ecke = [...document.querySelectorAll<HTMLElement>('.kt-tabelle-rand.ecke')].at(-1)!;
  return { editor, abbau, ecke, ziehen, vorher: editor.getMarkdown() };
}

const vorschau = () => document.querySelector('.kt-tabelle-groesse-vorschau');

describe('Ecke der Tabelle: verlorener Zeiger lässt keine Vorschau stehen', () => {
  afterEach(() => document.body.replaceChildren());

  for (const [fall, ausloeser] of [
    ['Zeiger verloren', (ecke: HTMLElement) => ecke.dispatchEvent(zeiger('lostpointercapture'))],
    ['Fenster verliert den Fokus', () => window.dispatchEvent(new Event('blur'))],
    ['Maus bewegt sich ohne gedrückte Taste', (ecke: HTMLElement) => ecke.dispatchEvent(zeiger('pointermove', { buttons: 0 }))],
  ] as const) {
    it(fall, () => {
      const { editor, abbau, ecke, ziehen, vorher } = aufbau();
      ecke.dispatchEvent(zeiger('pointerdown', { buttons: 1 }));
      expect(vorschau()).not.toBeNull();
      ausloeser(ecke);
      expect(vorschau()).toBeNull();
      expect(ziehen).toEqual([true, false]);
      expect(editor.getMarkdown()).toBe(vorher);
      abbau.abort();
      editor.destroy();
    });
  }

  it('Loslassen beendet den Zug wie bisher, ein späterer Verlust des Zeigers ändert nichts', () => {
    const { editor, abbau, ecke, ziehen } = aufbau();
    ecke.dispatchEvent(zeiger('pointerdown', { buttons: 1 }));
    ecke.dispatchEvent(zeiger('pointerup'));
    ecke.dispatchEvent(zeiger('lostpointercapture'));
    expect(vorschau()).toBeNull();
    expect(ziehen).toEqual([true, false]);
    abbau.abort();
    editor.destroy();
  });
});
