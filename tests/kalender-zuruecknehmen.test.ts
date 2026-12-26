/**
 * Getippte Einträge im Kalender lassen sich zurücknehmen, ohne fremde Änderungen anzutasten.
 */
import { describe, expect, it } from 'vitest';
import { kalenderNeu, kalenderVorgabe, type Eintrag, type KalenderAngaben } from '../src/kalender/angaben';
import { angabenZurueck, gleicheWerte } from '../src/kalender/zuruecknehmen';

const termin = (text: string, tag = '2026-12-14'): Eintrag => ({ art: 'termin', tag, von: '10:00', text, geaendert: 1 }) as Eintrag;
const mit = (k: KalenderAngaben, eintraege: Record<string, Eintrag>): KalenderAngaben => ({ ...k, eintraege });
const leer = kalenderNeu(kalenderVorgabe(2026));

describe('angabenZurueck', () => {
  it('nimmt einen neuen Eintrag zurück und wiederholt ihn', () => {
    const nachher = mit(leer, { a: termin('Zahnarzt') });
    const zurueck = angabenZurueck(nachher, nachher, leer);
    expect(zurueck.eintraege).toEqual({});
    expect(angabenZurueck(zurueck, leer, nachher).eintraege).toEqual({ a: termin('Zahnarzt') });
  });

  it('holt einen gelöschten Eintrag zurück und setzt eine Änderung zurück', () => {
    const vorher = mit(leer, { a: termin('Zahnarzt'), b: termin('Elternabend') });
    const geloescht = mit(leer, { b: termin('Elternabend') });
    expect(angabenZurueck(geloescht, geloescht, vorher).eintraege.a?.text).toBe('Zahnarzt');
    const verschoben = mit(leer, { a: termin('Zahnarzt', '2026-12-15'), b: termin('Elternabend') });
    expect(angabenZurueck(verschoben, verschoben, vorher).eintraege.a?.tag).toBe('2026-12-14');
  });

  it('lässt Einträge stehen, die inzwischen ein anderes Gerät geändert oder angelegt hat', () => {
    const vorher = mit(leer, { a: termin('Zahnarzt') });
    const nachher = mit(leer, { a: termin('Zahnarzt 11 Uhr') });
    const fremd = mit(leer, { a: termin('Zahnarzt abgesagt'), c: termin('Neu von woanders') });
    const ergebnis = angabenZurueck(fremd, nachher, vorher);
    expect(ergebnis.eintraege.a?.text).toBe('Zahnarzt abgesagt');
    expect(ergebnis.eintraege.c?.text).toBe('Neu von woanders');
  });

  it('nimmt Einstellungen des Kalenders zurück', () => {
    const nachher = { ...leer, umschlag: 'rot' } as KalenderAngaben;
    expect(angabenZurueck(nachher, nachher, leer).umschlag).toBe(leer.umschlag);
  });

  it('vergleicht ohne Rücksicht auf die Reihenfolge der Schlüssel', () => {
    expect(gleicheWerte({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1 })).toBe(true);
    expect(gleicheWerte({ a: 1 }, { a: 1, b: undefined })).toBe(true);
    expect(gleicheWerte({ a: 1 }, { a: 2 })).toBe(false);
  });
});
