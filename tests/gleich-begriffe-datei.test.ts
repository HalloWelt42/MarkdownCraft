/**
 * Begriffsdatei schreiben, Ziele und Mappen nach einem Umzug, in App und Sync-Dienst gleich. Die Fälle stehen
 * in dienst/tests/gleich_begriffe_datei.json (auch dienst/tests/test_begriffe_datei.py).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { neueMappe, neuesBegriffZiel } from '../src/kern/begriffe/dienst.svelte';
import { BegriffeDatei } from '../src/kern/begriffe/tabelle';
import type { Begriff } from '../src/kern/vertrag';
import { pfadNachHandlung } from '../src/kern/seitenpfade';

type Schritt = { alt: string; neu: string; seite_mit_datei?: boolean };
type Op = { art: 'anlegen' | 'ersetzen' | 'entfernen'; k?: Partial<Begriff>; b?: Partial<Begriff> };

const probe = JSON.parse(readFileSync('dienst/tests/gleich_begriffe_datei.json', 'utf-8')) as {
  datei: { name: string; text: string; ops: Op[]; erwartet: string; liste: Begriff[] }[];
  ziele: { ziel: string; schritte: Schritt[]; erwartet: string | null }[];
  mappen: { mappe: string; schritte: Schritt[]; erwartet: string | null }[];
};

const umzug = (schritte: Schritt[]) => (p: string) =>
  pfadNachHandlung(p, schritte.map((s) => ({ alt: s.alt, neu: s.neu, seiteMitDatei: s.seite_mit_datei })));
const begriff = (b: Partial<Begriff> = {}): Begriff => ({ name: '', ziel: '', varianten: [], beschreibung: '', mappe: '', ...b });

describe('gemeinsame Probe Begriffsdatei', () => {
  it.each(probe.datei)('$name', (fall) => {
    const d = BegriffeDatei.lesen(fall.text);
    for (const op of fall.ops) {
      const k = { name: op.k?.name ?? '', mappe: op.k?.mappe ?? '' };
      if (op.art === 'anlegen') d.anlegen(begriff(op.b));
      if (op.art === 'ersetzen') d.ersetzen(k, begriff(op.b));
      if (op.art === 'entfernen') d.entfernen(k);
    }
    expect(d.text()).toBe(fall.erwartet);
    expect(d.liste()).toEqual(fall.liste);
  });

  it.each(probe.ziele)('Ziel $ziel', (fall) => {
    expect(neuesBegriffZiel(fall.ziel, umzug(fall.schritte))).toBe(fall.erwartet);
  });

  it.each(probe.mappen)('Mappe "$mappe"', (fall) => {
    expect(neueMappe(fall.mappe, umzug(fall.schritte))).toBe(fall.erwartet);
  });
});
