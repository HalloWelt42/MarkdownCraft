/**
 *, Runde 6: Dokumente im Speicher des Browsers als eigene Liste "Im Browser" (unabhängig von "Zuletzt"),
 * Öffnen, Herunterladen, Papierkorb im Browser mit Wiederherstellen und Leeren nur von Hand, Folgenvorschau vor jedem
 * Entfernen; eigener Befehl "Exportieren als Text" statt "Exportieren als Markdown" bei reinem Text.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BrowserOrdnerZugang, EINZEL_ORDNER, EINZEL_PAPIERKORB, browserDokumente, type DokumenteImBrowser } from '../src/ablage/browser-ordner';
import { arbeitsspeicherAblageSpeicher } from '../src/ablage/zuletzt';
import type { Ablage } from '../src/ablage/schnittstelle';
import type { BrowserDokument } from '../src/ablage/gemeinsam';
import type { Griff } from '../src/ablage/griffe';
import { DokumenteImBrowserListe, vorschauNamen } from '../src/oberflaeche/start/im-browser.svelte';
import { dialoge, type BestaetigungsAnfrage } from '../src/oberflaeche/zustand/dialoge.svelte';
import { meldungen } from '../src/oberflaeche/zustand/meldungen.svelte';
import { dokumente } from '../src/kern/dokument.svelte';
import { befehl, registrieren } from '../src/kern/befehle';
import { huellenBefehle } from '../src/oberflaeche/befehle';
import { T } from '../src/texte/huelle';
import { groesseText } from '../src/texte/editor-medien';
import { wannText } from '../src/oberflaeche/logik/text';
import { attrappe, AttrappenDatei, AttrappenOrdner, Uhr } from './ablage-attrappe';

const TEXT = '﻿eins\r\nzwei\r\n';
const bytes = (text: string) => new TextEncoder().encode(text);

async function zugangMit(o: { mitMove?: boolean } = { mitMove: true }) {
  const uhr = new Uhr();
  const opfs = await attrappe({}, { mitMove: o.mitMove }, uhr).bereit();
  // Wie das private Dateisystem: `resolve` kennt den Weg zu jedem Griff darin.
  (opfs.wurzel as unknown as { resolve(g: Griff): Promise<string[] | null> }).resolve = async (griff) => {
    const weg: string[] = [];
    let k: AttrappenDatei | AttrappenOrdner | null = griff as unknown as AttrappenDatei;
    while (k && k !== opfs.wurzel) {
      weg.unshift(k.name);
      k = k.eltern;
    }
    return k === opfs.wurzel ? weg : null;
  };
  const speicher = arbeitsspeicherAblageSpeicher<Griff>(uhr.tick);
  let n = 0;
  const zugang = new BrowserOrdnerZugang({
    speicher, neueId: () => `id-${++n}`, speicherWurzel: async () => opfs.wurzel, umgebung: { beobachter: null }, auswahl: {},
  });
  const dok = zugang.imBrowser as DokumenteImBrowser;
  return { zugang, dok, opfs, speicher };
}

/** Beantwortet die nächste Bestätigung und merkt sich die Anfrage (Folgenvorschau). */
function antworten(ja: boolean): BestaetigungsAnfrage[] {
  const gesehen: BestaetigungsAnfrage[] = [];
  const weiter = (): void => {
    const offen = dialoge.offen;
    if (offen?.art !== 'bestaetigen') {
      queueMicrotask(weiter);
      return;
    }
    gesehen.push(offen.anfrage);
    offen.antwort(ja);
  };
  queueMicrotask(weiter);
  return gesehen;
}

afterEach(() => {
  dialoge.offen = null;
  meldungen.liste = [];
  dokumente.zustand.aktuell = null;
});

describe('Im Browser: Ablage', () => {
  it('listet Dokumente aus dem Speicher, auch nach "Aus der Liste entfernen", mit Größe und Änderungszeit', async () => {
    const { zugang, dok, speicher } = await zugangMit();
    await zugang.imSpeicherAnlegen('Alt.md', bytes('# Alt\n'));
    await zugang.imSpeicherAnlegen('Neu.txt', bytes(TEXT));
    const liste = await dok.liste();
    expect(liste.map((d) => d.name)).toEqual(['Neu.txt', 'Alt.md']);
    expect(liste[0]).toMatchObject({ id: 'id-2', groesse: bytes(TEXT).length });
    expect(liste[0].geaendert).toBeGreaterThan(liste[1].geaendert);
    // "Aus der Liste entfernen" wie in BrowserAblage.vergessen: Eintrag und Griff weg, das Dokument bleibt.
    await speicher.zuletzt.vergessen('id-2');
    await speicher.griffe.entfernen('id-2');
    expect((await dok.liste()).map((d) => d.id)).toEqual(['id-2', 'id-1']);
    const offen = await dok.oeffnen('id-2');
    expect(offen.ok && offen.wert).toMatchObject({ einzeldatei: 'Neu.txt', faehigkeiten: { ordner: false, dauerhaft: false } });
    if (offen.ok) await zugang.geoeffnet(offen.wert);
    expect((await speicher.zuletzt.alle())[0]).toMatchObject({ id: 'id-2', einzeldatei: true });
    expect(await speicher.griffe.lesen('id-2')).toBeDefined();
  });

  it('ohne Dokumente leer, ohne privates Dateisystem keine Liste', async () => {
    const { dok } = await zugangMit();
    expect(await dok.liste()).toEqual([]);
    expect(await dok.papierkorb()).toEqual([]);
    vi.stubGlobal('navigator', {});
    try {
      const ohne = new BrowserOrdnerZugang({ speicher: arbeitsspeicherAblageSpeicher<Griff>(), auswahl: {} });
      expect(ohne.imBrowser).toBeNull();
      expect(browserDokumente({ ordner: ohne } as unknown as Ablage)).toBeNull();
      expect(browserDokumente({} as Ablage)).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('Herunterladen liefert die Bytes wie gespeichert', async () => {
    const { zugang, dok } = await zugangMit();
    await zugang.imSpeicherAnlegen('Brief.txt', bytes(TEXT));
    const r = await dok.lesen('id-1');
    if (!r.ok) throw new Error('lesen');
    expect(r.wert.name).toBe('Brief.txt');
    expect(Array.from(new Uint8Array(await r.wert.daten.arrayBuffer()))).toEqual(Array.from(bytes(TEXT)));
    expect((await dok.lesen('fehlt')).ok).toBe(false);
  });

  for (const mitMove of [true, false]) {
    it(`Papierkorb im Browser: entfernen und wiederherstellen, "Zuletzt" geht mit (${mitMove ? 'move' : 'kopieren'})`, async () => {
      const { zugang, dok, opfs, speicher } = await zugangMit({ mitMove });
      await zugang.imSpeicherAnlegen('Notiz.md', bytes('# Notiz\n'));
      expect((await dok.inPapierkorb('id-1')).ok).toBe(true);
      expect(opfs.pfade()).toEqual([`${EINZEL_ORDNER}/`, `${EINZEL_PAPIERKORB}/id-1/Notiz.md`].sort());
      expect(await dok.liste()).toEqual([]);
      expect((await dok.papierkorb()).map((d) => d.name)).toEqual(['Notiz.md']);
      expect(await speicher.zuletzt.alle()).toEqual([]);
      expect(await speicher.griffe.lesen('id-1')).toBeUndefined();
      expect((await dok.oeffnen('id-1')).ok).toBe(false);
      expect((await dok.wiederherstellen('id-1')).ok).toBe(true);
      expect(opfs.lesen(`${EINZEL_ORDNER}/id-1/Notiz.md`)).toBe('# Notiz\n');
      expect(await dok.papierkorb()).toEqual([]);
      expect((await dok.oeffnen('id-1')).ok).toBe(true);
    });
  }

  it('endgültig löscht nur genannte Dokumente aus dem Papierkorb, nie aus der Liste', async () => {
    const { zugang, dok, opfs } = await zugangMit();
    for (const name of ['a.md', 'b.md', 'c.md']) await zugang.imSpeicherAnlegen(name, new Uint8Array());
    await dok.inPapierkorb('id-1');
    await dok.inPapierkorb('id-2');
    const r = await dok.endgueltigLoeschen(['id-1', 'id-3', 'gibt-es-nicht']);
    expect(r.ok && r.wert).toBe(1);
    expect(opfs.pfade()).toEqual([`${EINZEL_ORDNER}/id-3/c.md`, `${EINZEL_PAPIERKORB}/id-2/b.md`].sort());
  });

  it('ein Dokument, das es am Ziel schon gibt, bleibt beim Umlegen, wo es ist', async () => {
    const { zugang, dok, opfs } = await zugangMit();
    await zugang.imSpeicherAnlegen('a.md', new Uint8Array());
    await opfs.schreiben(`${EINZEL_PAPIERKORB}/id-1/a.md`, 'alt');
    const r = await dok.inPapierkorb('id-1');
    expect(!r.ok && r.fehler.art).toBe('existiert_schon');
    expect(opfs.finden(`${EINZEL_ORDNER}/id-1/a.md`)).toBeInstanceOf(AttrappenDatei);
    expect(opfs.lesen(`${EINZEL_PAPIERKORB}/id-1/a.md`)).toBe('alt');
  });
});

describe('Im Browser: Liste der Startseite', () => {
  it('Entfernen und Leeren nur nach Bestätigung mit Folgenvorschau', async () => {
    const { zugang, dok } = await zugangMit();
    await zugang.imSpeicherAnlegen('Notiz.md', new Uint8Array());
    const liste = new DokumenteImBrowserListe(dok);
    await liste.laden();
    expect(liste.hat('id-1')).toBe(true);
    const [eintrag] = liste.liste;

    const nein = antworten(false);
    expect(await liste.entfernen(eintrag)).toBe(false);
    expect(nein[0]).toMatchObject({ titel: T.imBrowser.entfernenFrage('Notiz.md'), folgen: { dateien: ['Notiz.md'] } });
    expect(liste.liste).toHaveLength(1);

    antworten(true);
    expect(await liste.entfernen(eintrag)).toBe(true);
    expect(liste.liste).toEqual([]);
    expect(liste.papierkorb.map((d) => d.name)).toEqual(['Notiz.md']);
    expect(liste.hat('id-1')).toBe(false);

    const leeren = antworten(false);
    expect(await liste.leeren()).toBe(false);
    expect(leeren[0]).toMatchObject({ gefahr: true, folgen: { dateien: ['Notiz.md'] } });
    expect(liste.papierkorb).toHaveLength(1);
    antworten(true);
    expect(await liste.leeren()).toBe(true);
    expect(liste.papierkorb).toEqual([]);
    expect(await dok.papierkorb()).toEqual([]);
  });

  it('Wiederherstellen ohne Nachfrage, ohne Ablage nichts', async () => {
    const { zugang, dok } = await zugangMit();
    await zugang.imSpeicherAnlegen('Notiz.md', new Uint8Array());
    await dok.inPapierkorb('id-1');
    const liste = new DokumenteImBrowserListe(dok);
    await liste.laden();
    expect(await liste.wiederherstellen(liste.papierkorb[0])).toBe(true);
    expect(liste.liste.map((d) => d.id)).toEqual(['id-1']);
    const ohne = new DokumenteImBrowserListe(null);
    await ohne.laden();
    expect(ohne.verfuegbar).toBe(false);
    expect(await ohne.leeren()).toBe(false);
  });

  it('Entfernen eines von zwei gleichnamigen Dokumenten: die Vorschau nennt genau dieses, entfernt wird nur dieses', async () => {
    const { zugang, dok } = await zugangMit();
    await zugang.imSpeicherAnlegen('Handschrift.handschrift.svg', bytes('<svg/>'));
    await zugang.imSpeicherAnlegen('Handschrift.handschrift.svg', bytes('<svg>länger</svg>'));
    const liste = new DokumenteImBrowserListe(dok);
    await liste.laden();
    const zweites = liste.liste.find((d) => d.id === 'id-2');
    if (!zweites) throw new Error('fehlt');
    const gesehen = antworten(true);
    expect(await liste.entfernen(zweites)).toBe(true);
    const [vorschau] = gesehen[0].folgen?.dateien ?? [];
    expect(vorschau).toBe(`Handschrift.handschrift.svg (${groesseText(zweites.groesse)}, ${T.imBrowser.geaendert(wannText(zweites.geaendert))})`);
    expect(liste.liste.map((d) => d.id)).toEqual(['id-1']);
    expect(liste.papierkorb.map((d) => d.id)).toEqual(['id-2']);
  });

  it('gleichnamige Dokumente sind in der Vorschau unterscheidbar und nie doppelt', () => {
    const d = (id: string, groesse: number): BrowserDokument => ({ id, name: 'Notiz.md', groesse, geaendert: 1 });
    const namen = vorschauNamen([d('a', 10), d('b', 10), { id: 'c', name: 'Andere.md', groesse: 1, geaendert: 1 }]);
    expect(new Set(namen).size).toBe(3);
    expect(namen[0]).toContain('Notiz.md (10 B');
    expect(namen[2]).toBe('Andere.md');
  });
});

describe('Exportieren als Text', () => {
  it('bei Text "Exportieren als Text", bei Markdown "Exportieren als Markdown", nie beide', () => {
    const ab = registrieren(...huellenBefehle());
    try {
      const geht = (id: string) => befehl(id)?.verfuegbar?.() ?? true;
      expect(befehl('datei.exportText')?.titel).toBe('Exportieren als Text');
      expect(geht('datei.exportText')).toBe(false);
      dokumente.zustand.aktuell = { pfad: 'a.txt', titel: 'a', text: '', zustand: 'gespeichert', nurQuelltext: true, art: 'text' };
      expect(geht('datei.exportText')).toBe(true);
      expect(geht('datei.exportMarkdown')).toBe(false);
      dokumente.zustand.aktuell = { pfad: 'a.md', titel: 'a', text: '', zustand: 'gespeichert', nurQuelltext: false, art: 'markdown' };
      expect(geht('datei.exportText')).toBe(false);
      expect(geht('datei.exportMarkdown')).toBe(true);
    } finally {
      ab();
    }
  });
});
