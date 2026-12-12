/**
 * Zurück (Mod+[, Knopf, Browser) mit einem Entwurf im Titel, der so nicht geht, oder mit abgebrochener
 * Rückfrage zum Speichern: Die Seite bleibt, und bisher überschrieb der Router danach den Eintrag, zu dem es zurück
 * ging, mit der Adresse der offenen Seite. Der Schritt zurück war verloren. Jetzt springt der Verlauf dorthin zurück,
 * wo er stand, und sieht danach aus wie vorher.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf; die Felder brauchen die Browser-Fassung.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { flushSync, mount, unmount } from 'svelte';
import { FAEHIGKEITEN_ORDNER, OrdnerArbeitsbereich } from '../src/ablage/gemeinsam';
import { arbeitsbereich } from '../src/kern/arbeitsbereich.svelte';
import { dokumente } from '../src/kern/dokument.svelte';
import { einstellungen, zuruecksetzen } from '../src/kern/einstellungen.svelte';
import TitelFeld from '../src/oberflaeche/seite/TitelFeld.svelte';
import * as aktion from '../src/oberflaeche/dienste/aktionen';
import { ablage } from '../src/oberflaeche/dienste/ablage';
import { adresse, adresseStarten, kannVor, kannZurueck, seitenAdresse } from '../src/oberflaeche/dienste/adresse.svelte';
import { vorVerlassenAnmelden } from '../src/oberflaeche/dienste/verlassen';
import { T } from '../src/texte/huelle';
import { dialoge } from '../src/oberflaeche/zustand/dialoge.svelte';
import { meldungen, meldungSchliessen } from '../src/oberflaeche/zustand/meldungen.svelte';
import { sitzung } from '../src/oberflaeche/zustand/sitzung.svelte';
import { adressenAttrappe, attrappe } from './ablage-attrappe';

const DATEIEN = { 'Start.md': 'Text von Start.\n', 'Alpha.md': 'Text von Alpha.\n' };

let abbau: (() => void)[] = [];

beforeEach(() => {
  zuruecksetzen();
  localStorage.clear();
  sessionStorage.clear();
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    disconnect() {}
  });
});

afterEach(() => {
  for (const ab of abbau.reverse()) ab();
  abbau = [];
  for (const m of [...meldungen.liste]) meldungSchliessen(m.id);
  dialoge.offen = null;
  dokumente.verwerfen();
  arbeitsbereich.schliessen();
  sitzung.ansicht = 'bearbeiten';
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

const pfadVon = (adr: string) => new URL(adr).pathname + new URL(adr).search;
const jetzt = () => location.pathname + location.search;

/** Bereich mit Start offen, der Router läuft; dann Alpha geöffnet (ein Eintrag mehr im Verlauf). */
async function vonStartNachAlpha() {
  const fs = await attrappe(DATEIEN).bereit();
  await arbeitsbereich.oeffnen(new OrdnerArbeitsbereich({
    id: `b-${Math.random()}`, name: 'Test', art: 'browser-speicher', wurzel: fs.wurzel, faehigkeiten: FAEHIGKEITEN_ORDNER,
    beobachter: null, uhr: () => fs.uhr.jetzt, adressen: adressenAttrappe(),
  }));
  expect((await dokumente.oeffnen('Start.md')).ok).toBe(true);
  sitzung.ansicht = 'bearbeiten';
  history.replaceState(null, '', seitenAdresse('Start.md'));
  abbau.push(adresseStarten());
  await vi.waitFor(() => expect(adresse.startet).toBe(false));
  expect(await aktion.seiteOeffnen('Alpha.md')).toBe(true);
  flushSync();
  expect(jetzt()).toBe(pfadVon(seitenAdresse('Alpha.md')));
  return fs;
}

function titelFeld(): HTMLTextAreaElement {
  const instanz = mount(TitelFeld, { target: document.body });
  abbau.push(() => unmount(instanz));
  flushSync();
  return document.querySelector<HTMLTextAreaElement>('textarea.titel')!;
}

function tippen(feld: HTMLTextAreaElement, text: string): void {
  feld.focus();
  feld.value = text;
  feld.dispatchEvent(new Event('input', { bubbles: true }));
  flushSync();
}

/** Wartet, bis Zurück angewandt ist und ein Rücksprung im Verlauf (falls einer kam) angekommen ist. */
async function zurueckUndWarten(): Promise<void> {
  const vorher = adresse.stand;
  aktion.zurueck();
  await vi.waitFor(() => expect(adresse.stand).toBeGreaterThan(vorher));
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
  flushSync();
}

describe('Zurück, das die offene Seite ablehnt', () => {
  it('vergebener Name im Titel: Der Verlauf sieht danach aus wie vorher, nach Esc geht Zurück', async () => {
    await vonStartNachAlpha();
    const laenge = history.length;
    const feld = titelFeld();
    tippen(feld, 'Start');
    await zurueckUndWarten();
    expect(dokumente.zustand.aktuell?.pfad).toBe('Alpha.md');
    expect(feld.value).toBe('Start');
    expect({ adresse: jetzt(), laenge: history.length, zurueck: kannZurueck(), vor: kannVor() })
      .toEqual({ adresse: pfadVon(seitenAdresse('Alpha.md')), laenge, zurueck: true, vor: false });
    feld.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    flushSync();
    await zurueckUndWarten();
    expect(dokumente.zustand.aktuell?.pfad).toBe('Start.md');
    expect(jetzt()).toBe(pfadVon(seitenAdresse('Start.md')));
    expect(kannVor()).toBe(true);
  });

  it('Rückfrage zum Speichern abgebrochen: ebenso', async () => {
    einstellungen.autoSpeichern.vorgabe.an = false;
    await vonStartNachAlpha();
    dokumente.geaendert(() => 'Text von Alpha, geändert.\n');
    const weiter = (): void => {
      const offen = dialoge.offen;
      if (offen?.art !== 'ungesichert') return void setTimeout(weiter, 0);
      offen.antwort('abbrechen');
    };
    setTimeout(weiter, 0);
    await zurueckUndWarten();
    expect(dokumente.zustand.aktuell?.pfad).toBe('Alpha.md');
    expect({ adresse: jetzt(), zurueck: kannZurueck(), vor: kannVor() })
      .toEqual({ adresse: pfadVon(seitenAdresse('Alpha.md')), zurueck: true, vor: false });
  });
});

/** Start (verweist auf Beta), Alpha, Beta: zwei Einträge zurück im Verlauf, Beta offen. */
async function dreiSeiten() {
  const fs = await attrappe({ 'Start.md': 'Text von Start, siehe [[Beta]].\n', 'Alpha.md': 'Text von Alpha.\n', 'Beta.md': 'Text von Beta.\n' }).bereit();
  await arbeitsbereich.oeffnen(new OrdnerArbeitsbereich({
    id: `b-${Math.random()}`, name: 'Test', art: 'browser-speicher', wurzel: fs.wurzel, faehigkeiten: FAEHIGKEITEN_ORDNER,
    beobachter: null, uhr: () => fs.uhr.jetzt, adressen: adressenAttrappe(),
  }));
  expect((await dokumente.oeffnen('Start.md')).ok).toBe(true);
  sitzung.ansicht = 'bearbeiten';
  history.replaceState(null, '', seitenAdresse('Start.md'));
  abbau.push(adresseStarten());
  await vi.waitFor(() => expect(adresse.startet).toBe(false));
  expect(await aktion.seiteOeffnen('Alpha.md')).toBe(true);
  flushSync();
  expect(await aktion.seiteOeffnen('Beta.md')).toBe(true);
  flushSync();
  expect(jetzt()).toBe(pfadVon(seitenAdresse('Beta.md')));
}

async function ruhe(): Promise<void> {
  for (let i = 0; i < 60; i++) await new Promise((r) => setTimeout(r, 0));
  flushSync();
}

describe('Zurück während einer Rückfrage', () => {
  /** Beta bleibt offen, der Verlauf steht wieder auf Beta, und davor liegt noch alles. */
  function wieVorher(): void {
    expect(dokumente.zustand.aktuell?.pfad).toBe('Beta.md');
    expect({ adresse: jetzt(), zurueck: kannZurueck(), vor: kannVor() })
      .toEqual({ adresse: pfadVon(seitenAdresse('Beta.md')), zurueck: true, vor: false });
  }

  it('Folgenvorschau zum Titel offen, noch einmal Zurück, dann abgebrochen: Sie kommt nur einmal, der Verlauf bleibt', async () => {
    await dreiSeiten();
    const feld = titelFeld();
    tippen(feld, 'Gamma');
    aktion.zurueck();
    await vi.waitFor(() => expect(dialoge.offen?.art).toBe('bestaetigen'));
    aktion.zurueck();
    await ruhe();
    const offen = dialoge.offen;
    if (offen?.art !== 'bestaetigen') throw new Error('Folgenvorschau fehlt');
    offen.antwort(false);
    await ruhe();
    expect(dialoge.offen).toBeNull();
    expect(feld.value).toBe('Gamma');
    wieVorher();
  });

  it('Rückfrage zum Speichern offen, noch einmal Zurück, dann abgebrochen: Sie kommt nur einmal, der Verlauf bleibt', async () => {
    einstellungen.autoSpeichern.vorgabe.an = false;
    await dreiSeiten();
    dokumente.geaendert(() => 'Text von Beta, geändert.\n');
    aktion.zurueck();
    await vi.waitFor(() => expect(dialoge.offen?.art).toBe('ungesichert'));
    aktion.zurueck();
    await ruhe();
    const offen = dialoge.offen;
    if (offen?.art !== 'ungesichert') throw new Error('Rückfrage fehlt');
    offen.antwort('abbrechen');
    await ruhe();
    expect(dialoge.offen).toBeNull();
    expect(dokumente.hatUngespeichertes()).toBe(true);
    wieVorher();
  });

  it('zweimal schnell Zurück mit vergebenem Namen: Der Verlauf bleibt', async () => {
    await dreiSeiten();
    const feld = titelFeld();
    tippen(feld, 'Start');
    aktion.zurueck();
    aktion.zurueck();
    await ruhe();
    expect(feld.value).toBe('Start');
    wieVorher();
  });
});

describe('Adresse mit einer Ansicht, die nicht mehr geht', () => {
  it('Zurück zu einer Seite, deren Ansicht inzwischen gesperrt ist: Die Seite öffnet, die Adresse nennt ihre Ansicht', async () => {
    await dreiSeiten();
    expect(await aktion.ansichtSetzen('lesen')).toBe(true);
    flushSync();
    expect(await aktion.seiteOeffnen('Alpha.md')).toBe(true);
    flushSync();
    // Beta ist jetzt größer als die Grenze für Lesen und Bearbeiten: nur noch Quelltext.
    einstellungen.quelltextAbBytes = 5;
    aktion.zurueck();
    await ruhe();
    expect(dokumente.zustand.aktuell?.pfad).toBe('Beta.md');
    expect(sitzung.ansicht).toBe('quelltext');
    expect({ adresse: jetzt(), zurueck: kannZurueck(), vor: kannVor() })
      .toEqual({ adresse: `${pfadVon(seitenAdresse('Beta.md'))}?ansicht=quelltext`, zurueck: true, vor: true });
  });
});

describe('Etwas wirft beim Zurück', () => {
  /** Zurück, warten, dann Seite, Adresse und Verlauf. */
  async function zurueckUndStand() {
    aktion.zurueck();
    await ruhe();
    return { offen: dokumente.zustand.aktuell?.pfad, adresse: jetzt(), zurueck: kannZurueck(), vor: kannVor() };
  }

  it('ein Teilnehmer der Pforte wirft: Meldung, die Seite und der Verlauf bleiben, danach gehen Zurück und Vor', async () => {
    await dreiSeiten();
    const ab = vorVerlassenAnmelden({ abschliessen: () => { throw new Error('kaputt'); } });
    try {
      expect(await zurueckUndStand()).toEqual({ offen: 'Beta.md', adresse: pfadVon(seitenAdresse('Beta.md')), zurueck: true, vor: false });
      expect(meldungen.liste.map((m) => m.text)).toEqual([T.seite.eingabeGescheitert]);
    } finally {
      ab();
    }
    expect(await zurueckUndStand()).toEqual({ offen: 'Alpha.md', adresse: pfadVon(seitenAdresse('Alpha.md')), zurueck: true, vor: true });
    aktion.vor();
    await ruhe();
    expect(dokumente.zustand.aktuell?.pfad).toBe('Beta.md');
  });

  it('das Öffnen der Seite wirft: Meldung, der Verlauf springt zurück, danach gehen Zurück und Vor', async () => {
    await dreiSeiten();
    const oeffnen = vi.spyOn(dokumente, 'oeffnen').mockRejectedValueOnce(new Error('kaputt'));
    expect(await zurueckUndStand()).toEqual({ offen: 'Beta.md', adresse: pfadVon(seitenAdresse('Beta.md')), zurueck: true, vor: false });
    expect(meldungen.liste.map((m) => m.text)).toEqual([T.adresse.wechselGescheitert]);
    oeffnen.mockRestore();
    expect(await zurueckUndStand()).toEqual({ offen: 'Alpha.md', adresse: pfadVon(seitenAdresse('Alpha.md')), zurueck: true, vor: true });
    aktion.vor();
    await ruhe();
    expect(dokumente.zustand.aktuell?.pfad).toBe('Beta.md');
  });
});

describe('Zurück in einen anderen Bereich', () => {
  it('geht der Titel nicht, holt der Router den anderen Bereich gar nicht erst', async () => {
    // Erst Bereich "Zweit" mit seiner Seite, dann im Bereich "Test" die Seite Start: Zurück führt in "Zweit".
    const zweit = await attrappe({ 'Neu.md': 'Neu.\n' }).bereit();
    await arbeitsbereich.oeffnen(new OrdnerArbeitsbereich({
      id: `z-${Math.random()}`, name: 'Zweit', art: 'browser-speicher', wurzel: zweit.wurzel, faehigkeiten: FAEHIGKEITEN_ORDNER,
      beobachter: null, uhr: () => zweit.uhr.jetzt, adressen: adressenAttrappe(),
    }));
    expect((await dokumente.oeffnen('Neu.md')).ok).toBe(true);
    history.replaceState(null, '', seitenAdresse('Neu.md'));
    abbau.push(adresseStarten());
    await vi.waitFor(() => expect(adresse.startet).toBe(false));
    const fs = await attrappe(DATEIEN).bereit();
    const test = new OrdnerArbeitsbereich({
      id: `b-${Math.random()}`, name: 'Test', art: 'browser-speicher', wurzel: fs.wurzel, faehigkeiten: FAEHIGKEITEN_ORDNER,
      beobachter: null, uhr: () => fs.uhr.jetzt, adressen: adressenAttrappe(),
    });
    expect(await aktion.bereichOeffnen(test, { seite: 'Start.md' })).toBe(true);
    sitzung.ansicht = 'bearbeiten';
    flushSync();
    expect(jetzt()).toBe(pfadVon(seitenAdresse('Start.md')));

    const geholt = vi.spyOn(ablage, 'wiederOeffnen');
    vi.spyOn(ablage, 'berechtigung').mockResolvedValue('erteilt');
    try {
      const feld = titelFeld();
      tippen(feld, 'Alpha');
      await zurueckUndWarten();
      expect(geholt).not.toHaveBeenCalled();
      expect([arbeitsbereich.zustand.bereich, dokumente.zustand.aktuell?.pfad, feld.value]).toEqual([test, 'Start.md', 'Alpha']);
      expect(jetzt()).toBe(pfadVon(seitenAdresse('Start.md')));
    } finally {
      vi.restoreAllMocks();
    }
  });
});
