/** Verweise im Kommentartext: Adressen, Wiki-Links und Kartenkennungen der Pinnwand. */
import { describe, expect, it } from 'vitest';
import { kartenAdresse, kommentarTeile } from '../src/kern/kommentare/verweise';

const PINNWAND = 'https://pinnwand.test/';

describe('Verweise im Kommentar', () => {
  it('lässt reinen Text unverändert', () => {
    expect(kommentarTeile('Nur Text, nichts weiter.', PINNWAND)).toEqual([{ art: 'text', text: 'Nur Text, nichts weiter.' }]);
    expect(kommentarTeile('', PINNWAND)).toEqual([]);
  });

  it('erkennt Adressen ohne Satzzeichen am Ende', () => {
    expect(kommentarTeile('Siehe https://example.org/a_(b). Danach weiter.')).toEqual([
      { art: 'text', text: 'Siehe ' },
      { art: 'adresse', text: 'https://example.org/a_(b)', adresse: 'https://example.org/a_(b)' },
      { art: 'text', text: '. Danach weiter.' },
    ]);
    expect(kommentarTeile('(https://example.org/x)')[1]).toEqual({ art: 'adresse', text: 'https://example.org/x', adresse: 'https://example.org/x' });
    expect(kommentarTeile('https:// nichts')).toEqual([{ art: 'text', text: 'https:// nichts' }]);
  });

  it('erkennt Wiki-Links mit Anker und eigenem Text', () => {
    expect(kommentarTeile('Vgl. [[Regeln#Kampf]] und [[Einheiten|die Einheiten]].')).toEqual([
      { art: 'text', text: 'Vgl. ' },
      { art: 'wiki', text: 'Regeln#Kampf', ziel: 'Regeln#Kampf' },
      { art: 'text', text: ' und ' },
      { art: 'wiki', text: 'die Einheiten', ziel: 'Einheiten' },
      { art: 'text', text: '.' },
    ]);
  });

  it('macht Kartenkennungen nur mit Pinnwand zum Link', () => {
    expect(kommentarTeile('Siehe TRI-4.')).toEqual([{ art: 'text', text: 'Siehe TRI-4.' }]);
    expect(kommentarTeile('Siehe TRI-4 und ABC-177.', PINNWAND)).toEqual([
      { art: 'text', text: 'Siehe ' },
      { art: 'karte', text: 'TRI-4', adresse: 'https://pinnwand.test/board/tri/4' },
      { art: 'text', text: ' und ' },
      { art: 'karte', text: 'ABC-177', adresse: 'https://pinnwand.test/board/abc/177' },
      { art: 'text', text: '.' },
    ]);
  });

  it('nimmt Kennungen in Wörtern, Nummernketten und Adressen nicht', () => {
    for (const t of ['ISO-8859-1', 'abcTRI-4', 'TRI-4b', 'TRI-0', 'T-4', 'Tri-4', 'X-TRI-4'])
      expect(kommentarTeile(t, PINNWAND).every((x) => x.art === 'text'), t).toBe(true);
    expect(kommentarTeile('https://pinnwand.test/board/tri/4?k=TRI-4', PINNWAND).map((x) => x.art)).toEqual(['adresse']);
  });

  it('bildet die Kartenadresse wie die Pinnwand', () => {
    expect(kartenAdresse('https://pinnwand.test//', 'HELF', '12')).toBe('https://pinnwand.test/board/helf/12');
  });
});
