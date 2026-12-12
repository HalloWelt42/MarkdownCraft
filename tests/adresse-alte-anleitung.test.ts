/**
 * Die eingebaute Anleitung ist entfernt. Eine Adresse von damals (Lesezeichen, offener Tab, Verlauf
 * des Browsers) unter `/eingebaut/...` macht nichts kaputt: Die App startet auf der Startseite, sagt in einer Meldung,
 * dass es diesen Speicher nicht gibt, und die Adresse ist danach die der Startseite.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { arbeitsbereich } from '../src/kern/arbeitsbereich.svelte';
import { zuruecksetzen } from '../src/kern/einstellungen.svelte';
import { adresse, adresseStarten } from '../src/oberflaeche/dienste/adresse.svelte';
import { T } from '../src/texte/huelle';
import { meldungen, meldungSchliessen } from '../src/oberflaeche/zustand/meldungen.svelte';
import { sitzung } from '../src/oberflaeche/zustand/sitzung.svelte';

let abbau: (() => void) | null = null;

beforeEach(() => {
  zuruecksetzen();
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  abbau?.();
  abbau = null;
  for (const m of [...meldungen.liste]) meldungSchliessen(m.id);
  arbeitsbereich.schliessen();
  history.replaceState(null, '', '/');
});

describe('Alte Adresse der entfernten Anleitung', () => {
  it.each([
    '/eingebaut/anleitung/start/text-gestalten?ansicht=lesen',
    '/eingebaut/anleitung/schreiben/text-gestalten#fett',
    '/eingebaut/anleitung',
    '/eingebaut/anleitung/~begriffe',
  ])('%s führt zur Startseite, mit Meldung', async (alt) => {
    history.replaceState(null, '', alt);
    // Wie beim Laden der Seite: Der Zustand des Routers beginnt neu.
    adresse.startet = true;
    abbau = adresseStarten();
    await vi.waitFor(() => expect(adresse.startet).toBe(false));
    expect(arbeitsbereich.zustand.bereich).toBeNull();
    expect(adresse.wartet).toBeNull();
    expect(sitzung.sonderansicht ?? null).toBeNull();
    expect(location.pathname + location.search + location.hash).toBe('/');
    expect(meldungen.liste.map((m) => m.text)).toEqual([T.adresse.speicherFehlt]);
  });
});
