/**
 * Vorspann im Verlauf: Der Editor hält den Vorspann als Attribut des Dokuments. Eine Änderung nur am
 * Vorspann (Eigenschaften, Schlagwörter, Symbol) ist ein Schritt im Verlauf, Rückgängig nimmt sie zurück, und der Rest
 * der Datei bleibt Zeichen für Zeichen.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf; die Menüs brauchen die Browser-Fassung.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { undoDepth } from '@tiptap/pm/history';
import { erstelleEditor } from '../src/editor';
import type { MarkdownCraftEditor } from '../src/editor/vertrag';
import { erstelleMarkedKern, MarkdownBruecke, nurVorspannNeu } from '../src/markdown';
import { schlagwoerterSetzen } from '../src/oberflaeche/logik/vorspann';
import { eigenschaftEntfernen } from '../src/markdown/eigenschaften';
import { symbolImVorspannSetzen } from '../src/kern/seitenbaum';
import { sitzung } from '../src/oberflaeche/zustand/sitzung.svelte';
import { textErsetzen } from '../src/oberflaeche/dienste/text';
import { kontext } from './bloecke-hilfe';

const offen: MarkdownCraftEditor[] = [];
afterEach(() => {
  sitzung.editor = null;
  offen.splice(0).forEach((e) => e.zerstoeren());
});

function editor(markdown: string): MarkdownCraftEditor {
  const ziel = document.createElement('div');
  document.body.append(ziel);
  const e = erstelleEditor(ziel, markdown, kontext);
  offen.push(e);
  return e;
}

const zurueck = (e: MarkdownCraftEditor) => e.tiptap.commands.undo();
const wieder = (e: MarkdownCraftEditor) => e.tiptap.commands.redo();

const SEITE = '---\ntitle: Probe   # Titel\nstatus: Entwurf\n---\n# Kopf\n\nText mit *Betonung*.\n';

describe('Vorspann als Attribut des Dokuments', () => {
  it('lädt und schreibt ohne Änderung Byte für Byte', () => {
    for (const text of [SEITE, '\uFEFF---\r\na: 1\r\n---\r\nText\r\n', 'Ohne Vorspann\n', '---\n---\nLeer\n']) {
      expect(editor(text).markdown()).toBe(text);
    }
  });

  it('eine Änderung am Vorspann ist ein Schritt, Rückgängig und Wiederholen', () => {
    const e = editor(SEITE);
    const neu = SEITE.replace('status: Entwurf', 'status: Fertig');
    e.setzeVorspann(nurVorspannNeu(SEITE, neu)!);
    expect(e.markdown()).toBe(neu);
    expect(undoDepth(e.tiptap.state)).toBe(1);
    zurueck(e);
    expect(e.markdown()).toBe(SEITE);
    wieder(e);
    expect(e.markdown()).toBe(neu);
  });

  it('Text und Vorspann wechseln sich im Verlauf ab, jeder Schritt einzeln', () => {
    const e = editor(SEITE);
    e.tiptap.chain().setTextSelection(3).insertContent('X').run();
    const getippt = e.markdown();
    const neu = getippt.replace('status: Entwurf', 'status: Fertig');
    e.setzeVorspann(nurVorspannNeu(getippt, neu)!);
    expect(e.markdown()).toBe(neu);
    zurueck(e);
    expect(e.markdown()).toBe(getippt);
    zurueck(e);
    expect(e.markdown()).toBe(SEITE);
  });

  it('ein neuer Vorspann vor einer Datei mit BOM und CRLF, Rückgängig nimmt ihn wieder weg', () => {
    const text = '\uFEFF# Kopf\r\n\r\nText\r\n';
    const e = editor(text);
    const neu = '\uFEFF---\r\nstatus: neu\r\n---\r\n# Kopf\r\n\r\nText\r\n';
    e.setzeVorspann(nurVorspannNeu(text, neu)!);
    expect(e.markdown()).toBe(neu);
    zurueck(e);
    expect(e.markdown()).toBe(text);
  });

  it('gleicher Vorspann ist kein Schritt', () => {
    const e = editor(SEITE);
    e.setzeVorspann('---\ntitle: Probe   # Titel\nstatus: Entwurf\n---\n');
    expect(undoDepth(e.tiptap.state)).toBe(0);
  });

  it('die Brücke verlangt das Attribut am Wurzelknoten', () => {
    const ohne = new Editor({ element: null, extensions: [StarterKit] });
    expect(() => new MarkdownBruecke({ manager: ohne.markdown!, kern: erstelleMarkedKern(), schema: ohne.schema, rohblock: 'rohblock' })).toThrow(/Vorspann/);
    ohne.destroy();
  });
});

describe('nurVorspannNeu', () => {
  it('liefert den neuen Vorspann, wenn sich nur der Vorspann ändert', () => {
    expect(nurVorspannNeu('---\na: 1\n---\nText', '---\na: 2\n---\nText')).toBe('---\na: 2\n---\n');
    expect(nurVorspannNeu('Text', '---\na: 1\n---\nText')).toBe('---\na: 1\n---\n');
    expect(nurVorspannNeu('---\na: 1\n---\nText', 'Text')).toBe('');
  });

  it('null, wenn sich auch der Rest oder das BOM ändert', () => {
    expect(nurVorspannNeu('---\na: 1\n---\nText', '---\na: 2\n---\nText!')).toBeNull();
    expect(nurVorspannNeu('\uFEFFText', 'Text')).toBeNull();
    // Fällt der erste Vorspann weg, wird eine Trennlinie mit Feldern darunter zum neuen Vorspann: Der Rest ist ein anderer.
    expect(nurVorspannNeu('---\na: 1\n---\n---\nb: 2\n---\nText', '---\nb: 2\n---\nText')).toBeNull();
  });
});

describe('Vorspann nur aus Kommentaren', () => {
  it('bleibt Vorspann: kein Kommentar wird zur Überschrift, Laden und Schreiben Byte für Byte', () => {
    const text = '---\n# bleibt\n\n  # auch\n---\n# Kopf\n\nText.\n';
    const e = editor(text);
    expect(e.markdown()).toBe(text);
    expect(e.tiptap.state.doc.attrs.vorspann).toBe('---\n# bleibt\n\n  # auch\n---\n');
    expect(e.tiptap.state.doc.firstChild?.textContent).toBe('Kopf');
  });

  it('die letzte Eigenschaft entfernen lässt die Kommentare im Vorspann, Rückgängig holt sie zurück', () => {
    const text = '---\n# bleibt\nstatus: offen\n---\n# Kopf\n';
    const e = editor(text);
    sitzung.ansicht = 'bearbeiten';
    sitzung.editor = e;
    textErsetzen(eigenschaftEntfernen(e.markdown(), 'status'));
    expect(e.markdown()).toBe('---\n# bleibt\n---\n# Kopf\n');
    expect(e.tiptap.state.doc.firstChild?.textContent).toBe('Kopf');
    expect(e.tiptap.state.doc.textContent).not.toContain('bleibt');
    expect(undoDepth(e.tiptap.state)).toBe(1);
    zurueck(e);
    expect(e.markdown()).toBe(text);
  });
});

describe('textErsetzen nimmt den Weg über den Verlauf', () => {
  it('Schlagwörter, Symbol und andere Felder lassen sich zurücknehmen', () => {
    const e = editor(SEITE);
    sitzung.ansicht = 'bearbeiten';
    sitzung.editor = e;
    textErsetzen(schlagwoerterSetzen(e.markdown(), ['reise']));
    textErsetzen(symbolImVorspannSetzen(e.markdown(), '🚀')!);
    textErsetzen(e.markdown().replace('status: Entwurf\n', 'status: Entwurf\nseiten: 12\n'));
    expect(e.markdown()).toBe('---\ntitle: Probe   # Titel\nstatus: Entwurf\nseiten: 12\ntags: [reise]\nicon: 🚀\n---\n# Kopf\n\nText mit *Betonung*.\n');
    expect(undoDepth(e.tiptap.state)).toBe(3);
    zurueck(e);
    zurueck(e);
    zurueck(e);
    expect(e.markdown()).toBe(SEITE);
  });

  it('eine Änderung am Text darunter gibt dem Editor neuen Inhalt', () => {
    const e = editor(SEITE);
    sitzung.ansicht = 'bearbeiten';
    sitzung.editor = e;
    textErsetzen(`${SEITE}\nNoch ein Absatz.\n`);
    expect(e.markdown()).toBe(`${SEITE}\nNoch ein Absatz.\n`);
    expect(undoDepth(e.tiptap.state)).toBe(0);
  });
});
