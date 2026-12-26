/**
 * Textstellen aus BücherFreunde: Lesen der Antwort, Eintrag im Menü "/", Zitat mit Link in der Seite und im
 * Markdown, Suchdialog mit Mehrfachwahl über mehrere Suchen.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { flushSync, mount, tick, unmount } from 'svelte';
import { erstelleEditor } from '../src/editor';
import type { EditorKontext, MarkdownCraftEditor } from '../src/editor/vertrag';
import { eintraegeAn } from '../src/editor/menues/slash';
import { quelleVon, textstelleAus, type Textstelle } from '../src/kern/textstellen';
import { AnbindungsFehler, anbindungen } from '../src/kern/anbindungen.svelte';
import TextstellenWahl from '../src/oberflaeche/dialoge/TextstellenWahl.svelte';
import { kontextAttrappe } from './medien-hilfen';

const DEICH: Textstelle = { id: 1, text: 'Ein Deich ist * stark.\n\nZweiter Absatz.', buch: 'Wolken [neu]', autor: '', ort: 'Seite 47', adresse: 'https://buch.example.org/book/3/read?page=47', farbe: '#ffee58', name: '', notiz: 'Für den Vortrag' };
const SCHAF: Textstelle = { ...DEICH, id: 2, text: 'Schafe treten den Boden fest.', ort: '', adresse: 'https://buch.example.org/book/3/read?cfi=epubcfi%28%2F6%29' };
const MARKDOWN = '> Ein Deich ist \\* stark.\n>\n> Zweiter Absatz.\n>\n> [Wolken \\[neu\\], Seite 47](https://buch.example.org/book/3/read?page=47)';

const warten = (ms: number) => new Promise((r) => setTimeout(r, ms));

let offen: (() => void)[] = [];
afterEach(() => {
  for (const zu of offen.splice(0)) zu();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('Antwort des Dienstes', () => {
  it('nimmt nur Stellen mit Text und Adresse, die Farbe nur als Farbwert', () => {
    expect(textstelleAus({ ...DEICH, farbe: 'red;x:y' })).toMatchObject({ id: 1, farbe: null });
    expect(textstelleAus({ ...DEICH, text: ' ' })).toBeNull();
    expect(textstelleAus({ ...DEICH, adresse: 'javascript:alert(1)' })).toBeNull();
    expect([quelleVon(DEICH), quelleVon(SCHAF)]).toEqual(['Wolken [neu], Seite 47', 'Wolken [neu]']);
  });
});

function editorMit(markdown: string, textstellen?: EditorKontext['textstellen']): MarkdownCraftEditor {
  const element = document.body.appendChild(document.createElement('div'));
  const editor = erstelleEditor(element, markdown, { ...kontextAttrappe(), textstellen });
  offen.push(() => editor.zerstoeren());
  return editor;
}

describe('Eintrag im Menü "/"', () => {
  const eintrag = (e: MarkdownCraftEditor) => eintraegeAn(e.tiptap.storage.ktSlash.eintraege, e.tiptap.state).find((s) => s.id === 'medien-textstelle');

  it('steht nur da, solange BücherFreunde erreichbar ist', () => {
    let bereit = false;
    const e = editorMit('Text', { bereit: () => bereit, waehlen: async () => null });
    expect(eintrag(e)).toBeUndefined();
    bereit = true;
    expect(eintrag(e)?.titel).toBe('Textstelle aus einem Buch');
    expect(eintrag(editorMit('Text'))).toBeUndefined();
  });

  it('setzt je Stelle ein Zitat an die mitgewanderte Stelle, und es liest sich unverändert wieder', async () => {
    let antworten: (w: Textstelle[] | null) => void = () => {};
    const e = editorMit('Oben\n\n/text\n\nUnten', { bereit: () => true, waehlen: () => new Promise((r) => (antworten = r)) });
    eintrag(e)!.ausfuehren(e.tiptap, { from: 7, to: 12 });
    e.tiptap.commands.insertContentAt(1, 'Ganz ');
    antworten([DEICH, SCHAF]);
    await warten(10);
    const markdown = e.markdown();
    expect(markdown).toContain(`Ganz Oben\n\n${MARKDOWN}\n\n> Schafe`);
    expect(markdown.trimEnd().endsWith('Unten')).toBe(true);
    expect(editorMit(markdown).markdown()).toBe(markdown);
  });
});

describe('Dialog', () => {
  async function dialog(antwort: (w: Textstelle[] | null) => void) {
    const ziel = document.body.appendChild(document.createElement('div'));
    const k = mount(TextstellenWahl, { target: ziel, props: { antwort } });
    offen.push(() => void unmount(k));
    await warten(10);
    flushSync();
  }
  const felder = () => [...document.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')];
  const haupttaste = () => document.querySelector<HTMLButtonElement>('.kt-knopf.primaer')!;

  it('zeigt zuerst die neuesten, merkt Angekreuztes über Suchen hinweg und fügt in dieser Reihenfolge ein', async () => {
    const suche = vi.spyOn(anbindungen, 'textstellenSuchen').mockImplementation(async (q) => (q ? [SCHAF] : [DEICH, SCHAF]));
    const antwort = vi.fn();
    await dialog(antwort);
    expect(suche).toHaveBeenCalledWith('', expect.anything());
    expect(felder()).toHaveLength(2);
    expect(haupttaste().disabled).toBe(true);
    felder()[0].click();
    const feld = document.querySelector<HTMLInputElement>('input[type="search"]')!;
    feld.value = 'Schafe';
    feld.dispatchEvent(new Event('input', { bubbles: true }));
    await warten(320);
    flushSync();
    expect(felder()).toHaveLength(1);
    felder()[0].click();
    await tick();
    expect(haupttaste().textContent).toBe('2 einfügen');
    feld.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(antwort).toHaveBeenCalledWith([DEICH, SCHAF]);
  });

  it('nennt den Grund, wenn BücherFreunde nicht antwortet', async () => {
    vi.spyOn(anbindungen, 'textstellenSuchen').mockRejectedValue(new AnbindungsFehler('BücherFreunde ist nicht erreichbar.', 503));
    await dialog(() => {});
    expect(document.querySelector('[role="alert"]')?.textContent).toBe('BücherFreunde ist nicht erreichbar.');
  });
});
