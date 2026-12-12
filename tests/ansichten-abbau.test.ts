/**
 * Abbau der Ansichten: Was eine Ansicht schwebend am Seitenkörper öffnet (Feld des Status, Menüs der
 * Werkzeuge von Diagramm und SVG, Sprachwahl des Codeblocks, Menü einer Wahl in der Medienleiste, Bild im Vollbild,
 * Menüs der Tabellengriffe) oder an document und window anmeldet (Einbettung ohne Netz), räumt sie mit ihrem Abbau
 * ab; ebenso, was am Editor hängt (Einfüge-Raster, Link-Fenster). Sonst bliebe es stehen, bis jemand daneben klickt,
 * und hielte über seine Rückrufe den abgebauten Editor. Die Prüfung aller Ansichten auf allen Wegen steht in
 * abbau-alle-ansichten.test.ts; hier stehen die einzelnen Funde.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf; die Menüs brauchen die Browser-Fassung.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
vi.mock('../src/integration/mermaid/zeichnen', () => ({
  diagrammZeichnen: async () => ({ art: 'grafik', svg: '<svg viewBox="0 0 100 50"><g></g></svg>' }),
}));
import type { Editor } from '@tiptap/core';
import { erstelleEditor } from '../src/editor';
import { schwebendOffen } from '../src/editor/erweiterungen/bloecke/gemeinsam/schwebend';
import { TEXTE_BLOECKE } from '../src/texte/editor-bloecke';
import { GROESSE_TITEL } from '../src/editor/groessenwahl';
import { TEXTE_MEDIEN } from '../src/texte/editor-medien';
import { rasterOeffnen } from '../src/editor/erweiterungen/bloecke/tabelle/raster';
import { linkFensterOeffnen } from '../src/editor/menues/link';
import { kontext, zelleAnsteuern } from './bloecke-hilfe';
import { nochLebend } from './speicher-hilfe';

function knopf(e: Editor, auswahl: string): HTMLElement {
  const gefunden = e.view.dom.querySelector<HTMLElement>(auswahl);
  if (!gefunden) throw new Error(`${auswahl} fehlt`);
  return gefunden;
}

function knotenWaehlen(e: Editor, typ: string): void {
  let stelle = -1;
  e.state.doc.descendants((n, p) => {
    if (stelle < 0 && n.type.name === typ) stelle = p;
    return stelle < 0;
  });
  e.commands.setNodeSelection(stelle);
}

// jsdom misst keine Layouts; das Link-Fenster braucht die Rechtecke der Auswahl nur zum Platzieren.
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => ({ x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON: () => ({}) }) as DOMRect;

const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Spalte der Tabelle über ihren Griff, wie ein Klick darauf (jsdom kennt keine Lage, die den Griff zeigte). */
function spaltenMenue(e: Editor): void {
  zelleAnsteuern(e, 1, 0);
  const griffe = (e.storage as unknown as { ktTabellenGriffe: { ansicht: { menueOeffnen(art: string, anker: HTMLElement, zelle: HTMLElement): void } } })
    .ktTabellenGriffe.ansicht;
  griffe.menueOeffnen('spalte', document.querySelector<HTMLElement>('.kt-tabelle-griff.spalte')!, e.view.dom.querySelector<HTMLElement>('td')!);
}

interface Fall {
  name: string;
  markdown: string;
  oeffnen: (e: Editor) => void | Promise<void>;
  /** Was vor dem Abbau offen am Seitenkörper steht; ohne Angabe ein schwebendes Menü oder Feld. */
  offen?: string | null;
  ohneNetz?: boolean;
}

const FAELLE: Fall[] = [
  { name: 'Feld des Status', markdown: 'A **ALT**<!-- kt:status grau --> B\n', oeffnen: (e) => knotenWaehlen(e, 'status') },
  {
    name: 'Stilmenü des Diagramms',
    markdown: '```mermaid\nflowchart LR\n  A --> B\n```\n',
    oeffnen: (e) => knopf(e, `.kt-diagramm button[aria-label="${TEXTE_BLOECKE.diagramm.stil}"]`).click(),
  },
  {
    name: 'Ausrichtungsmenü des SVG',
    markdown: '```svg\n<svg viewBox="0 0 100 50"></svg>\n```\n',
    oeffnen: (e) => knopf(e, `.kt-svg button[aria-label="${TEXTE_BLOECKE.svg.ausrichtung}"]`).click(),
  },
  { name: 'Sprachwahl des Codeblocks', markdown: '```js\nlet x = 1;\n```\n', oeffnen: (e) => knopf(e, '.kt-code-sprache').click() },
  {
    name: 'Größenwahl der Bildleiste',
    markdown: '![Bild](assets/bild.png)\n',
    oeffnen: (e) => knopf(e, `.kt-medien-leiste button[aria-label="${GROESSE_TITEL}"]`).click(),
  },
  // MEDIEN
  {
    name: 'Größenwahl der Videoleiste',
    markdown: '![Film](assets/film.mp4)\n',
    oeffnen: (e) => {
      knotenWaehlen(e, 'video');
      knopf(e, `.kt-medien-leiste button[aria-label="${GROESSE_TITEL}"]`).click();
    },
  },
  {
    name: 'Größenwahl am Bild im Text',
    markdown: 'Text ![Bild](assets/b.png) Text\n',
    oeffnen: (e) => {
      knotenWaehlen(e, 'bildImText');
      knopf(e, `.kt-medien-leiste button[aria-label="${GROESSE_TITEL}"]`).click();
    },
  },
  {
    name: 'Bild im Vollbild',
    markdown: '![Bild](assets/b.png)\n',
    offen: '.kt-medien-vollbild',
    oeffnen: async (e) => {
      // Die Adresse zum Anzeigen kommt erst nach dem Laden.
      await pause(20);
      knopf(e, `.kt-medien-leiste button[aria-label="${TEXTE_MEDIEN.leiste.vollbild}"]`).click();
    },
  },
  { name: 'Einbettung ohne Netz', markdown: '[Video](https://vimeo.com/76979871 "embed")\n', offen: null, ohneNetz: true, oeffnen: () => pause(20) },
  // TABELLE
  { name: 'Spaltenmenü der Tabellengriffe', markdown: '| A | B |\n| --- | --- |\n| 1 | 2 |\n', oeffnen: spaltenMenue },
  { name: 'Einfüge-Raster für Tabellen', markdown: 'Text\n', offen: '.kt-tabellen-raster', oeffnen: (e) => void rasterOeffnen(e) },
  // MENUES
  {
    name: 'Link-Fenster',
    markdown: 'Ein Wort hier\n',
    offen: '.kt-schwebe-rahmen',
    oeffnen: (e) => {
      e.commands.setTextSelection({ from: 5, to: 9 });
      linkFensterOeffnen(e);
    },
  },
  {
    name: 'Angebot "Seite anlegen" an einem Link ins Leere',
    markdown: '[[Fehlt]]\n',
    offen: '.kt-link-anlegen',
    oeffnen: (e) => {
      const klick = new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true, metaKey: true });
      e.view.dom.querySelector('a')!.dispatchEvent(klick);
    },
  },
];

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

/** Öffnet die Seite, öffnet das Schwebende, baut ab; ohne Verweis im Test, der sonst Seite oder Editor hielte. */
async function oeffnenUndAbbauen(fall: Fall): Promise<WeakRef<object>> {
  if (fall.ohneNetz) vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  const ziel = document.createElement('div');
  document.body.append(ziel);
  const editor = erstelleEditor(ziel, fall.markdown, kontext);
  await fall.oeffnen(editor.tiptap);
  const offen = fall.offen === undefined ? 'body > .kt-block-schwebend' : fall.offen;
  if (offen) expect(document.querySelector(offen), 'offen vor dem Abbau').not.toBeNull();
  const verweis = new WeakRef<object>(editor.tiptap);
  editor.zerstoeren();
  ziel.remove();
  return verweis;
}

describe('Abbau der Ansichten', () => {
  it.each(FAELLE)('$name geht mit dem Abbau zu und hält den Editor nicht', async (fall) => {
    const verweis = await oeffnenUndAbbauen(fall);
    expect([...document.body.children].map((el) => el.className)).toEqual([]);
    expect(schwebendOffen()).toBe(false);
    expect(await nochLebend([verweis])).toBe(0);
  });
});
