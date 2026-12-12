/**
 * Ordner als ZIP: ZIP schreiben (gepackt und ungepackt, Namen mit Umlauten, Zeitstempel, Abbruch, Gegenprobe
 * mit dem `unzip` des Systems), der Umfang eines Ordners (ohne Pfade mit Punkt, Anhänge nach der Anhangregel,
 * Verweise der Seiten, Pfade relativ zur Wurzel) aus dem echten Kern und der Ablauf über die Ablage samt fehlender
 * Dateien und Fortschritt.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { unzipSync } from 'fflate';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FAEHIGKEITEN_ORDNER, OrdnerArbeitsbereich } from '../src/ablage/gemeinsam';
import { schlecht, type Eintrag } from '../src/ablage/schnittstelle';
import { KEINE_VERBINDUNG } from '../src/ablage/zentral-dienst';
import { ordnerZipErstellen, type ZipStand } from '../src/export/ordnerzip';
import { passtInZip, schonGepackt, ZIP_GRENZEN, ZipSchreiber, ZipZuGross } from '../src/export/zip';
import { ArbeitsbereichKern } from '../src/kern/arbeitsbereich.svelte';
import { einstellungen, zuruecksetzen } from '../src/kern/einstellungen.svelte';
import { EreignisBus, type KernEreignisse } from '../src/kern/ereignisse';
import { umfangBestimmen, type ExportUmfang } from '../src/kern/exportumfang';
import { gemeinsamerOrdner } from '../src/kern/pfade';
import { adressenAttrappe, attrappe } from './ablage-attrappe';

const ordner: string[] = [];
afterEach(() => {
  for (const o of ordner.splice(0)) rmSync(o, { recursive: true, force: true });
});
beforeEach(() => {
  zuruecksetzen();
  localStorage.clear();
});

async function bytes(blob: Blob | null): Promise<Uint8Array> {
  if (!blob) throw new Error('kein ZIP');
  return new Uint8Array(await blob.arrayBuffer());
}

interface Verzeichniseintrag {
  name: string;
  methode: number;
  utf8: boolean;
  jahr: number;
}

/** Liest das zentrale Verzeichnis eines ZIP selbst (Name, Packart, UTF-8-Kennzeichen, Jahr des Zeitstempels). */
function verzeichnis(zip: Uint8Array): Verzeichniseintrag[] {
  const sicht = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  let ende = zip.length - 22;
  while (ende >= 0 && sicht.getUint32(ende, true) !== 0x06054b50) ende--;
  const anzahl = sicht.getUint16(ende + 10, true);
  let stelle = sicht.getUint32(ende + 16, true);
  const liste: Verzeichniseintrag[] = [];
  for (let i = 0; i < anzahl; i++) {
    const flags = sicht.getUint16(stelle + 8, true);
    const datum = sicht.getUint16(stelle + 14, true);
    const laenge = sicht.getUint16(stelle + 28, true);
    const extra = sicht.getUint16(stelle + 30, true);
    const kommentar = sicht.getUint16(stelle + 32, true);
    liste.push({
      name: new TextDecoder().decode(zip.subarray(stelle + 46, stelle + 46 + laenge)),
      methode: sicht.getUint16(stelle + 10, true),
      utf8: (flags & 0x800) !== 0,
      jahr: 1980 + (datum >> 9),
    });
    stelle += 46 + laenge + extra + kommentar;
  }
  return liste;
}

/**
 * Erste Stelle, an der zwei Bytefolgen abweichen, sonst -1. Für Dateien von Megabytes: Sie als Zahlenlisten zu
 * spreizen und mit `toEqual` zu vergleichen kostete fast eine Sekunde je Datei, unter Last über die Frist.
 */
function ersteAbweichung(a: Uint8Array, b: Uint8Array): number {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return i;
  return a.length === b.length ? -1 : n;
}

/** Prüft das ZIP mit dem `unzip` des Systems (eigene Umsetzung, nicht die, die geschrieben hat). */
function systemPruefung(zip: Uint8Array): string {
  const o = mkdtempSync(join(tmpdir(), 'markdowncraft-zip-'));
  ordner.push(o);
  const datei = join(o, 'probe.zip');
  writeFileSync(datei, zip);
  const r = spawnSync('unzip', ['-tq', datei], { encoding: 'utf-8' });
  return `${r.status} ${r.stdout}${r.stderr}`;
}

const text = (t: string) => new TextEncoder().encode(t);

describe('ZIP schreiben', () => {
  it('Text gepackt, Bilder unverändert, Namen mit Umlauten in UTF-8, Inhalt gleich', async () => {
    const schreiber = new ZipSchreiber();
    const lang = 'Ärger mit Öl und Straße. '.repeat(200);
    const bild = new Uint8Array(3000).map((_, i) => (i * 7919) % 251);
    await schreiber.hinzufuegen({ name: 'Übersicht.md', daten: text(lang), geaendert: Date.UTC(2026, 11, 5, 10) });
    await schreiber.hinzufuegen({ name: 'assets/Foto Straße.png', daten: bild });
    await schreiber.hinzufuegen({ name: 'leer.txt', daten: new Uint8Array() });
    const zip = await bytes(schreiber.abschliessen());
    const inhalt = unzipSync(zip);
    expect(Object.keys(inhalt)).toEqual(['Übersicht.md', 'assets/Foto Straße.png', 'leer.txt']);
    expect(new TextDecoder().decode(inhalt['Übersicht.md'])).toBe(lang);
    expect([...inhalt['assets/Foto Straße.png']]).toEqual([...bild]);
    expect(inhalt['leer.txt'].length).toBe(0);
    const v = verzeichnis(zip);
    expect(v.map((e) => [e.name, e.methode, e.utf8])).toEqual([
      ['Übersicht.md', 8, true],
      ['assets/Foto Straße.png', 0, true],
      ['leer.txt', 8, false],
    ]);
    expect(v[0].jahr).toBe(2026);
    expect(zip.length).toBeLessThan(lang.length);
    expect(systemPruefung(zip)).toMatch(/^0 No errors detected/);
  });

  it('große Datei in Stücken, Zeitstempel außerhalb von 1980 bis 2099 werden begrenzt', async () => {
    const schreiber = new ZipSchreiber();
    const gross = new Uint8Array(2_500_000).map((_, i) => i % 97);
    await schreiber.hinzufuegen({ name: 'gross.bin', daten: gross, geaendert: 0 });
    await schreiber.hinzufuegen({ name: 'zukunft.md', daten: text('x'), geaendert: Date.UTC(2150, 0, 1) });
    const zip = await bytes(schreiber.abschliessen());
    expect(ersteAbweichung(unzipSync(zip)['gross.bin'], gross)).toBe(-1);
    expect(verzeichnis(zip).map((e) => e.jahr)).toEqual([1980, 2099]);
    expect(systemPruefung(zip)).toMatch(/^0 No errors detected/);
  });

  it('hält nur wenige gepackte Bytes als Stücke, der Rest liegt in Blobs; das ZIP bleibt dasselbe', async () => {
    const blobBytes = 256 * 1024;
    const schreiber = new ZipSchreiber({ blobBytes });
    const hoechstens: number[] = [];
    const bild = new Uint8Array(3_000_000).map((_, i) => (i * 7919) % 251);
    const absatz = 'Absatz mit etwas Text. '.repeat(40_000);
    const textDatei = text(absatz);
    for (const [name, daten] of [['a.png', bild], ['b.md', textDatei], ['c.png', bild.subarray(0, 700_000)]] as const) {
      await schreiber.hinzufuegen({ name, daten });
      hoechstens.push(schreiber.gehalten);
    }
    // Eine Datei geht in Stücken von 1 MB hinein; mehr als ein Stück über der Schwelle liegt nie offen da.
    expect(Math.max(...hoechstens)).toBeLessThan(blobBytes + ZIP_GRENZEN.stueckBytes);
    const zip = schreiber.abschliessen();
    expect(schreiber.gehalten).toBe(0);
    const inhalt = unzipSync(await bytes(zip));
    expect(ersteAbweichung(inhalt['a.png'], bild)).toBe(-1);
    expect(new TextDecoder().decode(inhalt['b.md'])).toBe(absatz);
    expect(inhalt['c.png'].length).toBe(700_000);
    expect(systemPruefung(await bytes(zip))).toMatch(/^0 No errors detected/);
  });

  it('Abbruch greift vor einer Datei und mitten in einer großen', async () => {
    const vorher = new AbortController();
    vorher.abort();
    await expect(new ZipSchreiber().hinzufuegen({ name: 'a.md', daten: text('a') }, vorher.signal)).rejects.toMatchObject({ name: 'AbortError' });
    const mitten = new AbortController();
    const schreiber = new ZipSchreiber();
    const lauf = schreiber.hinzufuegen({ name: 'gross.bin', daten: new Uint8Array(3_000_000) }, mitten.signal);
    mitten.abort();
    await expect(lauf).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('mehr, als ein ZIP ohne ZIP64 fasst, wird abgewiesen, statt ein kaputtes ZIP zu schreiben', async () => {
    expect([ZIP_GRENZEN.eintraege, ZIP_GRENZEN.bytes]).toEqual([65_535, 4_294_967_295]);
    expect(passtInZip(65_535, 1_000_000)).toBe(true);
    expect(passtInZip(65_536, 0)).toBe(false);
    expect(passtInZip(1, 4_000_000_000)).toBe(true);
    expect(passtInZip(1, 4_294_967_295)).toBe(false);
    // Mit kleinen Grenzen: Der dritte Eintrag passt nicht mehr, ebenso eine Datei über der Bytegrenze.
    const drei = new ZipSchreiber({ eintraege: 2, bytes: 1_000_000 });
    await drei.hinzufuegen({ name: 'a.md', daten: text('a') });
    await drei.hinzufuegen({ name: 'b.md', daten: text('b') });
    await expect(drei.hinzufuegen({ name: 'c.md', daten: text('c') })).rejects.toBeInstanceOf(ZipZuGross);
    expect(Object.keys(unzipSync(await bytes(drei.abschliessen())))).toEqual(['a.md', 'b.md']);
    const knapp = new ZipSchreiber({ eintraege: 10, bytes: 1_000 });
    await knapp.hinzufuegen({ name: 'klein.md', daten: new Uint8Array(500) });
    await expect(knapp.hinzufuegen({ name: 'noch.md', daten: new Uint8Array(500) })).rejects.toMatchObject({ name: 'ZipZuGross' });
  });

  it('schon gepackt nach Endung, ohne Endung oder mit Punkt im Ordner nicht', () => {
    expect(['a.PNG', 'b/c.jpeg', 'd.pdf', 'e.zip', 'f.mp4', 'g.woff2'].every(schonGepackt)).toBe(true);
    expect(['a.md', 'b.svg', 'c.txt', 'd.json', 'Makefile', 'x.png/datei'].some(schonGepackt)).toBe(false);
  });
});

// ---------- Umfang ----------

const e = (pfad: string, art: Eintrag['art'] = 'datei', groesse = 10): Eintrag => ({
  pfad,
  name: pfad.slice(pfad.lastIndexOf('/') + 1),
  art,
  fassung: art === 'datei' ? { geaendert: 1_000, groesse } : undefined,
});

describe('Umfang eines Ordners', () => {
  it('gemeinsamer Ordner zweier Pfade, ganze Teile statt Buchstaben', () => {
    expect(gemeinsamerOrdner('Archiv/2026', 'Archiv/assets')).toBe('Archiv');
    expect(gemeinsamerOrdner('Archiv/2026', 'Archiv/2026/Bericht')).toBe('Archiv/2026');
    expect(gemeinsamerOrdner('Archiv', 'Archivalien')).toBe('');
    expect(gemeinsamerOrdner('', 'assets')).toBe('');
  });

  const eintraege = [
    e('Projekte.md'),
    e('Projekte', 'ordner'),
    e('Projekte/Plan.md'),
    e('Projekte/assets/plan.png'),
    e('Projekte/.DS_Store'),
    e('Projekte/.obsidian/app.json'),
    e('assets/projekt.png'),
    e('assets/fremd.png'),
    e('assets/Skizze.handschrift.svg'),
    e('Andere.md'),
    e('Notizen.txt'),
  ];
  const verweise: Record<string, string[]> = {
    'Projekte.md': ['Projekte/Plan.md', 'assets/projekt.png', 'Andere.md', 'Notizen.txt', 'assets/Skizze.handschrift.svg', 'fehlt.png'],
    'Projekte/Plan.md': ['../außerhalb.png'],
  };

  it('nimmt den Ordner ohne Pfade mit Punkt, aus dem gemeinsamen Anhangordner nur, worauf die Seiten verweisen', () => {
    const u = umfangBestimmen({ name: 'Projekte', ort: '', teile: ['Projekte.md', 'Projekte'], eintraege, verweise: (s) => verweise[s] ?? [] });
    expect(u.dateien.map((d) => d.imZip)).toEqual([
      'Projekte.md',
      'Projekte/Plan.md',
      'Projekte/assets/plan.png',
      'assets/Skizze.handschrift.svg',
      'assets/projekt.png',
    ]);
    expect(u.bytes).toBe(50);
    expect(u.dateien[0]).toEqual({ pfad: 'Projekte.md', imZip: 'Projekte.md', groesse: 10, geaendert: 1_000 });
  });

  const tief = [
    e('Archiv/2026/Bericht.md'),
    e('Archiv/2026/Bericht/Anhang.md'),
    e('Archiv/2026/assets/b.png'),
    e('Archiv/assets/oben.png'),
    e('Archiv/2026/Bericht/.klartext/x'),
    e('Handschrift/Skizze.handschrift.svg'),
    e('Archiv/2026/.bilder/versteckt.png'),
  ];
  const bericht = (ziele: string[]) =>
    umfangBestimmen({
      name: 'Bericht',
      ort: 'Archiv/2026',
      teile: ['Archiv/2026/Bericht.md', 'Archiv/2026/Bericht'],
      eintraege: tief,
      verweise: (s) => (s === 'Archiv/2026/Bericht.md' ? ziele : []),
    });

  it('Pfade im ZIP relativ zum Ordner, in dem der Ordner steht, solange alles darin liegt', () => {
    const u = bericht(['Archiv/2026/assets/b.png']);
    expect(u.wurzel).toBe('Archiv/2026');
    expect(u.dateien.map((d) => [d.pfad, d.imZip])).toEqual([
      ['Archiv/2026/Bericht.md', 'Bericht.md'],
      ['Archiv/2026/Bericht/Anhang.md', 'Bericht/Anhang.md'],
      ['Archiv/2026/assets/b.png', 'assets/b.png'],
    ]);
    expect(u.ausgelassen).toEqual([]);
  });

  it('zeigt eine Seite auf eine Datei weiter oben, beginnt das ZIP beim gemeinsamen Elternordner, nichts fällt heraus', () => {
    const oben = bericht(['Archiv/2026/assets/b.png', 'Archiv/assets/oben.png']);
    expect(oben.wurzel).toBe('Archiv');
    expect(oben.dateien.map((d) => d.imZip)).toEqual(['2026/Bericht.md', '2026/Bericht/Anhang.md', '2026/assets/b.png', 'assets/oben.png']);
    const ganzOben = bericht(['Handschrift/Skizze.handschrift.svg']);
    expect(ganzOben.wurzel).toBe('');
    expect(ganzOben.dateien.map((d) => d.imZip)).toEqual([
      'Archiv/2026/Bericht.md',
      'Archiv/2026/Bericht/Anhang.md',
      'Handschrift/Skizze.handschrift.svg',
    ]);
  });

  it('eine Datei mit Punkt, auf die eine Seite zeigt, bleibt draußen und steht mit Grund im Ergebnis', () => {
    const u = bericht(['Archiv/2026/.bilder/versteckt.png', 'Archiv/2026/Bericht/.klartext/x']);
    expect(u.dateien.map((d) => d.imZip)).toEqual(['Bericht.md', 'Bericht/Anhang.md']);
    expect(u.ausgelassen).toEqual([
      { pfad: 'Archiv/2026/.bilder/versteckt.png', grund: 'verborgen' },
      { pfad: 'Archiv/2026/Bericht/.klartext/x', grund: 'verborgen' },
    ]);
  });

  it('Dateien mit Backslash im Pfad im ZIP bleiben draußen und stehen mit Grund im Ergebnis', () => {
    const u = umfangBestimmen({
      name: 'Bericht',
      ort: 'Archiv',
      teile: ['Archiv/Bericht.md', 'Archiv/Bericht'],
      eintraege: [e('Archiv/Bericht.md'), e('Archiv/Bericht/Alt\\Neu.md'), e('Archiv/Bericht/a\\b/c.png'), e('Archiv/Bericht/gut.png')],
      verweise: () => [],
    });
    expect(u.dateien.map((d) => d.imZip)).toEqual(['Bericht.md', 'Bericht/gut.png']);
    expect(u.ausgelassen).toEqual([
      { pfad: 'Archiv/Bericht/Alt\\Neu.md', grund: 'backslash' },
      { pfad: 'Archiv/Bericht/a\\b/c.png', grund: 'backslash' },
    ]);
  });

  it('ein Backslash über der Wurzel des ZIP stört nicht', () => {
    const u = umfangBestimmen({
      name: 'Bericht',
      ort: 'Alt\\Neu',
      teile: ['Alt\\Neu/Bericht.md', 'Alt\\Neu/Bericht'],
      eintraege: [e('Alt\\Neu/Bericht.md'), e('Alt\\Neu/Bericht/Plan.md')],
      verweise: () => [],
    });
    expect(u.wurzel).toBe('Alt\\Neu');
    expect(u.dateien.map((d) => d.imZip)).toEqual(['Bericht.md', 'Bericht/Plan.md']);
    expect(u.ausgelassen).toEqual([]);
  });

  it('der ganze Bereich: alles ohne Pfade mit Punkt', () => {
    const u = umfangBestimmen({ name: 'Notizen', ort: '', teile: [''], eintraege, verweise: () => [] });
    expect(u.dateien.map((d) => d.imZip)).toEqual([
      'Andere.md',
      'Notizen.txt',
      'Projekte.md',
      'Projekte/Plan.md',
      'Projekte/assets/plan.png',
      'assets/Skizze.handschrift.svg',
      'assets/fremd.png',
      'assets/projekt.png',
    ]);
  });
});

// ---------- Kern und Ablauf ----------

async function kernMit(dateien: Record<string, string>) {
  const fs = await attrappe(dateien).bereit();
  const bereich = new OrdnerArbeitsbereich({
    id: `b-${Math.random()}`,
    name: 'Notizen',
    art: 'browser-speicher',
    wurzel: fs.wurzel,
    faehigkeiten: FAEHIGKEITEN_ORDNER,
    beobachter: null,
    uhr: () => fs.uhr.jetzt,
    adressen: adressenAttrappe(),
  });
  const kern = new ArbeitsbereichKern(new EreignisBus<KernEreignisse>());
  await kern.oeffnen(bereich);
  return { fs, bereich, kern };
}

const BEREICH = {
  'Start.md': '# Start\n\n![Logo](assets/logo.png)\n',
  'Projekte.md': '# Projekte\n\n[Plan](Projekte/Plan.md) ![Bild](assets/projekt%20bild.png) [[Start]] [Start](Start.md)\n',
  'Projekte/Plan.md': '# Plan\n\n![Skizze](assets/skizze.png)\n',
  'Projekte/assets/skizze.png': 'PNG-Skizze',
  'Projekte/.DS_Store': 'x',
  'Projekte/.obsidian/app.json': '{}',
  'assets/logo.png': 'PNG-Logo',
  'assets/projekt bild.png': 'PNG-Projekt',
  '.klartext/reihenfolge.json': '{}',
};

const namen = (u: { ok: boolean; wert?: ExportUmfang }) => (u.ok ? u.wert!.dateien.map((d) => d.imZip) : []);

describe('Umfang aus dem Kern', () => {
  it('Ordner mit gemeinsamem Anhangordner "assets": nur die Anhänge seiner Seiten, Wiki-Links und andere Seiten nicht', async () => {
    const { kern } = await kernMit(BEREICH);
    const u = await kern.exportUmfang('Projekte.md');
    expect(u.ok && u.wert.name).toBe('Projekte');
    expect(namen(u)).toEqual(['Projekte.md', 'Projekte/Plan.md', 'Projekte/assets/skizze.png', 'assets/projekt bild.png']);
  });

  it('Anhangregel "{seite}.assets": der Anhangordner der Seite geht ganz mit', async () => {
    einstellungen.anhangOrdner = '{seite}.assets';
    const { kern } = await kernMit({
      'Projekte.md': '# Projekte\n',
      'Projekte.assets/ungenutzt.png': 'A',
      'Projekte/Plan.md': '![x](Plan.assets/x.png)\n',
      'Projekte/Plan.assets/x.png': 'B',
      'Andere.assets/y.png': 'C',
    });
    expect(namen(await kern.exportUmfang('Projekte.md'))).toEqual(['Projekte.assets/ungenutzt.png', 'Projekte.md', 'Projekte/Plan.assets/x.png', 'Projekte/Plan.md']);
  });

  it('Bilder und Handschrift-Notizen über dem Ordner kommen mit, die Pfade bleiben gültig', async () => {
    const { kern, bereich } = await kernMit({
      'Projekte/Alpha.md': '# Alpha\n\n![x](../assets/x.png) ![y](assets/y.png) ![Skizze](../Handschrift/Besprechung.handschrift.svg "width=60")\n',
      'Projekte/Alpha/Unter.md': '# Unter\n\n![z](../../assets/z.png)\n',
      'Projekte/assets/y.png': 'Y',
      'assets/x.png': 'X',
      'assets/z.png': 'Z',
      'assets/fremd.png': 'F',
      'Handschrift/Besprechung.handschrift.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>',
    });
    const u = await kern.exportUmfang('Projekte/Alpha.md');
    expect(u.ok && u.wert.wurzel).toBe('');
    const erwartet = ['Handschrift/Besprechung.handschrift.svg', 'Projekte/Alpha.md', 'Projekte/Alpha/Unter.md', 'Projekte/assets/y.png', 'assets/x.png', 'assets/z.png'];
    expect(namen(u)).toEqual(erwartet);
    if (!u.ok) return;
    const r = await ordnerZipErstellen(bereich, u.wert, { signal: new AbortController().signal, fortschritt: () => undefined });
    expect(r.fehlend).toEqual([]);
    expect(Object.keys(unzipSync(await bytes(r.zip))).sort()).toEqual(erwartet);
  });

  it('Ordner in zweiter Ebene: Pfade im ZIP ab dem Ordner, in dem er steht, nicht ab der Wurzel des Bereichs', async () => {
    const { kern, bereich } = await kernMit({
      'Archiv/2026/Bericht.md': '# Bericht\n\n[Anhang](Bericht/Anhang.md) ![b](assets/b.png)\n',
      'Archiv/2026/Bericht/Anhang.md': '# Anhang\n\n[Zurück](../Bericht.md)\n',
      'Archiv/2026/assets/b.png': 'PNG-B',
      'Archiv/2026/Anderes.md': '# Anderes\n',
    });
    const u = await kern.exportUmfang('Archiv/2026/Bericht.md');
    expect(u.ok && u.wert.name).toBe('Bericht');
    expect(namen(u)).toEqual(['Bericht.md', 'Bericht/Anhang.md', 'assets/b.png']);
    if (!u.ok) return;
    const r = await ordnerZipErstellen(bereich, u.wert, { signal: new AbortController().signal, fortschritt: () => undefined });
    expect(Object.keys(unzipSync(await bytes(r.zip))).sort()).toEqual(['Bericht.md', 'Bericht/Anhang.md', 'assets/b.png']);
  });

  it('ganzer Bereich ohne .klartext und andere Ordner mit Punkt; Seiten ohne Unterseiten sind kein Ordner', async () => {
    const { kern } = await kernMit(BEREICH);
    expect(namen(await kern.exportUmfang(null))).toEqual([
      'Projekte.md',
      'Projekte/Plan.md',
      'Projekte/assets/skizze.png',
      'Start.md',
      'assets/logo.png',
      'assets/projekt bild.png',
    ]);
    const seite = await kern.exportUmfang('Start.md');
    expect(seite.ok).toBe(false);
  });
});

describe('Ablauf über die Ablage', () => {
  it('schreibt die Dateien unter ihren Pfaden, meldet Fortschritt und nennt, was sich nicht lesen lässt', async () => {
    const { kern, bereich } = await kernMit(BEREICH);
    const u = await kern.exportUmfang('Projekte.md');
    if (!u.ok) throw new Error('kein Umfang');
    const stände: ZipStand[] = [];
    const lesend = {
      leseBinaer: (pfad: string) => (pfad === 'Projekte/assets/skizze.png' ? Promise.resolve(schlecht('abgebrochen', pfad)) : bereich.leseBinaer(pfad)),
    };
    const r = await ordnerZipErstellen(lesend, u.wert, { signal: new AbortController().signal, fortschritt: (s) => stände.push(s) });
    expect(r.dateien).toBe(3);
    expect(r.fehlend.map((f) => [f.datei.imZip, f.art])).toEqual([['Projekte/assets/skizze.png', 'abgebrochen']]);
    const inhalt = unzipSync(await bytes(r.zip));
    expect(Object.keys(inhalt).sort()).toEqual(['Projekte.md', 'Projekte/Plan.md', 'assets/projekt bild.png']);
    expect(new TextDecoder().decode(inhalt['assets/projekt bild.png'])).toBe('PNG-Projekt');
    expect(stände[0]).toEqual({ fertig: 0, gesamt: 4, bytes: 0 });
    expect(stände.at(-1)).toMatchObject({ fertig: 4, gesamt: 4 });
    expect(stände.map((s) => s.fertig)).toEqual([0, 1, 2, 3, 4]);
  });

  it('lässt sich keine Datei lesen, entsteht kein ZIP; das Ergebnis sagt je Datei, ob die Verbindung fehlte', async () => {
    const { kern } = await kernMit(BEREICH);
    const u = await kern.exportUmfang('Projekte.md');
    if (!u.ok) throw new Error('kein Umfang');
    const lauf = { signal: new AbortController().signal, fortschritt: () => undefined };
    const ohneNetz = { leseBinaer: (pfad: string) => Promise.resolve(schlecht('abgebrochen', pfad, KEINE_VERBINDUNG)) };
    const r = await ordnerZipErstellen(ohneNetz, u.wert, lauf);
    expect(r.zip).toBeNull();
    expect(r.dateien).toBe(0);
    expect(r.fehlend.map((f) => [f.datei.imZip, f.ohneNetz])).toEqual([
      ['Projekte.md', true],
      ['Projekte/Plan.md', true],
      ['Projekte/assets/skizze.png', true],
      ['assets/projekt bild.png', true],
    ]);

    const kaputt = {
      leseBinaer: (pfad: string) => (pfad.endsWith('.png') ? Promise.resolve(schlecht('nicht_gefunden', pfad)) : Promise.reject(new Error('Platte weg'))),
    };
    const k = await ordnerZipErstellen(kaputt, u.wert, lauf);
    expect(k.zip).toBeNull();
    expect(k.fehlend.map((f) => [f.art, f.ohneNetz])).toEqual([
      ['unbekannt', false],
      ['unbekannt', false],
      ['nicht_gefunden', false],
      ['nicht_gefunden', false],
    ]);
  });

  it('ein Umfang über den Grenzen eines ZIP wird vorab abgewiesen, ohne eine Datei zu lesen', async () => {
    let gelesen = 0;
    const lesend = { leseBinaer: () => (gelesen++, Promise.resolve(schlecht('abgebrochen', 'x'))) };
    const lauf = { signal: new AbortController().signal, fortschritt: () => undefined };
    const viele: ExportUmfang = { name: 'Viele', wurzel: '', ausgelassen: [], dateien: Array.from({ length: 65_536 }, (_, i) => ({ pfad: `${i}.md`, imZip: `${i}.md`, groesse: 0 })), bytes: 0 };
    await expect(ordnerZipErstellen(lesend, viele, lauf)).rejects.toBeInstanceOf(ZipZuGross);
    const gross: ExportUmfang = { name: 'Groß', wurzel: '', ausgelassen: [], dateien: [{ pfad: 'film.mov', imZip: 'film.mov', groesse: 5e9 }], bytes: 5e9 };
    await expect(ordnerZipErstellen(lesend, gross, lauf)).rejects.toBeInstanceOf(ZipZuGross);
    expect(gelesen).toBe(0);
  });

  it('bricht ab, wenn das Signal kommt', async () => {
    const { kern, bereich } = await kernMit(BEREICH);
    const u = await kern.exportUmfang(null);
    if (!u.ok) throw new Error('kein Umfang');
    const steuerung = new AbortController();
    const lauf = ordnerZipErstellen(bereich, u.wert, { signal: steuerung.signal, fortschritt: (s) => s.fertig === 2 && steuerung.abort() });
    await expect(lauf).rejects.toMatchObject({ name: 'AbortError' });
  });
});
