/**
 * `.klartext/umzuege.json` und die Reihenfolge nach einem Umzug, in App und Sync-Dienst gleich. Die Fälle
 * stehen in dienst/tests/gleich_umzuege.json (auch dienst/tests/test_umzuege.py). Dazu, wie eine alte Adresse den
 * gemerkten Umzügen folgt.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Umzug } from '../src/kern/ereignisse';
import { reihenfolgeText, reihenfolgeUmziehen } from '../src/kern/seitenbaum';
import { pfadNachHandlung } from '../src/kern/seitenpfade';
import { umzuegeAnhaengen, umzuegeLesen, umzuegeText } from '../src/kern/umzuege';
import { pfadNachUmzuegen } from '../src/oberflaeche/logik/pfade';

type S = { alt: string; neu: string; seite_mit_datei?: boolean };
const alsUmzug = (s: S): Umzug => ({ alt: s.alt, neu: s.neu, ...(s.seite_mit_datei ? { seiteMitDatei: true } : {}) });

const probe = JSON.parse(readFileSync('dienst/tests/gleich_umzuege.json', 'utf-8')) as {
  lesen: { text: string; erwartet: Umzug[] }[];
  anhaengen: { liste: S[]; neue: S[]; hoechstens: number; erwartet: Umzug[]; text: string }[];
  reihenfolge: { rf: Record<string, string[]>; schritte: S[]; erwartet: Record<string, string[]>; text: string }[];
};

describe('gemeinsame Probe gemerkte Umzüge', () => {
  it.each(probe.lesen)('liest "$text"', (fall) => {
    expect(umzuegeLesen(fall.text)).toEqual(fall.erwartet);
  });

  it.each(probe.anhaengen)('hängt an ($hoechstens)', (fall) => {
    const liste = umzuegeAnhaengen(fall.liste.map(alsUmzug), fall.neue.map(alsUmzug), fall.hoechstens);
    expect(liste).toEqual(fall.erwartet);
    expect(umzuegeText(liste)).toBe(fall.text);
  });

  it.each(probe.reihenfolge)('Reihenfolge nach Umzug', (fall) => {
    const neu = reihenfolgeUmziehen(fall.rf, (p) => pfadNachHandlung(p, fall.schritte.map(alsUmzug)));
    expect(neu).toEqual(fall.erwartet);
    expect(reihenfolgeText(neu)).toBe(fall.text);
  });
});

describe('alte Adressen folgen den gemerkten Umzügen', () => {
  const liste = umzuegeLesen(
    umzuegeText([
      { alt: 'Astrax/Handelsrouten.md', neu: 'Astrax/Fernhandel.md' },
      { alt: 'Astrax.md', neu: 'Spiele.md' },
      { alt: 'Astrax', neu: 'Spiele', seiteMitDatei: true },
      { alt: 'Rezepte', neu: 'Küche/Rezepte' },
    ]),
  );

  it('über mehrere Umzüge hinweg, mit dem Ordner der Seite', () => {
    expect(pfadNachUmzuegen('Astrax/Handelsrouten.md', liste)).toBe('Spiele/Fernhandel.md');
    expect(pfadNachUmzuegen('Astrax.md', liste)).toBe('Spiele.md');
    expect(pfadNachUmzuegen('Rezepte.md', liste)).toBe('Küche/Rezepte.md');
    expect(pfadNachUmzuegen('Andere.md', liste)).toBe('Andere.md');
  });
});
