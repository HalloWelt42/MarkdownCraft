import { describe, expect, it } from 'vitest';
import { kuerzen } from '../src/oberflaeche/logik/breadcrumbs';

describe('Breadcrumbs kürzen', () => {
  it('lässt bis drei Glieder stehen', () => {
    expect(kuerzen(['A', 'B', 'C'])).toEqual([
      { art: 'glied', wert: 'A' },
      { art: 'glied', wert: 'B' },
      { art: 'glied', wert: 'C' },
    ]);
  });

  it('kürzt ab vier Ebenen auf erstes, Menü und letztes', () => {
    expect(kuerzen(['A', 'B', 'C', 'D'])).toEqual([
      { art: 'glied', wert: 'A' },
      { art: 'verborgen', werte: ['B', 'C'] },
      { art: 'glied', wert: 'D' },
    ]);
  });

  it('behält bei größerer Grenze mehr hintere Glieder', () => {
    const teile = kuerzen(['A', 'B', 'C', 'D', 'E', 'F'], 4);
    expect(teile).toEqual([
      { art: 'glied', wert: 'A' },
      { art: 'verborgen', werte: ['B', 'C', 'D'] },
      { art: 'glied', wert: 'E' },
      { art: 'glied', wert: 'F' },
    ]);
  });

  it('zeigt auf schmalen Fenstern nur das letzte Glied und das Menü', () => {
    expect(kuerzen(['A', 'B', 'C'], 1)).toEqual([
      { art: 'verborgen', werte: ['A', 'B'] },
      { art: 'glied', wert: 'C' },
    ]);
    expect(kuerzen(['A'], 1)).toEqual([{ art: 'glied', wert: 'A' }]);
    // Engster Kopf: nur das letzte Glied, ohne Auswahlmenü.
    expect(kuerzen(['A', 'B', 'C'], 0)).toEqual([{ art: 'glied', wert: 'C' }]);
    expect(kuerzen([], 0)).toEqual([]);
  });

  it('kommt mit leerem Pfad zurecht', () => {
    expect(kuerzen([])).toEqual([]);
  });
});
