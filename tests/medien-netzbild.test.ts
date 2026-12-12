/**
 * Knopf "Bei der Seite speichern" der Bildleisten: nur an Bildern aus dem Netz, setzt den lokalen Pfad als eigenen
 * Schritt im Verlauf (Alt-Text und Titel bleiben), gesperrt mit Grund, Meldungen für Erfolg, schon Vorhandenes und
 * Fehler, dasselbe im Kontextmenü und am Bild im Text. Die Hülle ist eine Attrappe.
 */
import { afterEach, describe, expect, test, vi } from 'vitest';
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import type { Editor } from '@tiptap/core';
import { NodeSelection } from '@tiptap/pm/state';
import type { NetzbildAnbindung, NetzbildGespeichert } from '../src/editor/vertrag';
import { schwebendSchliessen, type MenueEintrag, type MenueTeil } from '../src/editor/erweiterungen/bloecke/gemeinsam/schwebend';
import { kontextTeile } from '../src/editor/menues/kontextmenue';
import { erstelleEditor } from '../src/editor';
import type { MarkdownCraftEditor } from '../src/editor/vertrag';
import { TEXTE_MEDIEN } from '../src/texte/editor-medien';
import { editorBauen, kontextAttrappe, warten } from './medien-hilfen';

const L = TEXTE_MEDIEN.leiste;
const M = TEXTE_MEDIEN.meldung;
const GRUND = 'Bei der Seite speichern geht nur mit Netz.';
let editor: Editor | null = null;
const offen: MarkdownCraftEditor[] = [];

afterEach(() => {
  schwebendSchliessen();
  editor?.destroy();
  editor = null;
  offen.splice(0).forEach((e) => e.zerstoeren());
  document.body.replaceChildren();
});

interface Attrappe {
  anbindung: NetzbildAnbindung;
  grund: string | null;
  aufrufe: string[];
  antwort: (adresse: string) => Promise<NetzbildGespeichert>;
  melden(): void;
}

function netzbildAttrappe(): Attrappe {
  const rueckrufe = new Set<() => void>();
  const a: Attrappe = {
    grund: null,
    aufrufe: [],
    antwort: async () => ({ verweis: 'assets/foto%20gross.png', schonDa: false }),
    melden: () => rueckrufe.forEach((r) => r()),
    anbindung: {
      gesperrt: () => a.grund,
      beiAenderung: (rueckruf) => {
        rueckrufe.add(rueckruf);
        return () => rueckrufe.delete(rueckruf);
      },
      speichern: (adresse) => {
        a.aufrufe.push(adresse);
        return a.antwort(adresse);
      },
    },
  };
  return a;
}

function laden(markdown: string, netzbild: NetzbildAnbindung | undefined) {
  const kontext = { ...kontextAttrappe(), netzbild };
  editor = editorBauen(kontext);
  document.body.append(editor.view.dom.parentElement ?? editor.view.dom);
  editor.commands.setContent(markdown, { contentType: 'markdown' });
  return { ed: editor, kontext };
}

function netzbildKnopf(wurzel: ParentNode): HTMLButtonElement | null {
  return wurzel.querySelector<HTMLButtonElement>(`button[aria-label="${L.beiSeiteSpeichern}"]`);
}

const md = (ed: Editor) => ed.getMarkdown().trim();
const NETZBILD = '![Foto am See](https://bilder.test/foto.png "Ein Titel")';

describe('Bild als Block', () => {
  test('setzt den lokalen Pfad, Alt-Text und Titel bleiben; Rückgängig stellt die Adresse wieder her', async () => {
    const a = netzbildAttrappe();
    const { ed, kontext } = laden(NETZBILD, a.anbindung);
    ed.commands.setNodeSelection(0);
    const knopf = netzbildKnopf(ed.view.dom)!;
    expect(knopf.hidden).toBe(false);
    expect(knopf.getAttribute('aria-disabled')).toBe('false');
    expect(knopf.title).toBe(L.beiSeiteSpeichern);
    knopf.click();
    await warten();
    expect(a.aufrufe).toEqual(['https://bilder.test/foto.png']);
    expect(md(ed)).toBe('![Foto am See](assets/foto%20gross.png "Ein Titel")');
    expect(kontext.meldungen).toEqual([{ text: M.netzbildGespeichert('assets/foto gross.png'), art: 'erfolg' }]);
    ed.commands.undo();
    expect(md(ed)).toBe(NETZBILD);
    ed.commands.redo();
    expect(md(ed)).toBe('![Foto am See](assets/foto%20gross.png "Ein Titel")');
  });

  test('schon vorhanden: der Pfad gilt, die Meldung sagt es', async () => {
    const a = netzbildAttrappe();
    a.antwort = async () => ({ verweis: 'assets/foto.png', schonDa: true });
    const { ed, kontext } = laden(NETZBILD, a.anbindung);
    ed.commands.setNodeSelection(0);
    netzbildKnopf(ed.view.dom)!.click();
    await warten();
    expect(md(ed)).toBe('![Foto am See](assets/foto.png "Ein Titel")');
    expect(kontext.meldungen).toEqual([{ text: M.netzbildSchonDa('assets/foto.png'), art: 'erfolg' }]);
  });

  test('ein Fehler kommt als Meldung mit dem Satz der Hülle, das Bild bleibt im Netz', async () => {
    const a = netzbildAttrappe();
    const satz = 'Der Server des Bildes antwortet mit Fehler 404. Es wurde nichts geholt.';
    a.antwort = async () => Promise.reject(new Error(satz));
    const { ed, kontext } = laden(NETZBILD, a.anbindung);
    ed.commands.setNodeSelection(0);
    netzbildKnopf(ed.view.dom)!.click();
    await warten();
    expect(md(ed)).toBe(NETZBILD);
    expect(kontext.meldungen).toEqual([{ text: satz, art: 'fehler' }]);
  });

  test('gesperrt: blass, der Grund als Hinweis und als Meldung beim Tippen; frei, sobald die Hülle es meldet', () => {
    const a = netzbildAttrappe();
    a.grund = GRUND;
    const { ed, kontext } = laden(NETZBILD, a.anbindung);
    ed.commands.setNodeSelection(0);
    const knopf = netzbildKnopf(ed.view.dom)!;
    expect(knopf.hidden).toBe(false);
    expect(knopf.classList.contains('gesperrt')).toBe(true);
    expect(knopf.getAttribute('aria-disabled')).toBe('true');
    expect(knopf.title).toBe(GRUND);
    knopf.click();
    expect(a.aufrufe).toEqual([]);
    expect(kontext.meldungen).toEqual([{ text: GRUND, art: 'info' }]);
    a.grund = null;
    a.melden();
    expect(knopf.classList.contains('gesperrt')).toBe(false);
    expect(knopf.title).toBe(L.beiSeiteSpeichern);
  });

  test('während des Speicherns gesperrt, ein zweites Tippen holt nicht noch einmal', async () => {
    const a = netzbildAttrappe();
    let fertig: (wert: NetzbildGespeichert) => void = () => {};
    a.antwort = () => new Promise((r) => (fertig = r));
    const { ed, kontext } = laden(NETZBILD, a.anbindung);
    ed.commands.setNodeSelection(0);
    const knopf = netzbildKnopf(ed.view.dom)!;
    knopf.click();
    expect(knopf.title).toBe(M.netzbildLaeuft);
    knopf.click();
    expect(a.aufrufe).toHaveLength(1);
    expect(kontext.meldungen).toEqual([{ text: M.netzbildLaeuft, art: 'info' }]);
    fertig({ verweis: 'assets/foto.png', schonDa: false });
    await warten();
    expect(knopf.title).toBe(L.beiSeiteSpeichern);
  });

  test('inzwischen ersetzt: das Dokument bleibt, wie es ist', async () => {
    const a = netzbildAttrappe();
    let fertig: (wert: NetzbildGespeichert) => void = () => {};
    a.antwort = () => new Promise((r) => (fertig = r));
    const { ed } = laden(NETZBILD, a.anbindung);
    ed.commands.setNodeSelection(0);
    netzbildKnopf(ed.view.dom)!.click();
    ed.chain().setNodeSelection(0).updateAttributes('bild', { src: 'assets/anders.png' }).run();
    fertig({ verweis: 'assets/foto.png', schonDa: false });
    await warten();
    expect(md(ed)).toContain('(assets/anders.png');
  });

  test('weitergeschrieben, während das Bild kam: die Auswahl bleibt, wo geschrieben wird, und das Bild bleibt stehen', async () => {
    const a = netzbildAttrappe();
    let fertig: (wert: NetzbildGespeichert) => void = () => {};
    a.antwort = () => new Promise((r) => (fertig = r));
    const { ed } = laden(`${NETZBILD}\n\nText danach`, a.anbindung);
    ed.commands.setNodeSelection(0);
    netzbildKnopf(ed.view.dom)!.click();
    const ende = ed.state.doc.content.size - 1;
    ed.commands.setTextSelection(ende);
    fertig({ verweis: 'assets/foto.png', schonDa: false });
    await warten();
    expect(ed.state.selection.from).toBe(ende);
    expect(ed.state.selection.empty).toBe(true);
    ed.commands.insertContent('!');
    expect(md(ed)).toBe('![Foto am See](assets/foto.png "Ein Titel")\n\nText danach!');
  });

  test('noch ausgewählt, wenn das Bild kam: es bleibt ausgewählt, die Leiste bleibt da', async () => {
    const a = netzbildAttrappe();
    const { ed } = laden(`${NETZBILD}\n\nText danach`, a.anbindung);
    ed.commands.setNodeSelection(0);
    netzbildKnopf(ed.view.dom)!.click();
    await warten();
    expect(ed.state.selection).toBeInstanceOf(NodeSelection);
    expect(ed.state.selection.from).toBe(0);
  });

  test('nur an Bildern aus dem Netz und nur mit Anbindung', () => {
    const { ed } = laden('![Foto](assets/b.png)', netzbildAttrappe().anbindung);
    ed.commands.setNodeSelection(0);
    expect(netzbildKnopf(ed.view.dom)!.hidden).toBe(true);
    editor?.destroy();
    const ohne = laden(NETZBILD, undefined).ed;
    ohne.commands.setNodeSelection(0);
    expect(netzbildKnopf(ohne.view.dom)!.hidden).toBe(true);
  });
});

describe('Bild im Text und Kontextmenü', () => {
  test('das Bild im Text speichert genauso', async () => {
    const a = netzbildAttrappe();
    const { ed } = laden('Text ![Logo](https://bilder.test/logo.png "width=50") Text', a.anbindung);
    const knopf = netzbildKnopf(ed.view.dom.querySelector('.kt-bild-im-text')!)!;
    expect(knopf.hidden).toBe(false);
    knopf.click();
    await warten();
    expect(md(ed)).toBe('Text ![Logo](assets/foto%20gross.png "width=50") Text');
  });

  test('im Kontextmenü gesperrt mit demselben Grund als Hinweis', () => {
    const a = netzbildAttrappe();
    a.grund = GRUND;
    const kontext = { ...kontextAttrappe(), netzbild: a.anbindung };
    const ziel = document.createElement('div');
    document.body.append(ziel);
    const e = erstelleEditor(ziel, `${NETZBILD}\n`, kontext, { modus: 'bearbeiten' });
    offen.push(e);
    const dom = e.tiptap.view.nodeDOM(0) as Element;
    const teile = kontextTeile(e.tiptap, kontext, { pos: 0, ziel: dom, finger: false });
    const eintraege = (t: MenueTeil[]): MenueEintrag[] => t.flatMap((x) => (x.art === 'eintrag' ? [x] : x.art === 'gruppe' ? eintraege(x.teile) : []));
    const eintrag = eintraege(teile).find((x) => x.titel === L.beiSeiteSpeichern);
    expect(eintrag).toMatchObject({ gesperrt: true, hinweis: GRUND });
  });
});
