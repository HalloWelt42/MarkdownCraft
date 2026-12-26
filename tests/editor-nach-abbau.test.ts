/**
 * Editor nach dem Abbau: Nach `zerstoeren` wirft keine Methode der Schnittstelle, und keine ändert etwas.
 * Eine Ausnahme im Abbau bräche den Aufbau der nächsten Seite ab (so entstand). Der Test ruft jede Methode der
 * Umsetzung auf; eine neue Methode ohne Eintrag hier oder in `NACH_DEM_ABBAU` lässt ihn scheitern.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf; das Link-Fenster braucht die Browser-Fassung.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { erstelleEditor } from '../src/editor';
import { flushSync } from 'svelte';
import { LIEST_WEITER, NACH_DEM_ABBAU, type EditorMethode } from '../src/editor/nach-abbau';
import { linkFensterOeffnen } from '../src/editor/menues/link';
import { beimAbbau, editorSignal } from '../src/editor/abbau';
import { eingabeAnmelden } from '../src/editor/eingaben';
import type { EditorKontext, MarkdownCraftEditor } from '../src/editor/vertrag';
import { kontext } from './bloecke-hilfe';

// jsdom misst keine Layouts; die Menüs brauchen die Rechtecke nur zum Platzieren.
const LEER = { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON: () => ({}) } as DOMRect;
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => LEER;

const TEXT = '---\ntitel: Probe\n---\n\n# Eins\n\nEin Wort hier und [Link](https://beispiel.de).\n\n## Zwei\n\nNoch ein Absatz.\n';

/** Je Methode der Schnittstelle ein Aufruf mit gültigen Werten; der Typ verlangt jede, auch die freiwilligen. */
const AUFRUFE: { [K in EditorMethode]: (e: MarkdownCraftEditor) => unknown } = {
  markdown: (e) => e.markdown(),
  setzeMarkdown: (e) => e.setzeMarkdown('Ganz neu'),
  setzeVorspann: (e) => e.setzeVorspann('---\ntitel: Anders\n---\n'),
  inhaltErsetzen: (e) => e.inhaltErsetzen?.('Übersetzt'),
  vorlesetext: (e) => e.vorlesetext?.(),
  mitlesen: (e) => e.mitlesen?.({ anfang: 1, von: 1, bis: 4 }, true),
  geaendert: (e) => e.geaendert(),
  alsGespeichertMarkieren: (e) => e.alsGespeichertMarkieren(),
  setzeModus: (e) => e.setzeModus('lesen'),
  gliederung: (e) => e.gliederung(),
  springeZu: (e) => e.springeZu('zwei'),
  blockAlsMarkdown: (e) => e.blockAlsMarkdown?.(3),
  linkVorschau: (e) => e.linkVorschau?.(),
  linkVorschauSchalten: (e) => e.linkVorschauSchalten?.(true),
  klappStand: (e) => e.klappStand?.(),
  kontextmenue: (e) => e.kontextmenue?.(),
  alleKlappen: (e) => e.alleKlappen?.(true),
  weitersuchen: (e) => e.weitersuchen?.(1),
  setzeTastatur: (e) => e.setzeTastatur?.('keine'),
  setzeFokus: (e) => e.setzeFokus?.(true),
  textEinfuegen: (e) => e.textEinfuegen?.(() => ({ text: 'dazu', ersetzt: 0 })),
  absatz: (e) => e.absatz?.(),
  linkZiehen: (e) => e.linkZiehen?.({ titel: 'Ziel', pfad: 'Ziel.md', handschrift: false }),
  kommentareSetzen: (e) => e.kommentareSetzen?.([{ id: 'k1', anker: { zitat: 'Wort', vorher: 'Ein ', nachher: ' hier', stelle: 0 }, erledigt: false }]),
  kommentarStellen: (e) => e.kommentarStellen?.(),
  kommentarAnker: (e) => e.kommentarAnker?.(),
  kommentarZeigen: (e) => e.kommentarZeigen?.('k1', true),
  kommentarBeginnen: (e) => e.kommentarBeginnen?.(),
  kommentarBeenden: (e) => e.kommentarBeenden?.(),
  fokus: (e) => e.fokus(),
  eingabenUebernehmen: (e) => e.eingabenUebernehmen(),
  eingabenVerwerfen: (e) => e.eingabenVerwerfen(),
  eingabenFesthalten: (e) => e.eingabenFesthalten(),
  eingabeFokussieren: (e) => e.eingabeFokussieren(),
  eingabenEntwuerfe: (e) => e.eingabenEntwuerfe(),
  entwuerfeEinsetzen: (e) => e.entwuerfeEinsetzen([]),
  zerstoeren: (e) => e.zerstoeren(),
  beiAenderung: (e) => e.beiAenderung(() => undefined)(),
  beiZustand: (e) => e.beiZustand(() => undefined)(),
};

/**
 * Methoden, die nach dem Abbau den Stand beim Abbau weiter lesen. Fest hier, nicht aus `NACH_DEM_ABBAU`: Stufte die Regel
 * eine davon um (etwa auf ein festes leeres Ergebnis), fiele es sonst nicht auf.
 */
const LESENDE: EditorMethode[] = ['markdown', 'geaendert', 'gliederung', 'blockAlsMarkdown', 'klappStand', 'kommentarStellen', 'kommentarAnker'];

/** Methoden, die die Umsetzung hat: alles Aufrufbare auf ihr und ihren Prototypen (ohne Object und den Konstruktor). */
function methodenVon(editor: MarkdownCraftEditor): string[] {
  const namen = new Set<string>();
  for (let o: object | null = editor; o && o !== Object.prototype; o = Object.getPrototypeOf(o)) {
    for (const name of Object.getOwnPropertyNames(o)) {
      if (name !== 'constructor' && typeof (o as Record<string, unknown>)[name] === 'function') namen.add(name);
    }
  }
  return [...namen].sort();
}

/** Kontext, der jeden Aufruf mitschreibt. */
function mitschreibend(aufrufe: string[]): EditorKontext {
  return new Proxy(kontext, {
    get(ziel, name) {
      const wert = Reflect.get(ziel, name);
      if (typeof wert !== 'function') return wert;
      return (...argumente: unknown[]) => {
        aufrufe.push(String(name));
        return wert.apply(ziel, argumente);
      };
    },
  });
}

const istSchlicht = (wert: unknown) => wert !== null && typeof wert === 'object' && Object.getPrototypeOf(wert) === Object.prototype;

/** Was sich an einem abgebauten Editor ändern könnte: sein Zustand, seine Felder, die Fläche, die Seite, der Fokus. */
function stand(editor: MarkdownCraftEditor, ziel: HTMLElement) {
  // Zuerst lesen: Das Markdown füllt den Zwischenspeicher seines Plans, der zu den Feldern gehört.
  const markdown = editor.markdown();
  const geaendert = editor.geaendert();
  const felder = Object.entries(editor)
    .filter(([, wert]) => typeof wert !== 'function')
    .map(([name, wert]) => [name, istSchlicht(wert) || Array.isArray(wert) ? JSON.stringify(wert) : wert]);
  return {
    zustand: editor.tiptap.state,
    bearbeitbar: editor.tiptap.options.editable,
    markdown,
    geaendert,
    felder: Object.fromEntries(felder),
    flaeche: ziel.innerHTML,
    seite: document.body.innerHTML,
    fokus: document.activeElement,
  };
}

function editorOeffnen(k: EditorKontext = kontext, text = TEXT): { editor: MarkdownCraftEditor; ziel: HTMLElement } {
  const ziel = document.createElement('div');
  document.body.append(ziel);
  return { editor: erstelleEditor(ziel, text, k), ziel };
}

/** Stelle mitten im ersten Vorkommen von `text` im Dokument. */
function stelleVon(editor: MarkdownCraftEditor, text: string): number {
  let stelle = -1;
  editor.tiptap.state.doc.descendants((knoten, pos) => {
    const i = knoten.isText ? (knoten.text ?? '').indexOf(text) : -1;
    if (stelle < 0 && i >= 0) stelle = pos + i + 1;
  });
  expect(stelle).toBeGreaterThan(0);
  return stelle;
}

afterEach(() => document.body.replaceChildren());

describe('Editor nach dem Abbau', () => {
  it('jede Methode der Umsetzung hat einen Aufruf hier und eine Regel in NACH_DEM_ABBAU', () => {
    const { editor } = editorOeffnen();
    const methoden = methodenVon(editor);
    editor.zerstoeren();
    expect(methoden.length).toBeGreaterThan(25);
    expect(methoden).toEqual(Object.keys(AUFRUFE).sort());
    expect(methoden).toEqual(Object.keys(NACH_DEM_ABBAU).sort());
  });

  it('nach zerstoeren wirft keine Methode, und keine ändert etwas', async () => {
    const aufrufe: string[] = [];
    const { editor, ziel } = editorOeffnen(mitschreibend(aufrufe));
    editor.tiptap.commands.setTextSelection({ from: 12, to: 16 });
    editor.textEinfuegen?.(() => ({ text: 'Neu ', ersetzt: 0 }));
    editor.zerstoeren();
    const vorher = stand(editor, ziel);
    aufrufe.length = 0;

    const geworfen: string[] = [];
    for (const [name, aufruf] of Object.entries(AUFRUFE)) {
      try {
        await aufruf(editor);
      } catch (fehler) {
        geworfen.push(`${name}: ${(fehler as Error).message}`);
      }
    }
    expect(geworfen).toEqual([]);
    expect(stand(editor, ziel)).toEqual(vorher);
    expect(aufrufe).toEqual([]);
  });

  it('lesende Methoden liefern danach den Stand beim Abbau, die übrigen ihr Ergebnis ohne Wirkung', async () => {
    const { editor } = editorOeffnen();
    editor.textEinfuegen?.(() => ({ text: 'Dazu ', ersetzt: 0 }));
    const markdown = editor.markdown();
    const gliederung = editor.gliederung();
    editor.zerstoeren();
    expect(editor.markdown()).toBe(markdown);
    expect(editor.geaendert()).toBe(true);
    expect(editor.gliederung()).toEqual(gliederung);
    await expect(editor.eingabenUebernehmen()).resolves.toBe(true);
    expect(editor.linkZiehen?.({ titel: 'Ziel', pfad: 'Ziel.md', handschrift: false })).toBeNull();
    expect(editor.kommentarBeginnen?.()).toBe(false);
    expect(typeof editor.beiZustand(() => undefined)).toBe('function');
  });

  /** Baut ab und prüft, dass das Schwebende ging, ohne zu werfen und ohne Transaktion, Beobachter oder Fokus. */
  function abbauOhneWirkung({ editor, ziel }: { editor: MarkdownCraftEditor; ziel: HTMLElement }): void {
    expect(document.querySelectorAll('.kt-schwebe-rahmen').length).toBeGreaterThan(0);
    const transaktionen = vi.fn();
    editor.tiptap.on('transaction', transaktionen);
    const beobachter = vi.fn();
    editor.beiZustand(beobachter);
    const fokus = vi.fn();
    ziel.addEventListener('focusin', fokus);
    expect(() => editor.zerstoeren()).not.toThrow();
    expect([...document.body.children]).toEqual([ziel]);
    expect(transaktionen).not.toHaveBeenCalled();
    expect(beobachter).not.toHaveBeenCalled();
    expect(fokus).not.toHaveBeenCalled();
  }

  it('ein offenes Link-Fenster schließt beim Abbau, ohne zu werfen und ohne den Editor noch zu bedienen', () => {
    const offen = editorOeffnen();
    offen.editor.tiptap.commands.setTextSelection({ from: 12, to: 16 });
    linkFensterOeffnen(offen.editor.tiptap);
    abbauOhneWirkung(offen);
  });

  it.each([
    ['Slash-Menü', ' /'],
    ['Seitenlinks', ' [['],
  ])('eine offene Vorschlagsliste (%s) schließt beim Abbau, ohne den Editor noch zu bedienen', (_name, ausloeser) => {
    const offen = editorOeffnen();
    offen.editor.tiptap.chain().focus().setTextSelection(16).insertContent(ausloeser).run();
    flushSync();
    abbauOhneWirkung(offen);
  });

  it('aus einem Rückruf im Abbau heraus hat keine Methode mehr Wirkung', () => {
    const { editor } = editorOeffnen();
    const vorher = editor.markdown();
    beimAbbau(editorSignal(editor.tiptap), () => editor.setzeMarkdown('IM ABBAU, SIGNAL'));
    editor.tiptap.on('destroy', () => editor.setzeMarkdown('IM ABBAU, TIPTAP'));
    editor.zerstoeren();
    expect(editor.markdown()).toBe(vorher);
  });

  it('genau diese Methoden lesen nach dem Abbau weiter', () => {
    const regel = Object.entries(NACH_DEM_ABBAU).filter(([, wert]) => wert === LIEST_WEITER).map(([name]) => name);
    expect(regel.sort()).toEqual([...LESENDE].sort());
  });

  it('Beobachter hören im Abbau nichts mehr, auch wenn dort noch eine Transaktion kommt', () => {
    const { editor } = editorOeffnen();
    const beobachter = vi.fn();
    editor.beiZustand(beobachter);
    const tiptap = editor.tiptap;
    beimAbbau(editorSignal(tiptap), () => tiptap.view.dispatch(tiptap.state.tr.setMeta('addToHistory', false)));
    editor.zerstoeren();
    expect(beobachter).not.toHaveBeenCalled();
  });

  it('lesende Methoden liefern nach dem Abbau genau, was sie davor lieferten', () => {
    // Der Absatz nur mit Link steht vor der ersten Überschrift, damit Zuklappen ihn nicht verbirgt.
    const { editor } = editorOeffnen(kontext, TEXT.replace('# Eins', '[Beispiel](https://beispiel.de)\n\n# Eins'));
    // Jede lesende Methode bekommt etwas zu lesen: Änderung, Kommentar mit Stelle, zugeklappte Überschriften und die
    // Schreibmarke in einem Absatz nur mit Link.
    editor.tiptap.commands.setTextSelection(stelleVon(editor, 'Absatz'));
    editor.textEinfuegen?.(() => ({ text: 'Dazu ', ersetzt: 0 }));
    editor.kommentareSetzen?.([{ id: 'k1', anker: { zitat: 'Wort', vorher: 'Ein ', nachher: ' hier', stelle: 0 }, erledigt: false }]);
    editor.alleKlappen?.(true);
    editor.tiptap.commands.setTextSelection(stelleVon(editor, 'Beispiel'));
    const lesende = LESENDE;
    const lesen = () => Object.fromEntries(lesende.map((name) => [name, AUFRUFE[name](editor)]));
    const vorher = lesen();
    // Nichts davon ist leer: Sonst fiele ein festes leeres Ergebnis nach dem Abbau nicht auf.
    const leer = (wert: unknown) => wert == null || wert === '' || wert === false || (Array.isArray(wert) && !wert.length) || (wert instanceof Map && !wert.size);
    expect(lesende.filter((name) => leer(vorher[name]))).toEqual([]);
    editor.zerstoeren();
    expect(lesen()).toEqual(vorher);
  });

  it('ein vor dem Abbau begonnenes Übernehmen ruft danach keine weitere Eingabe mehr', async () => {
    const { editor } = editorOeffnen();
    const view = editor.tiptap.view;
    let freigeben!: (weiter: boolean) => void;
    const zweite = vi.fn(() => true);
    const bleibt = new AbortController().signal;
    eingabeAnmelden(view, { uebernehmen: () => new Promise<boolean>((r) => (freigeben = r)), verwerfen: () => undefined }, bleibt);
    eingabeAnmelden(view, { uebernehmen: zweite, verwerfen: () => undefined }, bleibt);
    const lauf = editor.eingabenUebernehmen();
    editor.zerstoeren();
    freigeben(true);
    await expect(lauf).resolves.toBe(true);
    expect(zweite).not.toHaveBeenCalled();
  });
});
