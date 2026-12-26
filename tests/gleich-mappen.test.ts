/**
 * Begriffe je Mappe in App und Sync-Dienst gleich. Die Fälle stehen in dienst/tests/gleich_mappen.json, die auch
 * pytest durchspielt (dienst/tests/test_begriffe_mappen.py): Kette der Mappen einer Seite, Spalte Mappe in der Datei,
 * gefundener Begriff je Name und Seite, Begriffslinks einer Seite für `seite_lesen`.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Aufloeser, mappenKette } from '../src/kern/begriffe/aufloesung';
import { BegriffeDatei } from '../src/kern/begriffe/tabelle';
import { findeWikiLinks } from '../src/kern/links';

interface Kennung {
  name: string;
  mappe: string;
}

const probe = JSON.parse(readFileSync('dienst/tests/gleich_mappen.json', 'utf-8')) as {
  ketten: { von: string | null; kette: string[] }[];
  datei: string;
  begriffe: Kennung[];
  finden: { von: string | null; name: string; begriff: Kennung | null }[];
  seiten: { pfad: string; text: string; links: { ziel: string; begriff: string; mappe: string }[] }[];
};

const begriffe = BegriffeDatei.lesen(probe.datei).liste();
const aufloeser = new Aufloeser({ begriffe, seiten: [], eintraege: [] });

describe('gemeinsame Probe Begriffe je Mappe', () => {
  it.each(probe.ketten)('Kette ab $von', ({ von, kette }) => {
    expect(mappenKette(von ?? undefined)).toEqual(kette);
  });

  it('liest die Spalte Mappe', () => {
    expect(begriffe.map((b) => ({ name: b.name, mappe: b.mappe }))).toEqual(probe.begriffe);
  });

  it.each(probe.finden)('$name auf $von', ({ von, name, begriff }) => {
    const b = aufloeser.begriff(name, mappenKette(von ?? undefined));
    expect(b ? { name: b.name, mappe: b.mappe } : null).toEqual(begriff);
  });

  it.each(probe.seiten)('Begriffslinks auf $pfad', ({ pfad, text, links }) => {
    const kette = mappenKette(pfad);
    const gesehen = new Set<string>();
    const funde: { ziel: string; begriff: string; mappe: string }[] = [];
    for (const f of findeWikiLinks(text)) {
      const seite = f.ziel.split('#')[0].trim();
      if (!seite || gesehen.has(f.ziel)) continue;
      gesehen.add(f.ziel);
      const b = aufloeser.begriff(seite, kette);
      if (b) funde.push({ ziel: f.ziel, begriff: b.name, mappe: b.mappe });
    }
    expect(funde).toEqual(links);
  });
});
