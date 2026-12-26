/** Kalender erscheinen nur in der Übersicht, nie unter "Seiten". */
import { describe, expect, it } from 'vitest';
import type { Knoten } from '../src/kern/vertrag';
import { ohneKalender } from '../src/kern/seitenbaum';

const seite = (id: string, kinder: Knoten[] = []): Knoten => ({ id, art: 'seite', titel: id, datei: id, kinder });
const kalender = (id: string): Knoten => ({ id, art: 'seite', titel: id, ordner: id, kalender: true, kinder: [seite(`${id}/kalender.json`)] });

describe('ohneKalender', () => {
  it('nimmt Kalender auf jeder Ebene heraus', () => {
    const baum = [seite('A.md', [kalender('A/Kalender 2025'), seite('A/B.md')]), kalender('Kalender 2026'), seite('C.md')];
    const aus = ohneKalender(baum);
    expect(aus.map((k) => k.id)).toEqual(['A.md', 'C.md']);
    expect(aus[0]!.kinder.map((k) => k.id)).toEqual(['A/B.md']);
  });

  it('lässt einen Baum ohne Kalender unverändert (dieselben Objekte)', () => {
    const baum = [seite('A.md', [seite('A/B.md')]), seite('C.md')];
    expect(ohneKalender(baum)).toBe(baum);
  });

  it('gibt für den Kalender-Bereich nichts zurück', () => {
    expect(ohneKalender([kalender('Kalender 2026'), kalender('Kalender 2027')])).toEqual([]);
  });
});
