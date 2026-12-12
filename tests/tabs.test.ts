/**
 * Tabs. Die reine Logik der Leiste (gezeigt, dazu, schließen, verschieben, Umzug, Papierkorb, Speicher) und
 * der Dienst an Bereich, offener Seite und den Ereignissen des Kerns.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { flushSync } from 'svelte';
import { dazu, entfernt, gezeigt, KEINE_TABS, nurSeiten, ohne, tabStandLesen, tabStandSchreiben, umgezogen, verschoben, type TabStand } from '../src/oberflaeche/logik/tabs';

const stand = (pfade: string[], aktiv: string | null = pfade[0] ?? null): TabStand => ({ pfade, aktiv });

describe('Leiste der Tabs (reine Logik)', () => {
  it('eine gezeigte Seite nimmt den Platz des aktiven Tabs ein, wie ein Link im Browser', () => {
    expect(gezeigt(stand(['A.md', 'B.md'], 'A.md'), 'C.md', false)).toEqual(stand(['C.md', 'B.md'], 'C.md'));
  });

  it('steht sie schon in der Leiste, wird nur ihr Tab aktiv', () => {
    const s = stand(['A.md', 'B.md'], 'A.md');
    expect(gezeigt(s, 'B.md', false)).toEqual(stand(['A.md', 'B.md'], 'B.md'));
    expect(gezeigt(s, 'A.md', false)).toBe(s);
  });

  it('die erste Seite nach dem Laden kommt neben die gemerkten Tabs', () => {
    expect(gezeigt(stand(['A.md', 'B.md'], 'A.md'), 'C.md', true)).toEqual(stand(['A.md', 'C.md', 'B.md'], 'C.md'));
    expect(gezeigt(KEINE_TABS, 'A.md', false)).toEqual(stand(['A.md'], 'A.md'));
    expect(gezeigt(stand(['A.md', 'B.md'], null), 'C.md', false)).toEqual(stand(['A.md', 'B.md', 'C.md'], 'C.md'));
  });

  it('ein neuer Tab kommt rechts neben den aktiven, ohne Doppel', () => {
    const s = stand(['A.md', 'B.md'], 'A.md');
    expect(dazu(s, 'C.md')).toEqual(stand(['A.md', 'C.md', 'B.md'], 'A.md'));
    expect(dazu(s, 'B.md')).toBe(s);
  });

  it('schließen: der Nachbar rechts, sonst links, wird aktiv und ist als nächster zu sehen', () => {
    const s = stand(['A.md', 'B.md', 'C.md'], 'B.md');
    expect(ohne(s, 'B.md')).toEqual({ stand: stand(['A.md', 'C.md'], 'C.md'), naechster: 'C.md' });
    expect(ohne(stand(['A.md', 'B.md'], 'B.md'), 'B.md')).toEqual({ stand: stand(['A.md'], 'A.md'), naechster: 'A.md' });
    expect(ohne(s, 'A.md')).toEqual({ stand: stand(['B.md', 'C.md'], 'B.md'), naechster: null });
    expect(ohne(stand(['A.md'], 'A.md'), 'A.md')).toEqual({ stand: stand([], null), naechster: null });
    expect(ohne(s, 'X.md').stand).toBe(s);
  });

  it('verschieben an eine Stelle der Leiste', () => {
    const s = stand(['A.md', 'B.md', 'C.md'], 'A.md');
    expect(verschoben(s, 'A.md', 2).pfade).toEqual(['B.md', 'C.md', 'A.md']);
    expect(verschoben(s, 'C.md', 0).pfade).toEqual(['C.md', 'A.md', 'B.md']);
    expect(verschoben(s, 'B.md', 99).pfade).toEqual(['A.md', 'C.md', 'B.md']);
    expect(verschoben(s, 'B.md', 1)).toBe(s);
  });

  it('Umbenennen und Verschieben ziehen die Tabs mit, auch Unterseiten eines Ordners', () => {
    const s = stand(['A.md', 'A/Kind.md', 'B.md'], 'A/Kind.md');
    const neu = umgezogen(s, [{ alt: 'A.md', neu: 'Neu.md' }]);
    expect(neu).toEqual(stand(['Neu.md', 'Neu/Kind.md', 'B.md'], 'Neu/Kind.md'));
    // Fallen zwei zusammen, bleibt einer.
    expect(umgezogen(stand(['A.md', 'B.md']), [{ alt: 'A.md', neu: 'B.md' }]).pfade).toEqual(['B.md']);
  });

  it('der Papierkorb nimmt die Seite samt Unterseiten weg, der Nachbar wird aktiv', () => {
    const s = stand(['A.md', 'B.md', 'B/Kind.md', 'C.md'], 'B.md');
    expect(entfernt(s, ['B.md'])).toEqual(stand(['A.md', 'C.md'], 'C.md'));
    expect(entfernt(s, ['C.md'])).toEqual(stand(['A.md', 'B.md', 'B/Kind.md'], 'B.md'));
    expect(entfernt(s, ['X.md'])).toBe(s);
    // Die offene Seite bleibt, solange der Kern sie hält (außerhalb gelöscht).
    expect(entfernt(s, ['B.md'], 'B.md').pfade).toEqual(['A.md', 'B.md', 'C.md']);
  });

  it('die Seite ohne Text eines Ordners (Ordner.md) zieht mit dem Ordner um und geht mit ihm', () => {
    const s = stand(['Ordner.md', 'Ordner/Kind.md', 'Ordnerweg.md'], 'Ordner.md');
    expect(umgezogen(s, [{ alt: 'Ordner', neu: 'Archiv/Neu' }])).toEqual(stand(['Archiv/Neu.md', 'Archiv/Neu/Kind.md', 'Ordnerweg.md'], 'Archiv/Neu.md'));
    expect(entfernt(s, ['Ordner'])).toEqual(stand(['Ordnerweg.md'], 'Ordnerweg.md'));
  });

  it('Abgleich mit dem Baum nimmt Tabs ohne Seite, die offene bleibt', () => {
    const s = stand(['A.md', 'Weg.md', 'Heft.md', 'Offen.md'], 'Weg.md');
    const seiten = new Set(['A.md']);
    expect(nurSeiten(s, (p) => seiten.has(p), 'Offen.md')).toEqual(stand(['A.md', 'Offen.md'], 'Offen.md'));
    expect(nurSeiten(stand(['A.md']), (p) => seiten.has(p))).toEqual(stand(['A.md']));
  });

  it('liest den gemerkten Stand und übersteht Unbrauchbares', () => {
    const s = stand(['A.md', 'B.md'], 'B.md');
    expect(tabStandLesen(tabStandSchreiben(s))).toEqual(s);
    expect(tabStandLesen(null)).toEqual(KEINE_TABS);
    expect(tabStandLesen('kaputt')).toEqual(KEINE_TABS);
    expect(tabStandLesen(JSON.stringify({ pfade: ['A.md', 'A.md', 3, ''], aktiv: 'X.md' }))).toEqual(stand(['A.md'], null));
  });
});

// ---------- Dienst ----------

import type { RelPfad } from '../src/ablage/schnittstelle';
import type { Knoten } from '../src/kern/vertrag';
import { arbeitsbereich } from '../src/kern/arbeitsbereich.svelte';
import { dokumente, type OffenesDokumentVoll } from '../src/kern/dokument.svelte';
import { einstellungen, zuruecksetzen } from '../src/kern/einstellungen.svelte';
import { ereignisse } from '../src/kern/ereignisse';
import { befehl, registrieren } from '../src/kern/befehle';
import { huellenBefehle } from '../src/oberflaeche/befehle';
import * as aktionen from '../src/oberflaeche/dienste/aktionen';
import { sitzung } from '../src/oberflaeche/zustand/sitzung.svelte';
import { meldungen, meldungSchliessen } from '../src/oberflaeche/zustand/meldungen.svelte';
import { T } from '../src/texte/huelle';
import { inNeuemTab, klickWillNeuenTab, tabs, tabsAn, tabsAnbinden, tabSchliessen, tabVerschieben, tabWaehlen } from '../src/oberflaeche/dienste/tabs.svelte';

/** Bereich mit Ordner, ohne Ablage: Der Dienst braucht nur Kennung und Fähigkeiten. */
function bereichSetzen(id: string | null): void {
  arbeitsbereich.zustand.bereich = id
    ? ({ id, name: id, faehigkeiten: { ordner: true, schreiben: true } } as unknown as NonNullable<typeof arbeitsbereich.zustand.bereich>)
    : null;
}

function zeigen(pfad: RelPfad | null): void {
  dokumente.zustand.aktuell = pfad
    ? ({ pfad, titel: pfad, text: '', zustand: 'gespeichert', art: 'markdown', nurQuelltext: false } as OffenesDokumentVoll)
    : null;
  flushSync();
}

describe('Tabs als Dienst', () => {
  let ab: () => void;
  let oeffnen: ReturnType<typeof vi.spyOn>;
  let erlaubt = true;

  beforeEach(() => {
    localStorage.clear();
    zuruecksetzen();
    erlaubt = true;
    // Öffnen wie die Hülle: Mit Erlaubnis wird die Seite zur offenen, sonst bleibt alles.
    oeffnen = vi.spyOn(aktionen, 'seiteOeffnen').mockImplementation(async (pfad: RelPfad) => {
      if (!erlaubt) return false;
      zeigen(pfad);
      return true;
    });
    ab = tabsAnbinden();
    bereichSetzen('bereich-1');
    flushSync();
  });

  afterEach(() => {
    ab();
    oeffnen.mockRestore();
    for (const m of [...meldungen.liste]) meldungSchliessen(m.id);
    zeigen(null);
    bereichSetzen(null);
    flushSync();
  });

  it('aus als Standard: keine Leiste, Öffnen in neuem Tab öffnet wie sonst', async () => {
    zeigen('A.md');
    expect(tabsAn()).toBe(false);
    expect(tabs.stand.pfade).toEqual([]);
    await inNeuemTab('B.md');
    expect(oeffnen).toHaveBeenCalledWith('B.md', undefined);
    expect(tabs.stand.pfade).toEqual([]);
    expect(klickWillNeuenTab(new MouseEvent('click', { button: 1 }))).toBe(false);
  });

  it('eingeschaltet nimmt die Leiste die offene Seite auf, Öffnen wirkt im aktiven Tab', async () => {
    zeigen('A.md');
    einstellungen.tabs = true;
    flushSync();
    expect(tabs.stand).toEqual(stand(['A.md'], 'A.md'));
    zeigen('B.md');
    expect(tabs.stand).toEqual(stand(['B.md'], 'B.md'));
    await inNeuemTab('C.md');
    expect(tabs.stand).toEqual(stand(['B.md', 'C.md'], 'C.md'));
    await tabWaehlen('B.md');
    expect(dokumente.zustand.aktuell?.pfad).toBe('B.md');
    expect(tabs.stand.aktiv).toBe('B.md');
    expect(klickWillNeuenTab(new MouseEvent('click', { button: 1 }))).toBe(true);
  });

  it('bricht die Rückfrage ab, geht der neue Tab wieder', async () => {
    einstellungen.tabs = true;
    zeigen('A.md');
    erlaubt = false;
    await inNeuemTab('B.md');
    expect(tabs.stand).toEqual(stand(['A.md'], 'A.md'));
    // Auch ein Wechsel bleibt aus, und Schließen lässt den Tab stehen.
    await inNeuemTab('C.md');
    tabs.setzen(dazu(tabs.stand, 'D.md'));
    await tabSchliessen('A.md');
    expect(tabs.stand.pfade).toEqual(['A.md', 'D.md']);
  });

  it('Schließen: der offene Tab gibt an den Nachbarn ab, der letzte schließt die Seite', async () => {
    einstellungen.tabs = true;
    zeigen('A.md');
    await inNeuemTab('B.md');
    await inNeuemTab('C.md');
    expect(tabs.stand.pfade).toEqual(['A.md', 'B.md', 'C.md']);
    await tabSchliessen('C.md');
    expect(dokumente.zustand.aktuell?.pfad).toBe('B.md');
    expect(tabs.stand).toEqual(stand(['A.md', 'B.md'], 'B.md'));
    await tabSchliessen('A.md');
    expect(tabs.stand).toEqual(stand(['B.md'], 'B.md'));
    const schliessen = vi.spyOn(dokumente, 'schliessen').mockImplementation(async () => {
      dokumente.zustand.aktuell = null;
    });
    await tabSchliessen('B.md');
    expect(schliessen).toHaveBeenCalled();
    expect(tabs.stand.pfade).toEqual([]);
    schliessen.mockRestore();
  });

  it('hinter Begriffen oder der Handschrift schließt der Tab nur seine Seite, die Ansicht bleibt', async () => {
    einstellungen.tabs = true;
    zeigen('A.md');
    await inNeuemTab('B.md');
    await tabWaehlen('A.md');
    sitzung.sonderansicht = { art: 'begriffe' };
    oeffnen.mockClear();
    const schliessen = vi.spyOn(dokumente, 'schliessen').mockImplementation(async () => {
      dokumente.zustand.aktuell = null;
    });
    // Kein Tab ist hervorgehoben; wer den Tab der Seite dahinter schließt, bleibt in den Begriffe.
    await tabSchliessen('A.md');
    expect(oeffnen).not.toHaveBeenCalled();
    expect(sitzung.sonderansicht).toEqual({ art: 'begriffe' });
    expect(schliessen).toHaveBeenCalled();
    // Keine Seite ist offen, also ist kein Tab aktiv: Die nächste Seite ersetzt B nicht, sie kommt dazu.
    expect(tabs.stand).toEqual(stand(['B.md'], null));
    zeigen('C.md');
    expect(tabs.stand.pfade).toEqual(['B.md', 'C.md']);
    schliessen.mockRestore();
    sitzung.sonderansicht = null;
  });

  it('merkt sich die Tabs je Bereich, auch über das Neuladen hinweg', async () => {
    einstellungen.tabs = true;
    zeigen('A.md');
    await inNeuemTab('B.md');
    tabVerschieben('B.md', 0);
    expect(tabs.stand.pfade).toEqual(['B.md', 'A.md']);
    // Anderer Bereich: eigene Leiste.
    zeigen(null);
    bereichSetzen('bereich-2');
    flushSync();
    expect(tabs.stand.pfade).toEqual([]);
    zeigen('X.md');
    expect(tabs.stand.pfade).toEqual(['X.md']);
    // Zurück (wie nach dem Neuladen): die gemerkten Tabs, die zuletzt offene Seite wird aktiv.
    zeigen(null);
    bereichSetzen('bereich-1');
    flushSync();
    expect(tabs.stand).toEqual(stand(['B.md', 'A.md'], 'B.md'));
    zeigen('A.md');
    expect(tabs.stand).toEqual(stand(['B.md', 'A.md'], 'A.md'));
    // Eine andere erste Seite kommt daneben, statt einen gemerkten Tab zu ersetzen.
    zeigen(null);
    bereichSetzen('bereich-2');
    flushSync();
    bereichSetzen('bereich-1');
    flushSync();
    zeigen('Neu.md');
    expect(tabs.stand.pfade).toEqual(['B.md', 'A.md', 'Neu.md']);
  });

  it('Umbenennen zieht mit, der Papierkorb nimmt weg und nennt den Nachbarn als nächste Seite', async () => {
    einstellungen.tabs = true;
    zeigen('A.md');
    await inNeuemTab('B.md');
    await inNeuemTab('C.md');
    await tabWaehlen('B.md');
    await ereignisse.senden('verschoben', { bereich: arbeitsbereich.zustand.bereich!, umzuege: [{ alt: 'A.md', neu: 'Anders.md' }] });
    expect(tabs.stand.pfade).toEqual(['Anders.md', 'B.md', 'C.md']);
    zeigen(null);
    await ereignisse.senden('entfernt', { bereich: arbeitsbereich.zustand.bereich!, pfade: ['B.md'] });
    expect(tabs.stand).toEqual(stand(['Anders.md', 'C.md'], 'C.md'));
  });

  it('Tabs aus: Umbenennen und Papierkorb kommen trotzdem in der gemerkten Liste an', async () => {
    localStorage.setItem('klartext.tabs.bereich-1', JSON.stringify({ pfade: ['A.md', 'Ordner.md', 'C.md'], aktiv: 'Ordner.md' }));
    expect(tabsAn()).toBe(false);
    const bereich = arbeitsbereich.zustand.bereich!;
    await ereignisse.senden('verschoben', { bereich, umzuege: [{ alt: 'A.md', neu: 'Anders.md' }, { alt: 'Ordner', neu: 'Neu' }] });
    expect(JSON.parse(localStorage.getItem('klartext.tabs.bereich-1')!)).toEqual(stand(['Anders.md', 'Neu.md', 'C.md'], 'Neu.md'));
    await ereignisse.senden('entfernt', { bereich, pfade: ['Neu'] });
    expect(JSON.parse(localStorage.getItem('klartext.tabs.bereich-1')!)).toEqual(stand(['Anders.md', 'C.md'], 'C.md'));
    // Nichts gemerkt: Es entsteht auch nichts.
    await ereignisse.senden('entfernt', { bereich: { id: 'leer' } as typeof bereich, pfade: ['X.md'] });
    expect(localStorage.getItem('klartext.tabs.leer')).toBeNull();
    // Eingeschaltet stehen die nachgezogenen Tabs da.
    einstellungen.tabs = true;
    flushSync();
    expect(tabs.stand).toEqual(stand(['Anders.md', 'C.md'], 'C.md'));
  });

  it('ein anderer Bereich ist gebunden: Ereignisse eines Bereichs ändern nur dessen gemerkte Tabs', async () => {
    einstellungen.tabs = true;
    zeigen('X.md');
    localStorage.setItem('klartext.tabs.bereich-2', JSON.stringify({ pfade: ['A.md'], aktiv: 'A.md' }));
    await ereignisse.senden('verschoben', { bereich: { id: 'bereich-2' } as NonNullable<typeof arbeitsbereich.zustand.bereich>, umzuege: [{ alt: 'A.md', neu: 'B.md' }] });
    expect(tabs.stand).toEqual(stand(['X.md'], 'X.md'));
    expect(JSON.parse(localStorage.getItem('klartext.tabs.bereich-2')!)).toEqual(stand(['B.md'], 'B.md'));
  });

  it('von außen gelöscht in einem anderen Bereich: Die offene Seite dieses Bereichs schützt dort keinen Tab', async () => {
    einstellungen.tabs = true;
    zeigen('A.md');
    localStorage.setItem('klartext.tabs.bereich-2', JSON.stringify({ pfade: ['A.md', 'B.md'], aktiv: 'A.md' }));
    const anderer = { id: 'bereich-2' } as NonNullable<typeof arbeitsbereich.zustand.bereich>;
    await ereignisse.senden('aussenGeaendert', { bereich: anderer, aenderungen: [{ art: 'entfernt', pfad: 'A.md' }] });
    expect(JSON.parse(localStorage.getItem('klartext.tabs.bereich-2')!)).toEqual(stand(['B.md'], 'B.md'));
    // Im offenen Bereich bleibt die offene Seite, solange der Kern sie hält.
    await ereignisse.senden('aussenGeaendert', { bereich: arbeitsbereich.zustand.bereich!, aenderungen: [{ art: 'entfernt', pfad: 'A.md' }] });
    expect(tabs.stand).toEqual(stand(['A.md'], 'A.md'));
  });

  it('ein anderes Gerät benennt um: Der Tab zieht mit, auch der der offenen Seite', async () => {
    einstellungen.tabs = true;
    zeigen('A.md');
    await inNeuemTab('B.md');
    await tabWaehlen('A.md');
    const bereich = arbeitsbereich.zustand.bereich!;
    // So meldet die Ablage "zentral" das Ereignis `verschoben` eines anderen Geräts.
    await ereignisse.senden('aussenGeaendert', { bereich, aenderungen: [{ art: 'entfernt', pfad: 'B.md', nach: 'Beta.md' }, { art: 'neu', pfad: 'Beta.md' }] });
    expect(tabs.stand).toEqual(stand(['A.md', 'Beta.md'], 'A.md'));
    await ereignisse.senden('aussenGeaendert', { bereich, aenderungen: [{ art: 'entfernt', pfad: 'A.md', nach: 'Alpha.md' }, { art: 'neu', pfad: 'Alpha.md' }] });
    expect(tabs.stand).toEqual(stand(['Alpha.md', 'Beta.md'], 'Alpha.md'));
    expect(meldungen.liste.map((m) => m.text)).toEqual([]);
  });

  it('zieht von außen nur ein Ordner um, bleibt der Tab seiner Seite mit eigener Datei', async () => {
    const k = (id: string): Knoten => ({ id, art: 'seite', titel: id, kinder: [], datei: id });
    // Nach dem Umzug: `Seite.md` ist noch da (eigene Datei), `Leer` war ein Ordner ohne Seite mit Text.
    const seiten = new Set(['Seite.md', 'Neu/Kind.md', 'Anders/Kind.md', 'Anders.md']);
    const knoten = vi.spyOn(arbeitsbereich, 'knoten').mockImplementation((p: RelPfad) => (seiten.has(p) ? k(p) : undefined));
    try {
      einstellungen.tabs = true;
      arbeitsbereich.zustand.baumGelesen = true;
      zeigen('Seite.md');
      await inNeuemTab('Seite/Kind.md');
      await inNeuemTab('Leer.md');
      await tabWaehlen('Seite.md');
      const bereich = arbeitsbereich.zustand.bereich!;
      await ereignisse.senden('aussenGeaendert', {
        bereich,
        aenderungen: [
          { art: 'entfernt', pfad: 'Seite', nach: 'Neu' },
          { art: 'neu', pfad: 'Neu' },
          { art: 'entfernt', pfad: 'Leer', nach: 'Anders' },
          { art: 'neu', pfad: 'Anders' },
        ],
      });
      expect(tabs.stand).toEqual(stand(['Seite.md', 'Neu/Kind.md', 'Anders.md'], 'Seite.md'));
      expect(meldungen.liste.map((m) => m.text)).toEqual([]);
    } finally {
      knoten.mockRestore();
      arbeitsbereich.zustand.baumGelesen = false;
    }
  });

  it('nach "unklar" gleicht die Leiste mit dem neu gelesenen Baum ab und nennt, was wegfiel', async () => {
    const k = (id: string): Knoten => ({ id, art: 'seite', titel: id, kinder: [], datei: id });
    let seiten = new Set(['A.md', 'B.md', 'C.md', 'Ordner/D.md']);
    const knoten = vi.spyOn(arbeitsbereich, 'knoten').mockImplementation((p: RelPfad) => (seiten.has(p) ? k(p) : undefined));
    try {
      einstellungen.tabs = true;
      arbeitsbereich.zustand.baumGelesen = true;
      zeigen('A.md');
      await inNeuemTab('B.md');
      await inNeuemTab('C.md');
      await inNeuemTab('Ordner/D.md');
      await tabWaehlen('A.md');
      expect(tabs.stand).toEqual(stand(['A.md', 'B.md', 'C.md', 'Ordner/D.md'], 'A.md'));
      // Ohne erkennbaren Umzug: Die offene Seite A bleibt (der Kern hält sie), B fehlt jetzt, unter "Ordner" ist alles neu.
      seiten = new Set(['C.md']);
      const bereich = arbeitsbereich.zustand.bereich!;
      await ereignisse.senden('aussenGeaendert', { bereich, aenderungen: [{ art: 'unklar', pfad: 'Ordner' }] });
      expect(tabs.stand.pfade).toEqual(['A.md', 'B.md', 'C.md']);
      await ereignisse.senden('aussenGeaendert', { bereich, aenderungen: [{ art: 'unklar', pfad: '' }] });
      expect(tabs.stand.pfade).toEqual(['A.md', 'C.md']);
      expect(meldungen.liste.map((m) => m.text)).toEqual([T.tabs.seiteWeg(['D']), T.tabs.seiteWeg(['B'])]);
      // Ein anderer Bereich: Seinen Baum kennt die Leiste nicht, sie gleicht beim nächsten Binden ab.
      localStorage.setItem('klartext.tabs.bereich-2', JSON.stringify({ pfade: ['X.md'], aktiv: 'X.md' }));
      await ereignisse.senden('aussenGeaendert', { bereich: { id: 'bereich-2' } as typeof bereich, aenderungen: [{ art: 'unklar', pfad: '' }] });
      expect(JSON.parse(localStorage.getItem('klartext.tabs.bereich-2')!)).toEqual(stand(['X.md'], 'X.md'));
    } finally {
      knoten.mockRestore();
      arbeitsbereich.zustand.baumGelesen = false;
    }
  });

  it('gemerkte Tabs werden mit dem gelesenen Baum abgeglichen, nie mit einem ungelesenen', () => {
    localStorage.setItem('klartext.tabs.bereich-1', JSON.stringify({ pfade: ['A.md', 'Weg.md', 'Handschrift/Heft.md'], aktiv: 'Weg.md' }));
    const k = (teile: Partial<Knoten> & { id: string }): Knoten => ({ art: 'seite', titel: teile.id, kinder: [], ...teile });
    const baum: Record<string, Knoten> = {
      'A.md': k({ id: 'A.md', datei: 'A.md' }),
      'Handschrift/Heft.md': k({ id: 'Handschrift/Heft', ordner: 'Handschrift/Heft', heft: true }),
    };
    const knoten = vi.spyOn(arbeitsbereich, 'knoten').mockImplementation((p: RelPfad) => baum[p]);
    try {
      einstellungen.tabs = true;
      flushSync();
      // Der Baum ist noch nicht gelesen (etwa ohne Netz): Alles bleibt.
      expect(tabs.stand.pfade).toEqual(['A.md', 'Weg.md', 'Handschrift/Heft.md']);
      arbeitsbereich.zustand.baumGelesen = true;
      flushSync();
      expect(tabs.stand).toEqual(stand(['A.md'], 'A.md'));
      expect(JSON.parse(localStorage.getItem('klartext.tabs.bereich-1')!)).toEqual(stand(['A.md'], 'A.md'));
    } finally {
      knoten.mockRestore();
      arbeitsbereich.zustand.baumGelesen = false;
    }
  });

  it('der Baum nach einem Umbau kommt vor dessen Ereignis und nimmt keinen Tab, das Ereignis zieht ihn mit', async () => {
    const k = (id: string): Knoten => ({ id, art: 'seite', titel: id, kinder: [], datei: id });
    let seiten = new Set(['A.md', 'Z.md']);
    const knoten = vi.spyOn(arbeitsbereich, 'knoten').mockImplementation((p: RelPfad) => (seiten.has(p) ? k(p) : undefined));
    try {
      einstellungen.tabs = true;
      arbeitsbereich.zustand.baumGelesen = true;
      zeigen('Z.md');
      await inNeuemTab('A.md');
      await tabWaehlen('Z.md');
      expect(tabs.stand).toEqual(stand(['Z.md', 'A.md'], 'Z.md'));
      // Umbenennen von A: Der Kern liest den Baum neu (A fehlt schon), danach meldet er den Umzug.
      seiten = new Set(['Omega.md', 'Z.md']);
      arbeitsbereich.zustand.baum = [k('Omega.md'), k('Z.md')];
      flushSync();
      expect(tabs.stand.pfade).toEqual(['Z.md', 'A.md']);
      await ereignisse.senden('verschoben', { bereich: arbeitsbereich.zustand.bereich!, umzuege: [{ alt: 'A.md', neu: 'Omega.md' }] });
      expect(tabs.stand).toEqual(stand(['Z.md', 'Omega.md'], 'Z.md'));
    } finally {
      knoten.mockRestore();
      arbeitsbereich.zustand.baum = [];
      arbeitsbereich.zustand.baumGelesen = false;
    }
  });

  it('ein Heft bekommt keinen Tab, es öffnet seine eigene Ansicht', async () => {
    einstellungen.tabs = true;
    zeigen('A.md');
    const heft: Knoten = { id: 'Handschrift/Heft', art: 'seite', titel: 'Heft', kinder: [], ordner: 'Handschrift/Heft', heft: true };
    const knoten = vi.spyOn(arbeitsbereich, 'knoten').mockImplementation((p: RelPfad) => (p === 'Handschrift/Heft.md' ? heft : undefined));
    // Die Hülle zeigt das Heft in seiner Ansicht; die offene Seite bleibt dahinter.
    oeffnen.mockImplementationOnce(async () => true);
    try {
      await inNeuemTab('Handschrift/Heft.md');
      expect(oeffnen).toHaveBeenCalledWith('Handschrift/Heft.md', undefined);
      expect(tabs.stand.pfade).toEqual(['A.md']);
    } finally {
      knoten.mockRestore();
    }
  });

  it('am Telefon und im Einzeldatei-Modus gibt es keine Tabs', () => {
    einstellungen.tabs = true;
    arbeitsbereich.zustand.bereich = { id: 'datei', name: 'datei', faehigkeiten: { ordner: false, schreiben: true } } as unknown as NonNullable<typeof arbeitsbereich.zustand.bereich>;
    expect(tabsAn()).toBe(false);
  });

  it('der Bereich Handschrift, Stapel und Hefte öffnen ihre Ansicht, nie als leere Seite in einem neuen Tab', () => {
    const k = (teile: Partial<Knoten> & { id: string }): Knoten => ({ art: 'seite', titel: teile.id, kinder: [], ...teile });
    const bereich = k({ id: 'Handschrift', ordner: 'Handschrift' });
    const stapel = k({ id: 'Handschrift/Stapel', ordner: 'Handschrift/Stapel' });
    const heft = k({ id: 'Handschrift/Heft', ordner: 'Handschrift/Heft', heft: true });
    const heftAnderswo = k({ id: 'Projekte/Heft', ordner: 'Projekte/Heft', heft: true });
    // Ohne diese Ausnahme öffnete Cmd-Klick im Baum `Handschrift/Heft.md`, eine leere Textseite im Heft.
    expect([bereich, stapel, heft, heftAnderswo].map(aktionen.oeffnetAlsSeite)).toEqual([false, false, false, false]);
    const notiz = k({ id: 'Handschrift/Notiz.handschrift.svg', datei: 'Handschrift/Notiz.handschrift.svg' });
    const ordnerSeite = k({ id: 'Projekte', ordner: 'Projekte' });
    const seite = k({ id: 'Plan.md', datei: 'Plan.md' });
    const text = k({ id: 'daten.json', art: 'datei' });
    const bild = k({ id: 'bild.png', art: 'datei' });
    expect([notiz, ordnerSeite, seite, text, bild].map(aktionen.oeffnetAlsSeite)).toEqual([true, true, true, true, false]);
  });

  it('der Befehl schaltet die Einstellung, mit Haken', () => {
    const abBefehle = registrieren(...huellenBefehle());
    const b = befehl('ansicht.tabs')!;
    expect([b.verfuegbar?.(), b.an?.(), b.kurz]).toEqual([true, false, 'Seiten in Tabs öffnen']);
    b.ausfuehren();
    expect(einstellungen.tabs).toBe(true);
    expect(b.an?.()).toBe(true);
    abBefehle();
  });
});

// ---------- Links im Text ----------

import { erstelleEditor } from '../src/editor';
import type { EditorKontext, MarkdownCraftEditor } from '../src/editor/vertrag';
import { kontextTeile } from '../src/editor/menues/kontextmenue';
import { schwebendSchliessen, type MenueTeil } from '../src/editor/erweiterungen/bloecke/gemeinsam/schwebend';
import { T as TE } from '../src/texte/editor-menues';
import { kontext as grundKontext } from './bloecke-hilfe';

describe('Links im Text öffnen in einem neuen Tab', () => {
  const offeneEditoren: MarkdownCraftEditor[] = [];
  let tabsMoeglich = true;
  const kontext: EditorKontext = { ...grundKontext, linkAufSeite: (pfad) => pfad, linkOeffnen: vi.fn(), neuerTabMoeglich: () => tabsMoeglich };

  afterEach(() => {
    schwebendSchliessen();
    offeneEditoren.splice(0).forEach((e) => e.zerstoeren());
    document.body.replaceChildren();
    vi.clearAllMocks();
    tabsMoeglich = true;
  });

  function editor(md: string, modus: 'bearbeiten' | 'lesen' = 'bearbeiten'): MarkdownCraftEditor {
    const ziel = document.createElement('div');
    document.body.append(ziel);
    const e = erstelleEditor(ziel, md, kontext, { modus });
    offeneEditoren.push(e);
    return e;
  }

  const link = (e: MarkdownCraftEditor) => e.tiptap.view.dom.querySelector('a') as HTMLAnchorElement;
  const titel = (teile: MenueTeil[]) => teile.flatMap((t) => (t.art === 'eintrag' ? [t.titel] : []));

  it('Mittelklick öffnet eine Seite in einem neuen Tab, beim Bearbeiten wie beim Lesen', () => {
    const e = editor('Siehe [Plan](Projekte/Plan.md) hier.\n');
    const klick = new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 });
    link(e).dispatchEvent(klick);
    expect(kontext.linkOeffnen).toHaveBeenCalledWith('Projekte/Plan.md', { neuerTab: true });
    expect(klick.defaultPrevented).toBe(true);
  });

  it('beim Lesen öffnet Mod und Klick einen neuen Tab, ein schlichter Klick wie gewohnt', () => {
    const e = editor('Siehe [Plan](Projekte/Plan.md) hier.\n', 'lesen');
    link(e).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
    expect(kontext.linkOeffnen).toHaveBeenLastCalledWith('Projekte/Plan.md');
    link(e).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, metaKey: true, ctrlKey: true }));
    expect(kontext.linkOeffnen).toHaveBeenLastCalledWith('Projekte/Plan.md', { neuerTab: true });
  });

  it('ohne Tabs bleibt der Mittelklick beim Browser', () => {
    tabsMoeglich = false;
    const e = editor('Siehe [Plan](Projekte/Plan.md) hier.\n');
    const klick = new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 });
    link(e).dispatchEvent(klick);
    expect(kontext.linkOeffnen).not.toHaveBeenCalled();
  });

  it('das Kontextmenü eines Seitenlinks bietet "In neuem Tab öffnen", eine Adresse nach draußen nicht', () => {
    const e = editor('Siehe [Plan](Projekte/Plan.md) und [Netz](https://beispiel.de).\n');
    const pos = (wort: string) => {
      let von = -1;
      e.tiptap.state.doc.descendants((k, p) => {
        if (von < 0 && k.isText && k.text?.includes(wort)) von = p + k.text.indexOf(wort) + 1;
      });
      return von;
    };
    e.tiptap.commands.setTextSelection(pos('Plan'));
    const teile = kontextTeile(e.tiptap, kontext, { pos: pos('Plan'), ziel: null, finger: false });
    expect(titel(teile)).toContain(TE.kontext.linkNeuerTab);
    const neu = teile.find((t) => t.art === 'eintrag' && t.titel === TE.kontext.linkNeuerTab);
    if (neu?.art === 'eintrag') neu.aktion();
    expect(kontext.linkOeffnen).toHaveBeenCalledWith('Projekte/Plan.md', { neuerTab: true });
    e.tiptap.commands.setTextSelection(pos('Netz'));
    expect(titel(kontextTeile(e.tiptap, kontext, { pos: pos('Netz'), ziel: null, finger: false }))).not.toContain(TE.kontext.linkNeuerTab);
    tabsMoeglich = false;
    e.tiptap.commands.setTextSelection(pos('Plan'));
    expect(titel(kontextTeile(e.tiptap, kontext, { pos: pos('Plan'), ziel: null, finger: false }))).not.toContain(TE.kontext.linkNeuerTab);
  });
});
