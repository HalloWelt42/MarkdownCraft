/**
 * Titel im Vorspann beim Umbenennen, in App und Sync-Dienst gleich. Die Fälle stehen in
 * dienst/tests/gleich_titel.json (auch dienst/tests/test_titel.py); wo der Dienst ablehnt, schreibt die App geduldete
 * Zeilen neu.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { titelImVorspannSetzen } from '../src/kern/seitenbaum';

interface Fall {
  name: string;
  titel: string;
  text: string;
  erwartet: string;
}

const probe = JSON.parse(readFileSync('dienst/tests/gleich_titel.json', 'utf-8')) as { faelle: Fall[] };

describe('gemeinsame Probe Titel im Vorspann', () => {
  it.each(probe.faelle)('$name', (fall) => {
    expect(titelImVorspannSetzen(fall.text, fall.titel)).toBe(fall.erwartet);
  });
});
