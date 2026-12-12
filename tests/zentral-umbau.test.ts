// @vitest-environment node
/**
 * Umbauten ohne Netz, Ende zu Ende mit dem echten Sync-Dienst (Ordner-Speicher "nas") und zwei Geräten.
 * Gerät A arbeitet ohne Netz (anlegen, umbenennen, verschieben, Papierkorb), lädt neu und holt alles nach; Gerät B
 * ändert inzwischen über den Dienst und löst so jeden Zusammenstoß einmal aus.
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
import type { Knoten } from '../src/kern/vertrag';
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

function geraet(name: string, db = `umbau-${name}-${Math.random()}`): Geraet {
  const netz = new Netz();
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

/** Bereich mit Seiten anlegen (über Gerät B, online). */
async function bereichMit(b: Geraet, name: string, seiten: Record<string, string>): Promise<ZentralArbeitsbereich> {
  const r = await b.anschluss.ablage('nas').speicherbereichAnlegen(name);
  if (!r.ok) throw new Error('Bereich nicht angelegt');
  offen.push({ anhalten: () => r.wert.schliessen() });
  for (const [pfad, text] of Object.entries(seiten)) {
    const w = await r.wert.schreibeText(pfad, text, { neu: true });
    if (!w.ok) throw new Error(`${pfad} nicht angelegt`);
  }
  return r.wert as ZentralArbeitsbereich;
}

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

function titel(baum: Knoten[]): string[] {
  return baum.flatMap((k) => [k.titel + (k.vorgemerkt ? ' *' : ''), ...titel(k.kinder).map((t) => `${k.titel}/${t}`)]);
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

describe('Umbauten ohne Netz', () => {
  it('anlegen, umbenennen, verschieben, Papierkorb ohne Netz, Neuladen, dann alles in Reihenfolge nachgeholt', async () => {
    const b = geraet('b');
    const bereich = await bereichMit(b, 'Reihenfolge', { 'Notiz.md': '# Notiz\n\nAlt\n', 'Projekte.md': '# Projekte\n', 'Weg.md': 'weg\n' });
    const dbA = `umbau-a-${Math.random()}`;
    const a = geraet('a', dbA);
    const ab = await kern(await oeffnen(a, bereich.id));
    await ohneNetz(a);

    const neu = await ab.seiteAnlegen(null, 'Einkauf', '# Einkauf\n');
    expect(neu).toEqual({ ok: true, wert: 'Einkauf.md' });
    const unter = await ab.seiteAnlegen('Einkauf.md', 'Milch', 'Milch\n');
    expect(unter.ok).toBe(true);
    expect((await ab.umbenennen('Notiz.md', 'Liste')).ok).toBe(true);
    expect((await ab.verschieben('Liste.md', 'Projekte.md')).ok).toBe(true);
    expect((await ab.inPapierkorb('Weg.md')).ok).toBe(true);
    expect((await ab.umbenennen('Einkauf.md', 'Wocheneinkauf')).ok).toBe(true);
    // Der Baum zeigt den neuen Stand sofort, Vorgemerktes erkennbar.
    expect(titel(ab.zustand.baum)).toEqual(['Projekte', 'Projekte/Liste *', 'Wocheneinkauf *', 'Wocheneinkauf/Milch *']);
    expect(da('Reihenfolge', 'Notiz.md') && da('Reihenfolge', 'Weg.md') && !da('Reihenfolge', 'Einkauf.md')).toBe(true);

    // Neu laden ohne Netz: alles liegt im Gerät.
    ab.schliessen();
    a.anschluss.anhalten();
    const a2 = geraet('a2', dbA);
    a2.netz.aus();
    const ab2 = await kern(await oeffnen(a2, bereich.id));
    expect(titel(ab2.zustand.baum)).toEqual(['Projekte', 'Projekte/Liste *', 'Wocheneinkauf *', 'Wocheneinkauf/Milch *']);
    const liste = await ab2.zustand.bereich!.leseText('Projekte/Liste.md');
    expect(liste.ok && liste.wert.text).toBe('# Notiz\n\nAlt\n');
    // Die neuen Seiten stehen unter ihrem Namen im Gerät, umbenannt ohne eigenen Umbau beim Dienst.
    const wartend = (ab2.zustand.bereich as ZentralArbeitsbereich).umbauten();
    expect(wartend.map((u) => `${u.vorgang.art} ${u.vorgang.titel}`)).toEqual([
      'seite Wocheneinkauf',
      'seite Milch',
      'umbenennen Notiz',
      'verschieben Liste',
      'papierkorb Weg',
    ]);

    // Netz zurück: alles kommt in Reihenfolge an.
    netzZurueck(a2);
    await warteBis(() => a2.anschluss.ausgang.liste().length === 0, 15_000);
    expect(lesen('Reihenfolge', 'Projekte/Liste.md')).toBe('# Notiz\n\nAlt\n');
    expect(lesen('Reihenfolge', 'Wocheneinkauf.md')).toBe('# Einkauf\n');
    expect(lesen('Reihenfolge', 'Wocheneinkauf/Milch.md')).toBe('Milch\n');
    expect(da('Reihenfolge', 'Notiz.md') || da('Reihenfolge', 'Weg.md') || da('Reihenfolge', 'Einkauf.md')).toBe(false);
    expect(imKorb('Reihenfolge')).toEqual(['Weg.md']);
    await ab2.neuLaden();
    expect(titel(ab2.zustand.baum)).toEqual(['Projekte', 'Projekte/Liste', 'Wocheneinkauf', 'Wocheneinkauf/Milch']);
  }, 40_000);

  it('Papierkorb bleibt Papierkorb: eine ohne Netz angelegte und weggeworfene Seite liegt danach im Papierkorb', async () => {
    const b = geraet('b');
    const bereich = await bereichMit(b, 'Korb', { 'Bleibt.md': 'x\n' });
    const a = geraet('a');
    const ab = await kern(await oeffnen(a, bereich.id));
    await ohneNetz(a);
    const neu = await ab.seiteAnlegen(null, 'Entwurf', 'Mein Entwurf\n');
    expect(neu.ok).toBe(true);
    expect((await ab.inPapierkorb('Entwurf.md')).ok).toBe(true);
    netzZurueck(a);
    await warteBis(() => a.anschluss.ausgang.liste().length === 0, 15_000);
    expect(da('Korb', 'Entwurf.md')).toBe(false);
    expect(imKorb('Korb')).toEqual(['Entwurf.md']);
  }, 30_000);

  it('Ziel belegt: ein anderes Gerät legt inzwischen denselben Namen an, "Unter neuem Namen" nimmt "Einkauf 2"', async () => {
    const b = geraet('b');
    const bereichB = await bereichMit(b, 'Belegt', { 'Notiz.md': '# Notiz\n\nvom iPad\n' });
    const a = geraet('a');
    const bereichA = await oeffnen(a, bereichB.id);
    const ab = await kern(bereichA);
    await ohneNetz(a);
    expect((await ab.umbenennen('Notiz.md', 'Einkauf')).ok).toBe(true);
    await bereichB.schreibeText('Einkauf.md', '# Einkauf\n\nvom Mac\n', { neu: true });

    const stoesse: string[] = [];
    bereichA.beiUmbau((m) => {
      if (m.art === 'zusammenstoss') stoesse.push(`${m.umbau.zusammenstoss?.art} ${m.umbau.zusammenstoss?.vorschlag}`);
    });
    netzZurueck(a);
    await warteBis(() => stoesse.length > 0, 15_000);
    expect(stoesse).toEqual(['ziel_belegt Einkauf 2.md']);
    const [u] = bereichA.umbauten();
    expect(u.wahlen).toEqual(['neuer_name', 'verwerfen']);
    // Nichts ist bewegt, solange gewählt wird.
    expect(da('Belegt', 'Notiz.md')).toBe(true);
    expect(lesen('Belegt', 'Einkauf.md')).toBe('# Einkauf\n\nvom Mac\n');

    expect((await bereichA.waehlen(u.vorgang.id, 'neuer_name')).ok).toBe(true);
    await warteBis(() => a.anschluss.ausgang.liste().length === 0, 15_000);
    expect(lesen('Belegt', 'Einkauf 2.md')).toBe('# Notiz\n\nvom iPad\n');
    expect(lesen('Belegt', 'Einkauf.md')).toBe('# Einkauf\n\nvom Mac\n');
    expect(da('Belegt', 'Notiz.md')).toBe(false);
  }, 30_000);

  it('Unter neuem Namen zieht Links mit Pfad nach, die das Umbenennen ohne Netz schon angepasst hatte', async () => {
    const b = geraet('b');
    const bereichB = await bereichMit(b, 'Links', { 'Notiz.md': '# Notiz\n', 'Index.md': 'Siehe [Notiz](Notiz.md).\n' });
    const a = geraet('a');
    const bereichA = await oeffnen(a, bereichB.id);
    const ab = await kern(bereichA);
    await ohneNetz(a);
    expect((await ab.umbenennen('Notiz.md', 'Einkauf')).ok).toBe(true);
    const index = await bereichA.leseText('Index.md');
    expect(index.ok && index.wert.text).toBe('Siehe [Notiz](Einkauf.md).\n');
    await bereichB.schreibeText('Einkauf.md', 'vom Mac\n', { neu: true });
    netzZurueck(a);
    await warteBis(() => bereichA.umbauten().some((u) => u.zusammenstoss), 15_000);
    const [u] = bereichA.umbauten();
    expect((await bereichA.waehlen(u.vorgang.id, 'neuer_name')).ok).toBe(true);
    await warteBis(() => a.anschluss.ausgang.liste().length === 0 && da('Links', 'Einkauf 2.md') && lesen('Links', 'Index.md').includes('Einkauf%202'), 15_000);
    expect(lesen('Links', 'Index.md')).toBe('Siehe [Notiz](Einkauf%202.md).\n');
    expect(lesen('Links', 'Einkauf.md')).toBe('vom Mac\n');
  }, 30_000);

  it('Ziel belegt, "Verwerfen": die Seite behält ihren Namen, auch mit Änderungen danach', async () => {
    const b = geraet('b');
    const bereichB = await bereichMit(b, 'Zurueck', { 'Notiz.md': 'alt\n' });
    const a = geraet('a');
    const bereichA = await oeffnen(a, bereichB.id);
    const ab = await kern(bereichA);
    await ohneNetz(a);
    expect((await ab.umbenennen('Notiz.md', 'Einkauf')).ok).toBe(true);
    const w = await bereichA.schreibeText('Einkauf.md', 'alt\nneu\n');
    expect(w.ok).toBe(true);
    await bereichB.schreibeText('Einkauf.md', 'vom Mac\n', { neu: true });
    netzZurueck(a);
    await warteBis(() => bereichA.umbauten().some((u) => u.zusammenstoss), 15_000);
    const [u] = bereichA.umbauten();
    expect((await bereichA.waehlen(u.vorgang.id, 'verwerfen')).ok).toBe(true);
    await warteBis(() => a.anschluss.ausgang.liste().length === 0, 15_000);
    expect(lesen('Zurueck', 'Notiz.md')).toBe('alt\nneu\n');
    expect(lesen('Zurueck', 'Einkauf.md')).toBe('vom Mac\n');
  }, 30_000);

  it('Quelle weg: ein anderes Gerät hat inzwischen umbenannt, "Trotzdem umbenennen" nimmt den neuen Ort', async () => {
    const b = geraet('b');
    const bereichB = await bereichMit(b, 'Verbleib', { 'Notiz.md': 'Inhalt\n' });
    const a = geraet('a');
    const bereichA = await oeffnen(a, bereichB.id);
    const ab = await kern(bereichA);
    await ohneNetz(a);
    expect((await ab.umbenennen('Notiz.md', 'Liste')).ok).toBe(true);
    expect((await bereichB.verschieben('Notiz.md', 'Archiv.md')).ok).toBe(true);
    netzZurueck(a);
    await warteBis(() => bereichA.umbauten().some((u) => u.zusammenstoss), 15_000);
    const [u] = bereichA.umbauten();
    expect(u.zusammenstoss).toMatchObject({ art: 'quelle_weg', verbleib: { art: 'verschoben', pfad: 'Archiv.md' } });
    expect(u.wahlen).toEqual(['trotzdem', 'verwerfen']);
    expect((await bereichA.waehlen(u.vorgang.id, 'trotzdem')).ok).toBe(true);
    await warteBis(() => a.anschluss.ausgang.liste().length === 0, 15_000);
    expect(lesen('Verbleib', 'Liste.md')).toBe('Inhalt\n');
    expect(da('Verbleib', 'Archiv.md') || da('Verbleib', 'Notiz.md')).toBe(false);
  }, 30_000);

  it('Papierkorb nach fremder Änderung: nichts wird weggelegt, "Behalten" lässt die Seite mit der Änderung stehen', async () => {
    const b = geraet('b');
    const bereichB = await bereichMit(b, 'Geaendert', { 'Reise.md': 'Plan\n' });
    const a = geraet('a');
    const bereichA = await oeffnen(a, bereichB.id);
    const ab = await kern(bereichA);
    await ohneNetz(a);
    expect((await ab.inPapierkorb('Reise.md')).ok).toBe(true);
    expect(titel(ab.zustand.baum)).toEqual([]);
    await bereichB.schreibeText('Reise.md', 'Plan\nvom Mac\n', { basisText: 'Plan\n' });
    netzZurueck(a);
    await warteBis(() => bereichA.umbauten().some((u) => u.zusammenstoss), 15_000);
    const [u] = bereichA.umbauten();
    expect(u.zusammenstoss).toMatchObject({ art: 'geaendert', geaendert: ['Reise.md'] });
    expect(u.wahlen).toEqual(['behalten', 'trotzdem']);
    expect(imKorb('Geaendert')).toEqual([]);
    expect((await bereichA.waehlen(u.vorgang.id, 'behalten')).ok).toBe(true);
    await warteBis(() => a.anschluss.ausgang.liste().length === 0);
    expect(lesen('Geaendert', 'Reise.md')).toBe('Plan\nvom Mac\n');
    await ab.neuLaden();
    expect(titel(ab.zustand.baum)).toEqual(['Reise']);
  }, 30_000);

  it('Neue Seite trifft vorhandene: "Zusammenführen" nimmt beide Texte, nichts geht verloren', async () => {
    const b = geraet('b');
    const bereichB = await bereichMit(b, 'Idee', { 'Start.md': 'x\n' });
    const a = geraet('a');
    const bereichA = await oeffnen(a, bereichB.id);
    const ab = await kern(bereichA);
    await ohneNetz(a);
    expect((await ab.seiteAnlegen(null, 'Idee', 'Vom iPad\n')).ok).toBe(true);
    await bereichB.schreibeText('Idee.md', 'Vom Mac\n', { neu: true });
    netzZurueck(a);
    await warteBis(() => bereichA.umbauten().some((u) => u.zusammenstoss), 15_000);
    const [u] = bereichA.umbauten();
    expect(u.vorgang).toMatchObject({ art: 'seite', titel: 'Idee' });
    expect(u.zusammenstoss).toMatchObject({ art: 'ziel_belegt', vorschlag: 'Idee 2.md' });
    expect(u.wahlen).toEqual(['neuer_name', 'zusammenfuehren']);
    expect(lesen('Idee', 'Idee.md')).toBe('Vom Mac\n');
    expect((await bereichA.waehlen(u.vorgang.id, 'zusammenfuehren')).ok).toBe(true);
    await warteBis(() => a.anschluss.ausgang.liste().length === 0, 15_000);
    expect(lesen('Idee', 'Idee.md')).toBe('Vom Mac\n\nVom iPad\n');
  }, 30_000);

  it('Zurücknehmen ohne Netz: ein vorgemerktes Verschieben lässt sich verwerfen, beim Dienst bewegt sich nichts', async () => {
    const b = geraet('b');
    const bereichB = await bereichMit(b, 'Liste', { 'A.md': 'a\n', 'B.md': 'b\n' });
    const a = geraet('a');
    const bereichA = await oeffnen(a, bereichB.id);
    const ab = await kern(bereichA);
    await ohneNetz(a);
    expect((await ab.verschieben('A.md', 'B.md')).ok).toBe(true);
    expect((await ab.seiteAnlegen(null, 'Neu')).ok).toBe(true);
    const wartend = bereichA.umbauten();
    expect(wartend.map((u) => [u.vorgang.art, u.wahlen])).toEqual([
      ['verschieben', ['wiederholen', 'verwerfen']],
      ['seite', ['wiederholen']],
    ]);
    expect((await bereichA.waehlen(wartend[0].vorgang.id, 'verwerfen')).ok).toBe(true);
    await ab.neuLaden();
    expect(titel(ab.zustand.baum)).toEqual(['A', 'B', 'Neu *']);
    netzZurueck(a);
    await warteBis(() => a.anschluss.ausgang.liste().length === 0, 15_000);
    expect(da('Liste', 'A.md') && da('Liste', 'Neu.md') && !da('Liste', 'B/A.md')).toBe(true);
  }, 30_000);
});
