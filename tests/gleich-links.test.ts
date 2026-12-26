/**
 * Links nach einem Umzug anpassen, in App und Sync-Dienst gleich. Die Fälle stehen in
 * dienst/tests/gleich_links.json, die auch pytest durchspielt (dienst/tests/test_links.py).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { linksAnpassen } from '../src/kern/links';
import { pfadNachHandlung } from '../src/kern/seitenpfade';

interface Fall {
  name: string;
  alt: string;
  neu: string;
  schritte: { alt: string; neu: string; seite_mit_datei?: boolean }[];
  text: string;
  erwartet: string;
  anzahl: number;
}

const probe = JSON.parse(readFileSync('dienst/tests/gleich_links.json', 'utf-8')) as { faelle: Fall[] };

describe('gemeinsame Probe Links nach einem Umzug', () => {
  it.each(probe.faelle)('$name', (fall) => {
    const schritte = fall.schritte.map((s) => ({ alt: s.alt, neu: s.neu, seiteMitDatei: s.seite_mit_datei }));
    const r = linksAnpassen(fall.text, { altBasis: fall.alt, neuBasis: fall.neu, umzug: (p) => pfadNachHandlung(p, schritte) });
    expect([r.text, r.anzahl]).toEqual([fall.erwartet, fall.anzahl]);
  });
});
