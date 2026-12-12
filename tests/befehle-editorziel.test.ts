/**
 * Ziel der Editor-Befehle aus Menü und Schnellsuche (`editorZiel` in `oberflaeche/befehle.ts`): Ein Befehl
 * ändert den Text der Seite nur, wenn der Editor den Fokus hat oder die Schnellsuche aus ihm heraus offen ist. Schreibt
 * jemand gerade in einem anderen Feld, bleibt der Text unberührt.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { ausfuehren, registrieren } from '../src/kern/befehle';
import { erstelleEditor } from '../src/editor';
import type { EditorKontext, MarkdownCraftEditor } from '../src/editor/vertrag';
import { huellenBefehle, paletteOeffnen } from '../src/oberflaeche/befehle';
import { sitzung } from '../src/oberflaeche/zustand/sitzung.svelte';

const kontext: EditorKontext = {
  seitenPfad: () => 'Seite.md',
  anhangSpeichern: async () => 'assets/datei',
  anhangSchreiben: async () => {},
  anhangLesen: async () => null,
  anzeigeUrl: async (v) => v,
  seitenSuchen: () => [],
  linkAufSeite: (pfad) => pfad,
  linkOeffnen: () => {},
  seiteAnlegen: async () => null,
  unterseiten: () => [],
  melden: () => {},
  dunkel: () => false,
  zeichnungQuelle: () => '',
};

// jsdom kennt keine Maße von Textbereichen; der Editor rollt nach einem Befehl zur Schreibmarke.
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect();

const UEBERSCHRIFT = 'format.block.ueberschrift1';

let editor: MarkdownCraftEditor | null = null;
let abmelden: (() => void) | null = null;

function mitEditor(markdown: string): MarkdownCraftEditor {
  const ziel = document.createElement('div');
  document.body.append(ziel);
  editor = erstelleEditor(ziel, markdown, kontext, { modus: 'bearbeiten' });
  sitzung.editor = editor;
  return editor;
}

/** Ein anderes Feld der Oberfläche (Suchfeld, Titel, Dialog) mit dem Fokus. */
function anderesFeld(): HTMLInputElement {
  const feld = document.createElement('input');
  document.body.append(feld);
  feld.focus();
  return feld;
}

const text = (e: MarkdownCraftEditor) => e.tiptap.getMarkdown().trim();

beforeEach(() => {
  sitzung.ansicht = 'bearbeiten';
  sitzung.palette = null;
  abmelden = registrieren(...huellenBefehle());
});

afterEach(() => {
  abmelden?.();
  sitzung.palette = null;
  sitzung.editor = null;
  editor?.zerstoeren();
  editor = null;
  document.body.replaceChildren();
});

describe('Befehle des Editors aus Menü und Schnellsuche', () => {
  it('ändern den Text nicht, während ein anderes Feld den Fokus hat', () => {
    const e = mitEditor('Absatz\n');
    const feld = anderesFeld();
    expect(document.activeElement).toBe(feld);
    expect(ausfuehren(UEBERSCHRIFT)).toBe(false);
    expect(text(e)).toBe('Absatz');
  });

  it('Gegenprobe: mit dem Fokus im Editor wirkt derselbe Befehl', () => {
    const e = mitEditor('Absatz\n');
    e.tiptap.view.focus();
    expect(e.tiptap.view.hasFocus()).toBe(true);
    expect(ausfuehren(UEBERSCHRIFT)).toBe(true);
    expect(text(e)).toBe('# Absatz');
  });

  it('aus der Schnellsuche wirkt er nur, wenn sie aus dem Editor heraus geöffnet wurde', () => {
    const e = mitEditor('Absatz\n');
    anderesFeld();
    paletteOeffnen('befehle');
    expect(sitzung.palette?.ausEditor).toBe(false);
    expect(ausfuehren(UEBERSCHRIFT)).toBe(false);
    expect(text(e)).toBe('Absatz');

    e.tiptap.view.focus();
    paletteOeffnen('befehle');
    expect(sitzung.palette?.ausEditor).toBe(true);
    // Das Eingabefeld der Schnellsuche hat jetzt den Fokus; der Befehl gilt trotzdem dem Editor, aus dem sie kam.
    anderesFeld();
    expect(ausfuehren(UEBERSCHRIFT)).toBe(true);
    expect(text(e)).toBe('# Absatz');
  });
});
