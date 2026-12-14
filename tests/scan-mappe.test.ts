/**
 * Scanmappe (Stufe A): Format von `mappe.json`, Reihenfolge der Seiten, Zusammenführen zweier Geräte,
 * Erkennung im Baum, Adresse `~scan/<Ordner>` und die Rechnung hinter der Qualität.
 */
import { describe, expect, it } from 'vitest';
import type { Eintrag } from '../src/ablage/schnittstelle';
import { baueBaum } from '../src/kern/seitenbaum';
import { adresseBilden, adresseLesen, ortAusZustand } from '../src/oberflaeche/logik/adresse';
import { artVonKnoten } from '../src/oberflaeche/logik/arten';
import {
  istScanBild, mappeLesen, mappeNeu, mappeSchreiben, mappeZusammenfuehren, neuerBildName, ohneSeiten, seitenEinfuegen,
  seitenOrdnen, seiteUmbenennen,
} from '../src/scan/mappe';
import { dpiVon, grauwert, langeKante, otsuSchwelle, STUFE_WAHL, STUFEN, stufeVon, zielMass } from '../src/scan/qualitaet';

describe('mappe.json lesen und schreiben', () => {
  it('liest Seiten, Herkunft und Symbol und behält fremde Angaben', () => {
    const r = mappeLesen(JSON.stringify({
      fassung: 1, symbol: '📚', seiten: ['a.jpg', 'b.png', 'a.jpg', '../x.jpg', 'notiz.txt'],
      herkunft: { 'a.jpg': 'kamera', 'b.png': 'unbekannt' }, spaeter: { x: 1 },
    }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.mappe.seiten).toEqual(['a.jpg', 'b.png']);
    expect(r.mappe.herkunft).toEqual({ 'a.jpg': 'kamera' });
    expect(r.mappe.symbol).toBe('📚');
    expect(r.mappe.fremd).toEqual({ spaeter: { x: 1 } });
    expect(JSON.parse(mappeSchreiben(r.mappe))).toEqual({ fassung: 1, symbol: '📚', seiten: ['a.jpg', 'b.png'], herkunft: { 'a.jpg': 'kamera' }, spaeter: { x: 1 } });
  });

  it('meldet kaputtes JSON als unlesbar, statt es zu überschreiben', () => {
    expect(mappeLesen('{ kaputt').ok).toBe(false);
    expect(mappeLesen('[]').ok).toBe(false);
  });

  it('schreibt Herkunft nur für Seiten, die in der Mappe stehen', () => {
    const m = { ...mappeNeu(['a.jpg']), herkunft: { 'a.jpg': 'datei' as const, 'weg.jpg': 'kamera' as const } };
    expect(JSON.parse(mappeSchreiben(m)).herkunft).toEqual({ 'a.jpg': 'datei' });
  });

  it('neue Bildnamen sind eindeutig und zählen als Seite', () => {
    const a = neuerBildName('jpeg');
    const b = neuerBildName('jpeg');
    expect(a).not.toBe(b);
    expect(a.endsWith('.jpg')).toBe(true);
    expect(neuerBildName('png').endsWith('.png')).toBe(true);
    expect(istScanBild(a)).toBe(true);
    expect(istScanBild('mappe.json')).toBe(false);
    expect(istScanBild('.jpg')).toBe(false);
    expect(istScanBild('ordner/a.jpg')).toBe(false);
  });
});

describe('Reihenfolge der Seiten', () => {
  it('genannte Seiten zuerst, dann die übrigen Bilder; fehlende Dateien zählen nicht', () => {
    expect(seitenOrdnen({ seiten: ['c.jpg', 'fehlt.jpg', 'A.JPG'] }, ['a.jpg', 'b.jpg', 'c.jpg'])).toEqual(['c.jpg', 'a.jpg', 'b.jpg']);
    expect(seitenOrdnen(null, ['a.jpg', 'b.jpg'])).toEqual(['a.jpg', 'b.jpg']);
  });

  it('fügt neue Seiten am Ende oder an einer Stelle ein, mit Herkunft', () => {
    const m = mappeNeu(['a.jpg', 'b.jpg']);
    const ende = seitenEinfuegen(m, ['a.jpg', 'b.jpg'], ['n1.jpg', 'n2.jpg'], 'kamera');
    expect(ende.seiten).toEqual(['a.jpg', 'b.jpg', 'n1.jpg', 'n2.jpg']);
    expect(ende.herkunft).toEqual({ 'n1.jpg': 'kamera', 'n2.jpg': 'kamera' });
    expect(seitenEinfuegen(m, ['a.jpg', 'b.jpg'], ['n.jpg'], 'datei', 1).seiten).toEqual(['a.jpg', 'n.jpg', 'b.jpg']);
    expect(seitenEinfuegen(m, ['a.jpg', 'b.jpg'], ['n.jpg'], 'datei', 0).seiten).toEqual(['n.jpg', 'a.jpg', 'b.jpg']);
  });

  it('nimmt Seiten heraus, auch nicht genannte, und ihre Herkunft entfällt', () => {
    const m = { ...mappeNeu(['a.jpg', 'b.jpg']), herkunft: { 'a.jpg': 'kamera' as const } };
    const r = ohneSeiten(m, ['a.jpg', 'b.jpg', 'c.jpg'], ['a.jpg', 'c.jpg']);
    expect(r.seiten).toEqual(['b.jpg']);
    expect(r.herkunft).toEqual({});
  });

  it('eine umgerechnete Seite behält Stelle und Herkunft', () => {
    const m = { ...mappeNeu(['a.jpg', 'b.jpg', 'c.jpg']), herkunft: { 'b.jpg': 'datei' as const } };
    const r = seiteUmbenennen(m, m.seiten, 'b.jpg', 'b-neu.png');
    expect(r.seiten).toEqual(['a.jpg', 'b-neu.png', 'c.jpg']);
    expect(r.herkunft).toEqual({ 'b-neu.png': 'datei' });
  });
});

describe('Zusammenführen zweier Geräte', () => {
  it('Seiten, die beide Geräte hinzugefügt haben, stehen danach alle in der Mappe', () => {
    const basis = mappeSchreiben(mappeNeu(['a.jpg']));
    const eigen = mappeSchreiben({ ...mappeNeu(['a.jpg', 'x.jpg']), herkunft: { 'x.jpg': 'kamera' } });
    const fremd = mappeSchreiben({ ...mappeNeu(['a.jpg', 'y.jpg']), herkunft: { 'y.jpg': 'datei' } });
    const text = mappeZusammenfuehren(basis, eigen, fremd);
    expect(text).not.toBeNull();
    const r = mappeLesen(text as string);
    expect(r.ok && [...r.mappe.seiten].sort()).toEqual(['a.jpg', 'x.jpg', 'y.jpg']);
    expect(r.ok && r.mappe.herkunft).toEqual({ 'x.jpg': 'kamera', 'y.jpg': 'datei' });
  });

  it('eine Seite, die ein Gerät entfernt hat, bleibt weg', () => {
    const basis = mappeSchreiben(mappeNeu(['a.jpg', 'b.jpg']));
    const eigen = mappeSchreiben(mappeNeu(['a.jpg']));
    const fremd = mappeSchreiben(mappeNeu(['a.jpg', 'b.jpg', 'c.jpg']));
    const r = mappeLesen(mappeZusammenfuehren(basis, eigen, fremd) as string);
    expect(r.ok && r.mappe.seiten).toEqual(['a.jpg', 'c.jpg']);
  });
});

describe('Scanmappe im Baum und in der Adresse', () => {
  const eintraege = (pfade: string[]): Eintrag[] => pfade.map((p) => {
    const ordner = p.endsWith('/');
    const pfad = ordner ? p.slice(0, -1) : p;
    return { pfad, name: pfad.split('/').pop() as string, art: ordner ? 'ordner' : 'datei', fassung: ordner ? undefined : { geaendert: 1, groesse: 1 } };
  });

  it('ein Ordner mit mappe.json ist eine Scanmappe; ihre Bilder stehen nicht im Baum', () => {
    const baum = baueBaum(eintraege(['Scans/', 'Scans/Buch/', 'Scans/Buch/mappe.json', 'Scans/Buch/a.jpg', 'Scans/Buch/b.jpg']), {
      alleDateien: false, anhangOrdner: 'assets', reihenfolge: {}, meta: () => undefined,
    });
    const mappe = baum[0]?.kinder?.[0];
    expect(mappe?.mappe).toBe(true);
    expect(mappe && artVonKnoten(mappe)).toBe('scan');
    expect(mappe?.kinder ?? []).toEqual([]);
  });

  it('`~scan/<Ordner>` hin und zurück', () => {
    const ort = { art: 'scan' as const, speicher: 'lokal', bereich: 'b', pfad: 'Scans/Mein Buch' };
    const u = new URL(adresseBilden(ort), 'https://markdowncraft.test');
    expect(u.pathname).toContain('/~scan/');
    expect(adresseLesen(u.pathname, u.search, u.hash)).toEqual(ort);
    expect(adresseLesen('/lokal/b/~scan')).toEqual({ art: 'seite', speicher: 'lokal', bereich: 'b' });
  });

  it('die Sonderansicht Scan ergibt ihre Adresse', () => {
    expect(ortAusZustand({ speicher: 'lokal', bereich: 'b', sonder: { art: 'scan', pfad: 'Scans/A' } } as Parameters<typeof ortAusZustand>[0]))
      .toEqual({ art: 'scan', speicher: 'lokal', bereich: 'b', pfad: 'Scans/A' });
  });
});

describe('Qualität', () => {
  it('jede Stufe erkennt sich selbst, eigene Werte sind keine Stufe', () => {
    for (const s of STUFEN) expect(stufeVon(STUFE_WAHL[s])).toBe(s);
    expect(stufeVon({ ...STUFE_WAHL.ausgewogen, dpi: 250 })).toBeNull();
    // Bei PNG spielt die Güte keine Rolle.
    expect(stufeVon({ ...STUFE_WAHL.nurText, qualitaet: 40 })).toBe('nurText');
  });

  it('verkleinert auf die Auflösung bezogen auf A4, vergrößert nie', () => {
    expect(langeKante(200, 4000)).toBe(Math.round(200 * 297 / 25.4));
    expect(langeKante(600, 1000)).toBe(1000);
    const m = zielMass(3000, 4000, 150);
    expect(Math.max(m.breite, m.hoehe)).toBe(Math.round(150 * 297 / 25.4));
    expect(m.breite / m.hoehe).toBeCloseTo(0.75, 2);
    expect(dpiVon(2339, 3508)).toBe(300);
  });

  it('Otsu trennt Schrift und Papier zwischen den beiden Häufungen', () => {
    const v = new Array(256).fill(0);
    for (let i = 20; i < 50; i++) v[i] = 100;
    for (let i = 200; i < 240; i++) v[i] = 400;
    const s = otsuSchwelle(v);
    expect(s).toBeGreaterThanOrEqual(49);
    expect(s).toBeLessThan(200);
    expect(grauwert(255, 255, 255)).toBe(255);
    expect(grauwert(0, 0, 0)).toBe(0);
  });
});
