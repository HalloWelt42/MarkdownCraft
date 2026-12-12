/**
 * Offene Eingaben im Editor über das Neuladen. Formelfeld, Formel-Werkstatt, Quelltext eines Diagramms und
 * Rohblock halten Eingaben, die erst beim Beenden (oder nach der Tipp-Pause) ins Dokument kommen. Beim Verlassen des
 * Tabs lässt sich nichts abwarten; vorher gingen sie beim Neuladen still verloren. Jetzt merkt sich der Tab sie wie die
 * Entwürfe im Seitenkopf (`entwuerfe.ts`), und nach dem Laden steht der Entwurf wieder in seiner Eingabe, noch nicht
 * übernommen; übernommen wird erst, was der Nutzer danach tippt oder abschließt. Nur derselbe Knoten mit derselben Quelle
 * und demselben Umfeld nimmt ihn zurück.
 *
 * Gegenprüfung: Ein Entwurf ging an einen fremden, gleichen Knoten, wenn ein anderes Gerät davor einen eingefügt hatte
 * (Proben 1, 1b); der einer neuen Formel im Text ging verloren (Probe 10); der Quelltext eines Diagramms kam nach der
 * Tipp-Pause ohne Zutun ins Dokument und wurde gespeichert (Probe 3). In der App liegen die Entwürfe dauerhaft und
 * überstehen auch ein Beenden ohne Rückfrage (Dock, Abmelden).
 *
 * Wie in der App: Bereich und Dokument im Kern, Editor über EditorFlaeche; Neuladen heißt pagehide, alles abbauen und
 * mit derselben Seite neu beginnen.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf; mount braucht die Browser-Fassung.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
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
import { TIPP_PAUSE_MS } from '../src/editor/erweiterungen/bloecke/gemeinsam/quelltext-ansicht';
import { beendenFreigeben } from '../src/oberflaeche/dienste/aktionen';
import { entwuerfeAnbinden, entwuerfeMerken } from '../src/oberflaeche/dienste/entwuerfe';
import { freigeben } from '../src/oberflaeche/dienste/verlassen';
import { sitzung } from '../src/oberflaeche/zustand/sitzung.svelte';
import EditorFlaeche from '../src/oberflaeche/seite/EditorFlaeche.svelte';
import { adressenAttrappe, attrappe, type Attrappe } from './ablage-attrappe';
import { formelFeld, formelFeldSetzen } from './bloecke-hilfe';

// jsdom misst keine Layouts; ein offener Code-Editor misst im nächsten Bild nach.
Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect ??= () => new DOMRect();

const A = '# A\n\nText $x$ hier.\n\n```mermaid\nflowchart LR\n  A --> B\n```\n\n<div class="fremd">alt</div>\n';
const SCHLUESSEL = 'klartext.entwuerfe';

let flaeche: ReturnType<typeof mount> | null = null;
let anbindung: (() => void) | null = null;
let fs: Attrappe;

async function warten(ms = 0): Promise<void> {
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
  if (ms) await new Promise((r) => setTimeout(r, ms));
}

/** Öffnet `pfad` im Bereich wie die App nach dem Laden: Kern, dann die Fläche mit dem Editor. */
async function seiteOeffnen(pfad = 'A.md', ansicht: typeof sitzung.ansicht = 'bearbeiten'): Promise<void> {
  await arbeitsbereich.oeffnen(new OrdnerArbeitsbereich({
    id: 'neuladen', name: 'Test', art: 'browser-speicher', wurzel: fs.wurzel, faehigkeiten: FAEHIGKEITEN_ORDNER,
    beobachter: null, uhr: () => fs.uhr.jetzt, adressen: adressenAttrappe(),
  }));
  expect((await dokumente.oeffnen(pfad)).ok).toBe(true);
  sitzung.ansicht = ansicht;
  const ziel = document.createElement('div');
  document.body.append(ziel);
  flaeche = mount(EditorFlaeche, { target: ziel, props: { verborgen: false } });
  flushSync();
  await warten();
}

function abbauen(): void {
  if (flaeche) unmount(flaeche);
  flaeche = null;
  dokumente.verwerfen();
  arbeitsbereich.schliessen();
  document.body.replaceChildren();
}

/** Neuladen: Der Tab wird verlassen, alles baut ab, die App startet neu und öffnet dieselbe Seite. */
async function neuLaden(pfad = 'A.md', ansicht: typeof sitzung.ansicht = 'bearbeiten'): Promise<void> {
  window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false }));
  abbauen();
  anbindung?.();
  anbindung = entwuerfeAnbinden(window);
  await seiteOeffnen(pfad, ansicht);
}

const editorDom = () => document.querySelector<HTMLElement>('.editor .ProseMirror')!;

function codeFeld(block: Element): EditorView | null {
  const inhalt = block.querySelector<HTMLElement>('.cm-content');
  return inhalt ? EditorView.findFromDOM(inhalt) : null;
}

function tippen(view: EditorView, text: string): void {
  view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text }, userEvent: 'input.type' });
}

beforeEach(async () => {
  zuruecksetzen();
  einstellungen.autoSpeichern.vorgabe.an = true;
  einstellungen.autoSpeichern.vorgabe.nachMs = 5;
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  sessionStorage.clear();
  anbindung = entwuerfeAnbinden(window);
  fs = await attrappe({ 'A.md': A, 'B.md': '# B\n' }).bereit();
});

afterEach(() => {
  abbauen();
  anbindung?.();
  anbindung = null;
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

describe('Offene Eingaben im Editor überstehen das Neuladen', () => {
  it('Formelfeld: der Entwurf steht wieder im Feld, noch nicht übernommen; Enter übernimmt ihn', async () => {
    await seiteOeffnen();
    editorDom().querySelector<HTMLElement>('.kt-formel')!.click();
    formelFeldSetzen('y+1');
    await neuLaden();
    expect(formelFeld()?.state.doc.toString()).toBe('y+1');
    expect(fs.lesen('A.md')).toBe(A);
    // Solange er im Feld steht, bleibt er gemerkt (er käme bei einem weiteren Neuladen wieder).
    expect(sessionStorage.getItem(SCHLUESSEL)).toContain('y+1');
    formelFeld()!.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    document.body.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }));
    await warten(20);
    expect(fs.lesen('A.md')).toContain('Text $y+1$ hier.');
    expect(sessionStorage.getItem(SCHLUESSEL)).toBeNull();
  });

  it('Formel-Werkstatt: der Entwurf steht wieder in der Werkstatt, die Formel im Dokument ist unverändert', async () => {
    await seiteOeffnen();
    editorDom().querySelector('.kt-formel')!.dispatchEvent(new CustomEvent(WERKSTATT_EREIGNIS));
    await warten();
    const latex = document.querySelector<HTMLTextAreaElement>('.kt-fw-latex-eingabe')!;
    latex.value = 'z^2';
    latex.dispatchEvent(new Event('input'));
    await neuLaden();
    await warten();
    expect(document.querySelector<HTMLTextAreaElement>('.kt-formel-werkstatt .kt-fw-latex-eingabe')?.value).toBe('z^2');
    expect(sitzung.editor?.tiptap.getText()).not.toContain('z^2');
    expect(fs.lesen('A.md')).toBe(A);
  });

  it('Quelltext eines Diagramms: auch die Anschläge der Tipp-Pause stehen wieder im Feld, übernommen erst durch Fertig', async () => {
    await seiteOeffnen();
    const block = () => editorDom().querySelector('.kt-quelltext-block')!;
    block().querySelector<HTMLElement>('.kt-quelltext-grafik')!.click();
    tippen(codeFeld(block())!, 'flowchart LR\n  A --> C');
    // Neu geladen, bevor die Tipp-Pause um ist: Im Dokument steht noch der alte Quelltext.
    await neuLaden();
    expect(codeFeld(block())?.state.doc.toString()).toBe('flowchart LR\n  A --> C');
    // Ohne Zutun kommt nichts ins Dokument und nichts in die Datei, auch nicht nach der Tipp-Pause (Probe 3).
    await warten(TIPP_PAUSE_MS + 100);
    expect(sitzung.editor?.markdown()).toContain('A --> B');
    expect(fs.lesen('A.md')).toBe(A);
    block().querySelector<HTMLElement>('.kt-code-fertig')!.click();
    await warten(20);
    expect(sitzung.editor?.markdown()).toContain('```mermaid\nflowchart LR\n  A --> C\n```');
  });

  it('Quelltext eines Diagramms: Wechselt die Seite, kommt der wiederhergestellte Entwurf ins Dokument, auch ohne Weitertippen', async () => {
    await seiteOeffnen();
    const block = () => editorDom().querySelector('.kt-quelltext-block')!;
    block().querySelector<HTMLElement>('.kt-quelltext-grafik')!.click();
    tippen(codeFeld(block())!, 'flowchart LR\n  A --> C');
    await neuLaden();
    expect(codeFeld(block())?.state.doc.toString()).toBe('flowchart LR\n  A --> C');
    expect(await freigeben('wechseln')).not.toBeNull();
    await warten(20);
    expect(sitzung.editor?.markdown()).toContain('```mermaid\nflowchart LR\n  A --> C\n```');
  });

  it('Quelltext eines Diagramms: Weitertippen übernimmt nach der Tipp-Pause wie sonst', async () => {
    await seiteOeffnen();
    const block = () => editorDom().querySelector('.kt-quelltext-block')!;
    block().querySelector<HTMLElement>('.kt-quelltext-grafik')!.click();
    tippen(codeFeld(block())!, 'flowchart LR\n  A --> C');
    await neuLaden();
    tippen(codeFeld(block())!, 'flowchart LR\n  A --> D');
    await warten(TIPP_PAUSE_MS + 100);
    expect(sitzung.editor?.markdown()).toContain('```mermaid\nflowchart LR\n  A --> D\n```');
  });

  it('Rohblock: der Entwurf steht wieder im Feld, noch nicht übernommen', async () => {
    await seiteOeffnen();
    const block = () => editorDom().querySelector('[data-rohblock]')!;
    block().dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    tippen(codeFeld(block())!, '<div class="fremd">neu</div>');
    await neuLaden();
    expect(codeFeld(block())?.state.doc.toString()).toBe('<div class="fremd">neu</div>');
    expect(fs.lesen('A.md')).toBe(A);
  });

  it('Rohblock: Esc verwirft den wiederhergestellten Entwurf, danach ist nichts mehr gemerkt', async () => {
    await seiteOeffnen();
    const block = () => editorDom().querySelector('[data-rohblock]')!;
    block().dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    tippen(codeFeld(block())!, '<div class="fremd">neu</div>');
    await neuLaden();
    const feld = codeFeld(block())!;
    feld.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    feld.contentDOM.dispatchEvent(new KeyboardEvent('keyup', { key: 'Escape', bubbles: true }));
    await warten();
    expect(sessionStorage.getItem(SCHLUESSEL)).toBeNull();
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false }));
    expect(sessionStorage.getItem(SCHLUESSEL)).toBeNull();
    expect(fs.lesen('A.md')).toBe(A);
  });

  it('neue Formel im Text (steht leer nicht in der Datei): der Entwurf kommt mit der Formel an ihren Ort zurück', async () => {
    await fs.schreiben('A.md', '# A\n\nText hier.\n');
    await seiteOeffnen();
    const ed = sitzung.editor!.tiptap;
    ed.commands.setTextSelection(ed.state.doc.content.size - 1);
    ed.commands.formelEinfuegen();
    await warten();
    formelFeldSetzen('a+b');
    await neuLaden();
    expect(formelFeld()?.state.doc.toString()).toBe('a+b');
    expect(fs.lesen('A.md')).toBe('# A\n\nText hier.\n');
    expect(dokumente.hatUngespeichertes()).toBe(false);
    formelFeld()!.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await warten(20);
    expect(fs.lesen('A.md')).toBe('# A\n\nText hier.$a+b$\n');
  });

  it('neue Formel im Text, automatisches Speichern aus: Die wieder angelegte Formel ist keine Änderung, Rückgängig nimmt sie mit der Übernahme zurück', async () => {
    einstellungen.autoSpeichern.vorgabe.an = false;
    await fs.schreiben('A.md', '# A\n\nText hier.\n');
    await seiteOeffnen();
    const ed = sitzung.editor!.tiptap;
    ed.commands.setTextSelection(ed.state.doc.content.size - 1);
    ed.commands.formelEinfuegen();
    await warten();
    formelFeldSetzen('a+b');
    await neuLaden();
    expect(formelFeld()?.state.doc.toString()).toBe('a+b');
    expect(dokumente.hatUngespeichertes()).toBe(false);
    // Esc übernimmt im Formelfeld.
    formelFeld()!.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await warten(20);
    expect(sitzung.editor!.markdown()).toBe('# A\n\nText hier.$a+b$\n');
    expect(dokumente.hatUngespeichertes()).toBe(true);
    sitzung.editor!.tiptap.commands.undo();
    await warten(20);
    expect(sitzung.editor!.markdown()).toBe('# A\n\nText hier.\n');
    expect(editorDom().querySelector('.kt-formel')).toBeNull();
    expect(fs.lesen('A.md')).toBe('# A\n\nText hier.\n');
  });

  it('neue Formel im Text: Wird der Entwurf leer übernommen, bleibt keine Formel stehen, auch nicht nach Rückgängig', async () => {
    einstellungen.autoSpeichern.vorgabe.an = false;
    await fs.schreiben('A.md', '# A\n\nText hier.\n');
    await seiteOeffnen();
    const ed = sitzung.editor!.tiptap;
    ed.commands.setTextSelection(ed.state.doc.content.size - 1);
    ed.commands.formelEinfuegen();
    await warten();
    formelFeldSetzen('a+b');
    await neuLaden();
    formelFeldSetzen('');
    formelFeld()!.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await warten(20);
    expect(formelFeld()).toBeNull();
    expect(editorDom().querySelector('.kt-formel')).toBeNull();
    expect(dokumente.hatUngespeichertes()).toBe(false);
    sitzung.editor!.tiptap.commands.undo();
    await warten(20);
    expect(editorDom().querySelector('.kt-formel')).toBeNull();
  });

  it('neue Formel als Block: der Entwurf kommt an ihren Ort zurück', async () => {
    await fs.schreiben('A.md', '# A\n\nText hier.\n');
    await seiteOeffnen();
    const ed = sitzung.editor!.tiptap;
    ed.commands.setTextSelection(ed.state.doc.content.size - 1);
    ed.commands.formelBlockEinfuegen();
    await warten(20);
    formelFeldSetzen('a+b');
    await neuLaden();
    expect(formelFeld()?.state.doc.toString()).toBe('a+b');
  });

  it('eine unveränderte offene Eingabe wird nicht gemerkt', async () => {
    await seiteOeffnen();
    editorDom().querySelector<HTMLElement>('.kt-formel')!.click();
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false }));
    expect(sessionStorage.getItem(SCHLUESSEL)).toBeNull();
  });

  it('hat sich die Formel inzwischen geändert (anderes Gerät), entfällt der Entwurf still', async () => {
    await seiteOeffnen();
    editorDom().querySelector<HTMLElement>('.kt-formel')!.click();
    formelFeldSetzen('y+1');
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false }));
    await fs.schreiben('A.md', A.replace('$x$', '$w$'));
    await neuLaden();
    expect(formelFeld()).toBeNull();
    expect(sessionStorage.getItem(SCHLUESSEL)).toBeNull();
  });

  it('steht an der Stelle nach einer Änderung von außen eine fremde, gleiche Formel, entfällt der Entwurf still', async () => {
    await fs.schreiben('A.md', '# A\n\nab $x$ cd\n');
    await seiteOeffnen();
    editorDom().querySelector<HTMLElement>('.kt-formel')!.click();
    formelFeldSetzen('y');
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false }));
    // Anderes Gerät: Vorn steht nun eine gleiche Formel genau an der alten Stelle, die eigene ist nach hinten gerückt.
    await fs.schreiben('A.md', '# A\n\nQQ $x$ ab $x$ cd\n');
    await neuLaden();
    expect(formelFeld()).toBeNull();
    expect(editorDom().querySelector('.kt-formel.bearbeitet')).toBeNull();
    expect(sessionStorage.getItem(SCHLUESSEL)).toBeNull();
  });

  it('steht an der Stelle ein fremdes, gleiches Diagramm, entfällt der Entwurf, und nichts kommt in die Datei', async () => {
    const D = '```mermaid\nflowchart LR\n  A --> B\n```';
    await fs.schreiben('A.md', `# A\n\nXY\n\n${D}\n`);
    await seiteOeffnen();
    const bloecke = () => [...editorDom().querySelectorAll('.kt-quelltext-block')];
    bloecke()[0].querySelector<HTMLElement>('.kt-quelltext-grafik')!.click();
    tippen(codeFeld(bloecke()[0])!, 'flowchart LR\n  A --> C');
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false }));
    const geaendert = `# A\n\nZW\n\n${D}\n\nXY\n\n${D}\n`;
    await fs.schreiben('A.md', geaendert);
    await neuLaden();
    await warten(TIPP_PAUSE_MS + 100);
    expect(bloecke().map((b) => codeFeld(b))).toEqual([null, null]);
    expect(fs.lesen('A.md')).toBe(geaendert);
  });

  it('hat sich der Quelltext des Diagramms von außen geändert (Umfeld gleich), entfällt der Entwurf', async () => {
    await seiteOeffnen();
    const block = () => editorDom().querySelector('.kt-quelltext-block')!;
    block().querySelector<HTMLElement>('.kt-quelltext-grafik')!.click();
    tippen(codeFeld(block())!, 'flowchart LR\n  A --> C');
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false }));
    await fs.schreiben('A.md', A.replace('A --> B', 'A --> X'));
    await neuLaden();
    expect(codeFeld(block())).toBeNull();
    expect(sessionStorage.getItem(SCHLUESSEL)).toBeNull();
  });

  it('hat sich der Rohblock von außen geändert (Umfeld gleich), entfällt der Entwurf', async () => {
    await seiteOeffnen();
    const block = () => editorDom().querySelector('[data-rohblock]')!;
    block().dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    tippen(codeFeld(block())!, '<div class="fremd">neu</div>');
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false }));
    await fs.schreiben('A.md', A.replace('>alt<', '>anders<'));
    await neuLaden();
    expect(codeFeld(block())).toBeNull();
    expect(sessionStorage.getItem(SCHLUESSEL)).toBeNull();
  });

  it('nach dem Neuladen in Lesen wartet der Entwurf, bis die Seite bearbeitbar ist', async () => {
    await seiteOeffnen();
    editorDom().querySelector<HTMLElement>('.kt-formel')!.click();
    formelFeldSetzen('y+1');
    await neuLaden('A.md', 'lesen');
    expect(formelFeld()).toBeNull();
    sitzung.ansicht = 'bearbeiten';
    flushSync();
    await warten();
    expect(formelFeld()?.state.doc.toString()).toBe('y+1');
  });

  it('ein Umweg durch eine andere Seite in Lesen verwirft ihn nicht; zurück auf seiner Seite kommt er wieder (Probe 2)', async () => {
    await seiteOeffnen();
    editorDom().querySelector<HTMLElement>('.kt-formel')!.click();
    formelFeldSetzen('y+1');
    await neuLaden('A.md', 'lesen');
    abbauen();
    await seiteOeffnen('B.md', 'lesen');
    abbauen();
    await seiteOeffnen('A.md', 'lesen');
    sitzung.ansicht = 'bearbeiten';
    flushSync();
    await warten();
    expect(formelFeld()?.state.doc.toString()).toBe('y+1');
  });

  it('öffnet nach dem Laden eine andere Seite, entfällt der Entwurf', async () => {
    await seiteOeffnen();
    editorDom().querySelector<HTMLElement>('.kt-formel')!.click();
    formelFeldSetzen('y+1');
    await neuLaden('B.md');
    expect(formelFeld()).toBeNull();
    abbauen();
    await seiteOeffnen('A.md');
    expect(formelFeld()).toBeNull();
  });
});

describe('In der App überstehen Entwürfe auch ein Beenden ohne Rückfrage', () => {
  beforeEach(() => {
    anbindung?.();
    localStorage.clear();
    anbindung = entwuerfeAnbinden(window, 'tauri');
  });

  afterEach(() => localStorage.clear());

  /** Dock "Beenden", Abmelden: Die App endet ohne `pagehide`; beim nächsten Start bindet sie neu an. */
  async function hartBeendenUndStarten(): Promise<void> {
    abbauen();
    anbindung?.();
    anbindung = entwuerfeAnbinden(window, 'tauri');
    await seiteOeffnen();
  }

  it('gemerkt wird schon beim Tippen, dauerhaft, und beim nächsten Start steht der Entwurf wieder im Feld', async () => {
    await seiteOeffnen();
    editorDom().querySelector<HTMLElement>('.kt-formel')!.click();
    formelFeldSetzen('y+1');
    formelFeld()!.contentDOM.dispatchEvent(new Event('input', { bubbles: true }));
    await warten();
    expect(localStorage.getItem(SCHLUESSEL)).toContain('y+1');
    expect(sessionStorage.getItem(SCHLUESSEL)).toBeNull();
    await hartBeendenUndStarten();
    expect(formelFeld()?.state.doc.toString()).toBe('y+1');
    expect(fs.lesen('A.md')).toBe(A);
  });

  it('nach Esc ist nichts mehr gemerkt, der verworfene Entwurf kommt nicht wieder', async () => {
    await seiteOeffnen();
    const block = () => editorDom().querySelector('[data-rohblock]')!;
    block().dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    const feld = codeFeld(block())!;
    tippen(feld, '<div class="fremd">neu</div>');
    feld.contentDOM.dispatchEvent(new Event('input', { bubbles: true }));
    await warten();
    expect(localStorage.getItem(SCHLUESSEL)).toContain('neu');
    feld.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    document.body.dispatchEvent(new KeyboardEvent('keyup', { key: 'Escape', bubbles: true }));
    await warten();
    expect(localStorage.getItem(SCHLUESSEL)).toBeNull();
    await hartBeendenUndStarten();
    expect(codeFeld(block())).toBeNull();
    expect(fs.lesen('A.md')).toBe(A);
  });

  it('nach dem Beenden über die App ist nichts mehr gemerkt', async () => {
    await seiteOeffnen();
    editorDom().querySelector<HTMLElement>('.kt-formel')!.click();
    formelFeldSetzen('y+1');
    entwuerfeMerken();
    expect(localStorage.getItem(SCHLUESSEL)).toContain('y+1');
    expect(await beendenFreigeben(1000)).toBe(true);
    expect(fs.lesen('A.md')).toContain('Text $y+1$ hier.');
    expect(localStorage.getItem(SCHLUESSEL)).toBeNull();
  });
});
