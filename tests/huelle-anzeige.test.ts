import { describe, expect, it } from 'vitest';
import { LEISTE_BREITE, leisteBreiteBegrenzen } from '../src/oberflaeche/zustand/anzeige.svelte';
import { T } from '../src/texte/huelle';

describe('Breite der Seitenleiste', () => {
  it('bleibt in den Grenzen', () => {
    expect(leisteBreiteBegrenzen(5)).toBe(LEISTE_BREITE.min);
    expect(leisteBreiteBegrenzen(99)).toBe(LEISTE_BREITE.max);
    expect(leisteBreiteBegrenzen(20)).toBe(20);
  });
});

describe('Texte zum Ziehen und Verschieben', () => {
  it('sagen, wo eine Seite landet', () => {
    expect(T.baum.ziehenUnter('Projekte')).toBe('Unter "Projekte"');
    expect(T.baum.ziehenNach('Notizen')).toBe('Nach "Notizen"');
    expect(T.baum.verschobenOben('A')).toBe('"A" liegt jetzt auf oberster Ebene');
    expect(T.baum.unterseitenAnzahl(1)).toBe('1 Unterseite');
    expect(T.baum.unterseitenAnzahl(3)).toBe('3 Unterseiten');
  });
});
