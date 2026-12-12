/**
 * Was gemerkt ist, stimmt noch. In der App liegen Entwürfe dauerhaft (localStorage), auch über Tage. Ein
 * Entwurf setzt auf einem Stand auf (gespeicherter Wert, Einträge einer Liste, Titel, Schlagwörter); hat sich der
 * inzwischen anderswo geändert, entfällt der Entwurf still, statt den neueren Wert zu überschreiben. Übernimmt oder verwirft die Pforte die
 * Eingaben (auch ohne eine Eingabe danach, etwa über das Menü der App), ist gleich nichts mehr gemerkt, ebenso nach dem
 * Schließen des Bereichs. Lässt sich ein Entwurf nicht ablegen (Speicher voll), geht der alte mit weg.
 *
 * Gegenprüfung Runde 2: Ein alter Entwurf kam zurück und überschrieb den neueren Wert (L1), ein übernommener blieb
 * gemerkt (L2), und bei vollem Speicher kam der ältere, kleinere wieder (L4).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf; mount braucht die Browser-Fassung.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { flushSync, mount, tick, unmount, type Component } from 'svelte';
import { FAEHIGKEITEN_ORDNER, OrdnerArbeitsbereich } from '../src/ablage/gemeinsam';
import { arbeitsbereich } from '../src/kern/arbeitsbereich.svelte';
import { dokumente } from '../src/kern/dokument.svelte';
import { zuruecksetzen } from '../src/kern/einstellungen.svelte';
import { bereichSchliessen } from '../src/oberflaeche/dienste/aktionen';
import { entwuerfeAnbinden } from '../src/oberflaeche/dienste/entwuerfe';
import { freigeben } from '../src/oberflaeche/dienste/verlassen';
import Schlagwoerter from '../src/oberflaeche/seite/Schlagwoerter.svelte';
import TitelFeld from '../src/oberflaeche/seite/TitelFeld.svelte';
import WertFeld from '../src/oberflaeche/seite/eigenschaften/WertFeld.svelte';
import WertListe from '../src/oberflaeche/seite/eigenschaften/WertListe.svelte';
import { sitzung } from '../src/oberflaeche/zustand/sitzung.svelte';
import { adressenAttrappe, attrappe, type Attrappe } from './ablage-attrappe';

const SCHLUESSEL = 'klartext.entwuerfe';
const seite = (portionen: string) => `---\nportionen: ${portionen}\n---\nText.\n`;

let anbindung: (() => void) | null = null;
let feldAbbau: (() => void) | null = null;

async function warten(): Promise<void> {
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
}

/** Öffnet den Bereich mit `A.md` wie die App nach dem Start. */
async function oeffnen(portionen: string): Promise<void> {
  await oeffnenMit(seite(portionen));
}

/** Wie `oeffnen`, mit dem ganzen Text von `A.md`. */
async function oeffnenMit(text: string): Promise<Attrappe> {
  const fs = await attrappe({ 'A.md': text, 'B.md': 'B\n' }).bereit();
  await arbeitsbereich.oeffnen(new OrdnerArbeitsbereich({
    id: 'stand', name: 'Test', art: 'browser-speicher', wurzel: fs.wurzel, faehigkeiten: FAEHIGKEITEN_ORDNER,
    beobachter: null, uhr: () => fs.uhr.jetzt, adressen: adressenAttrappe(),
  }));
  expect((await dokumente.oeffnen('A.md')).ok).toBe(true);
  return fs;
}

/** Der Quelltext der offenen Seite als Ansicht (Titel und Schlagwörter lesen und schreiben ihn darüber). */
function quelltextAnsicht(): void {
  let inhalt = dokumente.zustand.aktuell?.text ?? '';
  sitzung.ansicht = 'quelltext';
  sitzung.quelltext = {
    state: { get doc() { return { toString: () => inhalt, length: inhalt.length }; } },
    dispatch: (tr: { changes: { insert: string } }) => { inhalt = tr.changes.insert; },
    focus: () => {},
  } as unknown as NonNullable<typeof sitzung.quelltext>;
}

/** Baut eine Komponente des Seitenkopfs auf und meldet ihren Abbau an. */
async function aufbauen<Eigenschaften extends Record<string, unknown>>(
  komponente: Component<Eigenschaften>,
  props = {} as Eigenschaften,
): Promise<void> {
  const instanz = mount(komponente, { target: document.body, props });
  flushSync();
  feldAbbau = () => unmount(instanz);
  await tick();
}

/** Das Wertfeld "portionen" mit seinem gespeicherten Wert; `uebernommen` sammelt, was es übernimmt. */
function wertFeld(wert: string, uebernommen: string[] = []): HTMLInputElement {
  const feld = mount(WertFeld, {
    target: document.body,
    props: { art: 'zahl', wert, name: 'portionen', onuebernehmen: (e: string) => (uebernommen.push(e), null) },
  });
  flushSync();
  feldAbbau = () => unmount(feld);
  return document.querySelector<HTMLInputElement>('input.zahl')!;
}

function eingeben(feld: HTMLInputElement | HTMLTextAreaElement, text: string): void {
  feld.focus();
  feld.value = text;
  feld.dispatchEvent(new Event('input', { bubbles: true }));
  flushSync();
}

/** Dock "Beenden": kein `pagehide`, alles weg; beim nächsten Start bindet die App neu an. */
function hartBeenden(): void {
  feldAbbau?.();
  feldAbbau = null;
  document.body.replaceChildren();
  dokumente.verwerfen();
  arbeitsbereich.schliessen();
  anbindung?.();
  anbindung = entwuerfeAnbinden(window, 'tauri');
}

beforeEach(() => {
  zuruecksetzen();
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  localStorage.clear();
  anbindung = entwuerfeAnbinden(window, 'tauri');
});

afterEach(() => {
  feldAbbau?.();
  feldAbbau = null;
  anbindung?.();
  anbindung = null;
  document.body.replaceChildren();
  dokumente.verwerfen();
  arbeitsbereich.schliessen();
  sitzung.quelltext = null;
  sitzung.ansicht = 'bearbeiten';
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Ein Entwurf kommt nur auf seinen Stand zurück', () => {
  it('ist der Wert noch derselbe, steht der Entwurf beim nächsten Start wieder im Feld', async () => {
    await oeffnen('8');
    eingeben(wertFeld('8'), '12');
    await warten();
    hartBeenden();
    await oeffnen('8');
    const uebernommen: string[] = [];
    expect(wertFeld('8', uebernommen).value).toBe('12');
    await freigeben('wechseln');
    expect(uebernommen).toEqual(['12']);
  });

  it('hat sich der Wert inzwischen anderswo geändert, entfällt der Entwurf still und überschreibt nichts', async () => {
    await oeffnen('8');
    eingeben(wertFeld('8'), '12');
    await warten();
    expect(localStorage.getItem(SCHLUESSEL)).toContain('12');
    hartBeenden();
    await oeffnen('20');
    const uebernommen: string[] = [];
    expect(wertFeld('20', uebernommen).value).toBe('20');
    await freigeben('wechseln');
    expect(uebernommen).toEqual([]);
    expect(localStorage.getItem(SCHLUESSEL)).toBeNull();
  });

  it('Liste: Haben sich die Einträge inzwischen anderswo geändert, kommt der Eintrag in der Eingabe nicht zurück', async () => {
    await oeffnen('8');
    await aufbauen(WertListe, { eintraege: ['Äpfel'], name: 'zutaten', bearbeitbar: true, onsetzen: () => {} });
    document.querySelector<HTMLButtonElement>('button.plus')!.click();
    flushSync();
    eingeben(document.querySelector<HTMLInputElement>('.liste input')!, 'Zimt');
    await warten();
    expect(localStorage.getItem(SCHLUESSEL)).toContain('Zimt');
    hartBeenden();
    await oeffnen('8');
    const gesetzt: string[][] = [];
    await aufbauen(WertListe, { eintraege: ['Äpfel', 'Birnen'], name: 'zutaten', bearbeitbar: true, onsetzen: (e: string[]) => void gesetzt.push(e) });
    expect(document.querySelector('.liste input')).toBeNull();
    await freigeben('wechseln');
    expect(gesetzt).toEqual([]);
    expect(localStorage.getItem(SCHLUESSEL)).toBeNull();
  });

  it('Titel: Hat sich der Titel inzwischen anderswo geändert, kommt der alte Entwurf nicht zurück und benennt nichts um', async () => {
    await oeffnenMit('---\ntitle: Alt\n---\nText.\n');
    quelltextAnsicht();
    await aufbauen(TitelFeld);
    eingeben(document.querySelector<HTMLTextAreaElement>('textarea.titel')!, 'Mein Titel');
    await warten();
    expect(localStorage.getItem(SCHLUESSEL)).toContain('Mein Titel');
    hartBeenden();
    const fs = await oeffnenMit('---\ntitle: Neu\n---\nText.\n');
    quelltextAnsicht();
    await aufbauen(TitelFeld);
    expect(document.querySelector<HTMLTextAreaElement>('textarea.titel')!.value).toBe('Neu');
    expect(await freigeben('wechseln')).not.toBeNull();
    expect(fs.lesen('A.md')).toBe('---\ntitle: Neu\n---\nText.\n');
    expect(arbeitsbereich.knoten('A.md')?.titel).toBe('Neu');
    expect(localStorage.getItem(SCHLUESSEL)).toBeNull();
  });

  it('Schlagwörter: Haben sie sich inzwischen anderswo geändert, kommt das Schlagwort in der Eingabe nicht zurück', async () => {
    await oeffnenMit('---\ntags: [garten]\n---\nText.\n');
    quelltextAnsicht();
    await aufbauen(Schlagwoerter);
    document.querySelector<HTMLButtonElement>('.schlagwoerter .hinzu')!.click();
    flushSync();
    eingeben(document.querySelector<HTMLInputElement>('.schlagwoerter input')!, 'beet');
    await warten();
    expect(localStorage.getItem(SCHLUESSEL)).toContain('beet');
    hartBeenden();
    await oeffnenMit('---\ntags: [garten, rosen]\n---\nText.\n');
    quelltextAnsicht();
    await aufbauen(Schlagwoerter);
    expect(document.querySelector('.schlagwoerter input')).toBeNull();
    await freigeben('wechseln');
    expect(sitzung.quelltext!.state.doc.toString()).toBe('---\ntags: [garten, rosen]\n---\nText.\n');
    expect(localStorage.getItem(SCHLUESSEL)).toBeNull();
  });
});

describe('Gemerkt ist nur, was noch offen ist', () => {
  it('übernimmt die Pforte den Entwurf ohne eine Eingabe danach (Menü der App), ist er gleich nicht mehr gemerkt', async () => {
    await oeffnen('8');
    const uebernommen: string[] = [];
    eingeben(wertFeld('8', uebernommen), '12');
    await warten();
    expect(localStorage.getItem(SCHLUESSEL)).toContain('12');
    await freigeben('wechseln');
    expect(uebernommen).toEqual(['12']);
    expect(localStorage.getItem(SCHLUESSEL)).toBeNull();
  });

  it('verwirft die Pforte den Entwurf (die Seite geht in den Papierkorb), ist er gleich nicht mehr gemerkt', async () => {
    await oeffnen('8');
    eingeben(wertFeld('8'), '12');
    await warten();
    await freigeben('loeschen');
    expect(localStorage.getItem(SCHLUESSEL)).toBeNull();
  });

  it('nach dem Schließen des Bereichs ist nichts mehr gemerkt, auch nicht, was noch auf sein Feld wartet', async () => {
    await oeffnen('8');
    eingeben(wertFeld('8'), '12');
    await warten();
    hartBeenden();
    // Nach dem Start steht die Seite offen, das Feld ist noch nicht bearbeitbar: Der Entwurf wartet.
    await oeffnen('8');
    expect(localStorage.getItem(SCHLUESSEL)).toContain('12');
    expect(await bereichSchliessen()).toBe(true);
    expect(localStorage.getItem(SCHLUESSEL)).toBeNull();
    hartBeenden();
    await oeffnen('8');
    expect(wertFeld('8').value).toBe('8');
  });

  it('lässt sich ein Entwurf nicht ablegen (Speicher voll), geht der alte mit weg und kommt nicht wieder', async () => {
    await oeffnen('8');
    const feld = wertFeld('8');
    eingeben(feld, '3');
    await warten();
    expect(localStorage.getItem(SCHLUESSEL)).toContain('"3"');
    const echt = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k: string, v: string) {
      if (v.length > 200) throw new DOMException('voll', 'QuotaExceededError');
      return echt.call(this, k, v);
    });
    eingeben(feld, '9'.repeat(300));
    await warten();
    expect(localStorage.getItem(SCHLUESSEL)).toBeNull();
    hartBeenden();
    await oeffnen('8');
    expect(wertFeld('8').value).toBe('8');
  });
});
