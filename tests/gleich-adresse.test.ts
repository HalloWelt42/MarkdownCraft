/**
 * Gemeinsame Probe der Seitenadressen mit dem Sync-Dienst. Die Fälle stehen in dienst/tests/gleich_adresse.json,
 * die auch pytest durchspielt (tests/test_adresse.py): Was der Dienst Programmen als Adresse eines Abschnitts nennt,
 * bildet die App genauso und liest es zurück zur selben Seite.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { adresseBilden, adresseLesen } from '../src/oberflaeche/logik/adresse';

interface Fall {
  bereich: string;
  datei: string;
  anker?: string;
  adresse: string;
}

const probe = JSON.parse(readFileSync('dienst/tests/gleich_adresse.json', 'utf-8')) as { faelle: Fall[] };

describe('Seitenadressen wie im Sync-Dienst', () => {
  it.each(probe.faelle.map((f) => [f.adresse, f] as const))('%s', (_, f) => {
    const speicher = f.bereich.split(':')[0];
    const seite = f.datei.toLowerCase().endsWith('.md') ? f.datei.slice(0, -3) : f.datei;
    const ort = { art: 'seite' as const, speicher, bereich: f.bereich, seite, ...(f.anker ? { anker: f.anker } : {}) };
    expect(adresseBilden(ort)).toBe(f.adresse);
    const [pfad, hash] = f.adresse.split('#');
    expect(adresseLesen(pfad, '', hash ? `#${hash}` : '')).toMatchObject(ort);
  });
});
