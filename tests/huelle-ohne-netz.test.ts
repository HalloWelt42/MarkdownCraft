/**
 * Ohne Netz in der Hülle: die einzige Regel `machbarIn`, der Zustand aus der Verbindung und der
 * Speicherzustand bei abgelaufener Anmeldung.
 */
import { describe, expect, it } from 'vitest';
import { machbarIn, zustandAus, type NetzAktion, type NetzLage } from '../src/kern/netz.svelte';
import { speicherAnzeige } from '../src/oberflaeche/kopf/speicheranzeige';
import { T } from '../src/texte/huelle';

const AKTIONEN: NetzAktion[] = ['pdf', 'version_suchen'];
const was = (l: NetzLage) => AKTIONEN.filter((a) => machbarIn(l, a));

describe('machbar', () => {
  it('verbunden: alles', () => {
    expect(was({ zustand: 'verbunden', online: true, satzkern: false })).toEqual(AKTIONEN);
  });

  it('ohne Netz: PDF nur mit Satzkern im Vorrat (Umbauten merkt das Gerät vor)', () => {
    expect(was({ zustand: 'ohne_netz', online: true, satzkern: false })).toEqual([]);
    expect(was({ zustand: 'ohne_netz', online: false, satzkern: true })).toEqual(['pdf']);
  });

  it('abgelaufene Anmeldung zählt wie ohne Netz', () => {
    expect(was({ zustand: 'anmeldung', online: true, satzkern: true })).toEqual(['pdf']);
  });

  it('ohne Sync-Dienst entscheidet das Gerätenetz über PDF und neue Version', () => {
    expect(was({ zustand: 'nur_lokal', online: true, satzkern: false })).toEqual(['pdf', 'version_suchen']);
    expect(was({ zustand: 'nur_lokal', online: false, satzkern: false })).toEqual([]);
  });

  it('Zustand aus der Verbindung des Dienstes', () => {
    expect(zustandAus(undefined)).toBe('nur_lokal');
    expect(zustandAus('verbindet')).toBe('verbunden');
    expect(zustandAus('verbunden')).toBe('verbunden');
    expect(zustandAus('getrennt')).toBe('ohne_netz');
    expect(zustandAus('anmeldung')).toBe('anmeldung');
  });
});

describe('Speicherzustand', () => {
  const dok = { pfad: 'a.md', zustand: 'gespeichert' as const, fassung: { geaendert: 0, groesse: 1 }, meldung: undefined };
  it('wartet auf Anmeldung statt auf Netz', () => {
    expect(speicherAnzeige(dok, { wartet: true, anmeldung: true, automatisch: true, ohneOrt: false, ortName: '' })).toEqual({
      art: 'wartet',
      text: T.speichern.wartetAnmeldung,
      titel: T.speichern.wartetAnmeldungTitel,
    });
    expect(speicherAnzeige(dok, { wartet: true, automatisch: true, ohneOrt: false, ortName: '' })).toMatchObject({ text: T.speichern.wartet });
  });
});
