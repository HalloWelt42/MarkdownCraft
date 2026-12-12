import { describe, expect, it, vi } from 'vitest';
import { OrdnerArbeitsbereich, EinzeldateiWurzel, FAEHIGKEITEN_ORDNER } from '../src/ablage/gemeinsam';
import type { Aenderung } from '../src/ablage/schnittstelle';
import type { BeobachterEintrag, DateiBeobachterBauer } from '../src/ablage/griffe';
import { adressenAttrappe, attrappe, AttrappenDatei, type AttrappenOptionen } from './ablage-attrappe';

async function bereichMit(dateien: Record<string, string>, o: AttrappenOptionen = {}, extra: Partial<ConstructorParameters<typeof OrdnerArbeitsbereich>[0]> = {}) {
  const fs = await attrappe(dateien, o).bereit();
  const adressen = adressenAttrappe();
  const bereich = new OrdnerArbeitsbereich({
    id: 'b1',
    name: 'Test',
    art: 'browser-speicher',
    wurzel: fs.wurzel,
    faehigkeiten: FAEHIGKEITEN_ORDNER,
    beobachter: null,
    uhr: () => fs.uhr.jetzt,
    adressen,
    ...extra,
  });
  return { fs, bereich, adressen };
}

describe('Ablage: Auflisten', () => {
  it('listet rekursiv und verbirgt .git, node_modules, .klartext', async () => {
    const { bereich } = await bereichMit({
      'a.md': 'A',
      'Ordner/b.md': 'B',
      '.git/config': 'x',
      'node_modules/p/index.js': 'x',
      '.klartext/reihenfolge.json': '{}',
    });
    const r = await bereich.auflisten('', { rekursiv: true });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.wert.map((e) => e.pfad).sort()).toEqual(['Ordner', 'Ordner/b.md', 'a.md']);
    const datei = r.wert.find((e) => e.pfad === 'a.md');
    expect(datei?.fassung?.groesse).toBe(1);
  });

  it('erlaubt interne Zugriffe auf .klartext', async () => {
    const { bereich } = await bereichMit({ '.klartext/reihenfolge.json': '{"":[]}' });
    const liste = await bereich.auflisten('.klartext');
    expect(liste.ok && liste.wert.map((e) => e.name)).toEqual(['reihenfolge.json']);
    const text = await bereich.leseText('.klartext/reihenfolge.json');
    expect(text.ok && text.wert.text).toBe('{"":[]}');
  });

  it('weist ungültige Pfade ab', async () => {
    const { bereich } = await bereichMit({});
    for (const pfad of ['../x.md', '/abs.md', 'a//b.md', 'a/./b.md']) {
      const r = await bereich.leseText(pfad);
      expect(r.ok ? 'ok' : r.fehler.art).toBe('ungueltiger_name');
    }
  });

  it('meldet fehlende Dateien als nicht_gefunden', async () => {
    const { bereich } = await bereichMit({});
    const r = await bereich.leseText('fehlt.md');
    expect(r.ok ? 'ok' : r.fehler.art).toBe('nicht_gefunden');
  });
});

describe('Ablage: Lesen und Schreiben', () => {
  it('behält BOM und Zeilenenden byte-genau', async () => {
    const { bereich, fs } = await bereichMit({});
    const text = '﻿# Titel\r\nZeile\r\n';
    const w = await bereich.schreibeText('bom.md', text);
    expect(w.ok).toBe(true);
    const r = await bereich.leseText('bom.md');
    expect(r.ok && r.wert.text).toBe(text);
    const roh = (fs.finden('bom.md') as AttrappenDatei).inhalt;
    expect([...roh.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  });

  it('erkennt Konflikte über die Fassung', async () => {
    const { bereich, fs } = await bereichMit({ 'a.md': 'eins' });
    const gelesen = await bereich.leseText('a.md');
    if (!gelesen.ok) throw new Error('lesen');
    await fs.schreiben('a.md', 'von außen');
    const w = await bereich.schreibeText('a.md', 'meins', { erwartet: gelesen.wert.fassung });
    expect(w.ok ? 'ok' : w.fehler.art).toBe('konflikt');
    expect(fs.lesen('a.md')).toBe('von außen');
  });

  it('schreibt mit passender Fassung und liefert die neue', async () => {
    const { bereich } = await bereichMit({ 'a.md': 'eins' });
    const gelesen = await bereich.leseText('a.md');
    if (!gelesen.ok) throw new Error('lesen');
    const w = await bereich.schreibeText('a.md', 'zwei', { erwartet: gelesen.wert.fassung });
    expect(w.ok).toBe(true);
    if (w.ok) expect(w.wert.groesse).toBe(4);
  });

  it('neu: true verweigert vorhandene Dateien', async () => {
    const { bereich } = await bereichMit({ 'a.md': 'eins' });
    const w = await bereich.schreibeText('a.md', 'x', { neu: true });
    expect(w.ok ? 'ok' : w.fehler.art).toBe('existiert_schon');
  });

  it('legt fehlende Elternordner beim Schreiben an', async () => {
    const { bereich, fs } = await bereichMit({});
    const w = await bereich.schreibeBinaer('Seite/assets/bild.png', new Uint8Array([1, 2, 3]));
    expect(w.ok).toBe(true);
    expect(fs.pfade()).toEqual(['Seite/assets/bild.png']);
  });
});

describe('Ablage: Verschieben, Kopieren, Papierkorb', () => {
  for (const mitMove of [false, true]) {
    it(`verschiebt Ordner samt Inhalt (${mitMove ? 'move()' : 'kopieren und entfernen'})`, async () => {
      const { bereich, fs } = await bereichMit({ 'A/x.md': 'X', 'A/B/y.md': 'Y', 'Z/': '' }, { mitMove });
      const r = await bereich.verschieben('A', 'Z/A2');
      expect(r.ok).toBe(true);
      expect(fs.pfade()).toEqual(['Z/A2/B/y.md', 'Z/A2/x.md']);
      expect(fs.lesen('Z/A2/B/y.md')).toBe('Y');
    });
  }

  it('verweigert Ziel, das schon existiert, und Ziel im eigenen Ordner', async () => {
    const { bereich } = await bereichMit({ 'a.md': 'A', 'b.md': 'B', 'O/x.md': '' });
    const r1 = await bereich.verschieben('a.md', 'b.md');
    expect(r1.ok ? 'ok' : r1.fehler.art).toBe('existiert_schon');
    const r2 = await bereich.verschieben('O', 'O/innen');
    expect(r2.ok ? 'ok' : r2.fehler.art).toBe('ungueltiger_name');
  });

  it('benennt nur die Schreibweise um, ohne Verlust (Systeme ohne Groß/Klein)', async () => {
    const { bereich, fs } = await bereichMit({ 'notiz.md': 'Inhalt' }, { grossKleinEgal: true });
    const r = await bereich.verschieben('notiz.md', 'Notiz.md');
    expect(r.ok).toBe(true);
    expect(fs.pfade()).toEqual(['Notiz.md']);
    expect(fs.lesen('Notiz.md')).toBe('Inhalt');
  });

  it('überschreibt bei Systemen mit Groß/Klein keine andere Datei gleicher Schreibweise', async () => {
    const { bereich, fs } = await bereichMit({ 'notiz.md': 'klein', 'Notiz.md': 'groß' });
    const r = await bereich.verschieben('notiz.md', 'Notiz.md');
    expect(r.ok ? 'ok' : r.fehler.art).toBe('existiert_schon');
    expect(fs.lesen('notiz.md')).toBe('klein');
    expect(fs.lesen('Notiz.md')).toBe('groß');
  });

  it('kopiert Dateien und Ordner', async () => {
    const { bereich, fs } = await bereichMit({ 'A/x.md': 'X' });
    expect((await bereich.kopieren('A', 'A Kopie')).ok).toBe(true);
    expect(fs.pfade()).toEqual(['A Kopie/x.md', 'A/x.md']);
  });

  it('legt in den Papierkorb unter .klartext/papierkorb/<zeit>/<pfad> und löscht nie', async () => {
    const { bereich, fs } = await bereichMit({ 'O/a.md': 'A' });
    const r = await bereich.inPapierkorb('O/a.md');
    expect(r.ok).toBe(true);
    const pfade = fs.pfade();
    expect(pfade).toHaveLength(2);
    expect(pfade.some((p) => /^\.klartext\/papierkorb\/[^/]+\/O\/a\.md$/.test(p))).toBe(true);
    const zweiter = await bereichMit({});
    expect((await zweiter.bereich.inPapierkorb('fehlt.md')).ok).toBe(false);
  });

  it('zweimal dieselbe Datei im selben Augenblick bekommt eigene Papierkorb-Ordner', async () => {
    const { bereich, fs } = await bereichMit({ 'a.md': '1' });
    const fest = fs.uhr.jetzt;
    const b2 = new OrdnerArbeitsbereich({ id: 'x', name: 'x', art: 'browser-speicher', wurzel: fs.wurzel, faehigkeiten: FAEHIGKEITEN_ORDNER, beobachter: null, uhr: () => fest });
    expect((await b2.inPapierkorb('a.md')).ok).toBe(true);
    await fs.schreiben('a.md', '2');
    expect((await b2.inPapierkorb('a.md')).ok).toBe(true);
    expect(fs.pfade().filter((p) => p.endsWith('/a.md'))).toHaveLength(2);
    void bereich;
  });

  it('Papierkorb von .klartext selbst ist nicht erlaubt', async () => {
    const { bereich } = await bereichMit({ '.klartext/reihenfolge.json': '{}' });
    const r = await bereich.inPapierkorb('.klartext/reihenfolge.json');
    expect(r.ok ? 'ok' : r.fehler.art).toBe('ungueltiger_name');
  });
});

describe('Ablage: Anzeigeadressen', () => {
  it('liefert dieselbe Adresse bis zur Änderung und gibt beim Schließen frei', async () => {
    const { bereich, fs, adressen } = await bereichMit({ 'bild.png': 'x' });
    const a1 = await bereich.anzeigeUrl('bild.png');
    const a2 = await bereich.anzeigeUrl('bild.png');
    expect(a1.ok && a2.ok && a1.wert === a2.wert).toBe(true);
    await fs.schreiben('bild.png', 'neu');
    const a3 = await bereich.anzeigeUrl('bild.png');
    expect(a3.ok && a1.ok && a3.wert !== a1.wert).toBe(true);
    expect(adressen.offen.size).toBe(1);
    bereich.schliessen();
    expect(adressen.offen.size).toBe(0);
  });
});

describe('Ablage: Überwachen per Abfrage', () => {
  it('meldet Änderungen von außen, eigene nicht', async () => {
    const { bereich, fs } = await bereichMit({ 'a.md': 'A', 'b.md': 'B' });
    const gemeldet: Aenderung[] = [];
    const ab = bereich.ueberwachen((a) => gemeldet.push(...a));
    await vi.waitFor(async () => {
      await bereich.jetztAbgleichen();
    });
    await bereich.leseText('a.md');
    await bereich.schreibeText('a.md', 'eigene Änderung');
    await bereich.jetztAbgleichen();
    expect(gemeldet).toEqual([]);
    await fs.schreiben('b.md', 'fremd');
    await fs.schreiben('neu.md', 'neu');
    fs.entfernen('a.md');
    await bereich.jetztAbgleichen();
    expect(gemeldet).toEqual(
      expect.arrayContaining([
        { art: 'geaendert', pfad: 'b.md' },
        { art: 'neu', pfad: 'neu.md' },
        { art: 'entfernt', pfad: 'a.md' },
      ]),
    );
    ab();
  });

  it('eigenes Verschieben wird nicht als Änderung gemeldet', async () => {
    const { bereich } = await bereichMit({ 'A/x.md': 'X' });
    const gemeldet: Aenderung[] = [];
    bereich.ueberwachen((a) => gemeldet.push(...a));
    await bereich.jetztAbgleichen();
    await bereich.verschieben('A', 'B');
    await bereich.jetztAbgleichen();
    expect(gemeldet).toEqual([]);
  });

  it('nutzt den Beobachter, wenn vorhanden, und filtert eigene Schreibvorgänge', async () => {
    let melden: (e: BeobachterEintrag[]) => void = () => undefined;
    const Beobachter = class {
      constructor(r: (e: BeobachterEintrag[]) => void) {
        melden = r;
      }
      async observe() {}
      disconnect() {}
    } as unknown as DateiBeobachterBauer;
    const { bereich, fs } = await bereichMit({ 'a.md': 'A' }, {}, { beobachter: Beobachter });
    const gemeldet: Aenderung[] = [];
    bereich.ueberwachen((a) => gemeldet.push(...a));
    await vi.waitFor(() => expect(melden).not.toBeUndefined());
    await new Promise((r) => setTimeout(r, 0));
    await bereich.schreibeText('a.md', 'eigen');
    melden([{ type: 'modified', relativePathComponents: ['a.md'] }]);
    await new Promise((r) => setTimeout(r, 0));
    expect(gemeldet).toEqual([]);
    await fs.schreiben('a.md', 'fremd');
    melden([{ type: 'modified', relativePathComponents: ['a.md'] }]);
    melden([{ type: 'appeared', relativePathComponents: ['.klartext', 'x.json'] }]);
    await vi.waitFor(() => expect(gemeldet).toEqual([{ art: 'geaendert', pfad: 'a.md' }]));
  });
});

describe('Ablage: Einzeldatei', () => {
  it('bietet genau die eine Datei und verweigert alles andere', async () => {
    const fs = await attrappe({ 'notiz.md': 'Hallo' }).bereit();
    const datei = fs.finden('notiz.md') as AttrappenDatei;
    const bereich = new OrdnerArbeitsbereich({
      id: 'e',
      name: 'notiz.md',
      art: 'browser-ordner',
      wurzel: new EinzeldateiWurzel(datei),
      einzeldatei: 'notiz.md',
      faehigkeiten: { ...FAEHIGKEITEN_ORDNER, ordner: false },
      beobachter: null,
    });
    const liste = await bereich.auflisten('', { rekursiv: true });
    expect(liste.ok && liste.wert.map((e) => e.pfad)).toEqual(['notiz.md']);
    expect((await bereich.schreibeText('notiz.md', 'Neu')).ok).toBe(true);
    expect(fs.lesen('notiz.md')).toBe('Neu');
    const fremd = await bereich.schreibeText('andere.md', 'x');
    expect(fremd.ok ? 'ok' : fremd.fehler.art).toBe('keine_berechtigung');
    const korb = await bereich.inPapierkorb('notiz.md');
    expect(korb.ok ? 'ok' : korb.fehler.art).toBe('keine_berechtigung');
  });
});
