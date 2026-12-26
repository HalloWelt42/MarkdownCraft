// @vitest-environment node
/**
 * Ende zu Ende mit dem echten Sync-Dienst (Ordner-Speicher "nas" in einem temporären Ordner) und zwei Geräten A und B,
 * jedes mit eigenem Zwischenspeicher in IndexedDB, eigenem Netz und dem Datenkern (Arbeitsbereich, Dokument).
 */
import 'fake-indexeddb/auto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Datenbank } from '../src/ablage/idb';
import { ZentralAnschluss, ausgangVon, type ZentralArbeitsbereich } from '../src/ablage/zentral';
import { BEREIT_DB_FASSUNG, BEREIT_SPEICHER, idbZwischenspeicher, ZENTRAL_DB_FASSUNG, ZENTRAL_SPEICHER } from '../src/ablage/zentral-zwischenspeicher';
import { sseUeberFetch } from '../src/ablage/sse';
import type { Aenderung } from '../src/ablage/schnittstelle';
import { ArbeitsbereichKern } from '../src/kern/arbeitsbereich.svelte';
import { DokumentKern } from '../src/kern/dokument.svelte';
import { EreignisBus, type KernEreignisse } from '../src/kern/ereignisse';
import { einstellungen, zuruecksetzen } from '../src/kern/einstellungen.svelte';
import { DOKUMENT_MELDUNGEN } from '../src/texte/kern';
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
  einstellungen.autoSpeichern.vorgabe.nachMs = 5;
});

afterEach(() => {
  for (const a of offen.splice(0)) a.anhalten();
});

interface Geraet {
  name: string;
  netz: Netz;
  anschluss: ZentralAnschluss;
  db: string;
}

function geraet(name: string, db = `geraet-${name}-${Math.random()}`, vorhalten = true): Geraet {
  const netz = new Netz();
  const anschluss = new ZentralAnschluss({
    ...(vorhalten ? {} : { bereithalten: () => ({ bereiche: 0, texteBytes: 0 }) }),
    anbindung: { schnittstelle: dienst.schnittstelle },
    abrufen: netz.abrufen,
    sse: sseUeberFetch(netz.abrufen),
    zwischenspeicher: idbZwischenspeicher(
      new Datenbank(db, undefined, Object.values(ZENTRAL_SPEICHER), ZENTRAL_DB_FASSUNG),
      new Datenbank(`${db}-bereit`, undefined, [BEREIT_SPEICHER], BEREIT_DB_FASSUNG),
    ),
    geraet: `test-${name}`,
    ausgang: { wiederholenAbMs: 150, wiederholenBisMs: 600 },
    wiederverbindenAbMs: 150,
    wiederverbindenBisMs: 600,
    zeitlimitMs: 3000,
  });
  const g = { name, netz, anschluss, db };
  offen.push({ anhalten: () => anschluss.anhalten() });
  return g;
}

async function bereichAnlegen(g: Geraet, name: string): Promise<ZentralArbeitsbereich> {
  const r = await g.anschluss.ablage('nas').speicherbereichAnlegen(name);
  if (!r.ok) throw new Error(`Bereich nicht angelegt: ${r.fehler.art} ${r.fehler.ursache}`);
  offen.push({ anhalten: () => r.wert.schliessen() });
  // Wie die Hülle beim Öffnen: Erst ein offener Bereich kommt in "Zuletzt geöffnet".
  await g.anschluss.ablage('nas').geoeffnet(r.wert);
  return r.wert as ZentralArbeitsbereich;
}

async function bereichOeffnen(g: Geraet, id: string): Promise<ZentralArbeitsbereich> {
  const r = await g.anschluss.ablage('nas').wiederOeffnen(id);
  if (!r.ok) throw new Error(`Bereich nicht geöffnet: ${r.fehler.art} ${r.fehler.ursache}`);
  offen.push({ anhalten: () => r.wert.schliessen() });
  await g.anschluss.ablage('nas').geoeffnet(r.wert);
  return r.wert as ZentralArbeitsbereich;
}

/** Datenkern eines Geräts mit offenem Bereich. */
async function kernMit(bereich: ZentralArbeitsbereich) {
  const bus = new EreignisBus<KernEreignisse>();
  const ab = new ArbeitsbereichKern(bus);
  await ab.oeffnen(bereich);
  const dok = new DokumentKern({ arbeitsbereich: ab, bus });
  offen.push({ anhalten: () => ab.schliessen() });
  const gespeichert: string[] = [];
  bus.an('gespeichert', (d) => void gespeichert.push(d.text));
  return { ab, dok, gespeichert };
}

function aufPlatte(bereichName: string, pfad: string): string {
  return readFileSync(join(dienst.nasOrdner, bereichName, pfad), 'utf-8');
}

describe('Ablage zentral mit echtem Dienst', () => {
  it('Speicher und Bereiche kommen vom Dienst; ein angelegter Bereich ist auf dem zweiten Gerät da', async () => {
    const a = geraet('a');
    const b = geraet('b');
    const { verzeichnis } = await a.anschluss.verzeichnisLaden();
    expect(verzeichnis.speicher.map((s) => s.id)).toEqual(['nas']);
    const bereich = await bereichAnlegen(a, 'Verzeichnis');
    expect(bereich.id).toMatch(/^nas:/);
    expect(readdirSync(dienst.nasOrdner)).toContain('Verzeichnis');
    const liste = await b.anschluss.ablage('nas').speicherbereiche();
    expect(liste.map((x) => x.name)).toContain('Verzeichnis');
    expect((await a.anschluss.ablage('nas').zuletzt()).map((z) => z.id)).toContain(bereich.id);
  });

  it('Schreiben auf A erscheint auf B innerhalb von 10 s per Ereignis, auch im offenen Dokument', async () => {
    const a = geraet('a');
    const b = geraet('b');
    const bereichA = await bereichAnlegen(a, 'Wechsel');
    const anfang = await bereichA.schreibeText('Seite.md', '# Seite\n\nErster Stand\n', { neu: true });
    expect(anfang.ok).toBe(true);

    const bereichB = await bereichOeffnen(b, bereichA.id);
    const meldungenB: Aenderung[] = [];
    bereichB.ueberwachen((m) => meldungenB.push(...m));
    const { dok } = await kernMit(bereichB);
    const geoeffnet = await dok.oeffnen('Seite.md');
    expect(geoeffnet.ok && geoeffnet.wert.text).toBe('# Seite\n\nErster Stand\n');
    const neuGeladen: string[] = [];
    dok.beiNeuGeladen((t) => neuGeladen.push(t));

    const gelesen = await bereichA.leseText('Seite.md');
    expect(gelesen.ok).toBe(true);
    const r = await bereichA.schreibeText('Seite.md', '# Seite\n\nZweiter Stand\n', { basisText: '# Seite\n\nErster Stand\n' });
    expect(r.ok && r.wert.zusammengefuehrt).toBe(false);

    const dauer = await warteBis(() => neuGeladen.includes('# Seite\n\nZweiter Stand\n'), 10_000);
    expect(dauer).toBeLessThan(10_000);
    expect(meldungenB).toContainEqual({ art: 'geaendert', pfad: 'Seite.md' });
    expect(dok.zustand.aktuell).toMatchObject({ text: '# Seite\n\nZweiter Stand\n', zustand: 'gespeichert' });
    // Eigene Schreibvorgänge meldet A sich nicht selbst.
    const meldungenA: Aenderung[] = [];
    bereichA.ueberwachen((m) => meldungenA.push(...m));
    await bereichA.schreibeText('Seite.md', '# Seite\n\nDritter Stand\n', { basisText: '# Seite\n\nZweiter Stand\n' });
    await warteBis(() => neuGeladen.includes('# Seite\n\nDritter Stand\n'));
    expect(meldungenA.filter((m) => m.pfad === 'Seite.md')).toEqual([]);
  }, 20_000);

  it('gleichzeitige Änderungen an verschiedenen Stellen werden zusammengeführt, ohne Konflikt', async () => {
    const a = geraet('a');
    const b = geraet('b');
    const original = 'Zeile 1\nZeile 2\nZeile 3\n';
    const bereichA = await bereichAnlegen(a, 'Gleichzeitig');
    await bereichA.schreibeText('Liste.md', original, { neu: true });
    const bereichB = await bereichOeffnen(b, bereichA.id);
    const kernA = await kernMit(bereichA);
    const kernB = await kernMit(bereichB);
    await kernA.dok.oeffnen('Liste.md');
    await kernB.dok.oeffnen('Liste.md');
    const zusammenB: { text: string; gesendet: string }[] = [];
    kernB.dok.beiZusammengefuehrt((text, gesendet) => zusammenB.push({ text, gesendet }));
    const neuA: string[] = [];
    kernA.dok.beiNeuGeladen((t) => neuA.push(t));

    // Beide tippen, bevor eines vom anderen weiß.
    a.netz.aus();
    const textA = 'Zeile 1 von A\nZeile 2\nZeile 3\n';
    const textB = 'Zeile 1\nZeile 2\nZeile 3 von B\n';
    kernA.dok.geaendert(() => textA);
    await kernA.dok.jetztSpeichern();
    expect(kernA.dok.zustand.wartet).toBe(true);
    kernB.dok.geaendert(() => textB);
    await kernB.dok.jetztSpeichern();
    a.netz.ein();

    const zusammen = 'Zeile 1 von A\nZeile 2\nZeile 3 von B\n';
    await warteBis(() => aufPlatte('Gleichzeitig', 'Liste.md') === zusammen);
    await warteBis(() => kernA.dok.zustand.aktuell?.text === zusammen && kernB.dok.zustand.aktuell?.text === zusammen);
    expect(kernA.dok.zustand.aktuell?.zustand).not.toBe('konflikt');
    expect(kernB.dok.zustand.aktuell?.zustand).not.toBe('konflikt');
    // Wer den Text des anderen erst beim Schreiben bekommt, erhält ihn als Zusammenführung, der andere als neuen Stand.
    const beimSchreiben = [...zusammenB.map((z) => z.text), ...neuA];
    expect(beimSchreiben).toContain(zusammen);
  }, 20_000);

  it('ohne Verbindung bleibt der Ausgang im Gerät und geht beim Wiederverbinden mit Basis raus, auch nach Neustart', async () => {
    const dbA = `geraet-a-${Math.random()}`;
    const a = geraet('a', dbA);
    const b = geraet('b');
    const original = '# Plan\n\nMontag\n\nDienstag\n';
    const bereichA = await bereichAnlegen(a, 'Unterwegs');
    await bereichA.schreibeText('Plan.md', original, { neu: true });
    const kernA = await kernMit(bereichA);
    await kernA.dok.oeffnen('Plan.md');

    a.netz.aus();
    kernA.dok.geaendert(() => '# Plan\n\nMontag: Eink\n\nDienstag\n');
    await kernA.dok.jetztSpeichern();
    expect(kernA.dok.zustand.aktuell).toMatchObject({ zustand: 'gespeichert', meldung: DOKUMENT_MELDUNGEN.wirdGesendet });
    const textA = '# Plan\n\nMontag: Einkaufen\n\nDienstag\n';
    kernA.dok.geaendert(() => textA);
    await kernA.dok.jetztSpeichern();
    expect(kernA.dok.zustand.aktuell).toMatchObject({ zustand: 'gespeichert', meldung: DOKUMENT_MELDUNGEN.wirdGesendet });
    expect(a.anschluss.ausgang.liste()).toMatchObject([{ pfad: 'Plan.md', text: textA, basisText: original }]);
    expect(kernA.dok.zustand.wartet).toBe(true);
    expect(ausgangVon(bereichA)?.ausstehend('Plan.md')).toBe(true);
    expect(kernA.dok.hatUngespeichertes()).toBe(false);
    // Ohne Netz liest A den eigenen Stand, die Datei beim Dienst ist unverändert.
    const lokal = await bereichA.leseText('Plan.md');
    expect(lokal.ok && lokal.wert.text).toBe(textA);
    expect(aufPlatte('Unterwegs', 'Plan.md')).toBe(original);

    // Inzwischen ändert B eine andere Stelle.
    const bereichB = await bereichOeffnen(b, bereichA.id);
    const r = await bereichB.schreibeText('Plan.md', '# Plan\n\nMontag\n\nDienstag: Sport\n', { basisText: original });
    expect(r.ok).toBe(true);

    // A wird geschlossen, ohne je Verbindung gehabt zu haben; der Ausgang liegt in IndexedDB.
    kernA.ab.schliessen();
    bereichA.schliessen();
    a.anschluss.anhalten();

    const a2 = geraet('a2', dbA);
    await a2.anschluss.ausgang.geladen();
    expect(a2.anschluss.ausgang.liste().map((e) => e.pfad)).toEqual(['Plan.md']);
    const zusammen = '# Plan\n\nMontag: Einkaufen\n\nDienstag: Sport\n';
    await warteBis(() => aufPlatte('Unterwegs', 'Plan.md') === zusammen);
    await warteBis(() => a2.anschluss.ausgang.liste().length === 0);
    const bereichA2 = await bereichOeffnen(a2, bereichA.id);
    const nachher = await bereichA2.leseText('Plan.md');
    expect(nachher.ok && nachher.wert.text).toBe(zusammen);
  }, 20_000);

  it('Wiederverbinden im laufenden Betrieb: Anzeige erlischt und das Dokument übernimmt den zusammengeführten Stand', async () => {
    const a = geraet('a');
    const b = geraet('b');
    const original = 'eins\nzwei\ndrei\n';
    const bereichA = await bereichAnlegen(a, 'Lampe');
    await bereichA.schreibeText('Text.md', original, { neu: true });
    const kernA = await kernMit(bereichA);
    await kernA.dok.oeffnen('Text.md');
    const neuA: string[] = [];
    kernA.dok.beiNeuGeladen((t) => neuA.push(t));
    // Auch im Hintergrund Zusammengeführtes kommt als Zusammenführung (Rückgängig bleibt), nicht als neu geladen.
    const zusammenA: { text: string; gesendet: string }[] = [];
    kernA.dok.beiZusammengefuehrt((text, gesendet) => zusammenA.push({ text, gesendet }));

    a.netz.aus();
    kernA.dok.geaendert(() => 'eins A\nzwei\ndrei\n');
    await kernA.dok.jetztSpeichern();
    expect(kernA.dok.zustand.wartet).toBe(true);
    await warteBis(() => a.anschluss.dienst.verbindung === 'getrennt');

    const bereichB = await bereichOeffnen(b, bereichA.id);
    await bereichB.schreibeText('Text.md', 'eins\nzwei\ndrei B\n', { basisText: original });

    a.netz.ein();
    const zusammen = 'eins A\nzwei\ndrei B\n';
    await warteBis(() => kernA.dok.zustand.wartet === false);
    await warteBis(() => zusammenA.length > 0);
    expect(zusammenA).toEqual([{ text: zusammen, gesendet: 'eins A\nzwei\ndrei\n' }]);
    expect(kernA.dok.zustand.aktuell).toMatchObject({ text: zusammen, zustand: 'gespeichert', meldung: undefined });
    expect(a.anschluss.dienst.verbindung).toBe('verbunden');
    // Die Meldung der Änderung danach lädt nichts mehr neu.
    await kernA.ab.aussenVerarbeiten();
    await new Promise((ok) => setTimeout(ok, 200));
    expect(neuA).toEqual([]);
  }, 20_000);

  it('während des Sendens getippt: nichts geht verloren, der nächste Schreibvorgang führt zusammen', async () => {
    einstellungen.autoSpeichern.vorgabe.nachMs = 60_000;
    const a = geraet('a');
    const b = geraet('b');
    const original = 'a\nb\nc\nd\n';
    const bereichA = await bereichAnlegen(a, 'Getippt');
    await bereichA.schreibeText('Seite.md', original, { neu: true });
    const bereichB = await bereichOeffnen(b, bereichA.id);
    const kernB = await kernMit(bereichB);
    await kernB.dok.oeffnen('Seite.md');
    const zusammen: { text: string; gesendet: string }[] = [];
    kernB.dok.beiZusammengefuehrt((text, gesendet) => zusammen.push({ text, gesendet }));

    let imEditor = 'a\nb\nc B\nd\n';
    kernB.dok.geaendert(() => imEditor);
    let ersterPut = true;
    b.netz.vorAnfrage = async (_adresse, init) => {
      if (init?.method !== 'PUT' || !ersterPut) return;
      ersterPut = false;
      imEditor = 'a\nb\nc B\nd B\n';
      kernB.dok.geaendert(() => imEditor);
      await new Promise((ok) => setTimeout(ok, 150));
    };
    // A ändert die erste Zeile; B hat eigene Änderungen und sendet deshalb gleich (Zusammenführen statt Konflikt).
    await bereichA.schreibeText('Seite.md', 'a A\nb\nc\nd\n', { basisText: original });
    await warteBis(() => kernB.gespeichert.length === 1);
    expect(kernB.dok.zustand.aktuell).toMatchObject({ text: 'a\nb\nc B\nd\n', zustand: 'ungespeichert' });
    expect(zusammen).toEqual([]);
    expect(aufPlatte('Getippt', 'Seite.md')).toBe('a A\nb\nc B\nd\n');

    await kernB.dok.jetztSpeichern();
    const ende = 'a A\nb\nc B\nd B\n';
    expect(aufPlatte('Getippt', 'Seite.md')).toBe(ende);
    expect(zusammen).toEqual([{ text: ende, gesendet: 'a\nb\nc B\nd B\n' }]);
    expect(kernB.dok.zustand.aktuell).toMatchObject({ text: ende, zustand: 'gespeichert' });
  }, 20_000);
});

describe('Begriffe in einem zentralen Bereich', () => {
  it('Symbole von Notizen: nur der Kopf geht durchs Netz, nichts landet im Gerät, ohne Netz kein Warten', async () => {
    const a = geraet('a');
    const bereichA = await bereichAnlegen(a, 'Notizen mit Symbol');
    const kopf = '<svg xmlns="http://www.w3.org/2000/svg" xmlns:kt="urn:klartext:handschrift" viewBox="0 0 800 1200" width="800" height="1200" kt:fassung="1">\n<title>Handschrift</title>\n<metadata><kt:kopf>{"fassung":1,"breite":800,"hoehe":1200,"symbol":"🛒"}</kt:kopf></metadata>\n';
    const notiz = `${kopf}<g id="tinte" fill-rule="nonzero">\n${'<path id="s-x" d="M0 0Z" kt:p="0 0 0 0 0 0"/>\n'.repeat(20_000)}</g>\n</svg>\n`;
    mkdirSync(join(dienst.nasOrdner, 'Notizen mit Symbol', 'Handschrift'), { recursive: true });
    writeFileSync(join(dienst.nasOrdner, 'Notizen mit Symbol', 'Handschrift', 'Einkauf.handschrift.svg'), notiz);

    // Ohne Vorhalten für die Zeit ohne Netz (das holt Texte und Notizen bis zur Grenze im Hintergrund): Es zählt nur
    // das, was Öffnen und Baum lesen.
    const b = geraet('b', undefined, false);
    const anfragen: { adresse: string; bereich: string | null }[] = [];
    b.netz.vorAnfrage = async (adresse, init) => {
      anfragen.push({ adresse, bereich: new Headers(init?.headers).get('Range') });
    };
    const bereichB = await bereichOeffnen(b, bereichA.id);
    const { ab } = await kernMit(bereichB);
    await ab.symboleGeladen();
    expect(ab.knoten('Handschrift/Einkauf.handschrift.svg')?.symbol).toBe('🛒');
    const zurNotiz = anfragen.filter((x) => x.adresse.includes('Einkauf.handschrift.svg'));
    expect(zurNotiz.map((x) => x.bereich)).toEqual(['bytes=0-4095']);
    // Ein Stück aus der Mitte: genau diese Bytes, und hinter dem Ende nichts.
    const alles = new TextEncoder().encode(notiz);
    const mitte = await bereichB.leseStueck('Handschrift/Einkauf.handschrift.svg', 100, 50);
    expect(mitte.ok && [...mitte.wert.daten]).toEqual([...alles.subarray(100, 150)]);
    expect(mitte.ok && mitte.wert.fassung.groesse).toBe(alles.length);
    const dahinter = await bereichB.leseStueck('Handschrift/Einkauf.handschrift.svg', alles.length, 50);
    expect(dahinter.ok && dahinter.wert.daten.length).toBe(0);
    // Der Anfang liegt nicht im Gerät: ohne Netz gibt es ihn nicht, und es wird nicht erst gewartet.
    const anfang = await bereichB.leseAnfang('Handschrift/Einkauf.handschrift.svg', 4096);
    expect(anfang.ok && anfang.wert.text.length).toBeLessThanOrEqual(4096);
    expect(anfang.ok && anfang.wert.fassung.groesse).toBe(new TextEncoder().encode(notiz).length);
    b.netz.aus();
    const erste = await bereichB.leseAnfang('Handschrift/Einkauf.handschrift.svg', 4096);
    expect(erste.ok).toBe(false);
    const vorher = anfragen.length;
    const zeit = Date.now();
    const zweite = await bereichB.leseAnfang('Handschrift/Einkauf.handschrift.svg', 4096);
    expect(zweite.ok ? 'ok' : zweite.fehler.ursache).toBe('keine_verbindung');
    expect(Date.now() - zeit).toBeLessThan(200);
    expect(anfragen.length).toBe(vorher);
  }, 20_000);

  it('.klartext/begriffe.md wird gelesen, obwohl der Baum des Dienstes .klartext/ nicht zeigt', async () => {
    const a = geraet('a');
    const bereich = await bereichAnlegen(a, 'Begriffe zentral');
    mkdirSync(join(dienst.nasOrdner, 'Begriffe zentral', '.klartext'), { recursive: true });
    writeFileSync(
      join(dienst.nasOrdner, 'Begriffe zentral', '.klartext', 'begriffe.md'),
      '| Begriff | Ziel | Varianten | Beschreibung |\n|---|---|---|---|\n| Werkbank | Werkstatt#werkbank | Hobelbank | Arbeitsplatz |\n',
    );
    const info = await bereich.info('.klartext/begriffe.md');
    expect(info.ok).toBe(true);
    const { ab } = await kernMit(bereich);
    await warteBis(() => ab.begriffe.liste().some((x) => x.name === 'Werkbank'), 5000);
    expect(ab.begriffe.liste().map((x) => x.name)).toContain('Werkbank');
    expect((await bereich.info('.klartext/gibt-es-nicht.md')).ok).toBe(false);
  });
});

describe('Ganze Bereiche: Papierkorb und Wiederherstellen mit echtem Dienst', () => {
  it('A löscht, B sieht es im offenen Bereich; Ungesendetes von B bleibt und geht nach dem Wiederherstellen raus', async () => {
    const a = geraet('a');
    const b = geraet('b');
    const c = geraet('c');
    const bereichA = await bereichAnlegen(a, 'Papierkorb Probe');
    await bereichA.schreibeText('Seite.md', 'eins\n', { neu: true });

    // B offen mit Strom, C offen und gleich offline mit einer ungesendeten Änderung.
    const bereichB = await bereichOeffnen(b, bereichA.id);
    const wegB: unknown[] = [];
    bereichB.beiVerschwinden((info) => wegB.push(info));
    let offenB = false;
    bereichB.ueberwachen(() => (offenB = true));
    const bereichC = await bereichOeffnen(c, bereichA.id);
    const wegC: unknown[] = [];
    bereichC.beiVerschwinden((info) => wegC.push(info));
    bereichC.ueberwachen(() => undefined);
    await warteBis(() => offenB || b.anschluss.dienst.verbindung === 'verbunden');
    c.netz.aus();
    const offline = await bereichC.schreibeText('Von C.md', 'offline geschrieben\n', { neu: true });
    expect(offline.ok).toBe(true);
    expect(c.anschluss.ausgang.liste(bereichA.id)).toHaveLength(1);

    const ablageA = a.anschluss.ablage('nas');
    const folgen = await ablageA.bereichFolgen(bereichA.id);
    if (!folgen.ok) throw new Error(folgen.fehler.art);
    expect(folgen.wert.eintraege.map((e) => e.pfad)).toEqual(['Seite.md']);
    expect(folgen.wert.papierkorb.art).toBe('ordner');
    bereichA.schliessen();
    const weg = await ablageA.bereichInPapierkorb(bereichA.id, folgen.wert.stand);
    expect(weg.ok).toBe(true);
    expect(readdirSync(dienst.nasOrdner)).not.toContain('Papierkorb Probe');
    expect(readdirSync(join(dienst.nasOrdner, '.klartext', 'papierkorb')).length).toBeGreaterThan(0);
    expect((await ablageA.speicherbereiche()).map((x) => x.id)).not.toContain(bereichA.id);
    expect((await ablageA.zuletzt()).map((z) => z.id)).not.toContain(bereichA.id);
    expect((await ablageA.bereichePapierkorb()).map((x) => x.id)).toContain(bereichA.id);

    await warteBis(() => wegB.length === 1, 5000);
    expect(wegB).toEqual([{ name: 'Papierkorb Probe', imPapierkorb: true, ungesendet: 0 }]);

    // C kommt zurück: Senden scheitert mit "Bereich weg", der Eintrag bleibt; der Strom erkennt das Verschwinden.
    c.netz.ein();
    c.anschluss.ausgang.jetztVersuchen();
    await warteBis(() => wegC.length === 1, 8000);
    expect(wegC).toEqual([{ name: 'Papierkorb Probe', imPapierkorb: true, ungesendet: 1 }]);
    expect(c.anschluss.ausgang.liste(bereichA.id)).toHaveLength(1);

    const zurueck = await ablageA.bereichWiederherstellen(bereichA.id);
    expect(zurueck.ok && zurueck.wert).toEqual({ id: bereichA.id, name: 'Papierkorb Probe' });
    expect(aufPlatte('Papierkorb Probe', 'Seite.md')).toBe('eins\n');
    await warteBis(() => c.anschluss.ausgang.liste(bereichA.id).length === 0, 8000);
    expect(aufPlatte('Papierkorb Probe', 'Von C.md')).toBe('offline geschrieben\n');
  }, 30_000);
});
