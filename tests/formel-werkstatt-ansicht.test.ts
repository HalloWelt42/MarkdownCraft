/**
 * Formel-Werkstatt im Editor: Öffnen per Doppelklick, Knopf im kleinen Feld und Befehl; unveränderte
 * Formeln werden nie geschrieben; LaTeX-Ansicht maßgeblich; Kacheln, Suche, Tab und Kürzel, Zuletzt, Favoriten.
 * Das Strukturfeld ist eine Attrappe (MathLive braucht einen echten Browser).
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Editor } from '@tiptap/core';
import type { AttrappenFeld } from './formel-werkstatt-attrappe';
import { editorMit, formelFeldSetzen } from './bloecke-hilfe';
import { TEXTE_WERKSTATT as T } from '../src/texte/formel-werkstatt';

const stand = vi.hoisted(() => ({ felder: [] as AttrappenFeld[], ladeFehler: false }));

vi.mock('../src/integration/formel/werkstatt/mathlive', async () => {
  const { attrappenFeld } = await import('./formel-werkstatt-attrappe');
  return {
    mathliveFeld: async (_wirt: HTMLElement, optionen: Parameters<typeof attrappenFeld>[0]) => {
      if (stand.ladeFehler) throw new Error('nicht geladen');
      const feld = attrappenFeld(optionen);
      stand.felder.push(feld);
      return feld;
    },
  };
});

async function warten(): Promise<void> {
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
}

const werkstatt = () => document.querySelector<HTMLElement>('.kt-formel-werkstatt');
const latexFeld = () => document.querySelector<HTMLTextAreaElement>('.kt-fw-latex-eingabe')!;
const letztesFeld = () => stand.felder[stand.felder.length - 1];

function knopf(text: string): HTMLButtonElement {
  const treffer = [...document.querySelectorAll<HTMLButtonElement>('.kt-formel-werkstatt button')].find((b) => b.textContent === text);
  if (!treffer) throw new Error(`Knopf ${text} fehlt`);
  return treffer;
}

function thema(name: string): HTMLButtonElement {
  const treffer = [...document.querySelectorAll<HTMLButtonElement>('.kt-fw-thema')].find((b) => b.querySelector('.kt-fw-thema-name')?.textContent === name);
  if (!treffer) throw new Error(`Thema ${name} fehlt`);
  return treffer;
}

function kachel(name: string, bereich = '.kt-fw-raster'): HTMLButtonElement {
  const treffer = document.querySelector<HTMLButtonElement>(`${bereich} .kt-fw-kachel[aria-label="${name}"]`);
  if (!treffer) throw new Error(`Kachel ${name} fehlt`);
  return treffer;
}

function tippen(feld: HTMLTextAreaElement | HTMLInputElement, text: string): void {
  feld.value = text;
  feld.setSelectionRange(text.length, text.length);
  feld.dispatchEvent(new Event('input'));
}

function taste(ziel: EventTarget, key: string, weitere: KeyboardEventInit = {}): KeyboardEvent {
  const ereignis = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...weitere });
  ziel.dispatchEvent(ereignis);
  return ereignis;
}

/** Zählt Änderungen am Dokument. */
function aenderungenZaehlen(e: Editor): { anzahl: number } {
  const zaehler = { anzahl: 0 };
  e.on('transaction', ({ transaction }) => {
    if (transaction.docChanged) zaehler.anzahl++;
  });
  return zaehler;
}

async function doppelklick(e: Editor, auswahl = '.kt-formel'): Promise<AttrappenFeld> {
  e.view.dom.querySelector<HTMLElement>(auswahl)!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
  await warten();
  return letztesFeld();
}

beforeEach(() => {
  stand.felder.length = 0;
  stand.ladeFehler = false;
  localStorage.clear();
});

afterEach(() => {
  document.querySelectorAll('.kt-formel-werkstatt, .kt-block-schwebend').forEach((el) => el.remove());
});

describe('Öffnen und Übernehmen', () => {
  test('Doppelklick öffnet, Fertig ohne Änderung schreibt nichts, auch wenn das Feld anders schreiben würde', async () => {
    const e = editorMit('Text $\\frac12  x$ hier');
    const vorher = e.getMarkdown();
    const zaehler = aenderungenZaehlen(e);
    const feld = await doppelklick(e);
    expect(werkstatt()).not.toBeNull();
    expect(feld.inhalt).toBe('\\frac12  x');
    expect(feld.optionen.abgesetzt).toBe(false);
    feld.leereEingabe();
    expect(latexFeld().value).toBe('\\frac12  x');
    knopf(T.fertig).click();
    expect(werkstatt()).toBeNull();
    expect(zaehler.anzahl).toBe(0);
    expect(e.getMarkdown()).toBe(vorher);
    e.destroy();
  });

  test('Leerraum am Rand einer abgesetzten Formel im Text bleibt bei Fertig und Abbrechen erhalten', async () => {
    const e = editorMit('Text $$ x + y $$ hier');
    const vorher = e.getMarkdown();
    expect(vorher).toContain('$$ x + y $$');
    const zaehler = aenderungenZaehlen(e);
    await doppelklick(e);
    knopf(T.fertig).click();
    await doppelklick(e);
    knopf(T.abbrechen).click();
    expect(zaehler.anzahl).toBe(0);
    expect(e.getMarkdown()).toBe(vorher);
    e.destroy();
  });

  test('Text aus der LaTeX-Ansicht wird wörtlich gespeichert, Vorschau zeigt KaTeX', async () => {
    const e = editorMit('Text $x$ hier');
    const feld = await doppelklick(e);
    tippen(latexFeld(), '\\frac12  y');
    expect(feld.inhalt).toBe('\\frac12  y');
    await warten();
    expect(document.querySelector('.kt-fw-vorschau .katex')).not.toBeNull();
    knopf(T.fertig).click();
    expect(e.getMarkdown()).toBe('Text $\\frac12  y$ hier');
    e.destroy();
  });

  test('Eingabe im Feld übernimmt dessen Schreibweise, Hinweis mit Rückgängig', async () => {
    const e = editorMit('$$\n\\frac12   +  x\n$$');
    const feld = await doppelklick(e);
    expect(feld.optionen.abgesetzt).toBe(true);
    feld.tippen('\\frac12   +  x + y');
    expect(latexFeld().value).toBe('\\frac{1}{2} + x + y');
    expect(document.querySelector('.kt-fw-hinweise')?.textContent).toContain(T.angepasst);
    knopf(T.rueckgaengig).click();
    expect(latexFeld().value).toBe('\\frac12   +  x');
    feld.tippen('\\frac12   +  x + z');
    knopf(T.fertig).click();
    expect(e.getMarkdown().trim()).toBe('$$\n\\frac{1}{2} + x + z\n$$');
    e.destroy();
  });

  test('Strg+Enter übernimmt, Escape ohne Änderung bricht ab', async () => {
    const e = editorMit('Text $a$ hier');
    await doppelklick(e);
    tippen(latexFeld(), 'b');
    taste(latexFeld(), 'Enter', { ctrlKey: true });
    expect(werkstatt()).toBeNull();
    expect(e.getMarkdown()).toBe('Text $b$ hier');
    await doppelklick(e);
    taste(latexFeld(), 'Escape');
    expect(werkstatt()).toBeNull();
    expect(e.getMarkdown()).toBe('Text $b$ hier');
    e.destroy();
  });

  test('Abbrechen mit Änderungen fragt in der Werkstatt nach', async () => {
    const e = editorMit('Text $a$ hier');
    const zaehler = aenderungenZaehlen(e);
    await doppelklick(e);
    tippen(latexFeld(), 'a + 1');
    taste(latexFeld(), 'Escape');
    expect(werkstatt()?.textContent).toContain(T.verwerfenFrage);
    knopf(T.weiter).click();
    expect(werkstatt()).not.toBeNull();
    knopf(T.abbrechen).click();
    knopf(T.verwerfen).click();
    expect(werkstatt()).toBeNull();
    expect(zaehler.anzahl).toBe(0);
    expect(e.getMarkdown()).toBe('Text $a$ hier');
    e.destroy();
  });

  test('Knopf im kleinen Feld nimmt die laufende Eingabe mit', async () => {
    const e = editorMit('Text $x$ hier');
    e.view.dom.querySelector<HTMLElement>('.kt-formel-text')!.click();
    formelFeldSetzen('x^2');
    document.querySelector<HTMLButtonElement>(`.kt-formel-feld button[aria-label="${T.oeffnen}"]`)!.click();
    await warten();
    expect(document.querySelector('.kt-formel-feld')).toBeNull();
    expect(latexFeld().value).toBe('x^2');
    expect(letztesFeld().inhalt).toBe('x^2');
    // Abbrechen verwirft auch die Eingabe des kleinen Feldes, nach Rückfrage.
    knopf(T.abbrechen).click();
    expect(werkstatt()?.textContent).toContain(T.verwerfenFrage);
    knopf(T.weiter).click();
    knopf(T.fertig).click();
    expect(e.getMarkdown()).toBe('Text $x^2$ hier');
    e.destroy();
  });

  test('Befehl: im Text neue Formel, Abbrechen entfernt sie wieder; im leeren Absatz ein Block', async () => {
    const e = editorMit('Hallo');
    e.commands.setTextSelection(6);
    e.commands.formelWerkstattEinfuegen();
    await warten();
    expect(werkstatt()).not.toBeNull();
    knopf(T.abbrechen).click();
    expect(e.getMarkdown()).toBe('Hallo');

    const leer = editorMit('Davor\n\n\n\nDanach');
    leer.commands.setTextSelection(8);
    expect(leer.state.selection.$from.parent.content.size).toBe(0);
    leer.commands.formelWerkstattEinfuegen();
    await warten();
    expect(letztesFeld().optionen.abgesetzt).toBe(true);
    tippen(latexFeld(), 'a = b');
    knopf(T.fertig).click();
    expect(leer.getMarkdown()).toContain('$$\na = b\n$$');
    e.destroy();
    leer.destroy();
  });
});

describe('Bausteine', () => {
  test('Kachel setzt im Feld ein, bei Fokus im LaTeX dort mit Platzhalter; Zuletzt merkt es sich', async () => {
    const e = editorMit('Text $x$ hier');
    const feld = await doppelklick(e);
    thema(T.themenNamen.bruecheWurzeln).click();
    kachel('Bruch').click();
    expect(feld.eingesetzt).toEqual(['\\frac{#@}{#?}']);
    expect(latexFeld().value).toBe(feldSchreibweiseVon('x \\frac{}{}'));
    expect(kachel('Bruch', '.kt-fw-leisten')).toBeDefined();

    tippen(latexFeld(), 'a+');
    latexFeld().focus();
    kachel('Wurzel').click();
    expect(latexFeld().value).toBe('a+\\sqrt{}');
    expect(latexFeld().selectionStart).toBe(8);
    knopf(T.fertig).click();
    expect(e.getMarkdown()).toBe('Text $a+\\sqrt{}$ hier');
    e.destroy();
  });

  test('Suche zeigt Treffer, Enter setzt den ersten ein', async () => {
    const e = editorMit('Text $x$ hier');
    const feld = await doppelklick(e);
    const suche = document.querySelector<HTMLInputElement>('.kt-fw-suche')!;
    tippen(suche, 'größer gleich');
    expect(document.querySelector('.kt-fw-raster .kt-fw-kachel')?.getAttribute('aria-label')).toBe('Größer gleich');
    taste(suche, 'Enter');
    expect(feld.eingesetzt).toEqual(['\\geq']);
    tippen(suche, 'qqqxyz');
    expect(document.querySelector('.kt-fw-raster')?.textContent).toBe(T.keinTreffer);
    // Escape leert zuerst die Suche.
    suche.focus();
    taste(suche, 'Escape');
    expect(suche.value).toBe('');
    expect(werkstatt()).not.toBeNull();
    e.destroy();
  });

  test('Rechtsklick macht eine Kachel zum Favoriten', async () => {
    const e = editorMit('Text $x$ hier');
    await doppelklick(e);
    kachel('Plus').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    expect(kachel('Plus', '.kt-fw-leisten').classList.contains('favorit')).toBe(true);
    expect(document.querySelector('.kt-fw-zustand')?.textContent).toBe(T.favoritAn('Plus'));
    expect(JSON.parse(localStorage.getItem('klartext.formel-werkstatt')!).favoriten).toEqual(['plus']);
    e.destroy();
  });

  test('Tab in der LaTeX-Ansicht: Kürzel ersetzen, dann von Platzhalter zu Platzhalter', async () => {
    const e = editorMit('Text $x$ hier');
    await doppelklick(e);
    const feld = latexFeld();
    tippen(feld, 'x \\in RR');
    expect(taste(feld, 'Tab').defaultPrevented).toBe(true);
    expect(feld.value).toBe('x \\in \\mathbb{R}');
    tippen(feld, 'sum');
    taste(feld, 'Tab');
    expect(feld.value).toBe('\\sum_{}^{}');
    expect(feld.selectionStart).toBe(6);
    taste(feld, 'Tab');
    expect(feld.selectionStart).toBe(9);
    taste(feld, 'Tab', { shiftKey: true });
    expect(feld.selectionStart).toBe(6);
    // Ohne Kürzel und Platzhalter bleibt Tab beim Browser (Fokus weiter).
    tippen(feld, 'x');
    expect(taste(feld, 'Tab').defaultPrevented).toBe(false);
    e.destroy();
  });
});

describe('Nur LaTeX', () => {
  test('unverstandene Befehle sperren das Feld mit Hinweis, die Formel bleibt unverändert', async () => {
    const e = editorMit('Text $\\foo{x}$ hier');
    const vorher = e.getMarkdown();
    const feld = await doppelklick(e);
    expect(feld.gesperrt).toBe(true);
    expect(document.querySelector('.kt-fw-feld-hinweis')?.textContent).toBe(T.nurLatex('\\foo'));
    await warten();
    expect(document.querySelector('.kt-fw-hinweis.fehler')?.textContent).toContain('\\foo');
    knopf(T.fertig).click();
    expect(e.getMarkdown()).toBe(vorher);
    e.destroy();
  });

  test('lässt sich das Feld nicht laden, geht es im LaTeX weiter', async () => {
    stand.ladeFehler = true;
    const e = editorMit('Text $x$ hier');
    await doppelklick(e);
    expect(document.querySelector('.kt-fw-feld-hinweis')?.textContent).toBe(T.ladeFehlerFeld);
    tippen(latexFeld(), 'y');
    thema(T.themenNamen.griechisch).click();
    latexFeld().focus();
    kachel('Alpha').click();
    knopf(T.fertig).click();
    expect(e.getMarkdown()).toBe('Text $y\\alpha$ hier');
    e.destroy();
  });
});

/** Was die Attrappe nach dem Einsetzen schreibt (siehe `formel-werkstatt-attrappe.ts`). */
function feldSchreibweiseVon(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}
