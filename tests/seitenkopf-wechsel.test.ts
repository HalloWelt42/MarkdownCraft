/**
 * Ein Entwurf im Titelfeld gehört zu seiner Seite. Mod+[ und Mod+], der Mittelklick und Befehle aus dem Menü
 * wechseln die Seite, während der Fokus im Feld bleibt; erst beim Abbau verließ er das Feld, und dann war schon die
 * neue Seite offen, die mit dem Entwurf der alten umbenannt wurde. Mit einem Klick verlässt der Fokus das Feld zuerst,
 * doch der Wechsel wartete die Umbenennung nicht ab. Jetzt benennt das Feld nur seine Seite um, und jeder Wechsel
 * schließt den Entwurf vorher ab und wartet, bis die Seite umbenannt ist (`eingabenAbschliessen`). Ebenso kommt ein
 * Schlagwort, das noch in seiner Eingabe steht, vor dem Wechsel in die alte Seite. Geht ein Entwurf so nicht (Name
 * vergeben, Wert ungültig, Folgenvorschau abgebrochen), bleibt er im Feld, und der Wechsel bleibt aus. Beim Neuladen
 * ging ein Entwurf still verloren; jetzt merkt die App ihn beim Verlassen des Tabs und setzt ihn danach wieder ins
 * Feld, noch nicht übernommen (`entwuerfe.ts`).
 *
 * Gegenprüfung: Einige Handlungen bestimmten Ziel, Kennung oder Pfad, bevor sie die Eingaben abschlossen (neue Seite,
 * Papierkorb, Tab schließen), Enter wartete auf das Umbenennen, und eine Seite, die es nicht mehr gab, hielt jeden
 * Wechsel ohne Meldung auf. Jetzt geht jede Handlung, die die Seite wechselt, verlässt, löscht oder schließt, durch eine
 * Pforte (`freigeben`): erst Eingaben abschließen, dann Ziele bestimmen.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf; die Felder brauchen die Browser-Fassung.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { flushSync, mount, tick, unmount } from 'svelte';
import { FAEHIGKEITEN_ORDNER, OrdnerArbeitsbereich } from '../src/ablage/gemeinsam';
import { arbeitsbereich } from '../src/kern/arbeitsbereich.svelte';
import { dokumente } from '../src/kern/dokument.svelte';
import { ereignisse } from '../src/kern/ereignisse';
import { einstellungen, zuruecksetzen } from '../src/kern/einstellungen.svelte';
import Schlagwoerter from '../src/oberflaeche/seite/Schlagwoerter.svelte';
import TitelFeld from '../src/oberflaeche/seite/TitelFeld.svelte';
import WertFeld from '../src/oberflaeche/seite/eigenschaften/WertFeld.svelte';
import WertListe from '../src/oberflaeche/seite/eigenschaften/WertListe.svelte';
import EigenschaftenKarte from '../src/oberflaeche/seite/eigenschaften/EigenschaftenKarte.svelte';
import Meldungen from '../src/oberflaeche/Meldungen.svelte';
import { entwuerfeAnbinden } from '../src/oberflaeche/dienste/entwuerfe';
import { eingabenAbschliessen, freigeben, vorVerlassenAnmelden } from '../src/oberflaeche/dienste/verlassen';
import * as aktion from '../src/oberflaeche/dienste/aktionen';
import { tabs, tabsAnbinden, tabSchliessen, inNeuemTab } from '../src/oberflaeche/dienste/tabs.svelte';
import { T } from '../src/texte/huelle';
import { einzeldateiZiele, einzeldateiZieleSetzen, speichern, uebergabeOeffnen } from '../src/oberflaeche/start/oeffnen';
import { ablage, speicherRegister } from '../src/oberflaeche/dienste/ablage';
import * as oeffnenWege from '../src/oberflaeche/start/oeffnen';
import { dialoge } from '../src/oberflaeche/zustand/dialoge.svelte';
import { sitzung } from '../src/oberflaeche/zustand/sitzung.svelte';
import { meldungen, meldungSchliessen } from '../src/oberflaeche/zustand/meldungen.svelte';
import { adressenAttrappe, attrappe, type AttrappenDatei } from './ablage-attrappe';
import { BrowserAblage } from '../src/ablage/index';
import { arbeitsspeicherAblageSpeicher } from '../src/ablage/zuletzt';
import type { Griff } from '../src/ablage/griffe';
import type { Ablage, Arbeitsbereich } from '../src/ablage/schnittstelle';

const NEU = 'Neuer Name';

async function bereichMit(dateien: Record<string, string>) {
  const fs = await attrappe(dateien).bereit();
  const bereich = new OrdnerArbeitsbereich({
    id: `b-${Math.random()}`, name: 'Test', art: 'browser-speicher', wurzel: fs.wurzel, faehigkeiten: FAEHIGKEITEN_ORDNER,
    beobachter: null, uhr: () => fs.uhr.jetzt, adressen: adressenAttrappe(),
  });
  await arbeitsbereich.oeffnen(bereich);
  return fs;
}

/** Öffnet `pfad` und baut das Titelfeld dazu auf, wie die Seite es tut. */
async function seiteMitTitel(pfad: string) {
  const r = await dokumente.oeffnen(pfad);
  if (!r.ok) throw new Error(`${pfad} öffnet nicht`);
  sitzung.ansicht = 'bearbeiten';
  const instanz = mount(TitelFeld, { target: document.body });
  flushSync();
  return { instanz, feld: document.querySelector<HTMLTextAreaElement>('textarea.titel')! };
}

function tippen(feld: HTMLTextAreaElement, text: string): void {
  feld.focus();
  feld.value = text;
  feld.dispatchEvent(new Event('input', { bubbles: true }));
  flushSync();
}

/** Lässt laufende Umbauten in der Attrappe zu Ende gehen. */
async function ruhe(): Promise<void> {
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
  flushSync();
}

let abbau: (() => void) | null = null;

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
  abbau?.();
  abbau = null;
  for (const m of [...meldungen.liste]) meldungSchliessen(m.id);
  dialoge.offen = null;
  dokumente.verwerfen();
  arbeitsbereich.schliessen();
  sitzung.quelltext = null;
  sitzung.sonderansicht = null;
  sitzung.ansicht = 'bearbeiten';
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe('Titelfeld: nur die eigene Seite', () => {
  it('verlässt der Fokus das Feld erst nach dem Wechsel, bleibt die neue Seite, wie sie heißt', async () => {
    await bereichMit({ 'Start.md': 'Text von Start.\n', 'Alpha.md': 'Text von Alpha.\n' });
    const { instanz, feld } = await seiteMitTitel('Start.md');
    abbau = () => unmount(instanz);
    tippen(feld, NEU);
    // Ein Weg ohne Abschluss der Eingaben: Die andere Seite ist offen, bevor das Feld abgebaut wird.
    expect((await dokumente.oeffnen('Alpha.md')).ok).toBe(true);
    feld.blur();
    await ruhe();
    expect(arbeitsbereich.knoten('Alpha.md')?.titel).toBe('Alpha');
    expect(arbeitsbereich.knoten(`${NEU}.md`)).toBeUndefined();
    expect(dokumente.zustand.aktuell?.pfad).toBe('Alpha.md');
  });

  it('solange die eigene Seite offen ist, benennt Verlassen sie um wie bisher', async () => {
    await bereichMit({ 'Start.md': 'Text von Start.\n', 'Alpha.md': 'Text von Alpha.\n' });
    const { instanz, feld } = await seiteMitTitel('Start.md');
    abbau = () => unmount(instanz);
    tippen(feld, NEU);
    feld.blur();
    await ruhe();
    expect(arbeitsbereich.knoten('Start.md')).toBeUndefined();
    expect(arbeitsbereich.knoten(`${NEU}.md`)?.titel).toBe(NEU);
    expect(dokumente.zustand.aktuell?.pfad).toBe(`${NEU}.md`);
  });
});

describe('Titelfeld: Entwurf vor dem Wechsel der Seite', () => {
  const DATEIEN = { 'Start.md': 'Text von Start.\n', 'Alpha.md': 'Text von Alpha.\n' };

  it('der Wechsel mit dem Fokus im Feld (Mod+[) benennt erst die eigene Seite um und öffnet dann die andere', async () => {
    await bereichMit(DATEIEN);
    const { instanz, feld } = await seiteMitTitel('Start.md');
    abbau = () => unmount(instanz);
    tippen(feld, NEU);
    expect(await aktion.seiteOeffnen('Alpha.md')).toBe(true);
    expect(arbeitsbereich.knoten(`${NEU}.md`)?.titel).toBe(NEU);
    expect(arbeitsbereich.knoten('Start.md')).toBeUndefined();
    expect(arbeitsbereich.knoten('Alpha.md')?.titel).toBe('Alpha');
    expect(dokumente.zustand.aktuell?.pfad).toBe('Alpha.md');
    // Der Abbau danach benennt nichts mehr um.
    feld.blur();
    await ruhe();
    expect(arbeitsbereich.knoten('Alpha.md')?.titel).toBe('Alpha');
  });

  it('mit einem Klick verlässt der Fokus das Feld zuerst; geöffnet wird erst, wenn die Seite umbenannt ist', async () => {
    await bereichMit(DATEIEN);
    const { instanz, feld } = await seiteMitTitel('Start.md');
    abbau = () => unmount(instanz);
    const echt = dokumente.oeffnen.bind(dokumente);
    let umbenanntBeimOeffnen: boolean | undefined;
    vi.spyOn(dokumente, 'oeffnen').mockImplementation((...a: Parameters<typeof dokumente.oeffnen>) => {
      if (a[0] === 'Alpha.md') umbenanntBeimOeffnen = !!arbeitsbereich.knoten(`${NEU}.md`);
      return echt(...a);
    });
    tippen(feld, NEU);
    feld.blur();
    expect(await aktion.seiteOeffnen('Alpha.md')).toBe(true);
    expect(umbenanntBeimOeffnen).toBe(true);
    expect(dokumente.zustand.aktuell?.pfad).toBe('Alpha.md');
  });

  it('betrifft das Umbenennen Links, kommt erst die Folgenvorschau; gewechselt wird nach der Antwort', async () => {
    await bereichMit({ ...DATEIEN, 'Alpha.md': 'Siehe [Start](Start.md).\n' });
    const { instanz, feld } = await seiteMitTitel('Start.md');
    abbau = () => unmount(instanz);
    tippen(feld, NEU);
    const wechsel = aktion.seiteOeffnen('Alpha.md');
    await vi.waitFor(() => expect(dialoge.offen?.art).toBe('bestaetigen'));
    const offen = dialoge.offen;
    if (offen?.art !== 'bestaetigen') throw new Error('keine Folgenvorschau');
    expect(offen.anfrage.titel).toContain('Start');
    expect(dokumente.zustand.aktuell?.pfad).toBe('Start.md');
    offen.antwort(true);
    expect(await wechsel).toBe(true);
    expect(arbeitsbereich.knoten(`${NEU}.md`)?.titel).toBe(NEU);
    expect(dokumente.zustand.aktuell?.pfad).toBe('Alpha.md');
  });

  it('ein leerer Titel benennt nichts um, ohne Meldung', async () => {
    await bereichMit(DATEIEN);
    const { instanz, feld } = await seiteMitTitel('Start.md');
    abbau = () => unmount(instanz);
    tippen(feld, '   ');
    expect(await aktion.seiteOeffnen('Alpha.md')).toBe(true);
    expect(arbeitsbereich.knoten('Start.md')?.titel).toBe('Start');
    expect(dokumente.zustand.aktuell?.pfad).toBe('Alpha.md');
    expect(meldungen.liste).toEqual([]);
  });

  it('Mod+S benennt um, der Fokus bleibt im Feld', async () => {
    await bereichMit(DATEIEN);
    const { instanz, feld } = await seiteMitTitel('Start.md');
    abbau = () => unmount(instanz);
    tippen(feld, NEU);
    await speichern();
    expect(arbeitsbereich.knoten(`${NEU}.md`)?.titel).toBe(NEU);
    expect(dokumente.zustand.aktuell?.pfad).toBe(`${NEU}.md`);
    expect(document.activeElement).toBe(feld);
  });

  it('Bereich schließen aus dem Menü (Fokus bleibt im Feld) benennt vorher um', async () => {
    const fs = await bereichMit(DATEIEN);
    const { instanz, feld } = await seiteMitTitel('Start.md');
    abbau = () => unmount(instanz);
    tippen(feld, NEU);
    expect(await aktion.bereichSchliessen()).toBe(true);
    expect(fs.lesen(`${NEU}.md`)).toBe('Text von Start.\n');
    expect(fs.lesen('Start.md')).toBeUndefined();
  });
});

describe('Titelfeld: Ziel unter der umbenannten Seite', () => {
  it('liegt das Ziel unter der Seite (Unterseite, Mod+] oder Tab), öffnet es unter dem neuen Namen', async () => {
    await bereichMit({ 'Start.md': 'Text von Start.\n', 'Start/Kind.md': 'Text vom Kind.\n' });
    const { instanz, feld } = await seiteMitTitel('Start.md');
    abbau = () => unmount(instanz);
    tippen(feld, NEU);
    // Das Ziel steht schon fest, bevor umbenannt wird (Adresse im Verlauf, Tab, Zeile im Baum).
    expect(await aktion.seiteOeffnen('Start/Kind.md')).toBe(true);
    expect(dokumente.zustand.aktuell?.pfad).toBe(`${NEU}/Kind.md`);
    expect(dokumente.zustand.aktuell?.text).toBe('Text vom Kind.\n');
    expect(meldungen.liste).toEqual([]);
  });

});

describe('Schlagwort in der Eingabe vor dem Wechsel der Seite', () => {
  /** Quelltext der Seite, wie ihn die Ansicht Quelltext führt (das Schlagwort ändert den Vorspann darin). */
  function quelltextAttrappe(start: string) {
    let inhalt = start;
    return {
      state: { get doc() { return { toString: () => inhalt, length: inhalt.length }; } },
      dispatch: (tr: { changes: { insert: string } }) => { inhalt = tr.changes.insert; },
    } as unknown as NonNullable<typeof sitzung.quelltext>;
  }

  /** Öffnet Start mit einem Schlagwort, baut die Schlagwörter auf und tippt `beet` in ihre Eingabe. */
  async function schlagwortImFeld() {
    const fs = await bereichMit({ 'Start.md': '---\ntags: [garten]\n---\nText von Start.\n', 'Alpha.md': 'Text von Alpha.\n' });
    expect((await dokumente.oeffnen('Start.md')).ok).toBe(true);
    sitzung.ansicht = 'quelltext';
    sitzung.quelltext = quelltextAttrappe(dokumente.zustand.aktuell?.text ?? '');
    const instanz = mount(Schlagwoerter, { target: document.body });
    abbau = () => unmount(instanz);
    flushSync();
    document.querySelector<HTMLButtonElement>('.schlagwoerter .hinzu')!.click();
    flushSync();
    const feld = document.querySelector<HTMLInputElement>('.schlagwoerter input')!;
    feld.focus();
    feld.value = 'beet';
    feld.dispatchEvent(new Event('input', { bubbles: true }));
    flushSync();
    return fs;
  }

  it('Mod+[ mit dem Fokus in der Eingabe: das Schlagwort kommt in die alte Seite, die neue bleibt unberührt', async () => {
    const fs = await schlagwortImFeld();
    expect(await aktion.seiteOeffnen('Alpha.md')).toBe(true);
    expect(fs.lesen('Start.md')).toBe('---\ntags: [garten, beet]\n---\nText von Start.\n');
    expect(fs.lesen('Alpha.md')).toBe('Text von Alpha.\n');
    expect(dokumente.zustand.aktuell?.pfad).toBe('Alpha.md');
  });

  it('Begriffe oder Handschrift aus dem Menü (Fokus bleibt in der Eingabe): das Schlagwort kommt vorher in die Seite', async () => {
    const fs = await schlagwortImFeld();
    await aktion.begriffeOeffnen();
    expect(sitzung.sonderansicht).toEqual({ art: 'begriffe' });
    expect(fs.lesen('Start.md')).toBe('---\ntags: [garten, beet]\n---\nText von Start.\n');
  });
});

describe('Ungültiger Entwurf hält den Wechsel auf', () => {
  const DATEIEN = { 'Start.md': 'Text von Start.\n', 'Alpha.md': 'Text von Alpha.\n' };

  /** Start offen, im Titel steht "Alpha" (den Namen gibt es schon). */
  async function vergebenerName() {
    const fs = await bereichMit(DATEIEN);
    const { instanz, feld } = await seiteMitTitel('Start.md');
    abbau = () => unmount(instanz);
    tippen(feld, 'Alpha');
    return { fs, feld };
  }

  function bleibtMitEntwurf(feld: HTMLTextAreaElement): void {
    expect(dokumente.zustand.aktuell?.pfad).toBe('Start.md');
    expect(arbeitsbereich.knoten('Start.md')?.titel).toBe('Start');
    expect(feld.value).toBe('Alpha');
    expect(document.activeElement).toBe(feld);
    expect(meldungen.liste.map((m) => m.art)).toEqual(['fehler']);
  }

  it('Mod+[ mit einem vergebenen Namen: der Wechsel bleibt aus, Entwurf und Fokus im Feld, die Meldung sagt warum', async () => {
    const { feld } = await vergebenerName();
    expect(await aktion.seiteOeffnen('Alpha.md')).toBe(false);
    bleibtMitEntwurf(feld);
  });

  it('Klick: Verlassen des Felds behält den Entwurf, der Wechsel danach bleibt aus, der Fokus kommt zurück', async () => {
    const { feld } = await vergebenerName();
    feld.blur();
    await ruhe();
    expect(feld.value).toBe('Alpha');
    expect(await aktion.seiteOeffnen('Alpha.md')).toBe(false);
    bleibtMitEntwurf(feld);
  });

  it('Esc holt den alten Namen zurück, danach geht der Wechsel', async () => {
    const { feld } = await vergebenerName();
    expect(await aktion.seiteOeffnen('Alpha.md')).toBe(false);
    feld.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    flushSync();
    expect(feld.value).toBe('Start');
    expect(await aktion.seiteOeffnen('Alpha.md')).toBe(true);
    expect(arbeitsbereich.knoten('Start.md')?.titel).toBe('Start');
  });

  it('ein gültiger Name danach lässt weiter', async () => {
    const { feld } = await vergebenerName();
    expect(await aktion.seiteOeffnen('Alpha.md')).toBe(false);
    tippen(feld, NEU);
    expect(await aktion.seiteOeffnen('Alpha.md')).toBe(true);
    expect(arbeitsbereich.knoten(`${NEU}.md`)?.titel).toBe(NEU);
  });

  it('Abbrechen in der Folgenvorschau: keine Umbenennung, der Wechsel bleibt aus, der Entwurf bleibt', async () => {
    await bereichMit({ ...DATEIEN, 'Alpha.md': 'Siehe [Start](Start.md).\n' });
    const { instanz, feld } = await seiteMitTitel('Start.md');
    abbau = () => unmount(instanz);
    tippen(feld, NEU);
    const wechsel = aktion.seiteOeffnen('Alpha.md');
    await vi.waitFor(() => expect(dialoge.offen?.art).toBe('bestaetigen'));
    const offen = dialoge.offen;
    if (offen?.art !== 'bestaetigen') throw new Error('keine Folgenvorschau');
    offen.antwort(false);
    expect(await wechsel).toBe(false);
    expect(dokumente.zustand.aktuell?.pfad).toBe('Start.md');
    expect(arbeitsbereich.knoten('Start.md')?.titel).toBe('Start');
    expect(feld.value).toBe(NEU);
    expect(document.activeElement).toBe(feld);
    // Ohne Esc (Telefon, Tablet) verwirft der Knopf in der Meldung den Entwurf, danach geht der Wechsel.
    expect(meldungen.liste.map((m) => [m.art, m.text, m.aktion?.titel])).toEqual([['info', T.seite.titelOffen, T.seite.entwurfVerwerfen]]);
    meldungen.liste[0].aktion!.ausfuehren();
    flushSync();
    expect(feld.value).toBe('Start');
    expect(await aktion.seiteOeffnen('Alpha.md')).toBe(true);
    expect(arbeitsbereich.knoten('Start.md')?.titel).toBe('Start');
  });

  it('"Verwerfen" in der Meldung zum vergebenen Namen holt den alten zurück und lässt den Wechsel zu', async () => {
    const { feld } = await vergebenerName();
    expect(await aktion.seiteOeffnen('Alpha.md')).toBe(false);
    const [meldung] = meldungen.liste;
    expect([meldung.text, meldung.aktion?.titel]).toEqual([`${T.fehler.vorgaenge.umbenennen}. ${T.fehler.arten.existiert_schon}`, T.seite.entwurfVerwerfen]);
    meldung.aktion!.ausfuehren();
    flushSync();
    expect(feld.value).toBe('Start');
    expect(await aktion.seiteOeffnen('Alpha.md')).toBe(true);
    expect(arbeitsbereich.knoten('Start.md')?.titel).toBe('Start');
  });

  it('ein Wechselversuch schließt eine überlagerte Seitenleiste (Telefon), damit man das Feld sieht', async () => {
    const { anzeige } = await import('../src/oberflaeche/zustand/anzeige.svelte');
    const vorher = anzeige.breite;
    try {
      // So schmal wie ein Telefon: Die Seitenleiste liegt über dem Text.
      anzeige.breite = 375;
      expect(anzeige.leisteUeberlagert).toBe(true);
      const { feld } = await vergebenerName();
      sitzung.leisteUeberlagert = true;
      expect(await aktion.seiteOeffnen('Alpha.md')).toBe(false);
      expect(sitzung.leisteUeberlagert).toBe(false);
      bleibtMitEntwurf(feld);
    } finally {
      anzeige.breite = vorher;
      sitzung.leisteUeberlagert = false;
    }
  });

  it('der Wechsel des Sync-Dienstes schließt den Bereich nicht und holt den Fokus nicht ins Feld', async () => {
    const { feld } = await vergebenerName();
    const text = document.createElement('textarea');
    document.body.append(text);
    text.focus();
    expect(await aktion.bereichSichernUndSchliessen()).toBe(false);
    expect(arbeitsbereich.zustand.bereich).not.toBeNull();
    expect(dokumente.zustand.aktuell?.pfad).toBe('Start.md');
    expect(feld.value).toBe('Alpha');
    expect(document.activeElement).toBe(text);
  });

  it('Bereich schließen und Begriffe bleiben ebenso aus', async () => {
    const { feld } = await vergebenerName();
    expect(await aktion.bereichSchliessen()).toBe(false);
    bleibtMitEntwurf(feld);
    await aktion.begriffeOeffnen();
    expect(sitzung.sonderansicht).toBeNull();
    bleibtMitEntwurf(feld);
  });

  it('Mod+S: nicht umbenannt, der Entwurf bleibt, der Text der Seite wird trotzdem gespeichert', async () => {
    einstellungen.autoSpeichern.vorgabe.an = false;
    const { fs, feld } = await vergebenerName();
    dokumente.geaendert(() => 'Text von Start, geändert.\n');
    await speichern();
    bleibtMitEntwurf(feld);
    expect(fs.lesen('Start.md')).toBe('Text von Start, geändert.\n');
  });

  it('ein ungültiger Wert einer Eigenschaft hält den Wechsel ebenso auf, auch nach dem Verlassen des Felds', async () => {
    const uebernommen: string[] = [];
    const instanz = mount(WertFeld, {
      target: document.body,
      props: { art: 'zahl', wert: '8', name: 'portionen', onuebernehmen: (e: string) => (/^\d+$/.test(e) ? (uebernommen.push(e), null) : `"${e}" ist keine Zahl.`) },
    });
    abbau = () => unmount(instanz);
    flushSync();
    const feld = document.querySelector<HTMLInputElement>('input')!;
    feld.focus();
    feld.value = 'viele';
    feld.dispatchEvent(new Event('input', { bubbles: true }));
    flushSync();
    feld.blur();
    expect(feld.value).toBe('viele');
    // Mod+S schließt ab, ohne den Fokus zu holen; erst ein Wechselversuch holt ihn ins Feld.
    expect(await eingabenAbschliessen()).toBe(false);
    expect(document.activeElement).not.toBe(feld);
    expect(await freigeben()).toBeNull();
    expect(feld.value).toBe('viele');
    expect(document.activeElement).toBe(feld);
    expect(meldungen.liste.map((m) => [m.text, m.aktion?.titel])).toEqual([['"viele" ist keine Zahl.', T.seite.entwurfVerwerfen]]);
    feld.value = '12';
    feld.dispatchEvent(new Event('input', { bubbles: true }));
    flushSync();
    expect(await eingabenAbschliessen()).toBe(true);
    expect(uebernommen).toEqual(['12']);
  });
});

describe('Klick auf "Verwerfen", während der Fokus im Feld steht', () => {
  // Der Druck auf den Knopf nimmt dem Feld den Fokus, bevor der Klick ankommt. Verlassen versuchte den abgelehnten
  // Entwurf noch einmal: Seine neue Meldung ersetzte die alte samt Knopf (der Klick ging ins Leere), oder sie kam nach
  // dem Verwerfen (Umbenennen dauert) und stand dann ohne Entwurf da.
  const DATEIEN = { 'Start.md': 'Text von Start.\n', 'Alpha.md': 'Text von Alpha.\n' };

  function meldungenZeigen(): void {
    const instanz = mount(Meldungen, { target: document.body });
    const vorher = abbau;
    abbau = () => {
      unmount(instanz);
      vorher?.();
    };
    flushSync();
  }

  function verwerfenKnopf(): HTMLButtonElement {
    const knopf = [...document.querySelectorAll<HTMLButtonElement>('.meldungen .meldung button')].find((b) => b.textContent === T.seite.entwurfVerwerfen);
    if (!knopf) throw new Error('kein Knopf "Verwerfen"');
    return knopf;
  }

  it('Titel: Klick gleich nach dem Druck oder erst später, der alte Name kommt zurück, keine neue Meldung', async () => {
    for (const spaet of [false, true]) {
      await bereichMit(DATEIEN);
      const { instanz, feld } = await seiteMitTitel('Start.md');
      abbau = () => unmount(instanz);
      meldungenZeigen();
      tippen(feld, 'Alpha');
      expect(await aktion.seiteOeffnen('Alpha.md')).toBe(false);
      const knopf = verwerfenKnopf();
      feld.blur();
      if (spaet) await ruhe();
      knopf.click();
      await ruhe();
      expect(feld.value).toBe('Start');
      expect(meldungen.liste).toEqual([]);
      expect(await aktion.seiteOeffnen('Alpha.md')).toBe(true);
      expect(arbeitsbereich.knoten('Start.md')?.titel).toBe('Start');
      abbau();
      abbau = null;
      dokumente.verwerfen();
      arbeitsbereich.schliessen();
      document.body.replaceChildren();
    }
  });

  it('Wert: Der Klick holt den gespeicherten Wert zurück', async () => {
    const instanz = mount(WertFeld, {
      target: document.body,
      props: { art: 'zahl', wert: '8', name: 'portionen', onuebernehmen: (e: string) => (/^\d+$/.test(e) ? null : `"${e}" ist keine Zahl.`) },
    });
    abbau = () => unmount(instanz);
    meldungenZeigen();
    const feld = document.querySelector<HTMLInputElement>('input')!;
    feld.focus();
    feld.value = 'viele';
    feld.dispatchEvent(new Event('input', { bubbles: true }));
    flushSync();
    expect(await freigeben()).toBeNull();
    const knopf = verwerfenKnopf();
    feld.blur();
    knopf.click();
    flushSync();
    expect(feld.value).toBe('8');
    expect(meldungen.liste).toEqual([]);
    expect(await freigeben()).not.toBeNull();
  });
});

/** Lässt `arbeitsbereich.umbenennen` warten, bis `frei()` kommt (langsamer Speicher). */
function langsamesUmbenennen() {
  const echt = arbeitsbereich.umbenennen.bind(arbeitsbereich);
  let frei!: () => void;
  const tor = new Promise<void>((r) => (frei = r));
  const aufrufe: string[] = [];
  vi.spyOn(arbeitsbereich, 'umbenennen').mockImplementation(async (id: string, titel: string) => {
    aufrufe.push(titel);
    await tor;
    return echt(id, titel);
  });
  return { aufrufe, frei: () => frei() };
}

/** Quelltext als Textfeld: Was im Text getippt wird, steht dort, und der Fokus ist zu sehen. */
function textImQuelltext(): HTMLTextAreaElement {
  const text = document.createElement('textarea');
  text.value = dokumente.zustand.aktuell?.text ?? '';
  document.body.append(text);
  sitzung.ansicht = 'quelltext';
  sitzung.quelltext = {
    state: { get doc() { return { toString: () => text.value, length: text.value.length }; } },
    dispatch: (tr: { changes: { insert: string } }) => { text.value = tr.changes.insert; },
    focus: () => text.focus(),
  } as unknown as NonNullable<typeof sitzung.quelltext>;
  return text;
}

function enter(feld: HTMLElement): void {
  feld.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  flushSync();
}

describe('Erst Eingaben abschließen, dann Ziele bestimmen', () => {
  const DATEIEN = { 'Start.md': 'Text von Start.\n', 'Alpha.md': 'Text von Alpha.\n' };

  it('neue Seite mit vergebenem Namen im Titel: Bei jedem Druck entsteht nichts, die Seite bleibt', async () => {
    const fs = await bereichMit(DATEIEN);
    const { instanz, feld } = await seiteMitTitel('Start.md');
    abbau = () => unmount(instanz);
    tippen(feld, 'Alpha');
    const vorher = fs.pfade();
    await aktion.neueSeite(null);
    await aktion.neueSeite(null);
    expect(dokumente.zustand.aktuell?.pfad).toBe('Start.md');
    expect(fs.pfade()).toEqual(vorher);
    expect(feld.value).toBe('Alpha');
  });

  it('neue Unterseite der eigenen Seite mit neuem Titel: Sie entsteht unter der umbenannten Seite', async () => {
    const fs = await bereichMit(DATEIEN);
    const { instanz, feld } = await seiteMitTitel('Start.md');
    abbau = () => unmount(instanz);
    tippen(feld, NEU);
    await aktion.neueSeite('Start.md');
    await ruhe();
    expect(fs.pfade().filter((p) => !p.startsWith('.klartext/'))).toEqual(['Alpha.md', `${NEU}.md`, `${NEU}/${T.seite.ohneTitel}.md`]);
    expect(dokumente.zustand.aktuell?.pfad).toBe(`${NEU}/${T.seite.ohneTitel}.md`);
  });

  it('Papierkorb der eigenen Seite mit Entwurf im Titel (Fokus bleibt im Feld): verworfen, nicht umbenannt, im Papierkorb', async () => {
    const fs = await bereichMit(DATEIEN);
    const { instanz, feld } = await seiteMitTitel('Start.md');
    abbau = () => unmount(instanz);
    tippen(feld, NEU);
    const weg = aktion.inPapierkorb(aktion.offeneSeitenId()!);
    await vi.waitFor(() => expect(dialoge.offen?.art).toBe('bestaetigen'));
    const offen = dialoge.offen;
    if (offen?.art !== 'bestaetigen') throw new Error('keine Frage');
    offen.antwort(true);
    await weg;
    await ruhe();
    expect(fs.pfade().filter((p) => !p.startsWith('.klartext/'))).toEqual(['Alpha.md']);
    expect(fs.pfade().some((p) => p.endsWith('/Start.md'))).toBe(true);
    expect(meldungen.liste.map((m) => `${m.art}: ${m.text}`)).toEqual([`erfolg: ${T.papierkorb.erledigt('Start')}`]);
  });

  it('Papierkorb abgebrochen: Der Entwurf bleibt, wie er ist', async () => {
    const fs = await bereichMit(DATEIEN);
    const { instanz, feld } = await seiteMitTitel('Start.md');
    abbau = () => unmount(instanz);
    tippen(feld, NEU);
    const weg = aktion.inPapierkorb(aktion.offeneSeitenId()!);
    await vi.waitFor(() => expect(dialoge.offen?.art).toBe('bestaetigen'));
    const offen = dialoge.offen;
    if (offen?.art !== 'bestaetigen') throw new Error('keine Frage');
    offen.antwort(false);
    await weg;
    expect(feld.value).toBe(NEU);
    expect(fs.pfade()).toEqual(['Alpha.md', 'Start.md']);
  });

  it('Papierkorb bestätigt, Frage zum Speichern abgebrochen: Seite und Entwurf bleiben, nichts ist verworfen', async () => {
    einstellungen.autoSpeichern.vorgabe.an = false;
    const fs = await bereichMit(DATEIEN);
    const { instanz, feld } = await seiteMitTitel('Start.md');
    abbau = () => unmount(instanz);
    tippen(feld, NEU);
    dokumente.geaendert(() => 'Text von Start, geändert.\n');
    const weg = aktion.inPapierkorb(aktion.offeneSeitenId()!);
    await vi.waitFor(() => expect(dialoge.offen?.art).toBe('bestaetigen'));
    const frage = dialoge.offen;
    if (frage?.art !== 'bestaetigen') throw new Error('keine Frage');
    frage.antwort(true);
    await vi.waitFor(() => expect(dialoge.offen?.art).toBe('ungesichert'));
    const rueck = dialoge.offen;
    if (rueck?.art !== 'ungesichert') throw new Error('keine Rückfrage');
    rueck.antwort('abbrechen');
    await weg;
    await ruhe();
    expect(feld.value).toBe(NEU);
    expect(dokumente.zustand.aktuell?.pfad).toBe('Start.md');
    expect(dokumente.hatUngespeichertes()).toBe(true);
    expect(fs.pfade()).toEqual(['Alpha.md', 'Start.md']);
  });

  for (const wahl of ['verwerfen', 'speichern'] as const) {
    it(`Papierkorb bestätigt, Frage zum Speichern "${wahl}", dann wirft ein Teilnehmer: Seite bleibt, nichts ist verloren`, async () => {
      einstellungen.autoSpeichern.vorgabe.an = false;
      const fs = await bereichMit(DATEIEN);
      expect((await dokumente.oeffnen('Start.md')).ok).toBe(true);
      const geaendert = 'Text von Start, geändert.\n';
      dokumente.geaendert(() => geaendert);
      const ab = vorVerlassenAnmelden({
        abschliessen: () => true,
        verwerfen: () => {
          throw new Error('Probe');
        },
      });
      try {
        const weg = aktion.inPapierkorb(aktion.offeneSeitenId()!);
        await vi.waitFor(() => expect(dialoge.offen?.art).toBe('bestaetigen'));
        const frage = dialoge.offen;
        if (frage?.art !== 'bestaetigen') throw new Error('keine Frage');
        frage.antwort(true);
        await vi.waitFor(() => expect(dialoge.offen?.art).toBe('ungesichert'));
        const rueck = dialoge.offen;
        if (rueck?.art !== 'ungesichert') throw new Error('keine Rückfrage');
        rueck.antwort(wahl);
        await weg;
        await ruhe();
      } finally {
        ab();
      }
      expect(dokumente.zustand.aktuell?.pfad).toBe('Start.md');
      expect(fs.pfade()).toEqual(['Alpha.md', 'Start.md']);
      expect(meldungen.liste.map((m) => m.text)).toContain(T.seite.eingabeGescheitert);
      if (wahl === 'verwerfen') expect(dokumente.hatUngespeichertes()).toBe(true);
      else expect(fs.lesen('Start.md')).toBe(geaendert);
    });
  }

  it('Tab schließen mit Entwurf im Titel: Der Tab der umbenannten Seite geht mit, der Nachbar kommt', async () => {
    await bereichMit(DATEIEN);
    einstellungen.tabs = true;
    const ab = tabsAnbinden();
    try {
      expect(await aktion.seiteOeffnen('Alpha.md')).toBe(true);
      flushSync();
      expect(await inNeuemTab('Start.md')).toBe(true);
      flushSync();
      expect(tabs.stand.pfade).toEqual(['Alpha.md', 'Start.md']);
      const instanz = mount(TitelFeld, { target: document.body });
      abbau = () => unmount(instanz);
      flushSync();
      tippen(document.querySelector<HTMLTextAreaElement>('textarea.titel')!, NEU);
      await tabSchliessen('Start.md');
      flushSync();
      expect(dokumente.zustand.aktuell?.pfad).toBe('Alpha.md');
      expect(arbeitsbereich.knoten(`${NEU}.md`)).toBeDefined();
      expect(tabs.stand.pfade).toEqual(['Alpha.md']);
    } finally {
      ab();
    }
  });

  it('Zwei Wechsel schnell hintereinander: genau eine Umbenennung, am Ende die zuletzt gewollte Seite', async () => {
    await bereichMit({ ...DATEIEN, 'Beta.md': 'Text von Beta.\n' });
    const { instanz, feld } = await seiteMitTitel('Start.md');
    abbau = () => unmount(instanz);
    const langsam = langsamesUmbenennen();
    tippen(feld, NEU);
    const a = aktion.seiteOeffnen('Alpha.md');
    const b = aktion.seiteOeffnen('Beta.md');
    langsam.frei();
    const erg = await Promise.all([a, b]);
    expect(langsam.aufrufe).toEqual([NEU]);
    expect({ erg, pfad: dokumente.zustand.aktuell?.pfad }).toEqual({ erg: [true, true], pfad: 'Beta.md' });
  });

  it('Titel und Wert zugleich offen, dann Mod+[: Der Wert landet in der umbenannten Seite', async () => {
    const fs = await bereichMit({ 'Start.md': '---\nportionen: 8\n---\nText.\n', 'Alpha.md': 'Text von Alpha.\n' });
    expect((await dokumente.oeffnen('Start.md')).ok).toBe(true);
    textImQuelltext();
    const titel = mount(TitelFeld, { target: document.body });
    const karte = mount(EigenschaftenKarte, { target: document.body });
    abbau = () => {
      unmount(titel);
      unmount(karte);
    };
    flushSync();
    const t = document.querySelector<HTMLTextAreaElement>('textarea.titel')!;
    const w = document.querySelector<HTMLInputElement>('input.zahl')!;
    for (const [feld, text] of [[t, NEU], [w, '12']] as const) {
      feld.value = text;
      feld.dispatchEvent(new Event('input', { bubbles: true }));
    }
    flushSync();
    expect(await aktion.seiteOeffnen('Alpha.md')).toBe(true);
    await ruhe();
    expect({ alt: fs.lesen('Start.md'), neu: fs.lesen(`${NEU}.md`) }).toEqual({ alt: undefined, neu: '---\nportionen: 12\n---\nText.\n' });
  });
});

describe('Die eigene Seite gibt es nicht mehr', () => {
  const DATEIEN = { 'Start.md': 'Text von Start.\n', 'Alpha.md': 'Text von Alpha.\n' };

  for (const [fall, aussen] of [
    ['anderswo gelöscht', async (fs: Awaited<ReturnType<typeof bereichMit>>) => fs.entfernen('Start.md')],
    ['anderswo verschoben', async (fs: Awaited<ReturnType<typeof bereichMit>>) => {
      await fs.schreiben('Archiv/Start.md', 'Text von Start.\n');
      fs.entfernen('Start.md');
    }],
  ] as const) {
    it(`${fall}: Der Entwurf im Titel ist mit einer Meldung verworfen, der Wechsel geht weiter`, async () => {
      const fs = await bereichMit(DATEIEN);
      const { instanz, feld } = await seiteMitTitel('Start.md');
      abbau = () => unmount(instanz);
      tippen(feld, NEU);
      await aussen(fs);
      await arbeitsbereich.neuLaden();
      expect(arbeitsbereich.knoten('Start.md')).toBeUndefined();
      expect(await aktion.seiteOeffnen('Alpha.md')).toBe(true);
      expect(dokumente.zustand.aktuell?.pfad).toBe('Alpha.md');
      expect(meldungen.liste.map((m) => m.text)).toContain(T.seite.titelSeiteFehlt);
      expect(fs.pfade().some((p) => p.includes(NEU))).toBe(false);
    });
  }
});

describe('Enter im Titel springt sofort in den Text', () => {
  const DATEIEN = { 'Start.md': 'Text von Start.\n', 'Alpha.md': 'Text von Alpha.\n' };

  it('sofort im Text, dann umbenannt: Was danach getippt wird, steht im Text, umbenannt wird einmal', async () => {
    await bereichMit(DATEIEN);
    const { instanz, feld } = await seiteMitTitel('Start.md');
    abbau = () => unmount(instanz);
    const text = textImQuelltext();
    const langsam = langsamesUmbenennen();
    tippen(feld, 'Neu');
    enter(feld);
    // Sofort im Text, die Seite heißt noch wie vorher.
    expect(document.activeElement).toBe(text);
    expect(dokumente.zustand.aktuell?.pfad).toBe('Start.md');
    text.value += 'Hallo';
    text.dispatchEvent(new Event('input', { bubbles: true }));
    await ruhe();
    expect(langsam.aufrufe).toEqual(['Neu']);
    langsam.frei();
    await ruhe();
    expect(dokumente.zustand.aktuell?.pfad).toBe('Neu.md');
    expect(feld.value).toBe('Neu');
    expect(text.value).toBe('Text von Start.\nHallo');
    expect(document.activeElement).toBe(text);
    expect(langsam.aufrufe).toEqual(['Neu']);
  });

  it('geht der Name nicht, bleibt der Fokus im Text, der Entwurf im Titel und die Meldung; der nächste Wechsel bleibt aus', async () => {
    await bereichMit(DATEIEN);
    const { instanz, feld } = await seiteMitTitel('Start.md');
    abbau = () => unmount(instanz);
    const text = textImQuelltext();
    tippen(feld, 'Alpha');
    enter(feld);
    await ruhe();
    expect(document.activeElement).toBe(text);
    expect(feld.value).toBe('Alpha');
    expect(meldungen.liste.map((m) => [m.art, m.aktion?.titel])).toEqual([['fehler', T.seite.entwurfVerwerfen]]);
    expect(await aktion.seiteOeffnen('Alpha.md')).toBe(false);
    expect(dokumente.zustand.aktuell?.pfad).toBe('Start.md');
    expect(document.activeElement).toBe(feld);
  });
});

describe('Umbenennen, das noch läuft', () => {
  const DATEIEN = { 'Start.md': 'Text von Start.\n', 'Alpha.md': 'Text von Alpha.\n' };

  it('ein neuer Entwurf, während das Umbenennen läuft, kommt vor dem Wechsel noch dran', async () => {
    await bereichMit(DATEIEN);
    const { instanz, feld } = await seiteMitTitel('Start.md');
    abbau = () => unmount(instanz);
    const langsam = langsamesUmbenennen();
    tippen(feld, 'Neu');
    feld.blur();
    await ruhe();
    tippen(feld, 'Neu zwei');
    const wechsel = aktion.seiteOeffnen('Alpha.md');
    langsam.frei();
    expect(await wechsel).toBe(true);
    expect(langsam.aufrufe).toEqual(['Neu', 'Neu zwei']);
    expect(arbeitsbereich.knoten('Neu zwei.md')).toBeDefined();
    expect(dokumente.zustand.aktuell?.pfad).toBe('Alpha.md');
  });

  it('Esc löst ein Umbenennen, das hängt: Ein wartender und ein neuer Wechsel gehen weiter', async () => {
    await bereichMit(DATEIEN);
    const { instanz, feld } = await seiteMitTitel('Start.md');
    abbau = () => unmount(instanz);
    langsamesUmbenennen(); // nie frei
    tippen(feld, NEU);
    let wartender = false;
    void aktion.seiteOeffnen('Alpha.md').then((ok) => (wartender = ok));
    await ruhe();
    expect(wartender).toBe(false);
    feld.focus();
    feld.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    flushSync();
    expect(feld.value).toBe('Start');
    await ruhe();
    expect(wartender).toBe(true);
    expect(dokumente.zustand.aktuell?.pfad).toBe('Alpha.md');
  });
});

describe('Mod+S zieht den Fokus nicht ins Feld', () => {
  it('ein abgelehnter Titel blieb stehen, im Text wird weitergeschrieben: Der Fokus bleibt im Text', async () => {
    await bereichMit({ 'Start.md': 'Text von Start.\n', 'Alpha.md': 'Text von Alpha.\n' });
    const { instanz, feld } = await seiteMitTitel('Start.md');
    abbau = () => unmount(instanz);
    const text = textImQuelltext();
    tippen(feld, 'Alpha');
    text.focus();
    await ruhe();
    expect(feld.value).toBe('Alpha');
    await speichern();
    expect(document.activeElement).toBe(text);
    expect(feld.value).toBe('Alpha');
  });
});

describe('Entwurf im Seitenkopf übersteht das Neuladen', () => {
  const START = '---\ntags: [garten]\n---\nText von Start.\n';
  const DATEIEN = { 'Start.md': START, 'Alpha.md': 'Text von Alpha.\n' };
  const SCHLUESSEL = 'klartext.entwuerfe';
  let anbindung: (() => void) | null = null;

  beforeEach(() => {
    sessionStorage.clear();
    anbindung = entwuerfeAnbinden(window);
  });
  afterEach(() => {
    anbindung?.();
    anbindung = null;
    sessionStorage.clear();
  });

  function quelltextAttrappe(start: string) {
    let inhalt = start;
    return {
      state: { get doc() { return { toString: () => inhalt, length: inhalt.length }; } },
      dispatch: (tr: { changes: { insert: string } }) => { inhalt = tr.changes.insert; },
      focus: () => {},
    } as unknown as NonNullable<typeof sitzung.quelltext>;
  }

  /** Öffnet `pfad` und baut Titel und Schlagwörter auf, wie die Seite es tut. */
  async function kopfAufbauen(pfad: string) {
    expect((await dokumente.oeffnen(pfad)).ok).toBe(true);
    sitzung.ansicht = 'quelltext';
    sitzung.quelltext = quelltextAttrappe(dokumente.zustand.aktuell?.text ?? '');
    const titel = mount(TitelFeld, { target: document.body });
    const schlagwoerter = mount(Schlagwoerter, { target: document.body });
    flushSync();
    abbau = () => {
      unmount(titel);
      unmount(schlagwoerter);
    };
    await tick();
    return {
      titel: document.querySelector<HTMLTextAreaElement>('textarea.titel')!,
      schlagwort: () => document.querySelector<HTMLInputElement>('.schlagwoerter input'),
    };
  }

  function eingeben(feld: HTMLInputElement | HTMLTextAreaElement, text: string): void {
    feld.focus();
    feld.value = text;
    feld.dispatchEvent(new Event('input', { bubbles: true }));
    flushSync();
  }

  function taste(feld: HTMLElement, key: string): void {
    feld.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    flushSync();
  }

  /** Neuladen: Der Tab wird verlassen, der Seitenkopf abgebaut, die App startet neu. */
  function neuLaden(): void {
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false }));
    abbau?.();
    abbau = null;
    document.body.replaceChildren();
    anbindung?.();
    anbindung = entwuerfeAnbinden(window);
  }

  /** Im Titel von Start steht "Start neu", der Fokus ist im Feld. */
  async function titelEntwurfInStart() {
    const fs = await bereichMit(DATEIEN);
    const kopf = await kopfAufbauen('Start.md');
    eingeben(kopf.titel, 'Start neu');
    return fs;
  }

  it('der Titel steht nach dem Neuladen wieder im Feld, noch nicht übernommen, mit dem Fokus; Enter übernimmt ihn', async () => {
    const fs = await titelEntwurfInStart();
    neuLaden();
    const kopf = await kopfAufbauen('Start.md');
    expect(kopf.titel.value).toBe('Start neu');
    expect(document.activeElement).toBe(kopf.titel);
    expect(arbeitsbereich.knoten('Start.md')?.titel).toBe('Start');
    // Solange er im Feld steht, bleibt er gemerkt (der Speicher hält, was in den Feldern steht).
    expect(sessionStorage.getItem(SCHLUESSEL)).toContain('Start neu');
    taste(kopf.titel, 'Enter');
    await ruhe();
    expect(arbeitsbereich.knoten('Start.md')).toBeUndefined();
    expect(fs.lesen('Start neu.md')).toBe(START);
  });

  it('ein abgelehnter Titel und das Schlagwort in der Eingabe kommen beide wieder; Esc verwirft jeden', async () => {
    const fs = await bereichMit(DATEIEN);
    const kopf = await kopfAufbauen('Start.md');
    eingeben(kopf.titel, 'Alpha');
    document.querySelector<HTMLButtonElement>('.schlagwoerter .hinzu')!.click();
    flushSync();
    eingeben(kopf.schlagwort()!, 'beet');
    await ruhe();
    expect(kopf.titel.value).toBe('Alpha');
    neuLaden();
    const wieder = await kopfAufbauen('Start.md');
    expect(wieder.titel.value).toBe('Alpha');
    expect(wieder.schlagwort()?.value).toBe('beet');
    expect(document.activeElement).toBe(wieder.schlagwort());
    expect(fs.lesen('Start.md')).toBe(START);
    expect(arbeitsbereich.knoten('Start.md')?.titel).toBe('Start');
    taste(wieder.schlagwort()!, 'Escape');
    expect(wieder.schlagwort()).toBeNull();
    taste(wieder.titel, 'Escape');
    expect(wieder.titel.value).toBe('Start');
    expect(fs.lesen('Start.md')).toBe(START);
  });

  it('gilt nur für dieselbe Seite: Öffnet nach dem Neuladen eine andere, ist er still verworfen, auch später', async () => {
    await titelEntwurfInStart();
    neuLaden();
    const alpha = await kopfAufbauen('Alpha.md');
    expect(alpha.titel.value).toBe('Alpha');
    abbau?.();
    abbau = null;
    document.body.replaceChildren();
    const start = await kopfAufbauen('Start.md');
    expect(start.titel.value).toBe('Start');
    expect(meldungen.liste).toEqual([]);
  });

  it('Neuladen in Lesen: Der Entwurf wartet im Speicher, bis das Feld bearbeitbar ist, dann steht er wieder darin', async () => {
    await titelEntwurfInStart();
    neuLaden();
    expect((await dokumente.oeffnen('Start.md')).ok).toBe(true);
    sitzung.ansicht = 'lesen';
    const titel = mount(TitelFeld, { target: document.body });
    abbau = () => unmount(titel);
    flushSync();
    const feld = document.querySelector<HTMLTextAreaElement>('textarea.titel')!;
    expect(feld.value).toBe('Start');
    // Noch ein Neuladen in Lesen: Er bleibt gemerkt.
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false }));
    expect(sessionStorage.getItem(SCHLUESSEL)).toContain('Start neu');
    expect(await aktion.ansichtSetzen('bearbeiten')).toBe(true);
    flushSync();
    expect(feld.value).toBe('Start neu');
    expect(arbeitsbereich.knoten('Start.md')?.titel).toBe('Start');
    expect(sessionStorage.getItem(SCHLUESSEL)).toContain('Start neu');
  });

  it('gilt nur für denselben Bereich: Derselbe Pfad in einem anderen Bereich bekommt ihn nicht', async () => {
    await titelEntwurfInStart();
    neuLaden();
    arbeitsbereich.schliessen();
    await bereichMit(DATEIEN);
    const kopf = await kopfAufbauen('Start.md');
    expect(kopf.titel.value).toBe('Start');
    expect(sessionStorage.getItem(SCHLUESSEL)).toBeNull();
  });

  it('geht der Tab in den Hintergrund, ist der Entwurf gemerkt (iOS verwirft solche Tabs ohne pagehide)', async () => {
    await titelEntwurfInStart();
    const sichtbarkeit = (wert: DocumentVisibilityState) => {
      Object.defineProperty(document, 'visibilityState', { value: wert, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    };
    try {
      sichtbarkeit('hidden');
      expect(sessionStorage.getItem(SCHLUESSEL)).toContain('Start neu');
      sichtbarkeit('visible');
      // Er steht weiter im Feld und bleibt darum gemerkt.
      expect(sessionStorage.getItem(SCHLUESSEL)).toContain('Start neu');
      sichtbarkeit('hidden');
      // Der Tab ist verworfen und startet neu, ohne dass pagehide kam.
      abbau?.();
      abbau = null;
      document.body.replaceChildren();
      anbindung?.();
      anbindung = entwuerfeAnbinden(window);
      expect((await kopfAufbauen('Start.md')).titel.value).toBe('Start neu');
    } finally {
      Reflect.deleteProperty(document, 'visibilityState');
    }
  });

  it('ist die Seite inzwischen umbenannt, ist er still verworfen', async () => {
    await titelEntwurfInStart();
    neuLaden();
    expect(await aktion.umbenennen(arbeitsbereich.knoten('Start.md')!.id, 'Anders')).toBe(true);
    const kopf = await kopfAufbauen('Anders.md');
    expect(kopf.titel.value).toBe('Anders');
  });

  it('ohne Entwurf merkt sich nichts; ein zweites Neuladen, bevor der Kopf wieder steht, behält ihn', async () => {
    await bereichMit(DATEIEN);
    await kopfAufbauen('Start.md');
    neuLaden();
    expect(sessionStorage.getItem(SCHLUESSEL)).toBeNull();
    const kopf = await kopfAufbauen('Start.md');
    eingeben(kopf.titel, 'Start neu');
    neuLaden();
    neuLaden();
    expect((await kopfAufbauen('Start.md')).titel.value).toBe('Start neu');
  });

  it('kommt der Tab unverändert zurück (Verlauf des Browsers), bleibt der Entwurf im Feld und gemerkt', async () => {
    await titelEntwurfInStart();
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
    expect(sessionStorage.getItem(SCHLUESSEL)).not.toBeNull();
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    expect(sessionStorage.getItem(SCHLUESSEL)).toContain('Start neu');
    expect(document.querySelector<HTMLTextAreaElement>('textarea.titel')!.value).toBe('Start neu');
  });

  it('Werte der Karte Eigenschaften: Wertfeld und Liste stehen nach dem Neuladen wieder im Feld, noch nicht übernommen', async () => {
    await bereichMit(DATEIEN);
    expect((await dokumente.oeffnen('Start.md')).ok).toBe(true);
    const uebernommen: string[] = [];
    const gesetzt: string[][] = [];
    const karte = () => {
      const wert = mount(WertFeld, {
        target: document.body,
        props: { art: 'zahl', wert: '8', name: 'portionen', onuebernehmen: (e: string) => (/^\d+$/.test(e) ? (uebernommen.push(e), null) : `"${e}" ist keine Zahl.`) },
      });
      const liste = mount(WertListe, {
        target: document.body,
        props: { eintraege: ['Äpfel'], name: 'zutaten', bearbeitbar: true, onsetzen: (e: string[]) => void gesetzt.push(e) },
      });
      flushSync();
      abbau = () => {
        unmount(wert);
        unmount(liste);
      };
      return {
        wert: document.querySelector<HTMLInputElement>('input.zahl')!,
        liste: () => document.querySelector<HTMLInputElement>('.liste input'),
      };
    };
    const vorher = karte();
    // Ein ungültiger Wert bleibt beim Verlassen stehen, dann ein Eintrag in der offenen Liste.
    eingeben(vorher.wert, 'viele');
    document.querySelector<HTMLButtonElement>('button.plus')!.click();
    flushSync();
    eingeben(vorher.liste()!, 'Zimt');
    neuLaden();
    const nachher = karte();
    await tick();
    expect(nachher.wert.value).toBe('viele');
    expect(nachher.liste()?.value).toBe('Zimt');
    expect(document.activeElement).toBe(nachher.liste());
    expect(uebernommen).toEqual([]);
    expect(gesetzt).toEqual([]);
    taste(nachher.liste()!, 'Enter');
    expect(gesetzt).toEqual([['Äpfel', 'Zimt']]);
    eingeben(nachher.wert, '12');
    taste(nachher.wert, 'Enter');
    expect(uebernommen).toEqual(['12']);
  });
});

describe('Wege zu einem anderen Bereich: erst freigeben, dann handeln', () => {
  const DATEIEN = { 'Start.md': 'Text von Start.\n', 'Alpha.md': 'Text von Alpha.\n' };

  async function leererBereich() {
    const fs = await attrappe({ 'Neu.md': 'Neu.\n' }).bereit();
    return new OrdnerArbeitsbereich({
      id: `n-${Math.random()}`, name: 'Neu', art: 'browser-speicher', wurzel: fs.wurzel, faehigkeiten: FAEHIGKEITEN_ORDNER,
      beobachter: null, uhr: () => fs.uhr.jetzt, adressen: adressenAttrappe(),
    });
  }

  /** Start offen, im Titel steht "Alpha" (den Namen gibt es schon). */
  async function vergebenerName() {
    await bereichMit(DATEIEN);
    const { instanz, feld } = await seiteMitTitel('Start.md');
    abbau = () => unmount(instanz);
    tippen(feld, 'Alpha');
    return feld;
  }

  /** Start offen und geändert, automatisches Speichern aus; die Rückfrage zum Speichern wird abgebrochen. */
  async function rueckfrageAbgebrochen() {
    einstellungen.autoSpeichern.vorgabe.an = false;
    await bereichMit(DATEIEN);
    expect((await dokumente.oeffnen('Start.md')).ok).toBe(true);
    dokumente.geaendert(() => 'Text von Start, geändert.\n');
    const fragen: string[] = [];
    let aktiv = true;
    const schauen = (): void => {
      if (!aktiv) return;
      const offen = dialoge.offen;
      if (offen?.art === 'ungesichert') {
        fragen.push(offen.anfrage.name);
        offen.antwort('abbrechen');
      }
      setTimeout(schauen, 0);
    };
    schauen();
    return { fragen, ende: () => void (aktiv = false) };
  }

  it('neuer Speicherbereich bei einem Entwurf, der nicht geht: Nichts wird angelegt, der Weg meldet false', async () => {
    const feld = await vergebenerName();
    const angelegt = vi.spyOn(ablage, 'speicherbereichAnlegen');
    expect(await aktion.speicherbereichBeginnen('Neu')).toBe(false);
    expect(await aktion.speicherbereichBeginnen('Neu')).toBe(false);
    expect(angelegt).not.toHaveBeenCalled();
    expect(dokumente.zustand.aktuell?.pfad).toBe('Start.md');
    expect(feld.value).toBe('Alpha');
  });

  it('neuer Speicherbereich, Rückfrage zum Speichern abgebrochen: Nichts wird angelegt', async () => {
    const { fragen, ende } = await rueckfrageAbgebrochen();
    try {
      const angelegt = vi.spyOn(ablage, 'speicherbereichAnlegen');
      expect(await aktion.speicherbereichBeginnen('Neu')).toBe(false);
      expect(angelegt).not.toHaveBeenCalled();
      expect(fragen).toEqual(['Start.md']);
      expect(dokumente.hatUngespeichertes()).toBe(true);
    } finally {
      ende();
    }
  });

  it('Ordner öffnen bei einem Entwurf, der nicht geht: Die Auswahl kommt gar nicht erst', async () => {
    await vergebenerName();
    const waehlen = vi.spyOn(ablage, 'ordnerWaehlen');
    expect(await aktion.ordnerOeffnen()).toBe(false);
    expect(await aktion.dateiOeffnen()).toBe(false);
    expect(waehlen).not.toHaveBeenCalled();
  });

  it('verfallene Nutzergeste nach dem Abschließen: ein Hinweis zum neuen Klick, kein Fehler, kein Zugriffsproblem', async () => {
    await bereichMit(DATEIEN);
    vi.spyOn(ablage, 'ordnerWaehlen').mockResolvedValue({ ok: false, fehler: { art: 'ohne_geste' } });
    vi.spyOn(ablage, 'dateiWaehlen').mockResolvedValue({ ok: false, fehler: { art: 'ohne_geste' } });
    for (const weg of [aktion.ordnerOeffnen, oeffnenWege.dateiWaehlen]) {
      expect(await weg()).toBe(false);
      expect(meldungen.liste.map((m) => [m.art, m.text])).toEqual([['info', T.fehler.arten.ohne_geste]]);
      for (const m of [...meldungen.liste]) meldungSchliessen(m.id);
    }
  });

  it('jeder Weg zu einem anderen Bereich wartet auf die Pforte: Nichts wird gewählt, geholt, geöffnet oder geschrieben', async () => {
    const feld = await vergebenerName();
    const bereich = arbeitsbereich.zustand.bereich!;
    const geschrieben = vi.spyOn(bereich, 'schreibeText');
    const ordnerZurDatei = vi.fn(async () => ({ ok: true as const, wert: { bereich: await leererBereich(), seite: 'Neu.md' } }));
    Object.assign(bereich, { ordnerOeffnen: ordnerZurDatei });
    const zentral = { art: 'zentral', wiederOeffnen: vi.fn(async () => ({ ok: true as const, wert: await leererBereich() })) };
    vi.spyOn(speicherRegister, 'nach').mockReturnValue({ ablage: zentral } as unknown as ReturnType<typeof speicherRegister.nach>);
    const gewaehlt = [vi.spyOn(ablage, 'dateiWaehlen'), vi.spyOn(ablage, 'ordnerWaehlen'), vi.spyOn(ablage, 'wiederOeffnen')];
    const ziel = { speicher: 'nas', bereich: { id: 'nas:notizen', name: 'Notizen' } } as unknown as Parameters<typeof oeffnenWege.speichernInBereich>[0];
    const wege: [string, () => Promise<boolean>][] = [
      ['Datei öffnen', () => aktion.dateiOeffnen()],
      ['Zuletzt geöffnet', () => aktion.zuletztFortsetzen({ id: 'anderer' })],
      ['Speichern unter in einen Bereich', () => oeffnenWege.speichernInBereich(ziel, 'Kopie')],
      ['In Ordner öffnen', () => oeffnenWege.imOrdnerOeffnen()],
      ['Datei wählen', () => oeffnenWege.dateiWaehlen()],
    ];
    for (const [name, weg] of wege) expect([name, await weg()]).toEqual([name, false]);
    for (const spion of [...gewaehlt, ordnerZurDatei, zentral.wiederOeffnen, geschrieben]) expect(spion).not.toHaveBeenCalled();
    expect([arbeitsbereich.zustand.bereich, dokumente.zustand.aktuell?.pfad, feld.value]).toEqual([bereich, 'Start.md', 'Alpha']);
  });

  it('Zuletzt geöffnet, Rückfrage abgebrochen: Der Weg meldet false, der geholte Bereich geht wieder zu', async () => {
    const { ende } = await rueckfrageAbgebrochen();
    try {
      const neu = await leererBereich();
      const zu = vi.spyOn(neu, 'schliessen');
      vi.spyOn(ablage, 'wiederOeffnen').mockResolvedValue({ ok: true, wert: neu });
      expect(await aktion.zuletztFortsetzen({ id: neu.id })).toBe(false);
      expect(zu).toHaveBeenCalled();
      expect(dokumente.zustand.aktuell?.pfad).toBe('Start.md');
    } finally {
      ende();
    }
  });

  it('hineingezogene Datei bei einem Entwurf, der nicht geht: Keine Kopie im Browser', async () => {
    await vergebenerName();
    const vorher = einzeldateiZiele();
    const anlegen = vi.fn(async () => ({ ok: true as const, wert: await leererBereich() }));
    einzeldateiZieleSetzen({ ...vorher, imSpeicherAnlegen: anlegen });
    try {
      expect(await uebergabeOeffnen([new File(['Text.\n'], 'Notiz.md')])).toBe(false);
      expect(anlegen).not.toHaveBeenCalled();
    } finally {
      einzeldateiZieleSetzen(vorher);
    }
  });
});

describe('"Zuletzt geöffnet" erst, wenn der Bereich aufging', () => {
  const DATEIEN = { 'Start.md': 'Text von Start.\n', 'Alpha.md': 'Text von Alpha.\n' };
  type Umleitbar = Pick<Ablage, 'ausUebergabe' | 'dateiWaehlen' | 'geoeffnet'>;
  let zurueck: (() => void) | null = null;
  afterEach(() => {
    zurueck?.();
    zurueck = null;
  });

  /** Eine eigene Ablage mit einer Datei "Brief.md" auf der Platte; die der Hülle reicht Auswahl, Übergabe und Öffnen an sie weiter. */
  async function eigeneAblage() {
    const platte = await attrappe({ 'Brief.md': '# Brief\n' }).bereit();
    const brief = platte.finden('Brief.md') as AttrappenDatei;
    const eigene = new BrowserAblage({
      speicher: arbeitsspeicherAblageSpeicher<Griff>(),
      auswahl: { showDirectoryPicker: async () => platte.wurzel, showOpenFilePicker: async () => [brief as never] },
      umgebung: { beobachter: null },
    });
    const huelle = ablage as unknown as Umleitbar;
    const vorher: Umleitbar = { ausUebergabe: huelle.ausUebergabe, dateiWaehlen: huelle.dateiWaehlen, geoeffnet: huelle.geoeffnet };
    Object.assign(huelle, {
      ausUebergabe: (d: DataTransfer) => eigene.ausUebergabe(d),
      dateiWaehlen: () => eigene.dateiWaehlen(),
      geoeffnet: (b: Arbeitsbereich) => (eigene as unknown as Umleitbar).geoeffnet?.(b),
    });
    zurueck = () => Object.assign(huelle, vorher);
    const hineingezogen = {
      items: [{ kind: 'file', getAsFile: () => new File(['# Brief\n'], 'Brief.md'), webkitGetAsEntry: () => ({ isDirectory: false }), getAsFileSystemHandle: async () => brief }],
      files: [],
      types: ['Files'],
    } as unknown as DataTransfer;
    return { eigene, hineingezogen };
  }

  /** Start offen, im Titel steht "Alpha" (den Namen gibt es schon). */
  async function vergebenerName() {
    await bereichMit(DATEIEN);
    const { instanz, feld } = await seiteMitTitel('Start.md');
    abbau = () => unmount(instanz);
    tippen(feld, 'Alpha');
  }

  /** Start offen und geändert, automatisches Speichern aus; die Rückfrage zum Speichern wird abgebrochen. */
  async function rueckfrageAbgebrochen() {
    einstellungen.autoSpeichern.vorgabe.an = false;
    await bereichMit(DATEIEN);
    expect((await dokumente.oeffnen('Start.md')).ok).toBe(true);
    dokumente.geaendert(() => 'Text von Start, geändert.\n');
    let aktiv = true;
    const schauen = (): void => {
      if (!aktiv) return;
      const offen = dialoge.offen;
      if (offen?.art === 'ungesichert') offen.antwort('abbrechen');
      setTimeout(schauen, 0);
    };
    schauen();
    return () => void (aktiv = false);
  }

  it('hineingezogene Datei bei einem Titel, der nicht geht: Sie öffnet nicht und steht nicht in der Liste', async () => {
    await vergebenerName();
    const { eigene, hineingezogen } = await eigeneAblage();
    expect(await oeffnenWege.ablageAnnehmen(hineingezogen)).toBe(false);
    expect(dokumente.zustand.aktuell?.pfad).toBe('Start.md');
    expect(await eigene.zuletzt()).toEqual([]);
  });

  it('hineingezogene Datei, Rückfrage zum Speichern abgebrochen: Sie steht nicht in der Liste', async () => {
    const ende = await rueckfrageAbgebrochen();
    try {
      const { eigene, hineingezogen } = await eigeneAblage();
      expect(await oeffnenWege.ablageAnnehmen(hineingezogen)).toBe(false);
      expect(await eigene.zuletzt()).toEqual([]);
    } finally {
      ende();
    }
  });

  it('Datei aus dem Dateidialog, Rückfrage zum Speichern danach abgebrochen: Sie steht nicht in der Liste', async () => {
    const ende = await rueckfrageAbgebrochen();
    try {
      const { eigene } = await eigeneAblage();
      expect(await oeffnenWege.dateiWaehlen()).toBe(false);
      expect(dokumente.zustand.aktuell?.pfad).toBe('Start.md');
      expect(await eigene.zuletzt()).toEqual([]);
    } finally {
      ende();
    }
  });

  it('geht die hineingezogene Datei auf, steht sie in der Liste, einmal', async () => {
    await bereichMit(DATEIEN);
    const { eigene, hineingezogen } = await eigeneAblage();
    expect(await oeffnenWege.ablageAnnehmen(hineingezogen)).toBe(true);
    expect(await oeffnenWege.ablageAnnehmen(hineingezogen)).toBe(true);
    expect((await eigene.zuletzt()).map((z) => [z.name, z.einzeldatei])).toEqual([['Brief.md', true]]);
  });
});

describe('Mod+Shift+M zweimal schnell', () => {
  const DATEIEN = { 'Start.md': 'Text von Start.\n', 'Alpha.md': 'Text von Alpha.\n' };

  it('mit Entwurf im Titel: Der zweite Druck baut auf dem ersten auf, zwei Schritte wie ohne Entwurf', async () => {
    await bereichMit(DATEIEN);
    const { instanz, feld } = await seiteMitTitel('Start.md');
    abbau = () => unmount(instanz);
    tippen(feld, NEU);
    const erster = aktion.ansichtWechseln();
    const zweiter = aktion.ansichtWechseln();
    expect([await erster, await zweiter]).toEqual([true, true]);
    expect(dokumente.zustand.aktuell?.pfad).toBe(`${NEU}.md`);
    expect(sitzung.ansicht).toBe('quelltext');
  });

  it('geht der Entwurf nicht, unterbleibt auch der zweite Schritt, mit einer Meldung', async () => {
    await bereichMit(DATEIEN);
    const { instanz, feld } = await seiteMitTitel('Start.md');
    abbau = () => unmount(instanz);
    tippen(feld, 'Alpha');
    const erster = aktion.ansichtWechseln();
    const zweiter = aktion.ansichtWechseln();
    expect([await erster, await zweiter]).toEqual([false, false]);
    expect(sitzung.ansicht).toBe('bearbeiten');
    expect(meldungen.liste.map((m) => m.art)).toEqual(['fehler']);
  });
});

describe('Pforte: offene Eingaben als Teilnehmer', () => {
  it('schließt die Teilnehmer nacheinander ab, nie zwei Rückfragen zugleich; lehnt einer ab, endet die Runde', async () => {
    let gleichzeitig = 0;
    let hoechstens = 0;
    const reihenfolge: string[] = [];
    const teilnehmer = (name: string, geht: boolean) => vorVerlassenAnmelden({
      abschliessen: async () => {
        hoechstens = Math.max(hoechstens, ++gleichzeitig);
        await new Promise((r) => setTimeout(r, 5));
        gleichzeitig--;
        reihenfolge.push(name);
        return geht;
      },
    });
    const ab = [teilnehmer('Titel', true), teilnehmer('Werkstatt', false), teilnehmer('Formular', true)];
    try {
      expect(await freigeben('wechseln', { nachfragen: false, zeigen: false })).toBeNull();
      // Der Titel ist übernommen und bleibt es; nach der Ablehnung der Werkstatt übernimmt das Formular nichts mehr.
      expect(reihenfolge).toEqual(['Titel', 'Werkstatt']);
      expect(hoechstens).toBe(1);
    } finally {
      for (const abmelden of ab) abmelden();
    }
  });

  it('jede Runde meldet ihren Beobachter für Umzüge wieder ab: auch bei Ablehnung und wenn ein Teilnehmer wirft', async () => {
    const angemeldet = new Set<object>();
    const an = ereignisse.an.bind(ereignisse);
    vi.spyOn(ereignisse, 'an').mockImplementation(((name: Parameters<typeof an>[0], f: Parameters<typeof an>[1]) => {
      const ab = an(name, f);
      if (name !== 'verschoben') return ab;
      const eintrag = {};
      angemeldet.add(eintrag);
      return () => {
        angemeldet.delete(eintrag);
        ab();
      };
    }) as typeof ereignisse.an);
    let verhalten: 'geht' | 'lehnt ab' | 'wirft' = 'geht';
    const ab = vorVerlassenAnmelden({
      abschliessen: () => {
        if (verhalten === 'wirft') throw new Error('Probe');
        return verhalten === 'geht';
      },
    });
    try {
      for (const v of ['geht', 'lehnt ab', 'wirft'] as const) {
        verhalten = v;
        for (const vorhaben of ['wechseln', 'ansicht', 'loeschen'] as const) {
          const freigabe = await freigeben(vorhaben, { zeigen: false });
          expect(freigabe === null, `${v}, ${vorhaben}`).toBe(v !== 'geht');
          expect(angemeldet.size, `${v}, ${vorhaben}`).toBe(0);
        }
      }
      expect(vi.mocked(ereignisse.an).mock.calls.filter(([name]) => name === 'verschoben')).toHaveLength(9);
    } finally {
      ab();
    }
  });

  it('ein Teilnehmer nennt seine Anlässe: etwa nur beim Wechsel, nicht bei Mod+S oder der Ansicht; beim Löschen verwirft er', async () => {
    const anlaesse: string[] = [];
    const ab = vorVerlassenAnmelden({
      anlaesse: ['wechseln', 'loeschen'],
      abschliessen: () => void anlaesse.push('abschliessen'),
      verwerfen: () => void anlaesse.push('verwerfen'),
    });
    try {
      expect(await eingabenAbschliessen()).toBe(true);
      expect(await freigeben('ansicht', { nachfragen: false })).not.toBeNull();
      expect(anlaesse).toEqual([]);
      expect(await freigeben('wechseln', { nachfragen: false })).not.toBeNull();
      expect(await freigeben('loeschen', { nachfragen: false })).not.toBeNull();
      expect(anlaesse).toEqual(['abschliessen', 'verwerfen']);
    } finally {
      ab();
    }
  });
});
