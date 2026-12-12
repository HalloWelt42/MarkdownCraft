/**
 * Speicher beim Öffnen und Schließen: Ein geschlossener Editor lebt nicht weiter. Gezählt werden lebende
 * Objekte (Editor, ProseMirror-Ansicht und jedes Element, das der Editor in die Seite gebracht hat) über `WeakRef` nach
 * erzwungener Speicherbereinigung, nicht Bytes: Die schwanken mit Übersetzung und Last, die Zahl lebender Editoren nicht.
 * Die Speicherbereinigung auf Abruf kommt aus speicher-hilfe.ts.
 *
 * Zwei Halter der Bibliotheken sind erwartet und wachsen nicht mit der Zahl der Durchgänge:
 * - Bis die Ereignisschleife einmal läuft, halten Zeitgeber den Editor: Tiptap meldet "create" in einem Zeitgeber (0 ms),
 *   ProseMirror arbeitet beim Abbau offene DOM-Änderungen in einem Zeitgeber (20 ms) ab. Ein Stapellauf ohne Pause (eine
 *   Schleife, auch viele synchrone Tests einer Datei, zwischen denen vitest keine Zeitgeber laufen lässt) sammelt deshalb
 *   alle Editoren an, bis er die Ereignisschleife freigibt; danach ist alles frei.
 * - prosemirror-history merkt sich die Erweiterungen des zuletzt bearbeiteten Editors (`mustPreserveItems`), bis eine
 *   Änderung in einem anderen ankommt. Gezählt wird deshalb wie in der App mit der nächsten Seite offen und bearbeitet.
 */
import { describe, expect, it, vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf; die Menüs brauchen die Browser-Fassung.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { erstelleEditor } from '../src/editor';
import type { EditorKontext, MarkdownCraftEditor } from '../src/editor/vertrag';
import bloecke from '../src/inhalte/hilfe/bloecke.md?raw';
import formeln from '../src/inhalte/hilfe/formeln-und-code.md?raw';
import diagramme from '../src/inhalte/hilfe/diagramme.md?raw';
import tabellen from '../src/inhalte/hilfe/tabellen.md?raw';
import medien from '../src/inhalte/hilfe/medien.md?raw';
import anleitung from './korpus/Anleitung.md?raw';
import { speicherbereinigung } from './speicher-hilfe';

// jsdom misst keine Layouts; die Menüs brauchen die Rechtecke nur zum Platzieren.
const LEER = { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON: () => ({}) } as DOMRect;
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => LEER;
document.elementFromPoint ??= () => null;

const SEITEN = [bloecke, formeln, diagramme, tabellen, medien, anleitung];
/** Durchgänge je Fall; ein Halter je Öffnen zeigte sich als ebenso viele lebende Editoren. */
const DURCHGAENGE = 8;

function kontext(): EditorKontext {
  return {
    seitenPfad: () => 'Seite.md',
    anhangSpeichern: async () => 'assets/datei',
    anhangSchreiben: async () => {},
    anhangLesen: async () => null,
    anzeigeUrl: async (v) => v,
    seitenSuchen: () => [{ titel: 'Plan', pfad: 'Projekte/Plan.md', ort: 'Projekte' }],
    linkAufSeite: (pfad, anker) => (anker ? `${pfad}#${anker}` : pfad),
    linkOeffnen: () => {},
    seiteAnlegen: async () => null,
    unterseiten: () => [],
    melden: () => {},
    dunkel: () => false,
    zeichnungQuelle: () => '',
  };
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Schwache Verweise auf alles, was ein Durchgang gebaut hat. */
interface Spur {
  editor: WeakRef<object>;
  ansicht: WeakRef<object>;
  elemente: WeakRef<Element>[];
}

type Menue = 'slash' | 'kontextmenue';

/** Ein offener Editor wie in der App (Ziel im Dokument) und was er außerhalb seines Ziels in die Seite gebracht hat. */
interface Offen {
  e: MarkdownCraftEditor;
  ziel: HTMLElement;
  vorher: Set<Element>;
}

function oeffnen(markdown: string): Offen {
  const vorher = new Set(document.body.children);
  const ziel = document.createElement('div');
  document.body.append(ziel);
  const e = erstelleEditor(ziel, markdown, kontext());
  e.markdown();
  return { e, ziel, vorher };
}

/** Wort markieren (Blasenmenü), dann das Slash-Menü in einem neuen Absatz am Ende oder das Kontextmenü öffnen. */
function bedienen({ e }: Offen, menue: Menue): void {
  e.fokus();
  e.tiptap.commands.setTextSelection({ from: 2, to: 6 });
  if (menue === 'slash') {
    e.tiptap.chain().focus('end').insertContent('<p></p>').run();
    e.tiptap.commands.insertContent('/');
  } else {
    expect(e.kontextmenue?.(), 'Kontextmenü geht auf').toBe(true);
  }
}

/** Schließt den Editor mit allem, was noch offen ist; zurück bleiben nur schwache Verweise. */
function schliessen({ e, ziel, vorher }: Offen): Spur {
  const elemente = [ziel, ...ziel.querySelectorAll('*')];
  for (const neu of document.body.children) if (!vorher.has(neu)) elemente.push(neu, ...neu.querySelectorAll('*'));
  const spur = { editor: new WeakRef(e.tiptap), ansicht: new WeakRef(e.tiptap.view), elemente: elemente.map((el) => new WeakRef(el)) };
  e.zerstoeren();
  ziel.remove();
  return spur;
}

/** Öffnen, bedienen und schließen ohne Pause; nichts vom Editor bleibt in einer Variablen dieses Aufrufs stehen. */
function ohnePause(markdown: string): Spur {
  const offen = oeffnen(markdown);
  bedienen(offen, 'slash');
  return schliessen(offen);
}

/** Lässt `menue` offen, während der Editor schließt (Seitenwechsel mitten in der Bedienung). */
async function mitOffenemMenue(markdown: string, menue: Menue): Promise<Spur> {
  const offen = oeffnen(markdown);
  bedienen(offen, menue);
  await pause(10);
  const sichtbar = menue === 'slash' ? '[role="listbox"]' : '.kt-schwebend';
  expect(document.querySelector(sichtbar), `${menue} offen`).not.toBeNull();
  return schliessen(offen);
}

/** Die nächste Seite: offen und bearbeitet, damit prosemirror-history nicht mehr den zuletzt geschlossenen Editor hält. */
function naechsteSeite(): Offen {
  const offen = oeffnen('# Nächste Seite\n\nText\n');
  offen.e.tiptap.chain().focus('end').insertContent('!').run();
  return offen;
}

interface Lebend {
  editoren: number;
  ansichten: number;
  elemente: number;
}

function zaehlen(spuren: Spur[]): Lebend {
  return {
    editoren: spuren.filter((s) => s.editor.deref()).length,
    ansichten: spuren.filter((s) => s.ansicht.deref()).length,
    elemente: spuren.reduce((n, s) => n + s.elemente.filter((r) => r.deref()).length, 0),
  };
}

/** Lässt die Ereignisschleife laufen und bereinigt, bis nichts mehr lebt oder die Frist um ist; liefert den letzten Stand. */
async function nachFreigabe(spuren: Spur[], fristMs = 10000): Promise<Lebend> {
  const ende = Date.now() + fristMs;
  for (;;) {
    await pause(30);
    speicherbereinigung();
    const lebend = zaehlen(spuren);
    if ((!lebend.editoren && !lebend.ansichten && !lebend.elemente) || Date.now() > ende) return lebend;
  }
}

const NICHTS: Lebend = { editoren: 0, ansichten: 0, elemente: 0 };

describe('Speicher beim Öffnen und Schließen', () => {
  it('wie in der App: Seite um Seite mit offenem Menü geschlossen, kein geschlossener Editor lebt weiter', async () => {
    const spuren: Spur[] = [];
    for (let i = 0; i < DURCHGAENGE; i++) spuren.push(await mitOffenemMenue(SEITEN[i % SEITEN.length], i % 2 ? 'kontextmenue' : 'slash'));
    expect(spuren.every((s) => s.elemente.length > 100)).toBe(true);
    const weiter = naechsteSeite();
    expect(await nachFreigabe(spuren)).toEqual(NICHTS);
    schliessen(weiter);
    // Nichts, was ein Editor in die Seite brachte, bleibt dort stehen (Menüs, Griffe, Vorschaukarten, Zeichenreste).
    expect([...document.body.children].map((el) => el.outerHTML.slice(0, 200))).toEqual([]);
  }, 120000);

  it('Stapellauf ohne Pause: frei, sobald die Ereignisschleife läuft', async () => {
    const spuren: Spur[] = [];
    for (let i = 0; i < DURCHGAENGE; i++) spuren.push(ohnePause(SEITEN[i % SEITEN.length]));
    const weiter = naechsteSeite();
    expect(await nachFreigabe(spuren)).toEqual(NICHTS);
    schliessen(weiter);
    expect([...document.body.children].map((el) => el.outerHTML.slice(0, 200))).toEqual([]);
  }, 120000);
});
