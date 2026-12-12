/**
 * Gegenprüfung: Rundlauf der Größenwahl in allen Lagen (Titel mit weiteren Angaben, Alt-Text und Untertitel mit
 * Sonderzeichen, `<img>`, Tabellenzellen als GFM, Spalten, Listen), Rückgängig auch bei schnellen Wahlen,
 * Auswahl per Klick, der als Doppelklick zählt, Griffe an sehr kleinen Medien, Mindestbreite beim Ziehen, Bild im Text
 * (Größenwahl im Absatz, in Liste und Zitat, Textgröße, Rückgängig).
 */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, test, vi } from 'vitest';
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import type { Editor } from '@tiptap/core';
import { editorBauen, kontextAttrappe } from './medien-hilfen';
import { schwebendSchliessen } from '../src/editor/erweiterungen/bloecke/gemeinsam/schwebend';
import { erstelleEditor } from '../src/editor';
import type { MarkdownCraftEditor } from '../src/editor/vertrag';
import { TEXTE_MEDIEN } from '../src/texte/editor-medien';
import { NodeSelection } from '@tiptap/pm/state';
import { BREITE_MIN_PIXEL, breiteNachZug, griffePassen } from '../src/editor/erweiterungen/medien/bedienung/griffe';

const L = TEXTE_MEDIEN.leiste;
const offen: MarkdownCraftEditor[] = [];
let einfach: Editor | null = null;

afterEach(() => {
  schwebendSchliessen();
  einfach?.destroy();
  einfach = null;
  offen.splice(0).forEach((e) => e.zerstoeren());
  document.body.replaceChildren();
});

const voll = () => ({ ...kontextAttrappe(), dunkel: () => false, zeichnungQuelle: () => '' });

/** Der Editor der App: Er schreibt über die Brücke, unveränderte Blöcke bleiben wörtlich. */
function markdowncraft(markdown: string): Editor {
  const ziel = document.createElement('div');
  document.body.append(ziel);
  const e = erstelleEditor(ziel, markdown, voll(), { modus: 'bearbeiten' });
  offen.push(e);
  return e.tiptap;
}

const md = (ed: Editor) => (offen.find((e) => e.tiptap === ed)?.markdown() ?? ed.getMarkdown()).replace(/\s+$/, '');

/** Bilder als Block und im Text (in Tabellenzellen stehen Bilder immer im Text). */
const BILDER = ['bild', 'bildImText'];

/** Wählt das `nr`-te Medium der Typen `typ` (in Reihenfolge des Dokuments) aus und darin die Größe `titel`. */
function waehlen(ed: Editor, titel: string, typ: string | string[] = BILDER, nr = 0): void {
  const typen = [typ].flat();
  const stellen: number[] = [];
  ed.state.doc.descendants((k, p) => {
    if (typen.includes(k.type.name)) stellen.push(p);
  });
  ed.commands.setNodeSelection(stellen[nr]);
  const dom = ed.view.nodeDOM(stellen[nr]) as HTMLElement;
  dom.querySelector<HTMLButtonElement>(`button[aria-label="${L.groesse}"]`)!.click();
  const eintrag = [...document.querySelectorAll<HTMLButtonElement>('.kt-menue .kt-menue-eintrag')].find((e) => e.textContent === titel);
  if (!eintrag) throw new Error(`Eintrag ${titel} fehlt`);
  eintrag.click();
}

function pruefen(quelle: string, titel: string, erwartet: string, editor: (m: string) => Editor = markdowncraft): void {
  const ed = editor(quelle);
  expect(md(ed)).toBe(quelle);
  waehlen(ed, titel);
  expect(md(ed)).toBe(erwartet);
}

describe('Bildtitel', () => {
  test('weitere Angaben, Ausrichtung und Untertitel mit Semikolon bleiben', () => {
    pruefen(
      '![Foto](assets/b.png "width=40; align=right; rahmen=dick; caption=Hafen; Abend")',
      '75 %',
      '![Foto](assets/b.png "width=75; align=right; rahmen=dick; caption=Hafen; Abend")',
    );
  });

  test('Alt-Text mit Klammern und Untertitel mit Anführungszeichen bleiben Zeichen für Zeichen', () => {
    pruefen(
      '![Alt \\[mit\\] Klammer](<assets/mein bild.png> "caption=Ein \\"Zitat\\"")',
      '25 %',
      '![Alt \\[mit\\] Klammer](<assets/mein bild.png> "width=25; caption=Ein \\"Zitat\\"")',
    );
  });

  test('Originalgröße lässt einen Titel ohne weitere Angaben ganz weg', () => {
    pruefen('![Foto](assets/b.png "width=40")', 'Originalgröße', '![Foto](assets/b.png)');
  });
});

describe('<img>', () => {
  test('Pixelbreite mit Titel: eine Wahl schreibt die eigene Schreibweise mit allen Angaben', () => {
    pruefen('<img src="assets/b.png" alt="Foto" width="300" title="align=left; caption=Hafen">', '50 %', '![Foto](assets/b.png "width=50; align=left; caption=Hafen")');
  });

  test('Originalgröße an einem <img> mit Pixelbreite nimmt die Breite heraus', () => {
    pruefen('<img src="assets/b.png" alt="Foto" width="300">', 'Originalgröße', '![Foto](assets/b.png)');
  });
});

describe('Lagen', () => {
  test('in einer GFM-Tabelle bleibt das Bild im Text und die Tabelle GFM', () => {
    const quelle = '| Kopf | Bild |\n| --- | --- |\n| a | ![x](y.png "width=50; caption=a \\| b") |';
    const ed = markdowncraft(quelle);
    expect(md(ed)).toBe(quelle);
  });

  // MarkdownCraft schreibt GFM-Tabellen mit aufgefüllten Spalten; in dieser Form bleibt eine Tabelle bei jeder Änderung gleich.
  // Die Kopfzelle ist breiter als das Bild, die Spalte behält darum ihre Breite.
  test('in einer Tabellenzelle (GFM): Prozent der Zelle, übrige Tabelle Zeichen für Zeichen', () => {
    const quelle = [
      '| Kopf | Bild in der Zelle, breit genug |',
      '| ---- | ------------------------------ |',
      '| Text | ![Zelle](a.png "width=50")     |',
    ].join('\n');
    pruefen(quelle, '100 %', quelle.replace('"width=50")     |', '"width=100")    |'));
  });

  test('in einer Tabellenzelle (GFM): Textgröße nimmt die Breite heraus, die Zelle bleibt eine Zeile', () => {
    const quelle = [
      '| Kopf | Bild in der Zelle, breit genug |',
      '| ---- | ------------------------------ |',
      '| Text | ![Zelle](a.png "width=50")     |',
    ].join('\n');
    pruefen(quelle, 'Textgröße', quelle.replace('![Zelle](a.png "width=50")     |', '![Zelle](a.png)                |'));
  });

  // Eine geänderte Liste schreibt MarkdownCraft ohne Leerzeile zwischen den Punkten (bei jeder Änderung, nicht nur hier);
  // geprüft wird darum die Form, in der MarkdownCraft Listen schreibt.
  test('in einer Liste, als zweiter Block eines Punkts', () => {
    const quelle = '- Punkt eins\n\n  ![Liste](a.png "width=40; align=left")\n- Punkt zwei';
    pruefen(quelle, '25 %', quelle.replace('width=40', 'width=25'));
  });

  test('in einer nummerierten Liste und einem Zitat', () => {
    const quelle = '1. Schritt\n\n   ![Liste](a.png)\n2. Weiter\n\n> Zitat\n>\n> ![Zitat](b.png "width=30")';
    const ed = markdowncraft(quelle);
    expect(md(ed)).toBe(quelle);
    waehlen(ed, '50 %');
    expect(md(ed)).toBe(quelle.replace('![Liste](a.png)', '![Liste](a.png "width=50")'));
    waehlen(ed, '75 %', BILDER, 1);
    expect(md(ed)).toBe(quelle.replace('![Liste](a.png)', '![Liste](a.png "width=50")').replace('width=30', 'width=75'));
  });

  test('in einer Spalte', () => {
    const quelle = '::::spalten gleich\n\n:::spalte\n\n![x](y.png "align=right")\n\n:::\n\n:::spalte\n\nText\n\n:::\n\n::::';
    pruefen(quelle, '50 %', quelle.replace('"align=right"', '"width=50; align=right"'), (m) => {
      einfach = editorBauen(kontextAttrappe());
      document.body.append(einfach.view.dom);
      einfach.commands.setContent(m, { contentType: 'markdown' });
      return einfach;
    });
  });
});

describe('Rückgängig', () => {
  test('mehrere Wahlen nacheinander gehen je einen Schritt zurück, bis zum Anfang', () => {
    const ed = markdowncraft('![Foto](assets/b.png)\n\nText');
    waehlen(ed, '50 %');
    waehlen(ed, '75 %');
    waehlen(ed, 'Originalgröße');
    expect(md(ed)).toBe('![Foto](assets/b.png)\n\nText');
    ed.commands.undo();
    expect(md(ed)).toBe('![Foto](assets/b.png "width=75")\n\nText');
    ed.commands.undo();
    expect(md(ed)).toBe('![Foto](assets/b.png "width=50")\n\nText');
    ed.commands.undo();
    expect(md(ed)).toBe('![Foto](assets/b.png)\n\nText');
    expect(ed.can().undo()).toBe(false);
  });

  test('Video: Rückgängig nach einer Wahl', () => {
    const ed = markdowncraft('![Film](assets/f.mp4 "align=left")\n\nText');
    waehlen(ed, '25 %', 'video');
    expect(md(ed)).toBe('![Film](assets/f.mp4 "width=25; align=left")\n\nText');
    ed.commands.undo();
    expect(md(ed)).toBe('![Film](assets/f.mp4 "align=left")\n\nText');
  });
});

describe('Auswahl per Klick', () => {
  /** Ruft den Doppelklick-Weg von ProseMirror auf, wie ihn ein zweiter Klick binnen 500 ms und 10 Pixeln nimmt. */
  function doppelklick(ed: Editor, typ: string): boolean {
    let pos = -1;
    ed.state.doc.descendants((k, p) => {
      if (k.type.name === typ) pos = p;
    });
    const knoten = ed.state.doc.nodeAt(pos)!;
    const ereignis = new MouseEvent('mousedown', { button: 0 });
    return ed.view.someProp('handleDoubleClickOn', (f) => f(ed.view, pos + 1, knoten, pos, ereignis, true)) ?? false;
  }

  test('ein Klick, den ProseMirror als Doppelklick zählt, wählt ein anderes Medium aus (Video ohne Datei)', () => {
    const ed = markdowncraft('![Rund](assets/rund.png)\n\n![Film](assets/fehlt.mp4)\n\nText');
    ed.commands.setNodeSelection(0);
    expect(doppelklick(ed, 'video')).toBe(true);
    const sel = ed.state.selection;
    expect(sel instanceof NodeSelection && sel.node.type.name).toBe('video');
  });

  test('ist das Medium schon ausgewählt, bleibt der Doppelklick beim Bisherigen (Vollbild, Editor)', () => {
    const ed = markdowncraft('![Film](assets/fehlt.mp4)\n\nText');
    ed.commands.setNodeSelection(0);
    expect(doppelklick(ed, 'video')).toBe(false);
  });

  /** Zweiter Klick eines Doppelklicks auf das Bild `nr` (der erste lag dort, wo `vorher` ausgewählt war). */
  async function zweiterKlick(ed: Editor, nr: number): Promise<boolean> {
    await new Promise((r) => setTimeout(r, 0));
    const bild = ed.view.dom.querySelectorAll<HTMLImageElement>('img.kt-bild-anzeige')[nr];
    bild.dispatchEvent(new MouseEvent('mousedown', { button: 0, detail: 2 }));
    bild.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, button: 0, detail: 2 }));
    const offen = !!document.querySelector('.kt-medien-vollbild');
    document.querySelector('.kt-medien-vollbild')?.remove();
    return offen;
  }

  test('ein Doppelklick, dessen erster Klick auf einem anderen Medium lag, öffnet kein Vollbild (iPad)', async () => {
    const ed = markdowncraft('![Eins](assets/eins.png)\n\n![Zwei](assets/zwei.png)\n\nText');
    ed.commands.setNodeSelection(0);
    expect(await zweiterKlick(ed, 1)).toBe(false);
  });

  test('ein Doppelklick auf das schon ausgewählte Bild öffnet das Vollbild', async () => {
    const ed = markdowncraft('![Eins](assets/eins.png)\n\nText');
    ed.commands.setNodeSelection(0);
    expect(await zweiterKlick(ed, 0)).toBe(true);
  });

  test('beim Lesen wählt ein Doppelklick nichts aus', () => {
    const ed = markdowncraft('![Film](assets/fehlt.mp4)\n\nText');
    ed.setEditable(false);
    expect(doppelklick(ed, 'video')).toBe(false);
  });
});

describe('Sehr kleine Medien', () => {
  test('vier Griffe passen erst, wenn je Seite zwei Griffe mit ihrem Abstand Platz haben, ohne sich zu überlappen', () => {
    // Griff 13 px, Abstand 4 px: 2 x 17 = 34 px.
    expect(griffePassen(34, 34, 13, 4)).toBe(true);
    expect(griffePassen(33, 200, 13, 4)).toBe(false);
    expect(griffePassen(200, 33, 13, 4)).toBe(false);
    expect(griffePassen(16, 16, 13, 4)).toBe(false);
  });

  test('zu klein: ein Griff außen neben der unteren Ecke zur Spaltenmitte, die übrigen ausgeblendet', () => {
    const css = readFileSync('src/editor/erweiterungen/medien/medien.css', 'utf-8');
    expect(css).toMatch(/\.ProseMirror-selectednode > \.kt-griffe-aussen > \.kt-griff-ecke \{ display: none; \}/);
    expect(css).toMatch(/:not\(\[data-ausrichtung='right'\]\) > \.kt-griffe-aussen > \.kt-griff-unten-rechts/);
    expect(css).toMatch(/\[data-ausrichtung='right'\] > \.kt-griffe-aussen > \.kt-griff-unten-links/);
  });

  test('Ziehen endet bei 32 Pixeln, in einer schmalen Zelle also über 5 %', () => {
    expect(BREITE_MIN_PIXEL).toBe(32);
    // Zelle 160 px: 32 px sind 20 %.
    expect(breiteNachZug(80, -500, 'rechts', 'left', 160)).toBe(20);
    // Textbreite 800 px: 5 % (40 px) liegt über 32 px.
    expect(breiteNachZug(400, -500, 'rechts', 'left', 800)).toBe(5);
    // War es schon schmaler (20 px in 800 px), wird es nicht noch schmaler als zu Beginn und nie unter 5 %.
    expect(breiteNachZug(20, -500, 'rechts', 'left', 800)).toBe(5);
  });
});

describe('Bild im Text', () => {
  test('im Absatz: Stufe schreibt width= in den Titel, weitere Angaben bleiben, der Absatz bleibt Zeichen für Zeichen', () => {
    const quelle = 'Vorher ![Logo](assets/l.png "rahmen=dick") und nachher.\n\nNächster Absatz.';
    pruefen(quelle, '25 %', quelle.replace('"rahmen=dick"', '"width=25; rahmen=dick"'));
  });

  test('im Absatz ohne Titel: Stufe legt den Titel an, Textgröße nimmt ihn wieder heraus', () => {
    const quelle = 'Text ![Logo](assets/l.png) Text';
    const ed = markdowncraft(quelle);
    waehlen(ed, '50 %');
    expect(md(ed)).toBe('Text ![Logo](assets/l.png "width=50") Text');
    waehlen(ed, 'Textgröße');
    expect(md(ed)).toBe(quelle);
  });

  test('als erster Block eines Listenpunkts und in einem Zitat', () => {
    const quelle = '- ![Liste](a.png)\n- Punkt zwei\n\n> Zitat mit ![Zitat](b.png "width=30") darin';
    const ed = markdowncraft(quelle);
    expect(md(ed)).toBe(quelle);
    waehlen(ed, '75 %');
    waehlen(ed, '100 %', BILDER, 1);
    expect(md(ed)).toBe('- ![Liste](a.png "width=75")\n- Punkt zwei\n\n> Zitat mit ![Zitat](b.png "width=100") darin');
  });

  test('ohne Angabe in Textgröße, mit Angabe in Prozent des Absatzes; die gewählte Stufe trägt das Häkchen', () => {
    const ed = markdowncraft('Text ![a](a.png) und ![b](b.png "width=50") Text');
    const [ohne, mit] = [...ed.view.dom.querySelectorAll<HTMLElement>('.kt-bild-im-text')];
    expect(ohne.style.width).toBe('');
    expect(ohne.classList.contains('kt-mit-breite')).toBe(false);
    expect(mit.style.width).toBe('50%');
    expect(mit.classList.contains('kt-mit-breite')).toBe(true);
    let stelle = -1;
    ed.state.doc.descendants((k, p) => {
      if (k.attrs.alt === 'b') stelle = p;
    });
    ed.commands.setNodeSelection(stelle);
    mit.querySelector<HTMLButtonElement>(`button[aria-label="${L.groesse}"]`)!.click();
    const aktiv = [...document.querySelectorAll('.kt-menue .kt-menue-eintrag.aktiv')].map((e) => e.textContent);
    expect(aktiv).toEqual(['50 %']);
  });

  test('Rückgängig nimmt eine Wahl in einem Schritt zurück, die Auswahl bleibt am Bild', () => {
    const quelle = 'Text ![Logo](assets/l.png) Text';
    const ed = markdowncraft(quelle);
    waehlen(ed, '50 %');
    const sel = ed.state.selection;
    expect(sel instanceof NodeSelection && sel.node.type.name).toBe('bildImText');
    ed.commands.undo();
    expect(md(ed)).toBe(quelle);
  });

  test('vier Griffe am Rahmen und die Größe in der Leiste, wie beim Block', () => {
    const ed = markdowncraft('Text ![Logo](assets/l.png) Text');
    const dom = ed.view.dom.querySelector<HTMLElement>('.kt-bild-im-text')!;
    expect(dom.querySelectorAll(':scope > .kt-medium-rahmen > .kt-griff-ecke')).toHaveLength(4);
    expect(dom.querySelector(':scope > .kt-medien-leiste button[aria-label="Größe"]')).not.toBeNull();
  });

  test('Auswahl ruhig hinterlegt, nie in der Farbe der Textauswahl', () => {
    const css = readFileSync('src/editor/erweiterungen/medien/medien.css', 'utf-8');
    const regel = css.split('\n').find((z) => z.startsWith('.kt-inhalt .kt-bild-im-text.ProseMirror-selectednode {'));
    expect(regel).toContain('var(--kt-flaeche-hover)');
    expect(regel).not.toContain('--kt-auswahl');
  });
});
