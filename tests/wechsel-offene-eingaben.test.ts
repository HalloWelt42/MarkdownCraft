/**
 * Offene Eingaben vor dem Wechsel der Seite. Formelfeld, Formel-Werkstatt, Quelltext eines Diagramms und
 * Rohblock halten Eingaben, die erst beim Beenden ins Dokument kommen. Vor jedem Wechsel (Seite öffnen über
 * Schnellsuche, Baum, Zurück und Vor; neue Seite; Begriffe) kommen sie an einer Stelle ins Dokument, noch bevor die
 * alte Seite gespeichert wird; vorher speicherte der Wechsel den alten Stand, und die Eingabe verfiel im Abbau. Die
 * Werkstatt fragt in ihrer Leiste nach, ob verworfen werden soll; "Weiter bearbeiten" bleibt auf der Seite.
 *
 * Wie in der App: Bereich und Dokument im Kern, Editor über EditorFlaeche, Wechsel über die Aktionen; danach wird die
 * Datei nachgelesen.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf; mount braucht die Browser-Fassung.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
// Teilnehmer der Pforte mitzählen: wer sich anmeldet und noch nicht abgemeldet hat.
const teilnehmer = vi.hoisted(() => new Set<object>());
vi.mock('../src/oberflaeche/dienste/verlassen', async (original) => {
  const echt = await original<typeof import('../src/oberflaeche/dienste/verlassen')>();
  return {
    ...echt,
    vorVerlassenAnmelden: (eingabe: Parameters<typeof echt.vorVerlassenAnmelden>[0]) => {
      teilnehmer.add(eingabe);
      const ab = echt.vorVerlassenAnmelden(eingabe);
      return () => {
        teilnehmer.delete(eingabe);
        ab();
      };
    },
  };
});
vi.mock('../src/integration/mermaid/zeichnen', () => ({
  diagrammZeichnen: async () => ({ art: 'grafik', svg: '<svg viewBox="0 0 100 50"><g></g></svg>' }),
}));
vi.mock('../src/integration/formel/werkstatt/mathlive', async () => {
  const { attrappenFeld } = await import('./formel-werkstatt-attrappe');
  return { mathliveFeld: async (_wirt: HTMLElement, optionen: Parameters<typeof attrappenFeld>[0]) => attrappenFeld(optionen) };
});
import { flushSync, mount, unmount } from 'svelte';
import { EditorView } from '@codemirror/view';
import { FAEHIGKEITEN_ORDNER, OrdnerArbeitsbereich } from '../src/ablage/gemeinsam';
import { arbeitsbereich } from '../src/kern/arbeitsbereich.svelte';
import { dokumente } from '../src/kern/dokument.svelte';
import { einstellungen, zuruecksetzen } from '../src/kern/einstellungen.svelte';
import { WERKSTATT_EREIGNIS } from '../src/editor/erweiterungen/bloecke/formel/knoten';
import * as aktion from '../src/oberflaeche/dienste/aktionen';
import { sitzung } from '../src/oberflaeche/zustand/sitzung.svelte';
import EditorFlaeche from '../src/oberflaeche/seite/EditorFlaeche.svelte';
import { TEXTE_WERKSTATT } from '../src/texte/formel-werkstatt';
import { ausfuehren, registrieren } from '../src/kern/befehle';
import { huellenBefehle } from '../src/oberflaeche/befehle';
import { freigeben } from '../src/oberflaeche/dienste/verlassen';
import { speichern } from '../src/oberflaeche/start/oeffnen';
import { dialoge } from '../src/oberflaeche/zustand/dialoge.svelte';
import { eingabeAnmelden, eingabenFesthalten, eingabenUebernehmen, eingabenVerwerfen } from '../src/editor/eingaben';
import type { EditorView as ProseMirrorAnsicht } from '@tiptap/pm/view';
import { editorSignal } from '../src/editor/abbau';
import { adressenAttrappe, attrappe, type Attrappe } from './ablage-attrappe';
import { formelFeldSetzen } from './bloecke-hilfe';

// jsdom misst keine Layouts; ein offener Code-Editor misst im nächsten Bild nach.
Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect ??= () => new DOMRect();

const A = '# A\n\nText $x$ hier.\n\n```mermaid\nflowchart LR\n  A --> B\n```\n\n<div class="fremd">alt</div>\n';

let flaeche: ReturnType<typeof mount> | null = null;

async function warten(): Promise<void> {
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
}

/** Bereich mit A (Vorgabe: Formel, Diagramm, Rohblock) und B, A offen im Editor wie in der App. */
async function seiteA(inhalt = A): Promise<Attrappe> {
  const fs = await attrappe({ 'A.md': inhalt, 'B.md': '# B\n' }).bereit();
  await arbeitsbereich.oeffnen(new OrdnerArbeitsbereich({
    id: `w-${Math.random()}`, name: 'Test', art: 'browser-speicher', wurzel: fs.wurzel, faehigkeiten: FAEHIGKEITEN_ORDNER,
    beobachter: null, uhr: () => fs.uhr.jetzt, adressen: adressenAttrappe(),
  }));
  expect((await dokumente.oeffnen('A.md')).ok).toBe(true);
  sitzung.ansicht = 'bearbeiten';
  const ziel = document.createElement('div');
  document.body.append(ziel);
  flaeche = mount(EditorFlaeche, { target: ziel, props: { verborgen: false } });
  flushSync();
  return fs;
}

const editorDom = () => document.querySelector<HTMLElement>('.editor .ProseMirror')!;

/** Code-Editor im Block (Quelltext, Rohblock). */
function codeFeld(block: Element): EditorView {
  return EditorView.findFromDOM(block.querySelector<HTMLElement>('.cm-content')!)!;
}

function tippen(view: EditorView, text: string): void {
  view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text }, userEvent: 'input.type' });
}

/** Fokus wie in der Schnellsuche (Mod+P): ein Feld außerhalb des Editors. */
function schnellsuche(): HTMLInputElement {
  const feld = document.createElement('input');
  document.body.append(feld);
  feld.focus();
  return feld;
}

function knopf(text: string): HTMLButtonElement {
  const k = [...document.querySelectorAll<HTMLButtonElement>('.kt-fw-aktionen button')].find((b) => b.textContent?.trim() === text);
  if (!k) throw new Error(`Knopf "${text}" fehlt`);
  return k;
}

beforeEach(() => {
  zuruecksetzen();
  einstellungen.autoSpeichern.vorgabe.an = true;
  einstellungen.autoSpeichern.vorgabe.nachMs = 5;
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
});

afterEach(() => {
  if (flaeche) unmount(flaeche);
  flaeche = null;
  dokumente.verwerfen();
  arbeitsbereich.schliessen();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe('Offene Eingaben vor dem Wechsel der Seite', () => {
  it('Formelfeld, Seite öffnen (Schnellsuche): die neue Formel steht in der Datei, der Fokus bleibt in der Suche', async () => {
    const fs = await seiteA();
    editorDom().querySelector<HTMLElement>('.kt-formel')!.click();
    formelFeldSetzen('y');
    const suche = schnellsuche();
    expect(await aktion.seiteOeffnen('B.md')).toBe(true);
    expect(dokumente.zustand.aktuell?.pfad).toBe('B.md');
    expect(fs.lesen('A.md')).toContain('Text $y$ hier.');
    expect(document.querySelector('.kt-formel-feld')).toBeNull();
    expect(document.activeElement).toBe(suche);
  });

  it('Quelltext eines Diagramms, neue Seite (Mod+Alt+N): auch die Anschläge der Tipp-Pause stehen in der Datei', async () => {
    const fs = await seiteA();
    const block = editorDom().querySelector('.kt-quelltext-block')!;
    block.querySelector<HTMLElement>('.kt-quelltext-grafik')!.click();
    tippen(codeFeld(block), 'flowchart LR\n  A --> C');
    await aktion.neueSeite(null);
    expect(dokumente.zustand.aktuell?.pfad).not.toBe('A.md');
    expect(fs.lesen('A.md')).toContain('```mermaid\nflowchart LR\n  A --> C\n```');
  });

  it('Rohblock, Begriffe: der getippte Rohtext steht in der Datei', async () => {
    const fs = await seiteA();
    const block = editorDom().querySelector('[data-rohblock]')!;
    block.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    tippen(codeFeld(block), '<div class="fremd">neu</div>');
    await aktion.begriffeOeffnen();
    expect(sitzung.sonderansicht).toEqual({ art: 'begriffe' });
    expect(fs.lesen('A.md')).toContain('<div class="fremd">neu</div>');
    expect(block.querySelector('.cm-content')).toBeNull();
    sitzung.sonderansicht = null;
  });

  it('Werkstatt mit Änderung: fragt in ihrer Leiste; Weiter bearbeiten bleibt, Verwerfen wechselt ohne Änderung', async () => {
    const fs = await seiteA();
    editorDom().querySelector('.kt-formel')!.dispatchEvent(new CustomEvent(WERKSTATT_EREIGNIS));
    await warten();
    const latex = document.querySelector<HTMLTextAreaElement>('.kt-fw-latex-eingabe')!;
    latex.value = 'z';
    latex.dispatchEvent(new Event('input'));

    const bleiben = aktion.seiteOeffnen('B.md');
    await warten();
    expect(document.querySelector('.kt-fw-aktionen')?.textContent).toContain(TEXTE_WERKSTATT.verwerfenFrage);
    knopf(TEXTE_WERKSTATT.weiter).click();
    expect(await bleiben).toBe(false);
    expect(dokumente.zustand.aktuell?.pfad).toBe('A.md');
    expect(document.querySelector('.kt-formel-werkstatt')).not.toBeNull();

    const gehen = aktion.seiteOeffnen('B.md');
    await warten();
    knopf(TEXTE_WERKSTATT.verwerfen).click();
    expect(await gehen).toBe(true);
    expect(dokumente.zustand.aktuell?.pfad).toBe('B.md');
    expect(document.querySelector('.kt-formel-werkstatt')).toBeNull();
    expect(fs.lesen('A.md')).toBe(A);
  });

  it('Werkstatt ohne Änderung schließt ohne Rückfrage', async () => {
    await seiteA();
    editorDom().querySelector('.kt-formel')!.dispatchEvent(new CustomEvent(WERKSTATT_EREIGNIS));
    await warten();
    expect(await aktion.seiteOeffnen('B.md')).toBe(true);
    expect(document.querySelector('.kt-formel-werkstatt')).toBeNull();
  });
});

describe('Editor der alten Seite nach dem Wechsel', () => {
  it('eine späte Änderung im alten Editor erreicht das neue Dokument nicht', async () => {
    const fs = await seiteA();
    const alt = sitzung.editor!;
    // Der Kern hat schon gewechselt, Svelte baut die Fläche erst danach ab (dazwischen etwa ein focusout).
    expect((await dokumente.oeffnen('B.md')).ok).toBe(true);
    alt.tiptap.commands.insertContentAt(1, 'spät ');
    await warten();
    expect(dokumente.zustand.aktuell).toMatchObject({ pfad: 'B.md', text: '# B\n', zustand: 'gespeichert' });
    expect(fs.lesen('B.md')).toBe('# B\n');
  });
});

describe('Anlässe der Pforte für die Eingaben im Editor ( auf)', () => {
  /** Mod+Shift+M wie im Kürzel und im Menü der App: über das Befehlsregister. */
  async function quelltextPerKuerzel(): Promise<void> {
    const ab = registrieren(...huellenBefehle());
    try {
      expect(ausfuehren('ansicht.wechseln')).toBe(true);
      await warten();
    } finally {
      ab();
    }
  }

  async function gespeichert(fs: Attrappe, teil: string): Promise<boolean> {
    for (let i = 0; i < 50 && !fs.lesen('A.md')?.includes(teil); i++) await warten();
    return !!fs.lesen('A.md')?.includes(teil);
  }

  function werkstattMitAenderung(): Promise<void> {
    editorDom().querySelector('.kt-formel')!.dispatchEvent(new CustomEvent(WERKSTATT_EREIGNIS));
    return warten().then(() => {
      const latex = document.querySelector<HTMLTextAreaElement>('.kt-fw-latex-eingabe')!;
      latex.value = 'z';
      latex.dispatchEvent(new Event('input'));
    });
  }

  it('Ansicht wechseln (Mod+Shift+M): offene Formel, Rohblock und Diagramm stehen danach in der Datei', async () => {
    const fs = await seiteA();
    editorDom().querySelector<HTMLElement>('.kt-formel')!.click();
    formelFeldSetzen('y');
    await quelltextPerKuerzel();
    expect(sitzung.ansicht).not.toBe('bearbeiten');
    expect(await gespeichert(fs, 'Text $y$ hier.')).toBe(true);

    sitzung.ansicht = 'bearbeiten';
    flushSync();
    const roh = editorDom().querySelector('[data-rohblock]')!;
    roh.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    tippen(codeFeld(roh), '<div class="fremd">neu</div>');
    await quelltextPerKuerzel();
    expect(await gespeichert(fs, '<div class="fremd">neu</div>')).toBe(true);

    sitzung.ansicht = 'bearbeiten';
    flushSync();
    const diagramm = editorDom().querySelector('.kt-quelltext-block')!;
    diagramm.querySelector<HTMLElement>('.kt-quelltext-grafik')!.click();
    tippen(codeFeld(diagramm), 'flowchart LR\n  A --> D');
    await quelltextPerKuerzel();
    expect(await gespeichert(fs, 'A --> D')).toBe(true);
  });

  it('Mod+S schließt das Formelfeld nicht; gespeichert wird, was im Dokument steht', async () => {
    const fs = await seiteA();
    editorDom().querySelector<HTMLElement>('.kt-formel')!.click();
    formelFeldSetzen('y');
    await speichern();
    expect(document.querySelector('.kt-formel-feld')).not.toBeNull();
    expect(fs.lesen('A.md')).toContain('Text $x$ hier.');
  });

  it('Bereich sichern und schließen übernimmt das offene Formelfeld', async () => {
    const fs = await seiteA();
    editorDom().querySelector<HTMLElement>('.kt-formel')!.click();
    formelFeldSetzen('y');
    expect(await aktion.bereichSichernUndSchliessen()).toBe(true);
    expect(fs.lesen('A.md')).toContain('Text $y$ hier.');
  });

  it('Löschen der Seite verwirft die Werkstatt ohne Rückfrage, nichts kommt in die Datei', async () => {
    const fs = await seiteA();
    await werkstattMitAenderung();
    const freigabe = freigeben('loeschen');
    await warten();
    expect(document.querySelector('.kt-formel-werkstatt')).toBeNull();
    expect(await freigabe).not.toBeNull();
    expect(fs.lesen('A.md')).toBe(A);
  });

  it('Löschen der Seite verwirft Formelfeld, Rohblock und Diagramm-Quelltext: nichts davon kommt ins Dokument', async () => {
    await seiteA();
    editorDom().querySelector<HTMLElement>('.kt-formel')!.click();
    formelFeldSetzen('y');
    const diagramm = editorDom().querySelector('.kt-quelltext-block')!;
    diagramm.querySelector<HTMLElement>('.kt-quelltext-grafik')!.click();
    tippen(codeFeld(diagramm), 'flowchart LR\n  A --> D');
    // Der Rohblock zuletzt: Ginge der Fokus danach woandershin, übernähme er schon dabei.
    const roh = editorDom().querySelector('[data-rohblock]')!;
    roh.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    tippen(codeFeld(roh), '<div class="fremd">neu</div>');
    expect(await freigeben('loeschen')).not.toBeNull();
    await new Promise((r) => setTimeout(r, 500));
    expect(document.querySelector('.kt-formel-feld')).toBeNull();
    expect(roh.querySelector('.cm-content')).toBeNull();
    expect(sitzung.editor!.markdown()).toBe(A);
  });

  it('Mod+S gleich nach dem Tippen im Diagramm-Quelltext: die Anschläge der Tipp-Pause stehen in der Datei, der Quelltext bleibt offen', async () => {
    einstellungen.autoSpeichern.vorgabe.an = false;
    const fs = await seiteA();
    const block = editorDom().querySelector('.kt-quelltext-block')!;
    block.querySelector<HTMLElement>('.kt-quelltext-grafik')!.click();
    tippen(codeFeld(block), 'flowchart LR\n  A --> Q');
    await speichern();
    expect(fs.lesen('A.md')).toContain('```mermaid\nflowchart LR\n  A --> Q\n```');
    expect(block.querySelector('.cm-content')).not.toBeNull();
    expect(dokumente.hatUngespeichertes()).toBe(false);
  });

  it('Papierkorb bestätigt, Frage zum Speichern abgebrochen: Formelfeld und Rohblock bleiben offen, nichts ist verworfen', async () => {
    einstellungen.autoSpeichern.vorgabe.an = false;
    await seiteA();
    editorDom().querySelector<HTMLElement>('.kt-formel')!.click();
    formelFeldSetzen('y');
    const roh = editorDom().querySelector('[data-rohblock]')!;
    roh.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    tippen(codeFeld(roh), '<div class="fremd">neu</div>');
    dokumente.geaendert(() => sitzung.editor!.markdown() + '\nmehr\n');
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
    await warten();
    expect(dokumente.zustand.aktuell?.pfad).toBe('A.md');
    expect(document.querySelector('.kt-formel-feld')).not.toBeNull();
    expect(codeFeld(roh).state.doc.toString()).toBe('<div class="fremd">neu</div>');
    // Danach geht derselbe Weg zu Ende, wenn man nicht abbricht: übernommen wird beim Löschen nichts.
    expect(await aktion.bereichSichernUndSchliessen()).toBe(true);
  });

  it('zwei Diagramm-Quelltexte zugleich offen: Mod+S hält die Tipp-Pause beider fest', async () => {
    einstellungen.autoSpeichern.vorgabe.an = false;
    const zwei = '# A\n\n```mermaid\nflowchart LR\n  A --> B\n```\n\n```mermaid\nflowchart LR\n  C --> D\n```\n';
    const fs = await seiteA(zwei);
    const bloecke = [...editorDom().querySelectorAll('.kt-quelltext-block')];
    expect(bloecke).toHaveLength(2);
    for (const block of bloecke) block.querySelector<HTMLElement>('.kt-quelltext-grafik')!.click();
    tippen(codeFeld(bloecke[0]), 'flowchart LR\n  A --> E');
    tippen(codeFeld(bloecke[1]), 'flowchart LR\n  C --> F');
    await speichern();
    expect(fs.lesen('A.md')).toContain('A --> E');
    expect(fs.lesen('A.md')).toContain('C --> F');
  });

  it('Wechsel mit "Speichern" in der Frage: erst kommt die offene Eingabe ins Dokument, dann wird gespeichert', async () => {
    einstellungen.autoSpeichern.vorgabe.an = false;
    const fs = await seiteA();
    editorDom().querySelector<HTMLElement>('.kt-formel')!.click();
    formelFeldSetzen('y');
    dokumente.geaendert(() => sitzung.editor!.markdown());
    const wechsel = aktion.seiteOeffnen('B.md');
    await vi.waitFor(() => expect(dialoge.offen?.art).toBe('ungesichert'));
    const rueck = dialoge.offen;
    if (rueck?.art !== 'ungesichert') throw new Error('keine Rückfrage');
    rueck.antwort('speichern');
    expect(await wechsel).toBe(true);
    expect(dokumente.zustand.aktuell?.pfad).toBe('B.md');
    expect(fs.lesen('A.md')).toContain('Text $y$ hier.');
  });

  it('zweite Runde der Pforte, während die Werkstatt fragt: die erste endet (bleiben), keine hängt', async () => {
    await seiteA();
    await werkstattMitAenderung();
    const erste = freigeben('wechseln');
    await warten();
    const zweite = freigeben('ansicht');
    await warten();
    const offen = Symbol('offen');
    const frist = () => new Promise((r) => setTimeout(() => r(offen), 200));
    expect(await Promise.race([erste, frist()])).toBeNull();
    knopf(TEXTE_WERKSTATT.weiter).click();
    expect(await Promise.race([zweite, frist()])).toBeNull();
    expect(document.querySelector('.kt-formel-werkstatt')).not.toBeNull();
  });

  it('Weiter bearbeiten beim Wechsel der Ansicht: die Ansicht bleibt, die Werkstatt hat den Fokus', async () => {
    await seiteA();
    await werkstattMitAenderung();
    // Zuletzt im LaTeX gearbeitet; dann ging der Fokus weg (etwa auf einen Knopf im Kopf).
    document.querySelector<HTMLTextAreaElement>('.kt-fw-latex-eingabe')!.focus();
    schnellsuche();
    const wechsel = aktion.ansichtWechseln();
    await warten();
    knopf(TEXTE_WERKSTATT.weiter).click();
    expect(await wechsel).toBe(false);
    expect(sitzung.ansicht).toBe('bearbeiten');
    expect(document.activeElement).toBe(document.querySelector('.kt-fw-latex-eingabe'));
  });
});

describe('Anmeldung der Eingaben im Editor', () => {
  it('eine Eingabe gilt, bis ihr Signal abbricht: danach übernimmt, verwirft und hält sie nichts mehr', async () => {
    const ansicht = {} as ProseMirrorAnsicht;
    const gerufen: string[] = [];
    const eingabe = (name: string) => ({
      uebernehmen: () => {
        gerufen.push(`${name} übernehmen`);
        return true;
      },
      verwerfen: () => void gerufen.push(`${name} verwerfen`),
      festhalten: () => void gerufen.push(`${name} festhalten`),
    });
    const bleibt = new AbortController();
    const endet = new AbortController();
    eingabeAnmelden(ansicht, eingabe('bleibt'), bleibt.signal);
    eingabeAnmelden(ansicht, eingabe('endet'), endet.signal);
    endet.abort();
    expect(await eingabenUebernehmen(ansicht)).toBe(true);
    eingabenVerwerfen(ansicht);
    eingabenFesthalten(ansicht);
    expect(gerufen).toEqual(['bleibt übernehmen', 'bleibt verwerfen', 'bleibt festhalten']);
    bleibt.abort();
  });
});

describe('Abbau der Editorfläche', () => {
  it('das Signal des Editors bricht zuerst ab, noch vor dem Abbau von Tiptap; danach ist kein Teilnehmer mehr angemeldet', async () => {
    const vorher = teilnehmer.size;
    await seiteA();
    expect(teilnehmer.size).toBeGreaterThan(vorher);
    const ed = sitzung.editor!;
    const signal = editorSignal(ed.tiptap);
    const abbauen = ed.tiptap.destroy.bind(ed.tiptap);
    let schonAbgebrochen: boolean | null = null;
    ed.tiptap.destroy = () => {
      schonAbgebrochen = signal.aborted;
      abbauen();
    };
    unmount(flaeche!);
    flaeche = null;
    expect(schonAbgebrochen).toBe(true);
    expect(signal.aborted).toBe(true);
    expect(teilnehmer.size).toBe(vorher);
  });
});
