/**
 * Titel, Symbol und Schlagwörter liest die App (`seitenFelderLesen`, src/markdown/eigenschaften.ts) und der
 * Sync-Dienst (dienst/markdowncraft_sync/seiten/vorspann.py) nach derselben Regel. Beide prüfen dieselben Fälle in
 * dienst/tests/gleich_vorspann.json, der Dienst in tests/test_vorspann.py. Nach einer gewollten Änderung der Regel
 * schreibt `SCHREIBEN=1 npx vitest run tests/gleich-vorspann.test.ts` die Erwartungen neu; danach muss der Dienst sie
 * wieder treffen.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { env } from 'node:process';
import { describe, expect, it } from 'vitest';
import { seitenMeta } from '../src/kern/seitenbaum';

interface Fall {
  eingabe: string;
  titel?: string;
  symbol?: string;
  schlagwoerter?: string[];
}

const DATEI = 'dienst/tests/gleich_vorspann.json';
const probe = JSON.parse(readFileSync(DATEI, 'utf-8')) as { hinweis: string; faelle: Fall[] };

/** Was die App liest, in der Form der Falldatei. */
function gelesen(eingabe: string): Fall {
  const meta = seitenMeta(eingabe);
  return { eingabe, ...(meta.titel ? { titel: meta.titel } : {}), ...(meta.symbol ? { symbol: meta.symbol } : {}), schlagwoerter: meta.schlagwoerter };
}

describe('Vorspann: dieselbe Regel in App und Dienst', () => {
  if (env.SCHREIBEN) {
    it('schreibt die Erwartungen', () => {
      probe.faelle = probe.faelle.map((f) => gelesen(f.eingabe));
      writeFileSync(DATEI, `${JSON.stringify(probe, null, 1)}\n`);
    });
    return;
  }

  it.each(probe.faelle.map((f) => [JSON.stringify(f.eingabe).slice(0, 60), f] as const))('%s', (_, fall) => {
    expect(gelesen(fall.eingabe)).toEqual(fall);
  });
});
