/**
 * Zustandswechsel des Editors: Ein Effekt, der den Editor ändert und damit `editorGeaendert` auslöst (so setzt
 * EditorFlaeche den Modus), läuft genau einmal und nicht endlos; wer `editorStand` liest, fragt trotzdem neu.
 */
import { flushSync } from 'svelte';
import { describe, expect, it } from 'vitest';
import { sitzung } from '../src/oberflaeche/zustand/sitzung.svelte';

describe('sitzung.editorGeaendert', () => {
  it('ein Effekt, der den Editor-Zustand meldet, läuft nicht endlos', () => {
    let laeufe = 0;
    let gelesen = -1;
    const ende = $effect.root(() => {
      $effect(() => {
        void sitzung.ansicht;
        laeufe++;
        sitzung.editorGeaendert();
      });
      $effect(() => {
        gelesen = sitzung.editorStand;
      });
    });
    try {
      flushSync();
      expect(laeufe).toBe(1);
      const vorher = sitzung.editorStand;
      sitzung.editorGeaendert();
      flushSync();
      expect(gelesen).toBe(vorher + 1);
      expect(laeufe).toBe(1);
    } finally {
      ende();
    }
  });
});
