/**
 * Tastatur am iPhone: passende Tastatur je Feld (jedes Eingabefeld der App hat ein Profil), Fokuswache
 * (Tippen auf Menüs und Griffe holt die Tastatur nicht, Tippen in den Text schon), Erkennen der offenen
 * Bildschirmtastatur samt Schwelle für die angeschlossene Tastatur, Wählen statt Tippen in Dialogen.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { erstelleEditor } from '../src/editor';
import type { EditorKontext, MarkdownCraftEditor } from '../src/editor/vertrag';
import { TASTATUREN, tastaturAttribute, tastaturSetzen } from '../src/kern/tastaturart';
import { FOKUSWACHE_NACHLAUF_MS, fokuswacheAnbinden, trifftText } from '../src/editor/menues/fokuswache';
import { anzeige } from '../src/oberflaeche/zustand/anzeige.svelte';
import { fokusFeld, schreibmarkeZeigen, tastatur, TASTATUR_VORGABEN, tastaturWeg } from '../src/oberflaeche/zustand/tastatur.svelte';

const kontext: EditorKontext = {
  seitenPfad: () => 'Seite.md', anhangSpeichern: async () => '', anhangSchreiben: async () => {}, anhangLesen: async () => null,
  anzeigeUrl: async (v) => v, seitenSuchen: () => [], linkAufSeite: (p) => p, linkOeffnen: () => {}, seiteAnlegen: async () => null,
  unterseiten: () => [], melden: () => {}, dunkel: () => false, zeichnungQuelle: () => '',
};

const offen: MarkdownCraftEditor[] = [];
afterEach(() => {
  offen.splice(0).forEach((e) => e.zerstoeren());
  document.body.replaceChildren();
  anzeige.beruehrung = false;
  anzeige.tastatur = 0;
  tastatur.feld = null;
});

function editor(markdown: string): MarkdownCraftEditor {
  const inhalt = document.createElement('div');
  inhalt.id = 'inhalt';
  const ziel = document.createElement('div');
  inhalt.append(ziel);
  document.body.append(inhalt);
  const e = erstelleEditor(ziel, markdown, kontext);
  offen.push(e);
  return e;
}

function finger(ziel: EventTarget, art: 'pointerdown' | 'pointerup'): void {
  const e = new MouseEvent(art, { bubbles: true, cancelable: true });
  Object.defineProperty(e, 'pointerType', { value: 'touch' });
  ziel.dispatchEvent(e);
}

/** Alle Dateien unter `ordner` mit einer der Endungen. */
function dateien(ordner: string, endungen: string[]): string[] {
  return readdirSync(ordner).flatMap((name) => {
    const pfad = join(ordner, name);
    if (statSync(pfad).isDirectory()) return dateien(pfad, endungen);
    return endungen.some((e) => name.endsWith(e)) ? [pfad] : [];
  });
}

describe('Passende Tastatur je Feld', () => {
  it('Profile: Suche ohne Korrektur mit Suchtaste, Adresse mit Adresstastatur, Text mit Korrektur', () => {
    expect(tastaturAttribute('suche')).toMatchObject({ inputmode: 'search', enterkeyhint: 'search', autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false' });
    expect(tastaturAttribute('adresse')).toMatchObject({ inputmode: 'url', autocapitalize: 'off', autocorrect: 'off' });
    expect(tastaturAttribute('fliesstext')).toMatchObject({ autocapitalize: 'sentences', autocorrect: 'on', spellcheck: 'true', enterkeyhint: 'enter' });
    expect(tastaturAttribute('kennung')).toMatchObject({ autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false' });
    // Gegenprobe: Kein Profil schaltet die Korrektur ein, ohne auch die Rechtschreibprüfung einzuschalten.
    for (const p of Object.values(TASTATUREN)) expect(p.autocorrect === 'on').toBe(p.spellcheck);
  });

  it('tastaturSetzen schreibt die Attribute ans Feld', () => {
    const feld = document.createElement('input');
    tastaturSetzen(feld, 'name');
    expect(feld.getAttribute('enterkeyhint')).toBe('done');
    expect(feld.getAttribute('autocorrect')).toBe('off');
  });

  it('der Editor bekommt die Tastatur für Fließtext', () => {
    const e = editor('Text\n');
    expect(e.tiptap.view.dom.getAttribute('autocapitalize')).toBe('sentences');
    expect(e.tiptap.view.dom.getAttribute('enterkeyhint')).toBe('enter');
  });

  it('jedes Texteingabefeld der App hat ein Profil (Abdeckung)', () => {
    const fehlend: string[] = [];
    for (const datei of dateien('src', ['.svelte'])) {
      const text = readFileSync(datei, 'utf-8');
      for (const treffer of text.matchAll(/<(input|textarea)\b[^>]*>/gs)) {
        if (/type="(file|range|checkbox|radio|hidden|color)"/.test(treffer[0])) continue;
        if (!treffer[0].includes('use:tastatur=')) fehlend.push(`${datei}: ${treffer[0].slice(0, 60)}`);
        // Kennwörter: der Schlüsselbund des Geräts bietet sie nur mit passendem autocomplete an.
        if (treffer[0].includes('type="password"') && !/autocomplete="(current|new)-password"/.test(treffer[0])) {
          fehlend.push(`${datei}: Kennwortfeld ohne autocomplete current-password/new-password`);
        }
      }
    }
    // Felder aus TypeScript: so viele tastaturSetzen wie gebaute Felder (ohne Dateiwahl). Der Prüfstand der
    // Handschrift ist ein Entwicklungswerkzeug ohne Bildschirmtastatur.
    for (const datei of dateien('src', ['.ts']).filter((d) => !d.includes('pruefstand'))) {
      const text = readFileSync(datei, 'utf-8');
      // Ein Feld, das je nach Fall Zeile oder Textfläche ist (`? element(...) : element(...)`), zählt einmal.
      const felder = [...text.matchAll(/element\('(input|textarea)'/g)].length - [...text.matchAll(/^\s*: element\('(input|textarea)'/gm)].length;
      const gesetzt = [...text.matchAll(/tastaturSetzen\(/g)].length;
      if (felder > gesetzt) fehlend.push(`${datei}: ${felder} Felder, ${gesetzt} mit Tastatur`);
    }
    expect(fehlend).toEqual([]);
  });

  it('Gegenprobe: die Abdeckung erkennt ein Feld ohne Profil', () => {
    const feld = '<input class="kt-eingabe" bind:value={x} />';
    expect([...feld.matchAll(/<(input|textarea)\b[^>]*>/gs)].filter((t) => !t[0].includes('use:tastatur='))).toHaveLength(1);
  });
});

describe('Fokuswache: Tippen auf Bedienelemente holt die Tastatur nicht', () => {
  it('Finger auf einem Menü ohne Fokus im Editor: Fokussieren bleibt bis kurz nach dem Loslassen aus', async () => {
    const e = editor('Text\n');
    const { view } = e.tiptap;
    const menue = document.createElement('button');
    document.body.append(menue);
    finger(menue, 'pointerdown');
    view.focus();
    expect(view.hasFocus()).toBe(false);
    finger(menue, 'pointerup');
    e.tiptap.commands.focus();
    view.focus();
    expect(view.hasFocus()).toBe(false);
    await new Promise((r) => setTimeout(r, FOKUSWACHE_NACHLAUF_MS + 30));
    view.focus();
    expect(view.hasFocus()).toBe(true);
  });

  it('eine eigene Uhr bestimmt den Nachlauf; die Abmeldung stellt das Fokussieren wieder her', () => {
    const view = { dom: document.createElement('div'), focus: vi.fn(), hasFocus: () => false } as unknown as Parameters<typeof fokuswacheAnbinden>[0];
    document.body.append(view.dom);
    let uhr = 0;
    const echt = view.focus;
    const ab = fokuswacheAnbinden(view, () => uhr);
    finger(document.body, 'pointerdown');
    finger(document.body, 'pointerup');
    uhr = FOKUSWACHE_NACHLAUF_MS - 1;
    view.focus();
    expect(echt).not.toHaveBeenCalled();
    uhr = FOKUSWACHE_NACHLAUF_MS + 1;
    view.focus();
    expect(echt).toHaveBeenCalledTimes(1);
    ab();
    expect(view.focus).toBe(echt);
  });

  it('Tippen in den Text gleich nach einem Menü fokussiert sofort (kein Nachlauf)', () => {
    const e = editor('Text\n');
    const { view } = e.tiptap;
    const menue = document.createElement('button');
    document.body.append(menue);
    finger(menue, 'pointerdown');
    finger(menue, 'pointerup');
    const absatz = view.dom.querySelector('p')!;
    finger(absatz, 'pointerdown');
    view.focus();
    expect(view.hasFocus()).toBe(true);
  });

  it('Gegenprobe: Finger in den Text darf fokussieren, ebenso die Maus', () => {
    const e = editor('Text\n');
    const { view } = e.tiptap;
    const absatz = view.dom.querySelector('p')!;
    expect(trifftText(view, absatz)).toBe(true);
    finger(absatz, 'pointerdown');
    view.focus();
    expect(view.hasFocus()).toBe(true);
    finger(absatz, 'pointerup');
  });

  it('Inseln im Text (Bild, Kästchen) zählen nicht als Text', () => {
    const e = editor('Text\n');
    const insel = document.createElement('span');
    insel.setAttribute('contenteditable', 'false');
    e.tiptap.view.dom.querySelector('p')!.append(insel);
    expect(trifftText(e.tiptap.view, insel)).toBe(false);
  });
});

describe('Bildschirmtastatur erkennen', () => {
  it('offen erst ab der Schwelle und nur mit dem Finger; schlank nur mit Fokus im Inhalt', () => {
    anzeige.beruehrung = true;
    anzeige.tastatur = TASTATUR_VORGABEN.mindestHoehePx - 1;
    expect(tastatur.offen).toBe(false);
    anzeige.tastatur = 300;
    expect(tastatur.offen).toBe(true);
    expect(tastatur.schlank).toBe(false);
    tastatur.feld = 'editor';
    expect(tastatur.schlank).toBe(true);
    // Gegenprobe: Maus und Fenster, das nur kleiner ist, sind keine Bildschirmtastatur.
    anzeige.beruehrung = false;
    expect(tastatur.schlank).toBe(false);
  });

  it('fokusFeld unterscheidet Editor, andere Felder im Inhalt und alles außerhalb', () => {
    const e = editor('Text\n');
    const titel = document.createElement('textarea');
    document.getElementById('inhalt')!.prepend(titel);
    const aussen = document.createElement('input');
    document.body.append(aussen);
    expect(fokusFeld(e.tiptap.view.dom, e.tiptap.view.dom)).toBe('editor');
    expect(fokusFeld(titel, e.tiptap.view.dom)).toBe('anderes');
    expect(fokusFeld(aussen, e.tiptap.view.dom)).toBeNull();
  });

  it('Tastatur ausblenden nimmt den Fokus aus dem Feld', () => {
    const feld = document.createElement('input');
    document.body.append(feld);
    feld.focus();
    tastaturWeg();
    expect(document.activeElement).not.toBe(feld);
  });

  it('schreibmarkeZeigen rollt um genau so viel, dass die Schreibmarke über der Unterkante steht', () => {
    const e = editor('Text\n');
    const inhalt = document.getElementById('inhalt')!;
    inhalt.getBoundingClientRect = () => ({ top: 0, bottom: 300, left: 0, right: 300, width: 300, height: 300, x: 0, y: 0, toJSON: () => ({}) });
    const bereich = document.createRange();
    bereich.setStart(e.tiptap.view.dom.querySelector('p')!.firstChild!, 1);
    bereich.getClientRects = () => [{ top: 400, bottom: 420 }] as unknown as DOMRectList;
    document.getSelection()!.removeAllRanges();
    document.getSelection()!.addRange(bereich);
    vi.spyOn(document.getSelection()!, 'getRangeAt').mockReturnValue(bereich);
    schreibmarkeZeigen(16);
    expect(inhalt.scrollTop).toBe(136);
  });
});

describe('Wählen statt Tippen in Dialogen', () => {
  it('Filterfelder über Listen sind als Filter markiert, der Dialog öffnet sie am Finger nicht', () => {
    for (const datei of ['src/oberflaeche/dialoge/VerschiebenDialog.svelte', 'src/oberflaeche/dialoge/KuerzelListe.svelte', 'src/oberflaeche/dialoge/BegriffDialog.svelte']) {
      expect(readFileSync(datei, 'utf-8'), datei).toMatch(/data-anfang=(\{[^}]*'filter'[^}]*\}|"filter")/);
    }
    expect(readFileSync('src/oberflaeche/bausteine/Dialog.svelte', 'utf-8')).toContain("anfang?.dataset.anfang === 'filter' && anzeige.beruehrung");
  });
});
