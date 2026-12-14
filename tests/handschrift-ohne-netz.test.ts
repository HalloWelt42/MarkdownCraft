/**
 *, Stufe 7: Handschrift ohne Netz und Abgleich wie bei Textseiten. Hier die reinen Regeln: `heft.json` zweier
 * Geräte kommt je Angabe zusammen (Seiten einfügen, umstellen, Papierkorb beider Seiten, Symbol, Papier, unbekannte
 * Angaben), die eigene Reihenfolge je Ordner (Stapel, Seiten) ebenso, das Ergebnis ist immer gültiges JSON; welche
 * Dateien das Gerät selbst über ihren Inhalt zusammenführt.
 * Das Zusammenspiel mit dem echten Sync-Dienst prüft `zentral-handschrift.test.ts`.
 */
import { describe, expect, it } from 'vitest';
import { heftLesen, heftNeu, heftSchreiben, heftZusammenfuehren, type HeftAngaben } from '../src/handschrift/heft';
import { handschriftZusammenfuehren } from '../src/handschrift/zusammenfuehren';
import { REIHENFOLGE_DATEI, reihenfolgeLesen, reihenfolgeText, reihenfolgeZusammenfuehren } from '../src/kern/seitenbaum';
import { zusammenfuehrerFuer } from '../src/kern/zusammenfuehren';
import { papierAusDatei } from '../src/handschrift/papier/papier';

const s = (name: string) => `${name}.handschrift.svg`;
const heft = (seiten: string[], aendern: (h: HeftAngaben) => void = () => {}): string => {
  const h = heftNeu({ format: 'a5', lage: 'hoch', papier: papierAusDatei({ art: 'liniert' }) }, seiten.map(s));
  aendern(h);
  return heftSchreiben(h);
};
const seitenVon = (text: string | null): string[] => {
  const r = heftLesen(text ?? '');
  if (!r.ok) throw new Error('heft.json nicht lesbar');
  return r.heft.seiten.map((n) => n.replace('.handschrift.svg', ''));
};

describe('heft.json zweier Geräte zusammenführen', () => {
  it('ohne Änderung bleibt der Text genau so', () => {
    const t = heft(['a', 'b']);
    expect(heftZusammenfuehren(t, t, t)).toBe(t);
  });

  it('beide fügen Seiten ein: jede kommt hinter ihren Vorgänger', () => {
    const basis = heft(['a', 'b', 'c']);
    const eigen = heft(['a', 'x', 'b', 'c']);
    const fremd = heft(['a', 'b', 'c', 'y']);
    expect(seitenVon(heftZusammenfuehren(basis, eigen, fremd))).toEqual(['a', 'x', 'b', 'c', 'y']);
  });

  it('eine neue Seite ohne Vorgänger kommt an den Anfang', () => {
    const basis = heft(['a', 'b']);
    expect(seitenVon(heftZusammenfuehren(basis, heft(['x', 'a', 'b']), heft(['a', 'b', 'y'])))).toEqual(['x', 'a', 'b', 'y']);
  });

  it('hier umgestellt, dort eingefügt: die eigene Reihenfolge gilt, die neue Seite bleibt bei ihrem Vorgänger', () => {
    const basis = heft(['a', 'b', 'c']);
    const eigen = heft(['c', 'a', 'b']);
    const fremd = heft(['a', 'y', 'b', 'c']);
    expect(seitenVon(heftZusammenfuehren(basis, eigen, fremd))).toEqual(['c', 'a', 'y', 'b']);
  });

  it('dort umgestellt, hier eingefügt: die Reihenfolge der Datei gilt, die eigene Seite bleibt bei ihrem Vorgänger', () => {
    const basis = heft(['a', 'b', 'c']);
    const eigen = heft(['a', 'b', 'x', 'c']);
    const fremd = heft(['b', 'a', 'c']);
    expect(seitenVon(heftZusammenfuehren(basis, eigen, fremd))).toEqual(['b', 'x', 'a', 'c']);
  });

  it('was eine Seite in den Papierkorb legte, bleibt weg; was die andere einfügte, bleibt', () => {
    const basis = heft(['a', 'b', 'c', 'd']);
    const eigen = heft(['a', 'c', 'd']);
    const fremd = heft(['a', 'b', 'y', 'c']);
    expect(seitenVon(heftZusammenfuehren(basis, eigen, fremd))).toEqual(['a', 'y', 'c']);
  });

  it('dieselbe neue Seite auf beiden Geräten steht nur einmal da, auch mit anderer Schreibweise', () => {
    const basis = heft(['a']);
    const eigen = heft(['a', 'Neu']);
    const fremd = heft(['a', 'neu']);
    expect(seitenVon(heftZusammenfuehren(basis, eigen, fremd))).toEqual(['a', 'neu']);
  });

  it('Angaben je für sich: das eigene Symbol, das Papier der Datei, unbekannte Angaben bleiben', () => {
    const basis = heft(['a'], (h) => (h.fremd = { farbe: 'grau' }));
    const eigen = heft(['a'], (h) => {
      h.fremd = { farbe: 'grau' };
      h.symbol = '🧳';
    });
    const fremd = heft(['a'], (h) => {
      h.fremd = { farbe: 'grau', neuer: 1 };
      h.papier = papierAusDatei({ art: 'kariert' });
      h.format = 'a4';
    });
    const aus = heftZusammenfuehren(basis, eigen, fremd);
    const r = heftLesen(aus ?? '');
    expect(r.ok && r.heft).toMatchObject({ symbol: '🧳', format: 'a4', papier: { vorlage: 'kariert' }, fremd: { farbe: 'grau', neuer: 1 } });
    // Das neue Symbol steht an seiner Stelle wie beim Schreiben eines Hefts: vor den Seiten.
    expect(Object.keys(JSON.parse(aus ?? '{}'))).toEqual(['fassung', 'format', 'lage', 'papier', 'symbol', 'seiten', 'farbe', 'neuer']);
  });

  it('hier entfernte Angaben bleiben entfernt, dort entfernte auch', () => {
    const mitSymbol = (h: HeftAngaben) => (h.symbol = '📓');
    const basis = heft(['a'], (h) => {
      mitSymbol(h);
      h.fremd = { alt: true };
    });
    const eigen = heft(['a'], (h) => (h.fremd = { alt: true }));
    const fremd = heft(['a'], mitSymbol);
    const r = heftLesen(heftZusammenfuehren(basis, eigen, fremd) ?? '');
    expect(r.ok && r.heft.symbol).toBeUndefined();
    expect(r.ok && r.heft.fremd).toEqual({});
  });

  it('ein Stand, der kein JSON-Objekt ist, führt nicht zusammen', () => {
    const t = heft(['a']);
    expect(heftZusammenfuehren(t, '{ kaputt', t)).toBeNull();
    expect(heftZusammenfuehren(t, t, '[]')).toBeNull();
    expect(heftZusammenfuehren('', t, t)).toBeNull();
  });
});

describe('Eigene Reihenfolge zweier Geräte zusammenführen', () => {
  it('je Ordner: hier im Stapel umgestellt, dort eine Seite eingefügt und ein anderer Ordner umgestellt', () => {
    const basis = reihenfolgeText({ 'Handschrift/Ideen': ['a.handschrift.svg', 'b.handschrift.svg', 'c.handschrift.svg'], '': ['Eins.md', 'Zwei.md'] });
    const eigen = reihenfolgeText({ 'Handschrift/Ideen': ['c.handschrift.svg', 'a.handschrift.svg', 'b.handschrift.svg'], '': ['Eins.md', 'Zwei.md'] });
    const fremd = reihenfolgeText({ 'Handschrift/Ideen': ['a.handschrift.svg', 'neu.handschrift.svg', 'b.handschrift.svg', 'c.handschrift.svg'], '': ['Zwei.md', 'Eins.md'] });
    const aus = reihenfolgeZusammenfuehren(basis, eigen, fremd);
    expect(reihenfolgeLesen(aus)).toEqual({
      '': ['Zwei.md', 'Eins.md'],
      'Handschrift/Ideen': ['c.handschrift.svg', 'a.handschrift.svg', 'neu.handschrift.svg', 'b.handschrift.svg'],
    });
    expect(aus).toBe(reihenfolgeText(reihenfolgeLesen(aus)));
  });

  it('ohne gemeinsame Basis zählt sie als leer; Unlesbares hier oder dort führt nicht zusammen', () => {
    const eigen = reihenfolgeText({ '': ['A.md'] });
    const fremd = reihenfolgeText({ '': ['B.md'], Ordner: ['x.md'] });
    expect(reihenfolgeLesen(reihenfolgeZusammenfuehren('', eigen, fremd))).toEqual({ '': ['A.md', 'B.md'], Ordner: ['x.md'] });
    expect(reihenfolgeZusammenfuehren(eigen, '{ kaputt', fremd)).toBeNull();
    expect(reihenfolgeZusammenfuehren(eigen, eigen, '[]')).toBeNull();
  });
});

describe('Welche Dateien das Gerät selbst zusammenführt', () => {
  it('Handschrift über die Kennungen, heft.json je Angabe, die eigene Reihenfolge je Ordner, alles andere nicht', () => {
    expect(zusammenfuehrerFuer('Notizen/Einkauf.handschrift.svg')).toBe(handschriftZusammenfuehren);
    expect(zusammenfuehrerFuer('Reise/heft.json')).toBe(heftZusammenfuehren);
    expect(zusammenfuehrerFuer('Reise/HEFT.JSON')).toBe(heftZusammenfuehren);
    expect(zusammenfuehrerFuer(REIHENFOLGE_DATEI)).toBe(reihenfolgeZusammenfuehren);
    expect(zusammenfuehrerFuer('Plan.md')).toBeUndefined();
    expect(zusammenfuehrerFuer('Reise/liste.json')).toBeUndefined();
  });
});
