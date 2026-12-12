/**
 * Einzeldokumente im Kern und in der Browser-Ablage: .txt öffnet als wörtlicher Text und speichert byte-genau,
 * Datei öffnen, "Speichern unter" (neue Datei, Speicher im Browser), "In Ordner öffnen", Hineinziehen, neues Dokument.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EinzeldateiWurzel, EntwurfBereich, FAEHIGKEITEN_ORDNER, OrdnerArbeitsbereich, mitOrdnerZugang } from '../src/ablage/gemeinsam';
import { BrowserOrdnerZugang, EINZEL_ORDNER, browserEinzeldateiZiele, uebergabeMitGriffen, uebergabeWaehlen } from '../src/ablage/browser-ordner';
import { arbeitsspeicherAblageSpeicher } from '../src/ablage/zuletzt';
import type { Ablage, Arbeitsbereich } from '../src/ablage/schnittstelle';
import type { Griff } from '../src/ablage/griffe';
import { ArbeitsbereichKern } from '../src/kern/arbeitsbereich.svelte';
import { DokumentKern } from '../src/kern/dokument.svelte';
import { EreignisBus, type KernEreignisse } from '../src/kern/ereignisse';
import { einstellungen, zuruecksetzen } from '../src/kern/einstellungen.svelte';
import { dokumentArt, istReinText } from '../src/kern/pfade';
import { textAus, textZustand } from '../src/oberflaeche/seite/reintext';
import { adressenAttrappe, attrappe, AttrappenDatei, AttrappenOrdner, Uhr } from './ablage-attrappe';

const TEXT = '﻿# keine Überschrift\r\n* [[kein Link]] **x**\r\n---\r\n';

beforeEach(() => {
  zuruecksetzen();
  einstellungen.autoSpeichern.vorgabe.nachMs = 5;
});

/** Attrappe mit `resolve` wie FileSystemDirectoryHandle: Weg zum Griff oder null. */
function aufloesbar(ordner: AttrappenOrdner): AttrappenOrdner {
  (ordner as unknown as { resolve(g: Griff): Promise<string[] | null> }).resolve = async (griff) => {
    const weg: string[] = [];
    let k: AttrappenDatei | AttrappenOrdner | null = griff as unknown as AttrappenDatei;
    while (k && k !== ordner) {
      weg.unshift(k.name);
      k = k.eltern;
    }
    return k === ordner ? weg : null;
  };
  return ordner;
}

async function kernMit(bereich: Arbeitsbereich) {
  const bus = new EreignisBus<KernEreignisse>();
  const ab = new ArbeitsbereichKern(bus);
  await ab.oeffnen(bereich);
  return { ab, dok: new DokumentKern({ arbeitsbereich: ab, bus, adressen: adressenAttrappe() }) };
}

async function ordnerBereich(dateien: Record<string, string>) {
  const fs = await attrappe(dateien).bereit();
  const bereich = new OrdnerArbeitsbereich({
    id: 'o', name: 'Ordner', art: 'browser-ordner', wurzel: fs.wurzel, faehigkeiten: FAEHIGKEITEN_ORDNER, beobachter: null,
    uhr: () => fs.uhr.jetzt, adressen: adressenAttrappe(),
  });
  return { fs, bereich, ...(await kernMit(bereich)) };
}

describe('Einzeldokumente: Art und Baum', () => {
  it('Markdown nur mit .md und .markdown, sonst Text', () => {
    expect(dokumentArt('a.md')).toBe('markdown');
    expect(dokumentArt('a.MARKDOWN')).toBe('markdown');
    expect(dokumentArt('a.txt')).toBe('text');
    expect(dokumentArt('daten.json')).toBe('text');
    expect(istReinText('protokoll.log')).toBe(true);
    expect(istReinText('bild.png')).toBe(false);
  });

  it('eine .txt-Seite heißt wie ihre Datei, Vorspann gilt nur für Markdown', async () => {
    const { ab } = await ordnerBereich({ 'Notiz.txt': '---\ntitle: Anders\n---\n', 'Seite.md': '---\ntitle: Schön\n---\n' });
    expect(ab.knoten('Notiz.txt')?.titel).toBe('Notiz');
    expect(ab.knoten('Seite.md')?.titel).toBe('Schön');
  });
});

describe('Einzeldokumente: .txt im Kern', () => {
  it('öffnet als Text ohne zu schreiben und speichert Zeichen für Zeichen', async () => {
    const { fs, dok } = await ordnerBereich({ 'Notiz.txt': TEXT });
    const datei = fs.finden('Notiz.txt') as AttrappenDatei;
    const vorher = datei.schreibvorgaenge;
    const r = await dok.oeffnen('Notiz.txt');
    expect(r.ok && r.wert).toMatchObject({ art: 'text', nurQuelltext: true, text: TEXT });
    // Der Editor bekommt den Text, nichts geändert: kein Schreibvorgang, Bytes unverändert.
    const { state, form } = textZustand(TEXT);
    dok.geaendert(() => textAus(state, form));
    await dok.jetztSpeichern();
    expect(datei.schreibvorgaenge).toBe(vorher);
    // Eine Änderung: geschrieben wird genau der neue Text mit BOM und CRLF.
    const neu = state.update({ changes: { from: state.doc.length, insert: `[x]${state.lineBreak}` } }).state;
    dok.geaendert(() => textAus(neu, form));
    await vi.waitFor(() => expect(fs.lesen('Notiz.txt')).toBe(`${TEXT}[x]\r\n`));
    expect(Array.from(datei.inhalt.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
  });

  it('Markdown bleibt Markdown, neue Dokumente haben die gewählte Art', async () => {
    const { dok } = await ordnerBereich({ 'a.md': '# A\n' });
    const r = await dok.oeffnen('a.md');
    expect(r.ok && r.wert).toMatchObject({ art: 'markdown', nurQuelltext: false });
    const t = await dok.neu(undefined, 'text');
    expect(t.ok && t.wert).toMatchObject({ art: 'text', nurQuelltext: true, pfad: undefined });
  });
});

describe('Einzeldokumente: neues Dokument und Speichern unter', () => {
  it('Entwurf ohne Ort speichert nie und nimmt keine Anhänge', async () => {
    const entwurf = new EntwurfBereich('e', 'Neues Dokument');
    const { dok, ab } = await kernMit(entwurf);
    expect(ab.zustand.baum).toEqual([]);
    await dok.neu(undefined, 'markdown');
    dok.geaendert(() => 'Hallo');
    await dok.jetztSpeichern();
    expect(dok.hatUngespeichertes()).toBe(true);
    const anhang = await dok.anhangSpeichern(new File(['x'], 'bild.png'));
    expect(anhang.ok ? 'ok' : anhang.fehler.art).toBe('keine_berechtigung');
    expect(dok.anhaengeMoeglich()).toBe(false);
  });

  it('schreibt den aktuellen Text in den Zielbereich, das offene Dokument bleibt', async () => {
    const entwurf = new EntwurfBereich('e', 'Neues Dokument');
    const { dok } = await kernMit(entwurf);
    await dok.neu(undefined, 'text');
    dok.geaendert(() => 'a\r\nb');
    const ziel = await attrappe({ 'Neu.txt': '' }).bereit();
    const bereich = new OrdnerArbeitsbereich({
      id: 'z', name: 'Neu.txt', art: 'browser-ordner', wurzel: new EinzeldateiWurzel(ziel.finden('Neu.txt') as AttrappenDatei),
      einzeldatei: 'Neu.txt', faehigkeiten: { ...FAEHIGKEITEN_ORDNER, ordner: false }, beobachter: null,
    });
    const r = await dok.inBereichSichern(bereich, 'Neu.txt');
    expect(r.ok).toBe(true);
    expect(ziel.lesen('Neu.txt')).toBe('a\r\nb');
    expect(dok.zustand.aktuell?.pfad).toBeUndefined();
  });
});

describe('Einzeldokumente: Browser-Ablage', () => {
  async function zugangMit(o: { mitSpeicherdialog?: boolean } = {}) {
    const uhr = new Uhr();
    const platte = await attrappe({ 'Texte/Brief.txt': 'Hallo\n', 'Texte/Plan.md': '# Plan\n', 'Neu.md': '' }, {}, uhr).bereit();
    const opfs = await attrappe({}, {}, uhr).bereit();
    aufloesbar(opfs.wurzel);
    aufloesbar(platte.wurzel);
    const texte = aufloesbar(platte.finden('Texte') as AttrappenOrdner);
    const speicher = arbeitsspeicherAblageSpeicher<Griff>(uhr.tick);
    let n = 0;
    const zugang = new BrowserOrdnerZugang({
      speicher,
      neueId: () => `id-${++n}`,
      speicherWurzel: async () => opfs.wurzel,
      umgebung: { beobachter: null },
      auswahl: {
        showDirectoryPicker: async () => texte,
        showOpenFilePicker: async () => [platte.finden('Texte/Brief.txt') as AttrappenDatei],
        ...(o.mitSpeicherdialog ? { showSaveFilePicker: async () => platte.finden('Neu.md') as AttrappenDatei } : {}),
      },
    });
    return { zugang, platte, opfs, speicher };
  }

  it('Datei öffnen: .txt als Einzeldokument mit Ordnerzugang, "In Ordner öffnen" findet die Datei', async () => {
    const { zugang, speicher } = await zugangMit();
    const r = await zugang.dateiWaehlen();
    if (!r.ok) throw new Error('öffnen');
    expect(r.wert).toMatchObject({ einzeldatei: 'Brief.txt', faehigkeiten: { ordner: false, dauerhaft: true } });
    await zugang.geoeffnet(r.wert);
    expect((await speicher.zuletzt.alle())[0]).toMatchObject({ name: 'Brief.txt', einzeldatei: true });
    const mitOrdner = mitOrdnerZugang(r.wert);
    if (!mitOrdner) throw new Error('kein Ordnerzugang');
    const ordner = await mitOrdner.ordnerOeffnen();
    expect(ordner.ok && ordner.wert.seite).toBe('Brief.txt');
    expect(ordner.ok && ordner.wert.bereich.faehigkeiten.ordner).toBe(true);
  });

  it('"In Ordner öffnen" lehnt einen Ordner ab, der die Datei nicht enthält', async () => {
    const { zugang, platte } = await zugangMit();
    const fremd = aufloesbar(await platte.ordner('Anderswo'));
    const r = await zugang.dateiWaehlen();
    if (!r.ok) throw new Error('öffnen');
    (zugang as unknown as { auswahl: { showDirectoryPicker: () => Promise<AttrappenOrdner> } }).auswahl.showDirectoryPicker = async () => fremd;
    const ordner = await mitOrdnerZugang(r.wert)?.ordnerOeffnen();
    expect(ordner && !ordner.ok && ordner.fehler.art).toBe('nicht_gefunden');
  });

  it('Datei öffnen: ein Bild (.svg ohne Handschrift) öffnet nicht und kommt nicht in "Zuletzt geöffnet"', async () => {
    const { zugang, platte, speicher } = await zugangMit();
    await platte.schreiben('Texte/bild.svg', '<svg xmlns="http://www.w3.org/2000/svg"/>');
    (zugang as unknown as { auswahl: { showOpenFilePicker: () => Promise<AttrappenDatei[]> } }).auswahl.showOpenFilePicker =
      async () => [platte.finden('Texte/bild.svg') as AttrappenDatei];
    const r = await zugang.dateiWaehlen();
    expect(!r.ok && r.fehler.art).toBe('ungueltiger_name');
    expect(await speicher.zuletzt.alle()).toEqual([]);
    expect(await speicher.griffe.alle()).toEqual([]);
  });

  it('im Speicher des Browsers: genau diese Bytes, Einzeldokument nur auf diesem Gerät, wieder zu öffnen', async () => {
    const { zugang, opfs, speicher } = await zugangMit();
    const bytes = new TextEncoder().encode(TEXT);
    const r = await zugang.imSpeicherAnlegen('Kopie.txt', bytes);
    if (!r.ok) throw new Error('anlegen');
    expect(r.wert).toMatchObject({ einzeldatei: 'Kopie.txt', faehigkeiten: { ordner: false, dauerhaft: false } });
    expect(mitOrdnerZugang(r.wert)).toBeNull();
    expect(opfs.pfade()).toEqual([`${EINZEL_ORDNER}/id-1/Kopie.txt`]);
    expect(Array.from((opfs.finden(`${EINZEL_ORDNER}/id-1/Kopie.txt`) as AttrappenDatei).inhalt)).toEqual(Array.from(bytes));
    const eintrag = (await speicher.zuletzt.alle())[0];
    expect(eintrag).toMatchObject({ id: 'id-1', art: 'browser-ordner', einzeldatei: true });
    const wieder = await zugang.wiederOeffnen(eintrag);
    expect(wieder.ok && wieder.wert.faehigkeiten.dauerhaft).toBe(false);
    expect((await zugang.imSpeicherAnlegen('bild.png', bytes)).ok).toBe(false);
  });

  it('Speichern unter als neue Datei nur mit Speicherdialog', async () => {
    const ohne = await zugangMit();
    const ablageOhne = { ordner: ohne.zugang } as unknown as Ablage;
    const zieleOhne = browserEinzeldateiZiele(ablageOhne);
    expect(zieleOhne.neueDateiWaehlen).toBeUndefined();
    expect(typeof zieleOhne.imSpeicherAnlegen).toBe('function');
    const mit = await zugangMit({ mitSpeicherdialog: true });
    const ziele = browserEinzeldateiZiele({ ordner: mit.zugang } as unknown as Ablage);
    const r = await ziele.neueDateiWaehlen?.('Neu.md');
    expect(r?.ok && r.wert.einzeldatei).toBe('Neu.md');
    expect(browserEinzeldateiZiele({} as Ablage)).toEqual({});
  });

  it('ohne privates Dateisystem kein "Im Browser" (keine tote Wahl)', () => {
    const speicher = arbeitsspeicherAblageSpeicher<Griff>(new Uhr().tick);
    vi.stubGlobal('navigator', {});
    try {
      const ohne = new BrowserOrdnerZugang({ speicher, auswahl: {} });
      expect(ohne.speicherMoeglich).toBe(false);
      expect(browserEinzeldateiZiele({ ordner: ohne } as unknown as Ablage)).toEqual({ neueDateiWaehlen: undefined, imSpeicherAnlegen: undefined });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('Einzeldokumente: Hineinziehen', () => {
  function uebergabe(eintraege: { name: string; ordner?: boolean; griff?: boolean }[]): DataTransfer {
    const items = eintraege.map((e) => ({
      kind: 'file',
      getAsFile: () => (e.ordner ? null : new File(['x'], e.name)),
      webkitGetAsEntry: () => ({ isDirectory: !!e.ordner }),
      ...(e.griff ? { getAsFileSystemHandle: async () => null } : {}),
    }));
    return { items, files: [], types: ['Files'] } as unknown as DataTransfer;
  }

  it('wählt den ersten Ordner oder die erste .md/.txt, andere Dateien nicht', () => {
    expect(uebergabeWaehlen(uebergabe([{ name: 'bild.png' }, { name: 'notiz.txt' }]))).toMatchObject({ stelle: 1, ordner: false });
    expect(uebergabeWaehlen(uebergabe([{ name: 'Ordner', ordner: true }]))).toMatchObject({ stelle: 0, ordner: true, datei: null });
    expect(uebergabeWaehlen(uebergabe([{ name: 'bild.png' }]))).toBeNull();
    expect(uebergabeMitGriffen(uebergabe([{ name: 'a.md', griff: true }]))).toBe(true);
    expect(uebergabeMitGriffen(uebergabe([{ name: 'a.md' }]))).toBe(false);
  });
});
