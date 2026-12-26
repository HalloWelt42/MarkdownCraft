/**
 * Stimme zum Vorlesen: welche Stimme ohne eigene Wahl spricht, und wie gespeicherte Einstellungen aus der
 * Zeit vor gelesen werden.
 */
import { describe, expect, it } from 'vitest';
import { KATALOG_ERSATZ, sprachdienstLesen, stimmeAufloesen, type StimmEintrag } from '../src/sprache/einstellung';

const KATALOG: StimmEintrag[] = [
  { id: 'katalog:ryan', name: 'Ryan', bereich: 'katalog' },
  { id: 'katalog:serena', name: 'Serena', bereich: 'katalog' },
];
const EIGENE: StimmEintrag[] = [
  { id: 'a1', name: 'Erzähler', bereich: 'privat' },
  { id: 'z1', name: 'Zeit Stimme', bereich: 'privat' },
];

describe('stimmeAufloesen', () => {
  it('nimmt die gewählte Stimme, solange die Vertonung sie anbietet', () => {
    expect(stimmeAufloesen('katalog:serena', [...KATALOG, ...EIGENE])).toBe('katalog:serena');
  });

  it('ohne Wahl die eigene Zeit-Stimme, sonst die erste eigene', () => {
    expect(stimmeAufloesen('', [...KATALOG, ...EIGENE])).toBe('z1');
    expect(stimmeAufloesen('', [...KATALOG, EIGENE[0]])).toBe('a1');
  });

  it('eine verschwundene Wahl fällt auf die eigene Vorgabe zurück', () => {
    expect(stimmeAufloesen('weg', [...KATALOG, ...EIGENE])).toBe('z1');
  });

  it('ohne eigene Stimmen die Katalogstimme', () => {
    expect(stimmeAufloesen('', KATALOG)).toBe('katalog:ryan');
    expect(stimmeAufloesen('', null)).toBe(KATALOG_ERSATZ);
  });

  it('ohne Liste bleibt die Wahl stehen', () => {
    expect(stimmeAufloesen('a1', null)).toBe('a1');
  });
});

describe('sprachdienstLesen', () => {
  it('die frühere Vorgabe gilt nicht als Wahl, weitere Stimmen fallen weg', () => {
    const w = sprachdienstLesen({ stimme: 'katalog:ryan', weitereStimmen: ['katalog:serena'] });
    expect(w.stimme).toBe('');
    expect('weitereStimmen' in w).toBe(false);
  });

  it('eine echte Wahl bleibt, Ton aufheben ist ab Werk an', () => {
    const w = sprachdienstLesen({ stimme: 'z1' });
    expect(w.stimme).toBe('z1');
    expect(w.tonAufheben).toBe(true);
    expect(sprachdienstLesen({ tonAufheben: false }).tonAufheben).toBe(false);
  });
});
