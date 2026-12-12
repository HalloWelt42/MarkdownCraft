/**
 *, Messung: Wie lange rechnet der Verlauf, wenn ein anderer Stand von außen kommt (`Verlauf.anpassen`, je
 * `blattSetzen` der Schreibfläche)? Gemessen an einer großen Notiz mit vollem Verlauf (`handschrift-verlauf-gross.ts`),
 * je Lauf mit frisch gelesenen Strichen wie nach einem Sync.
 *
 * Eine Zeit mit fester Schranke sagt unter Last nichts über den Code. Deshalb gehört die Messung nicht zur Prüfung, die
 * das Ausrollen sperrt, sondern in den eigenen Messlauf, der bewusst allein läuft:
 *
 *   npm run messen
 *
 * Dass der Verlauf dabei ganz bleibt, prüft tests/handschrift-verlauf-grosse-notiz.test.ts in jedem Lauf.
 */
import { describe, expect, it } from 'vitest';
import { GROSS, grosseNotiz, vonAussen } from './handschrift-verlauf-gross';

const LAEUFE = 15;
/** Ziel der Karte: unter 20 ms je Stand von außen bei dieser Größe (vorher rund 100 ms). */
const ZIEL_MS = 20;

const ms = (wert: number): string => `${wert.toFixed(1).replace('.', ',')} ms`;

function median(werte: number[]): number {
  const s = [...werte].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

describe('Messung: Verlauf bei einem Stand von außen', () => {
  it(`${GROSS.schritte} Schritte, ${GROSS.striche} Striche: anpassen unter ${ZIEL_MS} ms`, () => {
    const { blatt, verlauf } = grosseNotiz();
    const zeiten: number[] = [];
    for (let i = 0; i < LAEUFE; i++) {
      const neu = vonAussen(blatt);
      const start = performance.now();
      verlauf.anpassen(neu);
      zeiten.push(performance.now() - start);
    }
    console.info(
      `Verlauf.anpassen bei ${GROSS.schritte} Schritten und ${GROSS.striche} Strichen, ${LAEUFE} Läufe: ` +
        `Median ${ms(median(zeiten))}, schnellster ${ms(Math.min(...zeiten))}, langsamster ${ms(Math.max(...zeiten))}`,
    );
    expect(median(zeiten)).toBeLessThan(ZIEL_MS);
  }, 60_000);
});
