/**
 * Tastatur in der Karte "Eigenschaften". Steht der Fokus in der Karte und ist kein Entwurf offen, wirken
 * Mod+Z und Mod+Umschalt+Z auf den Verlauf des Editors (`verlauf.ts`), auf jedem Knopf der Karte. Verschwindet der
 * Knopf mit dem Fokus (Entfernen), bleibt der Fokus in der Karte.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf; die Karte braucht die Browser-Fassung.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { flushSync, mount, unmount } from 'svelte';
import EigenschaftenKarte from '../src/oberflaeche/seite/eigenschaften/EigenschaftenKarte.svelte';
import { arbeitsbereich } from '../src/kern/arbeitsbereich.svelte';
import { dokumente } from '../src/kern/dokument.svelte';
import { sitzung } from '../src/oberflaeche/zustand/sitzung.svelte';
import { vorspannFinden } from '../src/markdown/vorspann';

let text = '';
/** Bis die Karte nach der Änderung neu steht und den Fokus gesetzt hat. */
const takt = () => new Promise((fertig) => setTimeout(fertig, 0));
const undo = vi.fn();
const redo = vi.fn();

/** Editor wie im Vertrag, soweit die Karte ihn braucht: Text, Vorspann setzen, Verlauf. */
const editor = {
  markdown: () => text,
  setzeVorspann: (vorspann: string) => {
    text = vorspann + text.slice(vorspannFinden(text)?.laenge ?? 0);
  },
  setzeMarkdown: (neu: string) => {
    text = neu;
  },
  tiptap: { commands: { undo, redo } },
};

let instanz: ReturnType<typeof mount> | null = null;
const vorher = { bereich: arbeitsbereich.zustand.bereich, editor: sitzung.editor, ansicht: sitzung.ansicht };

function karte(anfang: string): void {
  text = anfang;
  dokumente.zustand.aktuell = { pfad: 'Rezept.md', titel: 'Rezept', text, zustand: 'gespeichert', nurQuelltext: false, art: 'markdown' };
  instanz = mount(EigenschaftenKarte, { target: document.body });
  flushSync();
}

function taste(ziel: Element, key: string, umschalt = false): KeyboardEvent {
  const e = new KeyboardEvent('keydown', { key, ctrlKey: true, metaKey: true, shiftKey: umschalt, bubbles: true, cancelable: true });
  ziel.dispatchEvent(e);
  return e;
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    disconnect() {}
  });
  undo.mockClear();
  redo.mockClear();
  arbeitsbereich.zustand.bereich = { id: 'notizen', faehigkeiten: { schreiben: true } } as never;
  sitzung.editor = editor as never;
  sitzung.ansicht = 'bearbeiten';
});
afterEach(() => {
  if (instanz) unmount(instanz);
  instanz = null;
  dokumente.zustand.aktuell = null;
  arbeitsbereich.zustand.bereich = vorher.bereich;
  sitzung.editor = vorher.editor;
  sitzung.ansicht = vorher.ansicht;
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe('Karte Eigenschaften mit der Tastatur', () => {
  it('Mod+Z und Mod+Umschalt+Z wirken auf "Eigenschaft hinzufügen"', () => {
    karte('---\nstatus: offen\n---\n# Rezept\n');
    const hinzu = document.querySelector<HTMLButtonElement>('section button.hinzu')!;
    expect(taste(hinzu, 'z').defaultPrevented).toBe(true);
    expect(undo).toHaveBeenCalledTimes(1);
    taste(hinzu, 'z', true);
    expect(redo).toHaveBeenCalledTimes(1);
  });

  it('Mod+Z wirkt auch auf "Eigenschaft hinzufügen" ohne Karte und auf dem Weg in den Quelltext', () => {
    karte('# Rezept\n');
    taste(document.querySelector('button.hinzu.allein')!, 'z');
    expect(undo).toHaveBeenCalledTimes(1);
    unmount(instanz!);
    karte('---\nort:\n  stadt: Musterstadt\n---\n# Rezept\n');
    taste(document.querySelector('button.quelltext')!, 'z');
    expect(undo).toHaveBeenCalledTimes(2);
  });

  it('nach dem Entfernen einer Eigenschaft bleibt der Fokus in der Karte, und Mod+Z nimmt es zurück', async () => {
    karte('---\nstatus: offen\nportionen: 8\n---\n# Rezept\n');
    const weg = document.querySelector<HTMLButtonElement>(`button[aria-label='"status" entfernen']`)!;
    weg.focus();
    weg.click();
    await takt();
    expect(text).toBe('---\nportionen: 8\n---\n# Rezept\n');
    const hinzu = document.querySelector('section button.hinzu');
    expect(document.activeElement).toBe(hinzu);
    taste(document.activeElement!, 'z');
    expect(undo).toHaveBeenCalledTimes(1);
  });

  it('auch nach dem Entfernen der letzten Eigenschaft, wenn die Karte verschwindet', async () => {
    karte('---\nstatus: offen\n---\n# Rezept\n');
    const weg = document.querySelector<HTMLButtonElement>(`button[aria-label='"status" entfernen']`)!;
    weg.focus();
    weg.click();
    await takt();
    expect(text).toBe('# Rezept\n');
    expect(document.activeElement).toBe(document.querySelector('button.hinzu.allein'));
  });

  it('nach dem Entfernen des letzten Eintrags einer Liste steht der Fokus auf ihrem "+"', async () => {
    karte('---\nzutaten: [Äpfel, Mehl]\n---\n# Rezept\n');
    const weg = document.querySelector<HTMLButtonElement>(`button[aria-label='"Mehl" entfernen']`)!;
    weg.focus();
    weg.click();
    await takt();
    expect(text).toBe('---\nzutaten: [Äpfel]\n---\n# Rezept\n');
    expect(document.activeElement).toBe(document.querySelector(`button[aria-label='Eintrag zu "zutaten" hinzufügen']`));
  });

  it('wer mit der Maus entfernt und den Fokus anderswo hat, behält ihn dort', async () => {
    karte('---\nstatus: offen\nportionen: 8\n---\n# Rezept\n');
    const anderswo = document.createElement('textarea');
    document.body.append(anderswo);
    anderswo.focus();
    document.querySelector<HTMLButtonElement>(`button[aria-label='"status" entfernen']`)!.click();
    await takt();
    expect(document.activeElement).toBe(anderswo);
  });
});
