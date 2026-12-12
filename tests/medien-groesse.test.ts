/**
 * Größe der Medien: Wahl in der Leiste (25, 50, 75, 100 %, Originalgröße), Griffe an den vier Ecken,
 * Schreibweise im Bildtitel, `<img width>`, Rückgängig in einem Schritt, Kontextmenü als Gruppe, Video und SVG.
 */
import { afterEach, describe, expect, test, vi } from 'vitest';
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import type { Editor } from '@tiptap/core';
import { editorBauen, kontextAttrappe } from './medien-hilfen';
import { GROESSEN_STUFEN, groessenEintraege, stufeZuPixeln } from '../src/editor/groessenwahl';
import { schwebendSchliessen, type MenueTeil } from '../src/editor/erweiterungen/bloecke/gemeinsam/schwebend';
import { kontextTeile } from '../src/editor/menues/kontextmenue';
import { erstelleEditor } from '../src/editor';
import type { MarkdownCraftEditor } from '../src/editor/vertrag';
import { TEXTE_MEDIEN } from '../src/texte/editor-medien';

const L = TEXTE_MEDIEN.leiste;
let editor: Editor | null = null;
const offen: MarkdownCraftEditor[] = [];

afterEach(() => {
  schwebendSchliessen();
  editor?.destroy();
  editor = null;
  offen.splice(0).forEach((e) => e.zerstoeren());
  document.body.replaceChildren();
});

function laden(markdown: string): Editor {
  editor = editorBauen(kontextAttrappe());
  document.body.append(editor.view.dom.parentElement ?? editor.view.dom);
  editor.commands.setContent(markdown, { contentType: 'markdown' });
  return editor;
}

const md = (ed: Editor) => ed.getMarkdown().trim();

const voll = () => ({ ...kontextAttrappe(), dunkel: () => false, zeichnungQuelle: () => '' });

/** Der Editor der App (Verlauf, Kontextmenü), mit dem Markdown als Anfang ohne Schritt im Verlauf. */
function markdowncraft(markdown: string): MarkdownCraftEditor {
  const ziel = document.createElement('div');
  document.body.append(ziel);
  const e = erstelleEditor(ziel, markdown, voll(), { modus: 'bearbeiten' });
  offen.push(e);
  return e;
}

function knopf(wurzel: ParentNode, titel: string): HTMLButtonElement {
  const gefunden = wurzel.querySelector<HTMLButtonElement>(`button[aria-label="${titel}"]`);
  if (!gefunden) throw new Error(`Knopf ${titel} fehlt`);
  return gefunden;
}

/** Öffnet die Größenwahl am Knopf und liefert die Einträge des Menüs (Text, gewählt). */
function wahlOeffnen(wurzel: ParentNode): HTMLButtonElement[] {
  knopf(wurzel, L.groesse).click();
  return [...document.querySelectorAll<HTMLButtonElement>('.kt-menue .kt-menue-eintrag')];
}

function waehlen(wurzel: ParentNode, titel: string): void {
  const eintrag = wahlOeffnen(wurzel).find((e) => e.textContent === titel);
  if (!eintrag) throw new Error(`Eintrag ${titel} fehlt`);
  eintrag.click();
}

const gewaehlt = (eintraege: HTMLButtonElement[]) => eintraege.filter((e) => e.classList.contains('aktiv')).map((e) => e.textContent);

describe('Größenwahl', () => {
  test('Stufen 25, 50, 75, 100 % und Originalgröße, normal benannt', () => {
    expect(GROESSEN_STUFEN).toEqual([25, 50, 75, 100]);
    const eintraege = groessenEintraege({ aktuell: () => 'ohne', setzen: () => {}, ohneBreite: 'originalgroesse' });
    expect(eintraege.map((e) => e.titel)).toEqual(['25 %', '50 %', '75 %', '100 %', 'Originalgröße']);
    expect(eintraege.filter((e) => e.aktiv).map((e) => e.titel)).toEqual(['Originalgröße']);
    expect(groessenEintraege({ aktuell: () => 100, setzen: () => {}, ohneBreite: null }).map((e) => e.titel)).toEqual(['25 %', '50 %', '75 %', '100 %']);
  });

  test('Pixel einer Stufe werden auf ein Pixel genau erkannt', () => {
    expect(stufeZuPixeln(350, 700)).toBe(50);
    expect(stufeZuPixeln(176, 700)).toBe(25);
    expect(stufeZuPixeln(300, 700)).toBeNull();
    expect(stufeZuPixeln(300, 0)).toBeNull();
  });
});

describe('Bild', () => {
  test('Wahl schreibt die Breite in Prozent in den Titel, Originalgröße nimmt sie heraus', () => {
    const ed = laden('![Foto](assets/b.png "align=left; caption=Hafen")');
    ed.commands.setNodeSelection(0);
    const figur = ed.view.dom.querySelector('figure')!;
    expect(gewaehlt(wahlOeffnen(figur))).toEqual(['Originalgröße']);
    schwebendSchliessen();
    waehlen(figur, '50 %');
    expect(md(ed)).toBe('![Foto](assets/b.png "width=50; align=left; caption=Hafen")');
    expect(figur.querySelector<HTMLElement>('.kt-medium-rahmen')!.style.width).toBe('50%');
    expect(figur.classList.contains('kt-mit-breite')).toBe(true);
    expect(figur.classList.contains('ProseMirror-selectednode')).toBe(true);
    expect(gewaehlt(wahlOeffnen(figur))).toEqual(['50 %']);
    schwebendSchliessen();
    waehlen(figur, 'Originalgröße');
    expect(md(ed)).toBe('![Foto](assets/b.png "align=left; caption=Hafen")');
    expect(figur.querySelector<HTMLElement>('.kt-medium-rahmen')!.style.width).toBe('');
    expect(figur.classList.contains('kt-mit-breite')).toBe(false);
  });

  test('Rückgängig nimmt eine Wahl in einem Schritt zurück', () => {
    const e = markdowncraft('![Foto](assets/b.png "width=60")\n\nText\n');
    e.tiptap.commands.setNodeSelection(0);
    waehlen(e.tiptap.view.dom, '25 %');
    expect(md(e.tiptap)).toBe('![Foto](assets/b.png "width=25")\n\nText');
    e.tiptap.commands.undo();
    expect(md(e.tiptap)).toBe('![Foto](assets/b.png "width=60")\n\nText');
    e.tiptap.commands.redo();
    expect(md(e.tiptap)).toBe('![Foto](assets/b.png "width=25")\n\nText');
  });

  test('`<img width>` in Pixeln: keine Stufe gewählt, eine Wahl schreibt MarkdownCrafts Schreibweise', () => {
    const ed = laden('<img src="assets/b.png" alt="Foto" width="300">');
    ed.commands.setNodeSelection(0);
    expect(gewaehlt(wahlOeffnen(ed.view.dom))).toEqual([]);
    schwebendSchliessen();
    waehlen(ed.view.dom, '75 %');
    expect(md(ed)).toBe('![Foto](assets/b.png "width=75")');
  });

  test('ein Griff an jeder Ecke, beim Lesen ausgeblendet (CSS), Titel normal', () => {
    const ed = laden('![Foto](assets/b.png)');
    const griffe = [...ed.view.dom.querySelectorAll<HTMLElement>('.kt-medien-griff')];
    expect(griffe.map((g) => g.className.match(/kt-griff-(oben|unten)-(links|rechts)/)?.[0])).toEqual([
      'kt-griff-oben-links', 'kt-griff-oben-rechts', 'kt-griff-unten-links', 'kt-griff-unten-rechts',
    ]);
    expect(griffe.every((g) => g.getAttribute('aria-label') === L.groesseZiehen)).toBe(true);
  });

  test('Ziehen an der Ecke misst den Rahmen beim Beginn und speichert erst beim Loslassen', () => {
    const ed = laden('![Foto](assets/b.png "width=50")');
    ed.commands.setNodeSelection(0);
    const figur = ed.view.dom.querySelector<HTMLElement>('figure')!;
    const rahmen = figur.querySelector<HTMLElement>('.kt-medium-rahmen')!;
    const flaeche = (breite: number) => () => ({ width: breite, height: 100, top: 0, left: 0, right: breite, bottom: 100, x: 0, y: 0, toJSON: () => ({}) });
    figur.getBoundingClientRect = flaeche(800);
    rahmen.getBoundingClientRect = flaeche(400);
    const griff = figur.querySelector<HTMLElement>('.kt-griff-unten-rechts')!;
    const zeiger = (art: string, x: number) => new MouseEvent(art, { bubbles: true, button: 0, clientX: x, clientY: 0 });
    griff.dispatchEvent(zeiger('pointerdown', 100));
    griff.dispatchEvent(zeiger('pointermove', 150));
    // Mittig: wächst nach beiden Seiten, 400 + 2 x 50 von 800 = 63 %; die Datei bleibt bis zum Loslassen gleich.
    expect(rahmen.style.width).toBe('63%');
    expect(md(ed)).toBe('![Foto](assets/b.png "width=50")');
    griff.dispatchEvent(zeiger('pointerup', 150));
    expect(md(ed)).toBe('![Foto](assets/b.png "width=63")');
  });

  test('Bild in einer Spalte: Prozent der Spalte, Rundlauf exakt', () => {
    const quelle = '::::spalten gleich\n\n:::spalte\n\n![x](y.png "width=50")\n\n:::\n\n:::spalte\n\nText\n\n:::\n\n::::';
    const ed = laden(quelle);
    expect(md(ed)).toBe(quelle);
    let pos = -1;
    ed.state.doc.descendants((k, p) => {
      if (k.type.name === 'bild') pos = p;
    });
    ed.commands.setNodeSelection(pos);
    waehlen(ed.view.dom.querySelector('figure')!, '100 %');
    expect(md(ed)).toBe(quelle.replace('width=50', 'width=100'));
  });
});

describe('Kontextmenü', () => {
  function titel(teile: MenueTeil[]): string[] {
    return teile.flatMap((t) => (t.art === 'eintrag' ? [t.titel] : t.art === 'gruppe' ? [`[${t.titel}]`, ...titel(t.teile)] : []));
  }

  test('die Größe erscheint als Gruppe mit denselben Stufen', () => {
    const e = markdowncraft('![Bild](a.png "width=75")\n');
    const dom = e.tiptap.view.nodeDOM(0) as Element;
    const teile = kontextTeile(e.tiptap, voll(), { pos: 0, ziel: dom, finger: false });
    const namen = titel(teile);
    const ab = namen.indexOf(`[${L.groesse}]`);
    expect(ab).toBeGreaterThan(-1);
    expect(namen.slice(ab + 1, ab + 6)).toEqual(['25 %', '50 %', '75 %', '100 %', 'Originalgröße']);
  });

  test('am Bild im Text dieselben Stufen, ohne Angabe gilt die Textgröße', () => {
    const e = markdowncraft('Text ![Bild](a.png) Text\n');
    const dom = e.tiptap.view.dom.querySelector('.kt-bild-im-text img')!;
    const teile = kontextTeile(e.tiptap, voll(), { pos: 6, ziel: dom, finger: false });
    const namen = titel(teile);
    const ab = namen.indexOf(`[${L.groesse}]`);
    expect(ab).toBeGreaterThan(-1);
    expect(namen.slice(ab + 1, ab + 6)).toEqual(['25 %', '50 %', '75 %', '100 %', 'Textgröße']);
  });
});

describe('Video', () => {
  test('ohne Breite gilt 100 %, die Wahl schreibt width', () => {
    const ed = laden('![Film](assets/f.mp4)');
    ed.commands.setNodeSelection(0);
    const figur = ed.view.dom.querySelector('figure')!;
    const eintraege = wahlOeffnen(figur);
    expect(eintraege.map((e) => e.textContent)).toEqual(['25 %', '50 %', '75 %', '100 %']);
    expect(gewaehlt(eintraege)).toEqual(['100 %']);
    schwebendSchliessen();
    waehlen(figur, '50 %');
    expect(md(ed)).toBe('![Film](assets/f.mp4 "width=50")');
  });
});

describe('SVG', () => {
  test('dieselbe Wahl in den Werkzeugen; Originalgröße nimmt w= heraus, eine Stufe wird Pixel der Spalte', () => {
    const e = markdowncraft('```svg w=300 align=left\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 60"><rect width="120" height="60"/></svg>\n```\n');
    const block = e.tiptap.view.dom.querySelector<HTMLElement>('.kt-svg')!;
    const grafik = block.querySelector<HTMLElement>('.kt-quelltext-grafik')!;
    grafik.getBoundingClientRect = () => ({ width: 640, height: 100, top: 0, left: 0, right: 640, bottom: 100, x: 0, y: 0, toJSON: () => ({}) });
    waehlen(block, '50 %');
    expect(md(e.tiptap).split('\n')[0]).toBe('```svg w=320 align=left');
    expect(gewaehlt(wahlOeffnen(block))).toEqual(['50 %']);
    schwebendSchliessen();
    waehlen(block, 'Originalgröße');
    expect(md(e.tiptap).split('\n')[0]).toBe('```svg align=left');
  });
});
