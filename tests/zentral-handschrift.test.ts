// @vitest-environment node
/**
 *, Stufe 7: Handschrift ohne Netz mit dem echten Sync-Dienst (Ordner-Speicher "nas") und zwei Geräten. Beide
 * schreiben ohne Netz am selben Blatt (Striche, Formen, beide lassen das Blatt wachsen) und ändern dasselbe Heft
 * (Seiten einfügen, umstellen). Nach dem Wiederverbinden fehlt kein Strich und keine Form, `heft.json` ist gültig und
 * nennt alle Seiten, nichts liegt als verdrängter Stand im Papierkorb, und das offene Blatt übernimmt den
 * zusammengeführten Stand. Zeile für Zeile beim Dienst wäre hier ein Stand in den Papierkorb gewandert. Eine Notiz,
 * die ein anderes Gerät anlegt, ist danach auch ohne Netz da. Ändern beide denselben Strich, steht er einmal da, mit
 * der jüngeren Änderung; der Dienst reicht dabei nur durch, zusammen führt das Gerät.
 */
import 'fake-indexeddb/auto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { JSDOM } from 'jsdom';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Datenbank } from '../src/ablage/idb';
import { ZentralAnschluss, type ZentralAnschlussOptionen, type ZentralArbeitsbereich } from '../src/ablage/zentral';
import { BEREIT_DB_FASSUNG, BEREIT_SPEICHER, dateiSchluessel, idbZwischenspeicher, ZENTRAL_DB_FASSUNG, ZENTRAL_SPEICHER, type ZentralZwischenspeicher } from '../src/ablage/zentral-zwischenspeicher';
import { sseUeberFetch } from '../src/ablage/sse';
import { blattLesen, blattSchreiben } from '../src/handschrift/format/svg';
import { formAus, type Form } from '../src/handschrift/formen/modell';
import { heftLesen, heftNeu, heftSchreiben } from '../src/handschrift/heft';
import { neuesBlatt, type Blatt, type Strich } from '../src/handschrift/modell';
import { noetigeBreite, noetigeHoehe } from '../src/handschrift/seiten';
import { ArbeitsbereichKern } from '../src/kern/arbeitsbereich.svelte';
import { DokumentKern } from '../src/kern/dokument.svelte';
import { EreignisBus, type KernEreignisse } from '../src/kern/ereignisse';
import { einstellungen, zuruecksetzen } from '../src/kern/einstellungen.svelte';
import { dienstStarten, Netz, warteBis, type LaufenderDienst } from './zentral-hilfe';
import { papierAusDatei } from '../src/handschrift/papier/papier';

// Lesen einer Handschrift braucht den DOMParser wie im Browser; die Ablage braucht das Netz von Node.
const { window } = new JSDOM('');
Object.assign(globalThis, { DOMParser: window.DOMParser, XMLSerializer: window.XMLSerializer });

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
  einstellungen.autoSpeichern.vorgabe.nachMs = 5;
});

afterEach(() => {
  for (const a of offen.splice(0)) a.anhalten();
});

interface Geraet {
  netz: Netz;
  anschluss: ZentralAnschluss;
  speicher: ZentralZwischenspeicher;
}

function geraet(name: string, mehr: Partial<ZentralAnschlussOptionen> = {}): Geraet {
  const netz = new Netz();
  const db = `hs-${name}-${Math.random()}`;
  const speicher = idbZwischenspeicher(
    new Datenbank(db, undefined, Object.values(ZENTRAL_SPEICHER), ZENTRAL_DB_FASSUNG),
    new Datenbank(`${db}-bereit`, undefined, [BEREIT_SPEICHER], BEREIT_DB_FASSUNG),
  );
  const anschluss = new ZentralAnschluss({
    anbindung: { schnittstelle: dienst.schnittstelle },
    abrufen: netz.abrufen,
    sse: sseUeberFetch(netz.abrufen),
    zwischenspeicher: speicher,
    geraet: `test-${name}`,
    ausgang: { wiederholenAbMs: 150, wiederholenBisMs: 600 },
    wiederverbindenAbMs: 150,
    wiederverbindenBisMs: 600,
    zeitlimitMs: 3000,
    ...mehr,
  });
  offen.push({ anhalten: () => anschluss.anhalten() });
  return { netz, anschluss, speicher };
}

async function bereichAnlegen(g: Geraet, name: string): Promise<ZentralArbeitsbereich> {
  const r = await g.anschluss.ablage('nas').speicherbereichAnlegen(name);
  if (!r.ok) throw new Error(`Bereich nicht angelegt: ${r.fehler.art}`);
  offen.push({ anhalten: () => r.wert.schliessen() });
  // Wie die Hülle beim Öffnen: "Zuletzt geöffnet" und Bereithalten ohne Netz erst für den offenen Bereich.
  await g.anschluss.ablage('nas').geoeffnet(r.wert);
  return r.wert as ZentralArbeitsbereich;
}

async function bereichOeffnen(g: Geraet, id: string): Promise<ZentralArbeitsbereich> {
  const r = await g.anschluss.ablage('nas').wiederOeffnen(id);
  if (!r.ok) throw new Error(`Bereich nicht geöffnet: ${r.fehler.art}`);
  offen.push({ anhalten: () => r.wert.schliessen() });
  // Wie die Hülle beim Öffnen: "Zuletzt geöffnet" und Bereithalten ohne Netz erst für den offenen Bereich.
  await g.anschluss.ablage('nas').geoeffnet(r.wert);
  return r.wert as ZentralArbeitsbereich;
}

async function kernMit(bereich: ZentralArbeitsbereich) {
  const bus = new EreignisBus<KernEreignisse>();
  const ab = new ArbeitsbereichKern(bus);
  await ab.oeffnen(bereich);
  const dok = new DokumentKern({ arbeitsbereich: ab, bus });
  offen.push({ anhalten: () => ab.schliessen() });
  return { ab, dok };
}

const aufPlatte = (bereich: string, pfad: string): string => readFileSync(join(dienst.nasOrdner, bereich, pfad), 'utf-8');

/** Verdrängte Stände legt der Dienst in den Papierkorb des Bereichs. */
function imPapierkorb(bereich: string): string[] {
  const ordner = join(dienst.nasOrdner, bereich, '.klartext', 'papierkorb');
  return existsSync(ordner) ? readdirSync(ordner) : [];
}

const strich = (id: string, y: number, x = 40): Strich => ({
  id, werkzeug: 'fueller', farbe: 'text', staerke: 4, beginn: 0, ohneDruck: false,
  punkte: [{ x, y, t: 0, druck: 0.5, azimut: 0, hoehe: 1 }, { x: x + 60, y: y + 4, t: 8, druck: 0.5, azimut: 0, hoehe: 1 }],
});

const rechteck = (cx: number, cy: number): Form =>
  formAus({ art: 'rechteck', kasten: { cx, cy, breite: 80, hoehe: 40, drehung: 0 }, fuellung: false }, { farbe: 'farbe-blau', staerke: 3.5, fuellung: false, beginn: 1 });

/** Blatt als Text, so groß, wie sein Inhalt es braucht (wie beim Schreiben auf der Fläche). */
function blattText(striche: Strich[], formen: Form[] = []): string {
  const b: Blatt = { ...neuesBlatt(), striche, formen };
  b.hoehe = noetigeHoehe(b, striche, formen);
  b.breite = noetigeBreite(b, striche, formen);
  return blattSchreiben(b);
}

function gelesen(text: string): Blatt {
  const r = blattLesen(text);
  if (!r.ok) throw new Error(`Blatt nicht lesbar: ${r.grund}`);
  return r.blatt;
}

describe('Handschrift ohne Netz auf zwei Geräten (Stufe 7)', () => {
  it('beide schreiben am selben Blatt: kein Strich und keine Form geht verloren, das offene Blatt übernimmt alles', async () => {
    const a = geraet('a');
    const b = geraet('b');
    const pfad = 'Notiz.handschrift.svg';
    const anfang = [strich('s-anfang', 120)];
    const basis = blattText(anfang);
    const bereichA = await bereichAnlegen(a, 'Zwei Hände');
    expect((await bereichA.schreibeText(pfad, basis, { neu: true })).ok).toBe(true);
    const kernA = await kernMit(bereichA);
    await kernA.dok.oeffnen(pfad);
    const zusammenA: string[] = [];
    kernA.dok.beiZusammengefuehrt((text) => zusammenA.push(text));
    const bereichB = await bereichOeffnen(b, bereichA.id);
    const vorB = await bereichB.leseText(pfad);
    expect(vorB.ok && vorB.wert.text).toBe(basis);

    a.netz.aus();
    b.netz.aus();
    // A schreibt in der offenen Notiz auf der dritten Seite (das Blatt hat dafür drei) und zeichnet ein Rechteck.
    const textA = blattText([...anfang, strich('s-a1', 2600), strich('s-a2', 300)], [rechteck(200, 400)]);
    kernA.dok.geaendert(() => textA);
    await kernA.dok.jetztSpeichern();
    expect(kernA.dok.zustand.wartet).toBe(true);
    // B schreibt gleichzeitig auf der zweiten Seite, mit eigener Form; beide ändern damit die Kopfzeile des Blatts.
    const textB = blattText([...anfang, strich('s-b1', 1900), strich('s-b2', 500, 300)], [rechteck(500, 700)]);
    expect((await bereichB.schreibeText(pfad, textB, { basisText: basis })).ok).toBe(true);
    expect(b.anschluss.ausgang.liste(bereichA.id)).toHaveLength(1);

    b.netz.ein();
    await warteBis(() => b.anschluss.ausgang.liste().length === 0);
    expect(aufPlatte('Zwei Hände', pfad)).toBe(textB);
    a.netz.ein();
    await warteBis(() => a.anschluss.ausgang.liste().length === 0);

    const ende = gelesen(aufPlatte('Zwei Hände', pfad));
    expect(ende.striche.map((s) => s.id)).toEqual(['s-anfang', 's-b1', 's-b2', 's-a1', 's-a2']);
    expect(ende.formen.map((f) => f.id).sort()).toEqual([...gelesen(textA).formen, ...gelesen(textB).formen].map((f) => f.id).sort());
    expect(ende.hoehe).toBe(gelesen(textA).hoehe);
    expect(imPapierkorb('Zwei Hände')).toEqual([]);
    // Das offene Blatt auf A zeigt den zusammengeführten Stand, ohne neu zu laden (Rückgängig bleibt).
    await warteBis(() => zusammenA.length > 0);
    expect(zusammenA.at(-1)).toBe(aufPlatte('Zwei Hände', pfad));
    expect(kernA.dok.zustand.aktuell).toMatchObject({ zustand: 'gespeichert' });
    // B bekommt den Stand per Ereignis.
    await warteBis(async () => {
      const r = await bereichB.leseText(pfad);
      return r.ok && r.wert.text === aufPlatte('Zwei Hände', pfad);
    });
  }, 30_000);

  it('Radiert ein Gerät, während das andere schreibt, bleibt das Radierte weg und das Neue da', async () => {
    const a = geraet('a');
    const b = geraet('b');
    const pfad = 'Skizze.handschrift.svg';
    const anfang = [strich('s-1', 100), strich('s-2', 200), strich('s-3', 300)];
    const basis = blattText(anfang, [rechteck(300, 300)]);
    const bereichA = await bereichAnlegen(a, 'Radieren');
    await bereichA.schreibeText(pfad, basis, { neu: true });
    const bereichB = await bereichOeffnen(b, bereichA.id);
    await bereichB.leseText(pfad);
    a.netz.aus();
    b.netz.aus();
    // A radiert den mittleren Strich und die Form; B schreibt einen neuen Strich ganz oben.
    await bereichA.schreibeText(pfad, blattText([anfang[0], anfang[2]]), { basisText: basis });
    await bereichB.schreibeText(pfad, blattText([strich('s-neu', 40), ...anfang], gelesen(basis).formen), { basisText: basis });
    a.netz.ein();
    await warteBis(() => a.anschluss.ausgang.liste().length === 0);
    b.netz.ein();
    await warteBis(() => b.anschluss.ausgang.liste().length === 0);
    const ende = gelesen(aufPlatte('Radieren', pfad));
    expect(ende.striche.map((s) => s.id)).toEqual(['s-1', 's-3', 's-neu']);
    expect(ende.formen).toEqual([]);
    expect(imPapierkorb('Radieren')).toEqual([]);
  }, 30_000);

  it.each(['A', 'B'] as const)('ändern beide denselben Strich, steht er einmal da mit der jüngeren Änderung; Radiertes bleibt weg (%s zuerst im Netz)', async (zuerst) => {
    const geraete = { A: geraet('a'), B: geraet('b') };
    const pfad = 'Geändert.handschrift.svg';
    const name = `Ändern ${zuerst}`;
    const anfang = [strich('s-1', 100), strich('s-2', 200), strich('s-3', 300)];
    const basis = blattText(anfang);
    const bereichA = await bereichAnlegen(geraete.A, name);
    await bereichA.schreibeText(pfad, basis, { neu: true });
    const bereichB = await bereichOeffnen(geraete.B, bereichA.id);
    await bereichB.leseText(pfad);
    geraete.A.netz.aus();
    geraete.B.netz.aus();
    const T = 1_764_900_000_000;
    const verschoben = (s: Strich, dy: number, stand: number): Strich => ({ ...s, stand, punkte: s.punkte.map((p) => ({ ...p, y: p.y + dy })) });
    // A verschiebt s-1 als Letztes und radiert s-2; B färbt s-1 früher und verschiebt s-2 und s-3.
    const textA = blattText([verschoben(anfang[0], 40, T + 200), anfang[2]]);
    const textB = blattText([{ ...anfang[0], farbe: 'farbe-rot', stand: T + 100 }, verschoben(anfang[1], 10, T + 300), verschoben(anfang[2], 20, T + 300)]);
    await bereichA.schreibeText(pfad, textA, { basisText: basis });
    await bereichB.schreibeText(pfad, textB, { basisText: basis });
    for (const g of [geraete[zuerst], geraete[zuerst === 'A' ? 'B' : 'A']]) {
      g.netz.ein();
      await warteBis(() => g.anschluss.ausgang.liste().length === 0);
    }
    const ende = gelesen(aufPlatte(name, pfad));
    expect(ende.striche).toEqual([gelesen(textA).striche[0], gelesen(textB).striche[2]]);
    expect(imPapierkorb(name)).toEqual([]);
  }, 30_000);

  it('beide ändern dasselbe Heft: alle Seiten sind da, heft.json bleibt gültig', async () => {
    const a = geraet('a');
    const b = geraet('b');
    const wahl = { format: 'a5' as const, lage: 'hoch' as const, papier: papierAusDatei({ art: 'liniert' }) };
    const seite = (n: string) => `${n}.handschrift.svg`;
    const heft = (namen: string[]) => heftSchreiben(heftNeu(wahl, namen.map(seite)));
    const basis = heft(['eins', 'zwei', 'drei']);
    const bereichA = await bereichAnlegen(a, 'Hefte');
    await bereichA.schreibeText('Reise/heft.json', basis, { neu: true });
    for (const n of ['eins', 'zwei', 'drei']) await bereichA.schreibeText(`Reise/${seite(n)}`, blattText([]), { neu: true });
    const bereichB = await bereichOeffnen(b, bereichA.id);
    await bereichB.leseText('Reise/heft.json');
    a.netz.aus();
    b.netz.aus();
    // A fügt hinter "eins" eine Seite ein; B stellt "drei" nach vorn und hängt eine Seite an.
    await bereichA.schreibeText(`Reise/${seite('neu-a')}`, blattText([strich('s-a', 100)]), { neu: true });
    await bereichA.schreibeText('Reise/heft.json', heft(['eins', 'neu-a', 'zwei', 'drei']), { basisText: basis });
    await bereichB.schreibeText(`Reise/${seite('neu-b')}`, blattText([strich('s-b', 100)]), { neu: true });
    await bereichB.schreibeText('Reise/heft.json', heft(['drei', 'eins', 'zwei', 'neu-b']), { basisText: basis });
    a.netz.ein();
    await warteBis(() => a.anschluss.ausgang.liste().length === 0);
    b.netz.ein();
    await warteBis(() => b.anschluss.ausgang.liste().length === 0);

    const r = heftLesen(aufPlatte('Hefte', 'Reise/heft.json'));
    expect(r.ok && r.heft.seiten).toEqual(['drei', 'eins', 'neu-a', 'zwei', 'neu-b'].map(seite));
    expect(gelesen(aufPlatte('Hefte', `Reise/${seite('neu-a')}`)).striche.map((s) => s.id)).toEqual(['s-a']);
    expect(gelesen(aufPlatte('Hefte', `Reise/${seite('neu-b')}`)).striche.map((s) => s.id)).toEqual(['s-b']);
    expect(imPapierkorb('Hefte')).toEqual([]);
  }, 30_000);

  it('eine Notiz, die ein anderes Gerät anlegt, ist kurz danach auch ohne Netz da', async () => {
    const a = geraet('a');
    const b = geraet('b');
    const bereichA = await bereichAnlegen(a, 'Nachgeholt');
    await bereichA.schreibeText('Erste.md', 'Erste Seite\n', { neu: true });
    const bereichB = await bereichOeffnen(b, bereichA.id);
    bereichB.ueberwachen(() => undefined);
    await warteBis(() => b.anschluss.dienst.verbindung === 'verbunden');
    const pfad = 'Vom Mac.handschrift.svg';
    const text = blattText([strich('s-mac', 200)]);
    await bereichA.schreibeText(pfad, text, { neu: true });
    await warteBis(async () => !!(await b.speicher.stand.lesen(dateiSchluessel(bereichA.id, pfad))));
    b.netz.aus();
    const r = await bereichB.leseText(pfad);
    expect(r.ok && r.wert.text).toBe(text);
  }, 30_000);

  it('ohne eigenes Zusammenführen führt der Dienst Zeile für Zeile zusammen (Gegenprobe: dort gerät ein Stand in den Papierkorb)', async () => {
    const a = geraet('a', { zusammenfuehrer: () => undefined });
    const b = geraet('b', { zusammenfuehrer: () => undefined });
    const pfad = 'Gegenprobe.handschrift.svg';
    const basis = blattText([strich('s-anfang', 120)]);
    const bereichA = await bereichAnlegen(a, 'Gegenprobe');
    await bereichA.schreibeText(pfad, basis, { neu: true });
    const bereichB = await bereichOeffnen(b, bereichA.id);
    await bereichB.leseText(pfad);
    a.netz.aus();
    b.netz.aus();
    await bereichA.schreibeText(pfad, blattText([strich('s-anfang', 120), strich('s-a1', 2600)]), { basisText: basis });
    await bereichB.schreibeText(pfad, blattText([strich('s-anfang', 120), strich('s-b1', 1900)]), { basisText: basis });
    a.netz.ein();
    await warteBis(() => a.anschluss.ausgang.liste().length === 0);
    b.netz.ein();
    await warteBis(() => b.anschluss.ausgang.liste().length === 0);
    expect(imPapierkorb('Gegenprobe').length).toBeGreaterThan(0);
  }, 30_000);
});
