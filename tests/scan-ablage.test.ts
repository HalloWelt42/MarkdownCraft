// Ablageordner einer Scanmappe (Stufe C): was wartet, was fertig geschrieben ist, Namen in "Erledigt",
// PDF-Maße und die Angabe `ablage` in `mappe.json`.
import { describe, expect, it } from 'vitest';
import type { Eintrag } from '../src/ablage/schnittstelle';
import {
  ablageArt, ablageErlaubt, ablageLesen, ablageSchreiben, bildTyp, erledigtPfad, pdfPixel, ruhende, wartendeDateien,
  type AblageWahl,
} from '../src/scan/ablage';
import { mappeLesen, mappeSchreiben, mappeZusammenfuehren } from '../src/scan/mappe';

const datei = (name: string, groesse = 100, geaendert = 1): Eintrag => ({
  pfad: `Scans/Eingang/${name}`, name, art: 'datei', fassung: { groesse, geaendert },
});
const wahl = (teil: Partial<AblageWahl> = {}): AblageWahl => ({
  ordner: 'Scans/Eingang', automatisch: true, erledigt: 'Erledigt', uebernommen: [], ...teil,
});

describe('Ablageordner', () => {
  it('erkennt Bilder und PDF, lässt Versteckte und Fremdes aus', () => {
    expect(ablageArt('Scan 1.JPG')).toBe('bild');
    expect(ablageArt('seite.heic')).toBe('bild');
    expect(ablageArt('Brief.pdf')).toBe('pdf');
    expect(ablageArt('notiz.txt')).toBeNull();
    expect(ablageArt('.scan.jpg')).toBeNull();
    expect(ablageArt('~$scan.pdf')).toBeNull();
    expect(bildTyp('a.JPG')).toBe('image/jpeg');
    expect(bildTyp('a.tif')).toBe('image/tiff');
    expect(bildTyp('a.png')).toBe('image/png');
  });

  it('zeigt wartende Dateien nach Namen, Ordner und leere Dateien nicht', () => {
    const liste: Eintrag[] = [
      datei('scan10.jpg'), datei('scan2.jpg'), datei('Brief.pdf'), datei('leer.jpg', 0), datei('liesmich.txt'),
      { pfad: 'Scans/Eingang/Erledigt', name: 'Erledigt', art: 'ordner' },
    ];
    expect(wartendeDateien(liste, wahl()).map((e) => e.name)).toEqual(['Brief.pdf', 'scan2.jpg', 'scan10.jpg']);
  });

  it('übergeht ohne "Erledigt" die schon übernommenen Dateien', () => {
    const liste = [datei('a.jpg'), datei('b.jpg')];
    expect(wartendeDateien(liste, wahl({ erledigt: null, uebernommen: ['A.jpg'] })).map((e) => e.name)).toEqual(['b.jpg']);
    // Mit Unterordner zählt die Liste nicht: Was noch im Ordner liegt, wartet.
    expect(wartendeDateien(liste, wahl({ uebernommen: ['a.jpg'] })).map((e) => e.name)).toEqual(['a.jpg', 'b.jpg']);
  });

  it('nimmt von selbst nur Dateien, die sich nicht mehr ändern', () => {
    const vorher = [datei('a.jpg', 100, 1), datei('b.jpg', 50, 1)];
    const nachher = [datei('a.jpg', 100, 1), datei('b.jpg', 80, 2), datei('c.jpg')];
    expect(ruhende(vorher, nachher).map((e) => e.name)).toEqual(['a.jpg']);
    const ohneZeit: Eintrag = { pfad: 'x/d.jpg', name: 'd.jpg', art: 'datei' };
    expect(ruhende([ohneZeit], [ohneZeit])).toHaveLength(1);
  });

  it('findet in "Erledigt" einen freien Namen', () => {
    expect(erledigtPfad('Scans/Eingang', 'Erledigt', 'scan.jpg', new Set())).toBe('Scans/Eingang/Erledigt/scan.jpg');
    expect(erledigtPfad('Scans/Eingang', 'Erledigt', 'scan.jpg', new Set(['SCAN.jpg', 'scan (2).jpg']))).toBe('Scans/Eingang/Erledigt/scan (3).jpg');
    expect(erledigtPfad('E', 'Erledigt', 'ohne', new Set(['ohne']))).toBe('E/Erledigt/ohne (2)');
  });

  it('rechnet PDF-Seiten in 300 dpi, große Seiten begrenzt', () => {
    expect(pdfPixel(595, 842)).toEqual({ breite: 2479, hoehe: 3508 });
    const plan = pdfPixel(2384, 3370);
    expect(Math.max(plan.breite, plan.hoehe)).toBe(4200);
  });

  it('erlaubt nicht die Mappe selbst als Ablage', () => {
    expect(ablageErlaubt('Scans/Buch', 'Scans/Eingang')).toBe(true);
    expect(ablageErlaubt('Scans/Buch', 'scans/buch')).toBe(false);
    expect(ablageErlaubt('Scans/Buch', 'Scans/Buch/Eingang')).toBe(false);
    expect(ablageErlaubt('Scans/Buch', 'Scans/Buchhaltung')).toBe(true);
  });
});

describe('Angabe ablage in mappe.json', () => {
  it('liest und schreibt die Ablage, gemerkte Namen nur ohne "Erledigt"', () => {
    expect(ablageLesen({ ordner: '/Scans/Eingang/', automatisch: true, erledigt: 'Erledigt' }))
      .toEqual({ ordner: 'Scans/Eingang', automatisch: true, erledigt: 'Erledigt', uebernommen: [] });
    expect(ablageLesen({ ordner: '../weg' })).toBeNull();
    expect(ablageLesen({ automatisch: true })).toBeNull();
    expect(ablageLesen({ ordner: 'E', erledigt: 'a/b' })?.erledigt).toBeNull();
    expect(ablageSchreiben(wahl({ uebernommen: ['a.jpg'] }))).toEqual({ ordner: 'Scans/Eingang', automatisch: true, erledigt: 'Erledigt' });
    expect(ablageSchreiben(wahl({ erledigt: null, uebernommen: ['a.jpg'] })).uebernommen).toEqual(['a.jpg']);
  });

  it('übersteht Lesen und Schreiben der Mappe', () => {
    const text = JSON.stringify({ fassung: 1, seiten: [], herkunft: {}, ablage: { ordner: 'Scans/Eingang', automatisch: false, erledigt: null, uebernommen: ['x.pdf'] } });
    const m = mappeLesen(text);
    expect(m.ok && m.mappe.ablage).toEqual({ ordner: 'Scans/Eingang', automatisch: false, erledigt: null, uebernommen: ['x.pdf'] });
    const wieder = m.ok ? mappeLesen(mappeSchreiben(m.mappe)) : null;
    expect(wieder?.ok && wieder.mappe.ablage?.uebernommen).toEqual(['x.pdf']);
  });

  it('behält eine Ablage, die MarkdownCraft nicht lesen kann', () => {
    const m = mappeLesen(JSON.stringify({ fassung: 1, seiten: [], ablage: { quelle: 'scanner' } }));
    expect(m.ok && m.mappe.ablage).toBeUndefined();
    expect(m.ok && JSON.parse(mappeSchreiben(m.mappe)).ablage).toEqual({ quelle: 'scanner' });
  });

  it('führt die Ablage zweier Geräte zusammen: die geänderte gewinnt', () => {
    const basis = mappeSchreiben({ fassung: 1, seiten: [], herkunft: {}, texte: {}, texteFremd: {}, fremd: {} });
    const eigen = mappeSchreiben({ fassung: 1, seiten: [], herkunft: {}, texte: {}, texteFremd: {}, ablage: wahl(), fremd: {} });
    const fremd = mappeSchreiben({ fassung: 1, seiten: ['scan-1.jpg'], herkunft: {}, texte: {}, texteFremd: {}, fremd: {} });
    const zusammen = mappeZusammenfuehren(basis, eigen, fremd);
    const m = zusammen ? mappeLesen(zusammen) : null;
    expect(m?.ok && m.mappe.ablage?.ordner).toBe('Scans/Eingang');
    expect(m?.ok && m.mappe.seiten).toEqual(['scan-1.jpg']);
  });
});
