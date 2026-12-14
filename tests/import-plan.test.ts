/** Plan zum Importieren: sichere Pfade, bekannte Arten, nichts überschreibt Vorhandenes. */
import { describe, expect, it } from 'vitest';
import { importArt, importPlan, noetigeOrdner } from '../src/import/plan';

const q = (pfad: string, groesse = 1) => ({ pfad, groesse });

describe('Importplan', () => {
  it('erkennt die Arten, die MarkdownCraft aufnimmt', () => {
    expect(importArt('a.md')).toBe('seite');
    expect(importArt('a.txt')).toBe('seite');
    expect(importArt('a.handschrift.svg')).toBe('handschrift');
    expect(importArt('a.jpg')).toBe('bild');
    expect(importArt('a.pdf')).toBe('pdf');
    expect(importArt('a.mp3')).toBe('audio');
    expect(importArt('setup.exe')).toBeNull();
    expect(importArt('ohne')).toBeNull();
  });

  it('neue Dateien kommen unverändert, Unbekanntes und unsichere Pfade bleiben draußen', () => {
    const plan = importPlan([q('Rezepte/Kuchen.md'), q('Rezepte/Kuchen/assets/apfel.jpg'), q('setup.exe'), q('../../böse.md'), q('a/../../x.md'), q('/etc/passwd.md')], []);
    expect(plan.map((e) => [e.quelle, e.ziel, e.status, e.grund ?? ''])).toEqual([
      ['Rezepte/Kuchen.md', 'Rezepte/Kuchen.md', 'neu', ''],
      ['Rezepte/Kuchen/assets/apfel.jpg', 'Rezepte/Kuchen/assets/apfel.jpg', 'neu', ''],
      ['setup.exe', null, 'draussen', 'art'],
      ['../../böse.md', null, 'draussen', 'pfad'],
      ['a/../../x.md', null, 'draussen', 'pfad'],
      ['/etc/passwd.md', null, 'draussen', 'pfad'],
    ]);
  });

  it('Namen, die Anzeige oder Export verfälschen, bleiben draußen', () => {
    const plan = importPlan([q('con.md'), q('a./b.md'), q('b.md '), q('\u202Egnp.md'), q('ok.md')], []);
    expect(plan.map((e) => [e.quelle, e.status])).toEqual([
      ['con.md', 'draussen'],
      ['a./b.md', 'draussen'],
      ['b.md ', 'draussen'],
      ['\u202Egnp.md', 'draussen'],
      ['ok.md', 'neu'],
    ]);
  });

  it('der Ordner .klartext fällt auch mit Punkt am Ende und in Großschreibung weg', () => {
    // Zusammengesetzt, damit das Umbenennen für den öffentlichen Baum den Ordnernamen hier nicht ändert.
    const gross = `.${'KLAR'}${'TEXT'}.`;
    expect(importPlan([q(`x/${gross}/a.md`), q('x/b.md')], []).map((e) => e.quelle)).toEqual(['x/b.md']);
  });

  it('Systemdateien fallen still weg', () => {
    const plan = importPlan([q('.DS_Store'), q('__MACOSX/._a.md'), q('Ordner/.klartext/kommentare/a.json'), q('Ordner/._a.md'), q('Ordner/a.md')], []);
    expect(plan.map((e) => e.quelle)).toEqual(['Ordner/a.md']);
  });

  it('ein vorhandener Name oben macht aus der ganzen Gruppe eine Kopie', () => {
    const plan = importPlan([q('Ideen.md'), q('Ideen/Unter.md'), q('Ideen/bild.png'), q('Neu.md')], ['Ideen.md', 'Ideen', 'Ideen 2.md']);
    expect(plan.map((e) => [e.ziel, e.status, e.alsName ?? ''])).toEqual([
      ['Ideen 3.md', 'kopie', 'Ideen 3'],
      ['Ideen 3/Unter.md', 'kopie', 'Ideen 3'],
      ['Ideen 3/bild.png', 'kopie', 'Ideen 3'],
      ['Neu.md', 'neu', ''],
    ]);
  });

  it('Groß- und Kleinschreibung zählt beim Vergleich nicht', () => {
    expect(importPlan([q('ideen.md')], ['IDEEN.md'])[0].ziel).toBe('ideen 2.md');
  });

  it('Handschrift behält ihre zweiteilige Endung', () => {
    expect(importPlan([q('Skizze.handschrift.svg')], ['Skizze.handschrift.svg'])[0].ziel).toBe('Skizze 2.handschrift.svg');
  });

  it('nennt die nötigen Ordner, flache zuerst', () => {
    const plan = importPlan([q('a/b/c.md'), q('a/d.md'), q('x.md')], []);
    expect(noetigeOrdner(plan)).toEqual(['a', 'a/b']);
  });
});
