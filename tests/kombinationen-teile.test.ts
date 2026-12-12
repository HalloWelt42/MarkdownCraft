/**
 * Die Kombinationstests mit Ansicht laufen in Teilen (tests/kombinationen-auswahl.ts). Hier steht der
 * Beweis, dass dabei nichts verloren geht: Jede Kombination der Auswahl gehört genau einem Block eines Teils, und jede
 * Familie hat für jeden Teil genau eine Datei, die diesen Teil prüft.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AUSWAHL, auswahlDesTeils, BLOCK, bloeckeDesTeils, TEILE } from './kombinationen-auswahl';

const teile = Array.from({ length: TEILE }, (_, i) => i + 1);

/** Familien: Dateimuster und der Aufruf, mit dem eine Datei ihren Teil anmeldet. */
const FAMILIEN = [
  { name: 'kombinationen-editor-*.test.ts', datei: /^kombinationen-editor-(\d+)\.test\.ts$/, aufruf: /^kombinationenImEditor\((\d+)\);$/gm },
  { name: 'kombinationen-druck-*.test.ts', datei: /^kombinationen-druck-(\d+)\.test\.ts$/, aufruf: /^kombinationenImDruck\((\d+)\);$/gm },
];

describe(`Teile der Kombinationen mit Ansicht (${AUSWAHL.length} in ${TEILE} Teilen)`, () => {
  it('die Auswahl hat keine Doppel', () => {
    expect(AUSWAHL.length).toBeGreaterThan(TEILE);
    expect(new Set(AUSWAHL.map((k) => k.name)).size).toBe(AUSWAHL.length);
  });

  it('jede Kombination gehört genau einem Block eines Teils, die Teile sind fast gleich groß', () => {
    const verteilt = teile.flatMap((t) => bloeckeDesTeils(t).flat());
    const namen = (liste: readonly { name: string }[]) => liste.map((k) => k.name).sort();
    expect(verteilt.length).toBe(AUSWAHL.length);
    expect(namen(verteilt)).toEqual(namen(AUSWAHL));
    const groessen = teile.map((t) => auswahlDesTeils(t).length);
    expect(Math.max(...groessen) - Math.min(...groessen)).toBeLessThanOrEqual(1);
    for (const t of teile) expect(bloeckeDesTeils(t).every((b) => b.length > 0 && b.length <= BLOCK), `Teil ${t}`).toBe(true);
    expect(() => auswahlDesTeils(0)).toThrow();
    expect(() => auswahlDesTeils(TEILE + 1)).toThrow();
  });

  it.each(FAMILIEN.map((f) => [f.name, f] as const))('%s: je Teil genau eine Datei, die ihn prüft', (_, familie) => {
    const dateien = readdirSync('tests').filter((d) => familie.datei.test(d));
    const geprueft = dateien.map((d) => {
      const aufrufe = [...readFileSync(`tests/${d}`, 'utf-8').matchAll(familie.aufruf)].map((m) => Number(m[1]));
      expect(aufrufe, d).toEqual([Number(familie.datei.exec(d)![1])]);
      return aufrufe[0];
    });
    expect(geprueft.sort((a, b) => a - b)).toEqual(teile);
  });
});
