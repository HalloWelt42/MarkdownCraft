/**
 * Kommt ein Stand von außen in eine große Notiz mit vollem Verlauf (`handschrift-verlauf-gross.ts`), immer
 * wieder mit frisch gelesenen Strichen wie nach einem Sync, bleibt der Verlauf ganz: Jeder Schritt lässt sich
 * zurücknehmen und wiederholen, der fremde Strich bleibt. Die Zeit dafür misst der eigene Messlauf
 * (tests/handschrift-verlauf-anpassen.messung.ts, `npm run messen`).
 */
import { describe, expect, it } from 'vitest';
import { GROSS, grosseNotiz, vonAussen } from './handschrift-verlauf-gross';

/** So oft kommt ein Stand von außen, bevor der Verlauf geprüft wird; jeder mit neuen Gegenständen. */
const STAENDE = 3;

describe('Große Notiz: Verlauf bei Ständen von außen', () => {
  it(`${GROSS.schritte} Schritte, ${GROSS.striche} Striche: nach ${STAENDE} Ständen von außen bleibt der Verlauf ganz`, () => {
    const { blatt, verlauf } = grosseNotiz();
    expect(blatt.striche).toHaveLength(GROSS.striche);
    let neu = blatt;
    for (let i = 0; i < STAENDE; i++) {
      neu = vonAussen(blatt);
      verlauf.anpassen(neu);
    }
    let vor = 0;
    while (verlauf.wiederholen(neu)) vor++;
    let zurueck = 0;
    while (verlauf.rueckgaengig(neu)) zurueck++;
    expect([zurueck, vor]).toEqual([GROSS.schritte, GROSS.zurueckgenommen]);
    expect(neu.striche.map((s) => s.id).filter((id) => !id.startsWith('s-geladen-'))).toEqual(['s-fremd']);
  });
});
