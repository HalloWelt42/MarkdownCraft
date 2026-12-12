/**
 * Eine Liste je Speicher auf der Startseite. Ein Dokument, das zuletzt geöffnet wurde und im Browser liegt,
 * steht genau einmal (mit Ort, Größe und der Zeit, zu der es geändert wurde); gezeigt werden die zuletzt geöffneten,
 * der Rest mit Suche und Sortierung.
 */
import { describe, expect, it } from 'vitest';
import type { BrowserDokument } from '../src/ablage/gemeinsam';
import type { BereichZeile } from '../src/oberflaeche/dienste/speicherwahl.svelte';
import { alleOffen, eintraegeBilden, filtern, sortieren, zeitVon, zuletztGeoeffnete } from '../src/oberflaeche/start/eintraege';

const STUNDE = 3_600_000;
const jetzt = 100 * STUNDE;

const zeilen: BereichZeile[] = [
  { id: 'd1', name: 'Einkauf.md', art: 'browser-ordner', einzeldatei: true, zuletzt: jetzt - 2 * STUNDE, eigen: false },
  { id: 'b1', name: 'Notizen', art: 'browser-speicher', zuletzt: jetzt - 1 * STUNDE, eigen: true },
  { id: 'd2', name: 'Brief.txt', art: 'browser-ordner', einzeldatei: true, zuletzt: jetzt - 10 * STUNDE, eigen: false },
  { id: 'o1', name: 'Projekte', art: 'browser-ordner', zuletzt: jetzt - 20 * STUNDE, eigen: false },
  { id: 'b2', name: 'Archiv', art: 'browser-speicher', eigen: true },
];
const imBrowser: BrowserDokument[] = [
  { id: 'd1', name: 'Einkauf.md', groesse: 120, geaendert: jetzt - 4 * STUNDE },
  { id: 'd2', name: 'Brief.txt', groesse: 80, geaendert: jetzt - 13 * STUNDE },
  { id: 'd3', name: 'Skizze.handschrift.svg', groesse: 900, geaendert: jetzt - 5 * STUNDE },
];

describe('Liste der Startseite', () => {
  const liste = eintraegeBilden(zeilen, imBrowser, (id) => id === 'd3');

  it('führt Zuletzt und Im Browser zusammen: jedes Dokument einmal', () => {
    expect(liste.map((e) => e.id).sort()).toEqual(['b1', 'b2', 'd1', 'd2', 'd3', 'o1']);
    const einkauf = liste.find((e) => e.id === 'd1')!;
    expect(einkauf).toMatchObject({ dokument: true, art: 'markdown', ort: 'browser', groesse: 120 });
    // Eine Zeit: geändert, wo bekannt.
    expect(zeitVon(einkauf)).toEqual({ art: 'geaendert', wann: jetzt - 4 * STUNDE });
  });

  it('nennt Art und Ort je Zeile', () => {
    const nach = (id: string) => liste.find((e) => e.id === id)!;
    expect(nach('b1')).toMatchObject({ dokument: false, art: 'bereich', ort: 'browser' });
    expect(nach('o1')).toMatchObject({ dokument: false, art: 'bereich', ort: 'ordner' });
    expect(nach('d2')).toMatchObject({ art: 'text', ort: 'browser' });
    expect(nach('d3')).toMatchObject({ art: 'handschrift', ort: 'ohne-ort' });
    expect(zeitVon(nach('o1'))).toEqual({ art: 'geoeffnet', wann: jetzt - 20 * STUNDE });
    expect(zeitVon(nach('b2'))).toBeNull();
  });

  it('zeigt die zuletzt geöffneten zuerst, nie geöffnete nach Änderung', () => {
    expect(zuletztGeoeffnete(liste, 3).map((e) => e.id)).toEqual(['b1', 'd1', 'd2']);
    expect(sortieren(liste, 'geoeffnet').map((e) => e.id)).toEqual(['b1', 'd1', 'd2', 'o1', 'd3', 'b2']);
    expect(sortieren(liste, 'geaendert').map((e) => e.id)).toEqual(['b1', 'd1', 'd3', 'd2', 'o1', 'b2']);
    expect(sortieren(liste, 'name').map((e) => e.name)).toEqual(['Archiv', 'Brief.txt', 'Einkauf.md', 'Notizen', 'Projekte', 'Skizze.handschrift.svg']);
  });

  it('sucht im Namen ohne Groß- und Kleinschreibung', () => {
    expect(filtern(liste, 'EIN').map((e) => e.id)).toEqual(['d1']);
    expect(filtern(liste, '  ')).toHaveLength(liste.length);
  });
});

describe('Alle zeigen', () => {
  it('offen nur, solange mehr Einträge da sind, als zuerst stehen', () => {
    expect(alleOffen(true, 6, 5)).toBe(true);
    expect(alleOffen(false, 6, 5)).toBe(false);
    // Nach dem Papierkorb nur noch fünf: kurze Liste, keine Suche ohne "Weniger zeigen".
    expect(alleOffen(true, 5, 5)).toBe(false);
  });

  it('120 Einträge: jeder einmal, Suche und Sortierung über alle, zuerst nur die eingestellte Zahl', () => {
    const viele: BereichZeile[] = Array.from({ length: 120 }, (_, i) => ({
      id: `b${i}`, name: `Bereich ${i + 1}`, art: 'browser-speicher', zuletzt: jetzt - i * STUNDE, eigen: true,
    }));
    const liste = eintraegeBilden(viele);
    expect(new Set(liste.map((e) => e.id)).size).toBe(120);
    expect(zuletztGeoeffnete(liste, 5).map((e) => e.name)).toEqual(['Bereich 1', 'Bereich 2', 'Bereich 3', 'Bereich 4', 'Bereich 5']);
    expect(filtern(liste, 'bereich 11').map((e) => e.name)).toEqual(['Bereich 11', 'Bereich 110', 'Bereich 111', 'Bereich 112', 'Bereich 113',
      'Bereich 114', 'Bereich 115', 'Bereich 116', 'Bereich 117', 'Bereich 118', 'Bereich 119']);
    expect(sortieren(liste, 'name').at(-1)?.name).toBe('Bereich 120');
  });
});
