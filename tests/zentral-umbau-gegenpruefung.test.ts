// @vitest-environment node
/**
 *, Gegenprüfung nach dem Zusammenführen, mit dem echten Dienst und zwei Geräten: Was ohne Netz vorgemerkt war,
 * landet beim Nachholen so, wie es die Wahl verspricht. Ein leer gewordener Ordner, in den ein anderes Gerät etwas legt,
 * bleibt ohne Frage; eine Seite mit Unterseiten geht ganz oder gar nicht in den Papierkorb; ein gleichnamiges Heft eines
 * anderen Geräts bekommt einen eigenen Namen statt eines zerstörten heft.json; eine verlorene Antwort auf das eigene
 * Umbenennen oder Anlegen gilt als erledigt; eine Unterseite, die nach dem Umbenennen entstand, zieht bei jeder Wahl mit;
 * und solange ein belegtes Ziel auf die Wahl wartet, zeigt der Pfad die eigene Seite.
 */
import 'fake-indexeddb/auto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Datenbank } from '../src/ablage/idb';
import { ZentralAnschluss, type ZentralArbeitsbereich } from '../src/ablage/zentral';
import { BEREIT_DB_FASSUNG, BEREIT_SPEICHER, idbZwischenspeicher, ZENTRAL_DB_FASSUNG, ZENTRAL_SPEICHER } from '../src/ablage/zentral-zwischenspeicher';
import { sseUeberFetch } from '../src/ablage/sse';
import { ArbeitsbereichKern } from '../src/kern/arbeitsbereich.svelte';
import { EreignisBus, type KernEreignisse } from '../src/kern/ereignisse';
import { zuruecksetzen } from '../src/kern/einstellungen.svelte';
import { heftLesen } from '../src/handschrift/heft';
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
  /** Liefert true für eine Anfrage, deren Antwort verloren gehen soll (der Dienst hat sie ausgeführt). */
  verlieren: ((adresse: string, init?: RequestInit) => 'verloren' | 'haengt' | null) | null;
}

function geraet(name: string, db = `gegen32-${name}-${Math.random()}`): Geraet {
  const netz = new Netz();
  const g: Geraet = { netz, anschluss: undefined as unknown as ZentralAnschluss, verlieren: null };
  const abrufen: typeof fetch = async (eingabe, init) => {
    const r = await netz.abrufen(eingabe, init);
    const wie = g.verlieren?.(String(eingabe), init) ?? null;
    if (wie === 'verloren') throw new TypeError('Antwort unterwegs verloren');
    if (wie === 'haengt') return new Promise<Response>(() => undefined);
    return r;
  };
  g.anschluss = new ZentralAnschluss({
    bereithalten: () => ({ bereiche: 3, texteBytes: 10_000_000 }),
    anbindung: { schnittstelle: dienst.schnittstelle },
    abrufen,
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
  offen.push({ anhalten: () => g.anschluss.anhalten() });
  return g;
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

async function bereichMit(b: Geraet, name: string, seiten: Record<string, string | Uint8Array>): Promise<ZentralArbeitsbereich> {
  const r = await b.anschluss.ablage('nas').speicherbereichAnlegen(name);
  if (!r.ok) throw new Error('Bereich nicht angelegt');
  offen.push({ anhalten: () => r.wert.schliessen() });
  for (const [pfad, inhalt] of Object.entries(seiten)) {
    const w = typeof inhalt === 'string' ? await r.wert.schreibeText(pfad, inhalt, { neu: true }) : await r.wert.schreibeBinaer(pfad, inhalt, { neu: true });
    if (!w.ok) throw new Error(`${pfad} nicht angelegt`);
  }
  return r.wert as ZentralArbeitsbereich;
}

const platte = (bereich: string, pfad: string) => join(dienst.nasOrdner, bereich, pfad);
const lesen = (bereich: string, pfad: string) => readFileSync(platte(bereich, pfad), 'utf-8');
const da = (bereich: string, pfad: string) => existsSync(platte(bereich, pfad));
function dateien(bereich: string): string[] {
  const wurzel = platte(bereich, '');
  const sammeln = (o: string): string[] =>
    readdirSync(o).flatMap((n) => (n === '.klartext' ? [] : statSync(join(o, n)).isDirectory() ? sammeln(join(o, n)) : [join(o, n)]));
  return sammeln(wurzel).map((p) => p.slice(wurzel.length)).sort();
}
function imKorb(bereich: string): string[] {
  const korb = platte(bereich, '.klartext/papierkorb');
  if (!existsSync(korb)) return [];
  const d = (o: string): string[] => readdirSync(o).flatMap((n) => (statSync(join(o, n)).isDirectory() ? d(join(o, n)) : [join(o, n)]));
  return d(korb).map((p) => p.slice(korb.length + 1).split('/').slice(1).join('/'));
}

async function ohneNetz(g: Geraet): Promise<void> {
  g.netz.aus();
  await g.anschluss.dienst.zustand().catch(() => undefined);
  await warteBis(() => g.anschluss.dienst.verbindung === 'getrennt');
}
function netzZurueck(g: Geraet): void {
  g.netz.ein();
  g.anschluss.ausgang.jetztVersuchen();
}


describe('Papierkorb und leere Ordner', () => {
  it('letzte Unterseite herausgeschoben, ein anderes Gerät legt etwas in den leeren Ordner: der Ordner bleibt, ohne Frage', async () => {
    const b = geraet('b');
    const bereichB = await bereichMit(b, 'L1', { 'P.md': '# P\n', 'P/Unter.md': 'u\n' });
    const a = geraet('a');
    const bereichA = await oeffnen(a, bereichB.id);
    const ab = await kern(bereichA);
    await ohneNetz(a);
    expect((await ab.verschieben('P/Unter.md', null)).ok).toBe(true);
    await bereichB.schreibeText('P/Neu vom Mac.md', 'wichtig\n', { neu: true });
    netzZurueck(a);
    await warteBis(() => a.anschluss.ausgang.liste().length === 0, 15_000);
    expect(bereichA.umbauten()).toEqual([]);
    expect(dateien('L1')).toEqual(['/P.md', '/P/Neu vom Mac.md', '/Unter.md']);
    expect(imKorb('L1')).toEqual([]);
  }, 30_000);

  it('Gegenprobe: bleibt der Ordner leer, kommt er wie bisher in den Papierkorb', async () => {
    const b = geraet('b');
    const bereichB = await bereichMit(b, 'L2', { 'P.md': '# P\n', 'P/Unter.md': 'u\n' });
    const a = geraet('a');
    const bereichA = await oeffnen(a, bereichB.id);
    const ab = await kern(bereichA);
    await ohneNetz(a);
    expect((await ab.verschieben('P/Unter.md', null)).ok).toBe(true);
    netzZurueck(a);
    await warteBis(() => a.anschluss.ausgang.liste().length === 0, 15_000);
    expect(dateien('L2')).toEqual(['/P.md', '/Unter.md']);
    expect(existsSync(platte('L2', 'P'))).toBe(false);
  }, 30_000);

  it('Seite mit Unterseiten in den Papierkorb, fremde Änderung an einer Unterseite: nichts geht vor der Wahl, "Behalten" lässt alles', async () => {
    const b = geraet('b');
    const bereichB = await bereichMit(b, 'K1', { 'P.md': '# P\n\nText der Seite\n', 'P/Unter.md': 'u\n' });
    const a = geraet('a');
    const bereichA = await oeffnen(a, bereichB.id);
    const ab = await kern(bereichA);
    await ohneNetz(a);
    expect((await ab.inPapierkorb('P.md')).ok).toBe(true);
    await bereichB.schreibeText('P/Unter.md', 'u\nvom Mac\n', { basisText: 'u\n' });
    netzZurueck(a);
    await warteBis(() => bereichA.umbauten().some((x) => x.zusammenstoss), 15_000);
    const [u] = bereichA.umbauten();
    expect(u.zusammenstoss).toMatchObject({ art: 'geaendert', geaendert: ['P/Unter.md'] });
    expect(imKorb('K1')).toEqual([]);
    expect((await bereichA.waehlen(u.vorgang.id, 'behalten')).ok).toBe(true);
    await warteBis(() => a.anschluss.ausgang.liste().length === 0, 15_000);
    expect(dateien('K1')).toEqual(['/P.md', '/P/Unter.md']);
    expect(imKorb('K1')).toEqual([]);
  }, 30_000);

  it('dasselbe mit "Trotzdem in den Papierkorb": die ganze Seite liegt im Papierkorb', async () => {
    const b = geraet('b');
    const bereichB = await bereichMit(b, 'K2', { 'P.md': '# P\n', 'P/Unter.md': 'u\n' });
    const a = geraet('a');
    const bereichA = await oeffnen(a, bereichB.id);
    const ab = await kern(bereichA);
    await ohneNetz(a);
    expect((await ab.inPapierkorb('P.md')).ok).toBe(true);
    await bereichB.schreibeText('P/Unter.md', 'u\nvom Mac\n', { basisText: 'u\n' });
    netzZurueck(a);
    await warteBis(() => bereichA.umbauten().some((x) => x.zusammenstoss), 15_000);
    const [u] = bereichA.umbauten();
    expect((await bereichA.waehlen(u.vorgang.id, 'trotzdem')).ok).toBe(true);
    await warteBis(() => a.anschluss.ausgang.liste().length === 0, 15_000);
    expect(dateien('K2')).toEqual([]);
    expect(imKorb('K2').sort()).toEqual(['P.md', 'P/Unter.md']);
  }, 30_000);
});

describe('Hefte gleichen Namens', () => {
  it('zwei Geräte legen ohne Netz je ein Heft "Reise" an: das zweite bekommt einen eigenen Namen, beide heft.json bleiben gültig', async () => {
    const b = geraet('b');
    const bereichB = await bereichMit(b, 'H1', { 'Start.md': 'x\n' });
    const a = geraet('a');
    const bereichA = await oeffnen(a, bereichB.id);
    await kern(bereichA);
    await ohneNetz(a);
    const heftVon = (seite: string) => `${JSON.stringify({ fassung: 1, format: 'a5', lage: 'hoch', papier: { art: 'liniert', zeilenhoehe: 8 }, seiten: [seite] }, null, 2)}\n`;
    const heftA = heftVon('seite-a.handschrift.svg');
    const heftB = heftVon('seite-b.handschrift.svg');
    expect((await bereichA.ordnerAnlegen('Handschrift/Reise', { vorgang: { id: 'h-a', art: 'heft', titel: 'Reise' } })).ok).toBe(true);
    expect((await bereichA.schreibeText('Handschrift/Reise/seite-a.handschrift.svg', '<svg>a</svg>\n', { neu: true })).ok).toBe(true);
    expect((await bereichA.schreibeText('Handschrift/Reise/heft.json', heftA, { neu: true })).ok).toBe(true);
    expect((await bereichB.ordnerAnlegen('Handschrift/Reise')).ok).toBe(true);
    expect((await bereichB.schreibeText('Handschrift/Reise/seite-b.handschrift.svg', '<svg>b</svg>\n', { neu: true })).ok).toBe(true);
    expect((await bereichB.schreibeText('Handschrift/Reise/heft.json', heftB, { neu: true })).ok).toBe(true);
    netzZurueck(a);
    await warteBis(() => bereichA.umbauten().some((x) => x.zusammenstoss), 15_000);
    const [u] = bereichA.umbauten();
    expect(u.zusammenstoss?.art).toBe('ziel_belegt');
    expect(u.wahlen).toEqual(['neuer_name']);
    // Solange gewählt wird, bleibt das Heft des anderen Geräts, wie es ist.
    expect(lesen('H1', 'Handschrift/Reise/heft.json')).toBe(heftB);
    expect((await bereichA.waehlen(u.vorgang.id, 'neuer_name')).ok).toBe(true);
    await warteBis(() => a.anschluss.ausgang.liste().length === 0, 15_000);
    expect(lesen('H1', 'Handschrift/Reise/heft.json')).toBe(heftB);
    expect(lesen('H1', 'Handschrift/Reise 2/heft.json')).toBe(heftA);
    expect(heftLesen(lesen('H1', 'Handschrift/Reise 2/heft.json')).ok).toBe(true);
    expect(dateien('H1')).toEqual([
      '/Handschrift/Reise 2/heft.json',
      '/Handschrift/Reise 2/seite-a.handschrift.svg',
      '/Handschrift/Reise/heft.json',
      '/Handschrift/Reise/seite-b.handschrift.svg',
      '/Start.md',
    ]);
  }, 30_000);
});

describe('Verlorene Antworten', () => {
  it('die Antwort auf das eigene Umbenennen geht verloren: erledigt, ohne Frage, die Unterseiten ziehen mit', async () => {
    const b = geraet('b');
    const bereichB = await bereichMit(b, 'V1', { 'Notiz.md': 'n\n', 'Notiz/Unter.md': 'u\n' });
    const a = geraet('a');
    const bereichA = await oeffnen(a, bereichB.id);
    const ab = await kern(bereichA);
    await ohneNetz(a);
    expect((await ab.umbenennen('Notiz.md', 'Liste')).ok).toBe(true);
    let einmal = true;
    a.verlieren = (adresse) => (adresse.endsWith('/verschieben') && einmal ? ((einmal = false), 'verloren') : null);
    netzZurueck(a);
    await warteBis(() => a.anschluss.ausgang.liste().length === 0, 15_000);
    expect(bereichA.umbauten()).toEqual([]);
    expect(dateien('V1')).toEqual(['/Liste.md', '/Liste/Unter.md']);
  }, 30_000);

  it('Neuladen mitten im Senden einer neuen Seite, dazwischen weitergeschrieben: die eigene Seite gilt als angelegt, nichts doppelt', async () => {
    const b = geraet('b');
    const bereichB = await bereichMit(b, 'V4', { 'Start.md': 'x\n' });
    const dbA = `gegen32-a-${Math.random()}`;
    const a = geraet('a', dbA);
    const bereichA = await oeffnen(a, bereichB.id);
    const ab = await kern(bereichA);
    await ohneNetz(a);
    expect((await ab.seiteAnlegen(null, 'Idee', 'Vom iPad\n')).ok).toBe(true);
    // Mit Netz: das Senden erreicht den Dienst, die Antwort kommt nie (der Tab wird neu geladen).
    a.verlieren = (adresse, init) => (adresse.includes('/text?') && init?.method === 'PUT' ? 'haengt' : null);
    a.netz.ein();
    a.anschluss.ausgang.jetztVersuchen();
    await warteBis(() => da('V4', 'Idee.md'), 10_000);
    void bereichA.schreibeText('Idee.md', 'Vom iPad\nweiter\n', { basisText: 'Vom iPad\n' });
    const db = idbZwischenspeicher(
      new Datenbank(dbA, undefined, Object.values(ZENTRAL_SPEICHER), ZENTRAL_DB_FASSUNG),
      new Datenbank(`${dbA}-bereit`, undefined, [BEREIT_SPEICHER], BEREIT_DB_FASSUNG),
    );
    await warteBis(async () => (await db.ausgang.alle()).some((e) => e.text === 'Vom iPad\nweiter\n'));
    a.anschluss.anhalten();
    const a2 = geraet('a2', dbA);
    const bereichA2 = await oeffnen(a2, bereichB.id);
    await kern(bereichA2);
    a2.anschluss.ausgang.jetztVersuchen();
    await warteBis(() => a2.anschluss.ausgang.liste().length === 0, 15_000);
    expect(bereichA2.umbauten()).toEqual([]);
    expect(lesen('V4', 'Idee.md')).toBe('Vom iPad\nweiter\n');
  }, 40_000);

  // Offen: Eine neue Seite, deren Anlegen ohne Antwort blieb, gilt beim Umbenennen als nur im Gerät; ihr
  // Eintrag zieht selbst um, und hatte der Dienst sie schon angelegt, bleibt sie dort unter dem alten Namen. Ob eine
  // Anfrage ohne Netz ankam, weiß das Gerät nicht sicher; als Umbau vorgemerkt, stünde dagegen jede ohne Netz angelegte
  // und umbenannte Seite als eigene Wahl in der Liste.
  it.fails('neu geladen, bevor die Antwort auf eine neue Seite kam, dann umbenannt: die Seite zieht beim Dienst um, keine bleibt doppelt', async () => {
    const b = geraet('b');
    const bereichB = await bereichMit(b, 'V6', { 'Start.md': 'x\n' });
    const dbA = `gegen32-a-${Math.random()}`;
    const a = geraet('a', dbA);
    const bereichA = await oeffnen(a, bereichB.id);
    const ab = await kern(bereichA);
    await ohneNetz(a);
    expect((await ab.seiteAnlegen(null, 'Idee', 'Vom iPad\n')).ok).toBe(true);
    // Mit Netz: Der Dienst legt die Seite an, die Antwort kommt nie (der Tab wird neu geladen).
    a.verlieren = (adresse, init) => (adresse.includes('/text?') && init?.method === 'PUT' ? 'haengt' : null);
    a.netz.ein();
    a.anschluss.ausgang.jetztVersuchen();
    await warteBis(() => da('V6', 'Idee.md'), 10_000);
    a.anschluss.anhalten();

    // Der neue Tab startet ohne Netz und benennt die Seite um, deren Sendung noch ohne Antwort ist.
    const a2 = geraet('a2', dbA);
    await ohneNetz(a2);
    const bereichA2 = await oeffnen(a2, bereichB.id);
    const ab2 = await kern(bereichA2);
    await a2.anschluss.ausgang.geladen();
    expect(a2.anschluss.ausgang.liste().map((e) => [e.pfad, e.offen !== undefined])).toEqual([['Idee.md', true]]);
    expect((await ab2.umbenennen('Idee.md', 'Plan')).ok).toBe(true);
    netzZurueck(a2);
    await warteBis(() => a2.anschluss.ausgang.liste().length === 0, 15_000);
    expect(bereichA2.umbauten()).toEqual([]);
    expect(dateien('V6')).toEqual(['/Plan.md', '/Start.md']);
    expect(lesen('V6', 'Plan.md')).toBe('Vom iPad\n');
  }, 40_000);
});

describe('Unterseite, die nach dem Umbenennen entstand', () => {
  it('umbenennen, Unterseite anlegen, "Verwerfen": die Unterseite kommt mit zurück', async () => {
    const b = geraet('b');
    const bereichB = await bereichMit(b, 'U1', { 'Notiz.md': '# Notiz\n' });
    const a = geraet('a');
    const bereichA = await oeffnen(a, bereichB.id);
    const ab = await kern(bereichA);
    await ohneNetz(a);
    expect((await ab.umbenennen('Notiz.md', 'Liste')).ok).toBe(true);
    expect((await ab.seiteAnlegen('Liste.md', 'Unter', 'u\n')).ok).toBe(true);
    const u = bereichA.umbauten().find((x) => x.vorgang.art === 'umbenennen')!;
    expect((await bereichA.waehlen(u.vorgang.id, 'verwerfen')).ok).toBe(true);
    netzZurueck(a);
    await warteBis(() => a.anschluss.ausgang.liste().length === 0, 15_000);
    expect(dateien('U1')).toEqual(['/Notiz.md', '/Notiz/Unter.md']);
  }, 30_000);

  it('umbenennen, Unterseite anlegen, Ziel belegt, "Unter neuem Namen": die Unterseite zieht zum neuen Namen', async () => {
    const b = geraet('b');
    const bereichB = await bereichMit(b, 'U2', { 'Notiz.md': '# Notiz\n' });
    const a = geraet('a');
    const bereichA = await oeffnen(a, bereichB.id);
    const ab = await kern(bereichA);
    await ohneNetz(a);
    expect((await ab.umbenennen('Notiz.md', 'Liste')).ok).toBe(true);
    expect((await ab.seiteAnlegen('Liste.md', 'Unter', 'u\n')).ok).toBe(true);
    await bereichB.schreibeText('Liste.md', '# Liste vom Mac\n', { neu: true });
    netzZurueck(a);
    await warteBis(() => bereichA.umbauten().some((x) => x.zusammenstoss), 15_000);
    const u = bereichA.umbauten().find((x) => x.zusammenstoss)!;
    expect((await bereichA.waehlen(u.vorgang.id, 'neuer_name')).ok).toBe(true);
    await warteBis(() => a.anschluss.ausgang.liste().length === 0, 15_000);
    expect(dateien('U2')).toEqual(['/Liste 2.md', '/Liste 2/Unter.md', '/Liste.md']);
  }, 30_000);
});

describe('Belegtes Ziel vor der Wahl', () => {
  it('der neue Name zeigt die eigene Seite, Weitergeschriebenes landet nach "Unter neuem Namen" bei ihr', async () => {
    const b = geraet('b');
    const bereichB = await bereichMit(b, 'Z1', { 'Notiz.md': '# Notiz\n\nmein Text\n' });
    const a = geraet('a');
    const bereichA = await oeffnen(a, bereichB.id);
    const ab = await kern(bereichA);
    await ohneNetz(a);
    expect((await ab.umbenennen('Notiz.md', 'Einkauf')).ok).toBe(true);
    await bereichB.schreibeText('Einkauf.md', '# Einkauf\n\nvom Mac\n', { neu: true });
    netzZurueck(a);
    await warteBis(() => bereichA.umbauten().some((x) => x.zusammenstoss), 15_000);
    await ab.neuLaden();
    const danach = await bereichA.leseText('Einkauf.md');
    expect(danach.ok && danach.wert.text).toBe('# Notiz\n\nmein Text\n');
    if (danach.ok) expect((await bereichA.schreibeText('Einkauf.md', `${danach.wert.text}weiter getippt\n`, { basisText: danach.wert.text })).ok).toBe(true);
    const u = bereichA.umbauten().find((x) => x.zusammenstoss)!;
    expect((await bereichA.waehlen(u.vorgang.id, 'neuer_name')).ok).toBe(true);
    await warteBis(() => a.anschluss.ausgang.liste().length === 0, 15_000);
    expect(lesen('Z1', 'Einkauf.md')).toBe('# Einkauf\n\nvom Mac\n');
    expect(lesen('Z1', 'Einkauf 2.md')).toBe('# Notiz\n\nmein Text\nweiter getippt\n');
    expect(imKorb('Z1')).toEqual([]);
  }, 30_000);
});
