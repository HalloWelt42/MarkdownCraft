import { describe, expect, it } from 'vitest';
import { Verlauf, istVerlaufsZustand } from '../src/oberflaeche/logik/verlauf';

describe('Verlauf Zurück und Vor (Stelle im Browser-Verlauf)', () => {
  it('geht zurück und vor wie im Browser', () => {
    const v = new Verlauf();
    expect(v.beginnen(null)).toEqual({ kt: 0 });
    v.geschoben();
    v.geschoben();
    expect(v.stelle).toBe(2);
    expect(v.kannVor).toBe(false);
    v.gesprungen({ kt: 1 });
    expect(v.kannZurueck).toBe(true);
    expect(v.kannVor).toBe(true);
    v.gesprungen({ kt: 0 });
    expect(v.kannZurueck).toBe(false);
  });

  it('verwirft den Vor-Teil bei neuem Eintrag', () => {
    const v = new Verlauf();
    v.beginnen(undefined);
    v.geschoben();
    v.geschoben();
    v.gesprungen({ kt: 0 });
    expect(v.geschoben()).toEqual({ kt: 1 });
    expect(v.kannVor).toBe(false);
  });

  it('übernimmt nach Neuladen die Stelle des Eintrags', () => {
    const v = new Verlauf();
    expect(v.beginnen({ kt: 4 })).toEqual({ kt: 4 });
    expect(v.kannZurueck).toBe(true);
    expect(v.kannVor).toBe(false);
    v.gesprungen({ kt: 3 });
    expect(v.kannVor).toBe(true);
  });

  it('übergeht fremde Zustände', () => {
    const v = new Verlauf();
    v.beginnen({ anders: true });
    v.gesprungen('quatsch');
    expect(v.stelle).toBe(0);
    expect(istVerlaufsZustand({ kt: 1 })).toBe(true);
    expect(istVerlaufsZustand({ kt: '1' })).toBe(false);
  });
});
