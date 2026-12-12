/**
 * Esc in einer schwebenden Fläche, deren Anker aus dem Menüzustand des Aufrufers kommt
 * (`anker={menue.anker}` in `{#if menue}`). Das Schließen leert den Zustand; danach darf die Fläche den Anker nicht mehr
 * lesen, sonst wirft sie ("reading 'anker'") und der Fokus kommt nicht zum Knopf zurück.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf; die Fläche braucht die Browser-Fassung.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { createRawSnippet, mount, unmount } from 'svelte';
import Schwebend from '../src/oberflaeche/bausteine/Schwebend.svelte';

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    disconnect() {}
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe('Esc in einer schwebenden Fläche', () => {
  it('schließt, wirft nicht und gibt den Fokus an den Anker zurück, auch wenn der Anker mit dem Menü verschwindet', async () => {
    const anker = document.createElement('button');
    document.body.append(anker);
    // Wie der Menüzustand eines Aufrufers: Nach dem Schließen gibt es kein Menü und damit keinen Anker mehr.
    let menue: { anker: HTMLElement } | null = { anker };
    const geschlossen = vi.fn(() => {
      menue = null;
    });
    const fehler: unknown[] = [];
    const fehlerMerken = (e: ErrorEvent) => {
      fehler.push(e.error);
      e.preventDefault();
    };
    window.addEventListener('error', fehlerMerken);
    const inhalt = createRawSnippet(() => ({ render: () => '<button class="kt-menue-eintrag">Eintrag</button>' }));
    const instanz = mount(Schwebend, {
      target: document.body,
      props: {
        get anker() {
          return menue!.anker;
        },
        onschliessen: geschlossen,
        children: inhalt,
      },
    });
    try {
      // Platzieren und erster Eintrag mit Fokus kommen nach einigen Takten.
      const flaeche = document.querySelector<HTMLElement>('.kt-schwebend')!;
      await vi.waitFor(() => expect(flaeche.contains(document.activeElement)).toBe(true));
      const taste = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
      document.activeElement!.dispatchEvent(taste);
      expect(geschlossen).toHaveBeenCalledTimes(1);
      expect(taste.defaultPrevented).toBe(true);
      expect(fehler).toEqual([]);
      expect(document.activeElement).toBe(anker);
    } finally {
      window.removeEventListener('error', fehlerMerken);
      void unmount(instanz);
    }
  });
});
