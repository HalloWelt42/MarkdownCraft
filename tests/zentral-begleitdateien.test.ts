// @vitest-environment node
/**
 * Kommentare ziehen mit ihrer Seite, auch ohne Netz und über zwei Geräte. Ende zu Ende mit dem echten
 * Sync-Dienst (Ordner-Speicher "nas"): Das Gerät merkt Umbauten vor und zeigt die Kommentare gleich am neuen Ort
 * (`spiegelHerkunft`), der Dienst nimmt den Spiegel beim Umbau mit, macht ihn für neue Seiten frei und leitet ein spätes
 * Schreiben an den alten Ort an den neuen um.
 */
import 'fake-indexeddb/auto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { begleitPfad } from '../src/ablage/begleitdateien';
import { Datenbank } from '../src/ablage/idb';
import { ZentralAnschluss, type ZentralArbeitsbereich } from '../src/ablage/zentral';
import { BEREIT_DB_FASSUNG, BEREIT_SPEICHER, idbZwischenspeicher, ZENTRAL_DB_FASSUNG, ZENTRAL_SPEICHER } from '../src/ablage/zentral-zwischenspeicher';
import { sseUeberFetch } from '../src/ablage/sse';
import { ArbeitsbereichKern } from '../src/kern/arbeitsbereich.svelte';
import { EreignisBus, type KernEreignisse } from '../src/kern/ereignisse';
import { zuruecksetzen } from '../src/kern/einstellungen.svelte';
import { dienstStarten, Netz, warteBis, type LaufenderDienst } from './zentral-hilfe';

let dienst: LaufenderDienst;
const offen: { anhalten(): void }[] = [];

beforeAll(async () => {
  dienst = await dienstStarten();
}, 30_000);

afterAll(async () => {
  await dienst?.beenden();
});

beforeEach(() => {
  zuruecksetzen();
});

afterEach(() => {
  for (const a of offen.splice(0).reverse()) a.anhalten();
});

interface Geraet {
  netz: Netz;
  anschluss: ZentralAnschluss;
}

function geraet(name: string): Geraet {
  const netz = new Netz();
  const db = `begleit-${name}-${Math.random()}`;
  const anschluss = new ZentralAnschluss({
    bereithalten: () => ({ bereiche: 3, texteBytes: 10_000_000 }),
    anbindung: { schnittstelle: dienst.schnittstelle },
    abrufen: netz.abrufen,
    sse: sseUeberFetch(netz.abrufen),
    zwischenspeicher: idbZwischenspeicher(
      new Datenbank(db, undefined, Object.values(ZENTRAL_SPEICHER), ZENTRAL_DB_FASSUNG),
      new Datenbank(`${db}-bereit`, undefined, [BEREIT_SPEICHER], BEREIT_DB_FASSUNG),
    ),
    geraet: `test-${name}-${Math.random()}`,
    ausgang: { wiederholenAbMs: 100, wiederholenBisMs: 300, sperren: null },
    wiederverbindenAbMs: 100,
    wiederverbindenBisMs: 300,
    zeitlimitMs: 3000,
  });
  offen.push({ anhalten: () => anschluss.anhalten() });
  return { netz, anschluss };
}

async function oeffnen(g: Geraet, id: string): Promise<ZentralArbeitsbereich> {
  const r = await g.anschluss.ablage('nas').wiederOeffnen(id);
  if (!r.ok) throw new Error(`Bereich nicht geöffnet: ${r.fehler.art} ${r.fehler.ursache}`);
  offen.push({ anhalten: () => r.wert.schliessen() });
  return r.wert as ZentralArbeitsbereich;
}

async function kern(bereich: ZentralArbeitsbereich): Promise<ArbeitsbereichKern> {
  const ab = new ArbeitsbereichKern(new EreignisBus<KernEreignisse>());
  await ab.oeffnen(bereich);
  offen.push({ anhalten: () => ab.schliessen() });
  return ab;
}

async function bereichMit(g: Geraet, name: string, dateien: Record<string, string>): Promise<ZentralArbeitsbereich> {
  const r = await g.anschluss.ablage('nas').speicherbereichAnlegen(name);
  if (!r.ok) throw new Error('Bereich nicht angelegt');
  offen.push({ anhalten: () => r.wert.schliessen() });
  for (const [pfad, text] of Object.entries(dateien)) {
    const w = await r.wert.schreibeText(pfad, text, { neu: true });
    if (!w.ok) throw new Error(`${pfad} nicht angelegt`);
  }
  return r.wert as ZentralArbeitsbereich;
}

const k = (seite: string) => begleitPfad('kommentare', seite);
const zeile = (kennung: string, text: string) => `,"${kennung}": {"autor": "Gerät", "erstellt": "t", "text": "${text}"}`;
const kommentare = (...zeilen: string[]) => `{"fassung": 1\n${zeilen.map((z) => `${z}\n`).join('')}}\n`;

const platte = (bereich: string, pfad: string) => join(dienst.nasOrdner, bereich, pfad);
const lesen = (bereich: string, pfad: string) => readFileSync(platte(bereich, pfad), 'utf-8');
const da = (bereich: string, pfad: string) => existsSync(platte(bereich, pfad));
/** Alle Dateien im Papierkorb des NAS-Bereichs, ohne den Zeitstempel davor. */
function imKorb(bereich: string): string[] {
  const korb = platte(bereich, '.klartext/papierkorb');
  if (!existsSync(korb)) return [];
  const dateien = (ordner: string): string[] =>
    readdirSync(ordner).flatMap((n) => (statSync(join(ordner, n)).isDirectory() ? dateien(join(ordner, n)) : [join(ordner, n)]));
  return dateien(korb).map((p) => p.slice(korb.length + 1).split('/').slice(1).join('/'));
}

async function ohneNetz(g: Geraet): Promise<void> {
  g.netz.aus();
  await g.anschluss.dienst.zustand().catch(() => undefined);
  await warteBis(() => g.anschluss.dienst.verbindung === 'getrennt');
}

async function netzZurueck(g: Geraet): Promise<void> {
  g.netz.ein();
  g.anschluss.ausgang.jetztVersuchen();
  await warteBis(() => g.anschluss.ausgang.liste().length === 0, 15_000);
}

async function textVon(bereich: ZentralArbeitsbereich, pfad: string): Promise<string | null> {
  const r = await bereich.leseText(pfad);
  if (r.ok) return r.wert.text;
  if (r.fehler.art === 'nicht_gefunden') return null;
  throw new Error(`${pfad}: ${r.fehler.art}`);
}

describe('Kommentare ziehen ohne Netz mit', () => {
  it('Umbenennen ohne Netz: Kommentare gleich am neuen Ort, neue dazu, danach beim Dienst nur dort (Fall 1, Fall 5)', async () => {
    const b = geraet('b');
    const eins = kommentare(zeile('k-1', 'eins'));
    const liste = kommentare(zeile('k-2', 'an der Liste'));
    const bereich = await bereichMit(b, 'OhneNetz', {
      'A.md': '# A\n',
      'Projekte/Plan.md': '# Plan\n',
      'Projekte/Liste.txt': 'eins\n',
      [k('A.md')]: eins,
      [k('Projekte/Liste.txt')]: liste,
    });
    const a = geraet('a');
    const bereichA = await oeffnen(a, bereich.id);
    const ab = await kern(bereichA);
    const gelesen = await bereichA.leseText(k('A.md'));
    expect(gelesen.ok).toBe(true);
    await ohneNetz(a);

    expect((await ab.umbenennen('A.md', 'B')).ok).toBe(true);
    expect((await ab.umbenennen('Projekte', 'Archiv')).ok).toBe(true);
    // Ohne Netz zeigt das Gerät die Kommentare schon an der umbenannten Seite.
    expect(await textVon(bereichA, k('B.md'))).toBe(eins);
    const zwei = kommentare(zeile('k-1', 'eins'), zeile('k-3', 'ohne Netz'));
    const r = await bereichA.schreibeText(k('B.md'), zwei, { erwartet: gelesen.ok ? gelesen.wert.fassung : undefined, basisText: eins });
    expect(r.ok).toBe(true);
    expect(await textVon(bereichA, k('B.md'))).toBe(zwei);

    await netzZurueck(a);
    expect(lesen('OhneNetz', k('B.md'))).toBe(zwei);
    expect(da('OhneNetz', k('A.md'))).toBe(false);
    // Auch die Kommentare einer Seite ohne lesbaren Text ziehen mit dem Ordner (sie stehen in keinem Suchindex).
    expect(lesen('OhneNetz', k('Archiv/Liste.txt'))).toBe(liste);
    expect(da('OhneNetz', '.klartext/kommentare/Projekte')).toBe(false);
    expect(imKorb('OhneNetz')).toEqual([]);
    expect(await textVon(bereichA, k('B.md'))).toBe(zwei);
  }, 40_000);

  it('ein anderes Gerät kommentiert noch am alten Ort, während die Seite umzieht: es landet am neuen (Fall 2)', async () => {
    const b = geraet('b');
    const eins = kommentare(zeile('k-1', 'eins'));
    const bereich = await bereichMit(b, 'Spaet', { 'A.md': '# A\n', [k('A.md')]: eins });
    const c = geraet('c');
    const bereichC = await oeffnen(c, bereich.id);
    const gelesen = await bereichC.leseText(k('A.md'));
    expect(gelesen.ok).toBe(true);
    await ohneNetz(c);
    const mitIpad = kommentare(zeile('k-1', 'eins'), zeile('k-2', 'vom iPad'));
    expect((await bereichC.schreibeText(k('A.md'), mitIpad, { erwartet: gelesen.ok ? gelesen.wert.fassung : undefined, basisText: eins })).ok).toBe(true);

    // Inzwischen benennt ein anderes Gerät die Seite um, mit Netz.
    const a = geraet('a');
    const ab = await kern(await oeffnen(a, bereich.id));
    expect((await ab.umbenennen('A.md', 'B')).ok).toBe(true);
    expect(lesen('Spaet', k('B.md'))).toBe(eins);

    await netzZurueck(c);
    expect(lesen('Spaet', k('B.md'))).toBe(mitIpad);
    expect(da('Spaet', k('A.md'))).toBe(false);
    expect(await textVon(bereichC, k('B.md'))).toBe(mitIpad);
  }, 40_000);

  it('eine ohne Netz angelegte Seite beginnt ohne die Kommentare einer früheren gleichen Namens (Fall 3)', async () => {
    const b = geraet('b');
    const alt = kommentare(zeile('k-1', 'von früher'));
    const bereich = await bereichMit(b, 'Frei', { 'Start.md': '# Start\n', [k('Neu.md')]: alt });
    const a = geraet('a');
    const bereichA = await oeffnen(a, bereich.id);
    const ab = await kern(bereichA);
    expect(await textVon(bereichA, k('Neu.md'))).toBe(alt);
    await ohneNetz(a);
    const r = await ab.seiteAnlegen(null, 'Neu', '# Neu\n');
    expect(r.ok && r.wert).toBe('Neu.md');
    expect(await textVon(bereichA, k('Neu.md'))).toBeNull();

    await netzZurueck(a);
    expect(da('Frei', k('Neu.md'))).toBe(false);
    expect(imKorb('Frei')).toEqual([k('Neu.md')]);
    expect(await textVon(bereichA, k('Neu.md'))).toBeNull();
  }, 40_000);

  it('die Seite ohne Text eines Ordners nimmt ihre Kommentare beim Umbenennen ohne Netz mit', async () => {
    const b = geraet('b');
    const ordnerseite = kommentare(zeile('k-1', 'an der Ordnerseite'));
    const bereich = await bereichMit(b, 'OhneText', { 'Ordner/Kind.md': '# Kind\n', [k('Ordner.md')]: ordnerseite });
    const a = geraet('a');
    const bereichA = await oeffnen(a, bereich.id);
    const ab = await kern(bereichA);
    expect(await textVon(bereichA, k('Ordner.md'))).toBe(ordnerseite);
    await ohneNetz(a);
    expect((await ab.umbenennen('Ordner', 'Neu')).ok).toBe(true);
    expect(await textVon(bereichA, k('Neu.md'))).toBe(ordnerseite);

    await netzZurueck(a);
    expect(lesen('OhneText', k('Neu.md'))).toBe(ordnerseite);
    expect(da('OhneText', k('Ordner.md'))).toBe(false);
  }, 40_000);
});
