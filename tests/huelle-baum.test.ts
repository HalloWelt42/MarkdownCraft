import { describe, expect, it } from 'vitest';
import type { Knoten } from '../src/kern/vertrag';
import {
  ablageArt, ablageOhneWirkung, ablageZiel, ausrueckZiel, ebenenSpanne, einrueckZiel, ersteSeite, istNachfahre, reihenSchritt, sichtbareZeilen, startZiel,
  tastaturSchritt, tippsuche, unterseitenAnzahl,
} from '../src/oberflaeche/logik/baum';

const seite = (id: string, kinder: Knoten[] = []): Knoten => ({
  id, art: 'seite', titel: id.replace(/\.md$/, '').split('/').pop() ?? id, datei: id, kinder,
});

const baum: Knoten[] = [
  seite('Alpha.md', [seite('Alpha/Eins.md'), seite('Alpha/Zwei.md', [seite('Alpha/Zwei/Tief.md')])]),
  seite('Beta.md'),
  seite('Gamma.md'),
];

describe('Seitenbaum: sichtbare Zeilen', () => {
  it('zeigt zugeklappt nur die oberste Ebene', () => {
    expect(sichtbareZeilen(baum, new Set()).map((z) => z.knoten.id)).toEqual(['Alpha.md', 'Beta.md', 'Gamma.md']);
  });

  it('zeigt aufgeklappte Kinder mit Ebene und Stelle', () => {
    const zeilen = sichtbareZeilen(baum, new Set(['Alpha.md']));
    expect(zeilen.map((z) => [z.knoten.id, z.ebene, z.index, z.anzahl])).toEqual([
      ['Alpha.md', 1, 0, 3],
      ['Alpha/Eins.md', 2, 0, 2],
      ['Alpha/Zwei.md', 2, 1, 2],
      ['Beta.md', 1, 1, 3],
      ['Gamma.md', 1, 2, 3],
    ]);
    expect(zeilen[2].hatKinder).toBe(true);
    expect(zeilen[2].offen).toBe(false);
  });

  it('findet Nachfahren und die erste Seite', () => {
    expect(istNachfahre(baum, 'Alpha.md', 'Alpha/Zwei/Tief.md')).toBe(true);
    expect(istNachfahre(baum, 'Beta.md', 'Alpha/Eins.md')).toBe(false);
    expect(ersteSeite(baum)?.id).toBe('Alpha.md');
  });
});

describe('Seitenbaum: Start eines Bereichs', () => {
  const ordner = (id: string, kinder: Knoten[]): Knoten => ({ id, art: 'seite', titel: id, ordner: id, kinder });
  const blatt = (id: string): Knoten => ({ id, art: 'seite', titel: id, datei: `${id}.handschrift.svg`, kinder: [] });

  it('nimmt die erste Textseite, auch wenn Handschrift/ alphabetisch davor steht', () => {
    const mitHandschrift: Knoten[] = [ordner('Handschrift', [blatt('Handschrift/Einkauf')]), seite('Notizen.md')];
    expect(ersteSeite(mitHandschrift)?.id).toBe('Notizen.md');
    expect(startZiel(mitHandschrift)).toEqual({ art: 'seite', pfad: 'Notizen.md' });
  });

  it('zeigt bei nur Handschrift die Übersicht, im leeren Bereich nichts', () => {
    expect(startZiel([ordner('Handschrift', [blatt('Handschrift/Einkauf')])])).toEqual({ art: 'handschrift' });
    expect(startZiel([])).toBeNull();
  });
});

describe('Seitenbaum: Tastatur', () => {
  const zeilen = sichtbareZeilen(baum, new Set(['Alpha.md']));

  it('wandert mit Pfeilen, Pos1 und Ende', () => {
    expect(tastaturSchritt(zeilen, 'Alpha.md', 'ArrowDown')).toEqual({ art: 'fokus', id: 'Alpha/Eins.md' });
    expect(tastaturSchritt(zeilen, 'Alpha.md', 'ArrowUp')).toEqual({ art: 'fokus', id: 'Alpha.md' });
    expect(tastaturSchritt(zeilen, 'Beta.md', 'Home')).toEqual({ art: 'fokus', id: 'Alpha.md' });
    expect(tastaturSchritt(zeilen, 'Beta.md', 'End')).toEqual({ art: 'fokus', id: 'Gamma.md' });
  });

  it('klappt rechts auf und geht dann zum ersten Kind', () => {
    expect(tastaturSchritt(zeilen, 'Alpha/Zwei.md', 'ArrowRight')).toEqual({ art: 'aufklappen', id: 'Alpha/Zwei.md' });
    expect(tastaturSchritt(zeilen, 'Alpha.md', 'ArrowRight')).toEqual({ art: 'fokus', id: 'Alpha/Eins.md' });
    expect(tastaturSchritt(zeilen, 'Beta.md', 'ArrowRight')).toBeNull();
  });

  it('klappt links zu und geht dann zum Elternknoten', () => {
    expect(tastaturSchritt(zeilen, 'Alpha.md', 'ArrowLeft')).toEqual({ art: 'zuklappen', id: 'Alpha.md' });
    expect(tastaturSchritt(zeilen, 'Alpha/Eins.md', 'ArrowLeft')).toEqual({ art: 'fokus', id: 'Alpha.md' });
  });

  it('klappt mit * alle Geschwister mit Kindern auf', () => {
    expect(tastaturSchritt(zeilen, 'Alpha/Eins.md', '*')).toEqual({ art: 'geschwisterAufklappen', ids: ['Alpha/Zwei.md'] });
  });

  it('springt per Tippsuche', () => {
    expect(tippsuche(zeilen, 'Alpha.md', 'g')).toBe('Gamma.md');
    expect(tippsuche(zeilen, 'Alpha.md', 'zw')).toBe('Alpha/Zwei.md');
    expect(tippsuche(zeilen, 'Alpha.md', 'x')).toBeNull();
  });
});

describe('Seitenbaum: Ziehen und Ablegen', () => {
  const zeilen = sichtbareZeilen(baum, new Set(['Alpha.md']));
  const zeile = (id: string) => zeilen.find((z) => z.knoten.id === id)!;

  it('bestimmt die Ablageart aus der Lage in der Zeile', () => {
    expect(ablageArt(0.1, zeile('Beta.md'))).toBe('oberhalb');
    expect(ablageArt(0.5, zeile('Beta.md'))).toBe('kind');
    expect(ablageArt(0.9, zeile('Beta.md'))).toBe('unterhalb');
    // Aufgeklappt mit Kindern: unten nur als Kind
    expect(ablageArt(0.9, zeile('Alpha.md'))).toBe('kind');
  });

  it('reiht oberhalb und unterhalb in die Geschwister ein', () => {
    expect(ablageZiel(baum, 'Gamma.md', zeile('Beta.md'), 'oberhalb')).toEqual({ elternId: null, index: 1 });
    expect(ablageZiel(baum, 'Alpha.md', zeile('Gamma.md'), 'unterhalb')).toEqual({ elternId: null, index: 2 });
  });

  it('legt als Kind am Ende ab', () => {
    expect(ablageZiel(baum, 'Beta.md', zeile('Alpha.md'), 'kind')).toEqual({ elternId: 'Alpha.md', index: 2 });
    expect(ablageZiel(baum, 'Alpha/Eins.md', zeile('Beta.md'), 'unterhalb')).toEqual({ elternId: null, index: 2 });
  });

  it('verbietet Ablage auf sich selbst und in eigene Nachfahren', () => {
    expect(ablageZiel(baum, 'Alpha.md', zeile('Alpha.md'), 'kind')).toBeNull();
    expect(ablageZiel(baum, 'Alpha.md', zeile('Alpha/Zwei.md'), 'kind')).toBeNull();
    expect(ablageZiel(baum, 'Alpha.md', zeile('Alpha/Eins.md'), 'oberhalb')).toBeNull();
  });

  it('erkennt Ablagen ohne Wirkung', () => {
    const davor = ablageZiel(baum, 'Beta.md', zeile('Alpha.md'), 'unterhalb')!;
    expect(ablageOhneWirkung(baum, 'Beta.md', null, davor)).toBe(true);
    const gleich = ablageZiel(baum, 'Beta.md', zeile('Gamma.md'), 'oberhalb')!;
    expect(ablageOhneWirkung(baum, 'Beta.md', null, gleich)).toBe(true);
    const anders = ablageZiel(baum, 'Beta.md', zeile('Gamma.md'), 'unterhalb')!;
    expect(ablageOhneWirkung(baum, 'Beta.md', null, anders)).toBe(false);
  });
});

describe('Seitenbaum: in der Reihe verschieben (Alt+Pfeil)', () => {
  const zeilen = sichtbareZeilen(baum, new Set(['Alpha.md']));
  const zeile = (id: string) => zeilen.find((z) => z.knoten.id === id)!;

  it('rückt eine Stelle hoch oder runter, Stelle nach dem Herausnehmen', () => {
    expect(reihenSchritt(zeile('Beta.md'), -1)).toEqual({ elternId: null, index: 0 });
    expect(reihenSchritt(zeile('Beta.md'), 1)).toEqual({ elternId: null, index: 2 });
    expect(reihenSchritt(zeile('Alpha/Eins.md'), 1)).toEqual({ elternId: 'Alpha.md', index: 1 });
  });

  it('bleibt am Rand der Reihe stehen', () => {
    expect(reihenSchritt(zeile('Alpha.md'), -1)).toBeNull();
    expect(reihenSchritt(zeile('Gamma.md'), 1)).toBeNull();
    expect(reihenSchritt(zeile('Alpha/Zwei.md'), 1)).toBeNull();
  });

  it('ergibt nach dem Herausnehmen dieselbe Reihe wie ein Tausch mit dem Nachbarn', () => {
    const reihe = ['Alpha.md', 'Beta.md', 'Gamma.md'];
    const ziel = reihenSchritt(zeile('Beta.md'), 1)!;
    const ohne = reihe.filter((x) => x !== 'Beta.md');
    ohne.splice(ziel.index, 0, 'Beta.md');
    expect(ohne).toEqual(['Alpha.md', 'Gamma.md', 'Beta.md']);
  });
});

describe('Seitenbaum: Ein- und Ausrücken (Tab, Umschalt+Tab)', () => {
  const zeilen = sichtbareZeilen(baum, new Set(['Alpha.md', 'Alpha/Zwei.md']));
  const zeile = (id: string) => zeilen.find((z) => z.knoten.id === id)!;

  it('Tab legt unter die Seite davor, ans Ende ihrer Unterseiten', () => {
    expect(einrueckZiel(zeile('Beta.md'), baum)).toEqual({ elternId: 'Alpha.md', index: 2 });
    expect(einrueckZiel(zeile('Alpha/Zwei.md'), baum)).toEqual({ elternId: 'Alpha/Eins.md', index: 0 });
    expect(einrueckZiel(zeile('Alpha.md'), baum)).toBeNull();
  });

  it('Umschalt+Tab legt direkt hinter die Elternseite', () => {
    expect(ausrueckZiel(zeile('Alpha/Eins.md'), baum)).toEqual({ elternId: null, index: 1 });
    expect(ausrueckZiel(zeile('Alpha/Zwei/Tief.md'), baum)).toEqual({ elternId: 'Alpha.md', index: 2 });
    expect(ausrueckZiel(zeile('Gamma.md'), baum)).toBeNull();
  });
});

describe('Seitenbaum: Ebenenlinie und Unterseiten', () => {
  const zeilen = sichtbareZeilen(baum, new Set(['Alpha.md', 'Alpha/Zwei.md']));

  it('spannt über die Geschwister samt aufgeklappter Nachfahren', () => {
    expect(ebenenSpanne(zeilen, 'Alpha/Eins.md')).toEqual({ elternId: 'Alpha.md', ebene: 2, vonId: 'Alpha/Eins.md', bisId: 'Alpha/Zwei/Tief.md' });
    expect(ebenenSpanne(zeilen, 'Alpha/Zwei/Tief.md')).toEqual({ elternId: 'Alpha/Zwei.md', ebene: 3, vonId: 'Alpha/Zwei/Tief.md', bisId: 'Alpha/Zwei/Tief.md' });
    expect(ebenenSpanne(zeilen, 'Beta.md')).toBeNull();
  });

  it('zählt Unterseiten in beliebiger Tiefe', () => {
    expect(unterseitenAnzahl(baum[0])).toBe(3);
    expect(unterseitenAnzahl(baum[1])).toBe(0);
  });
});
