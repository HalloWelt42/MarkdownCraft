/**
 * Halte für Tab an allen Bedienelementen im Editor, nach einer Regel an einer Stelle (tabhalt.ts). Beim
 * Bearbeiten sind Halt die Tasten des innersten Blocks mit eigenen Tasten um die Schreibmarke (bzw. des ausgewählten
 * Knotens) und der Pfeil des innersten Abschnitts oder Aufklappers; beim Lesen alles, was dort bedienbar ist. Dazu die
 * Kürzel, die Aufgabe abhaken und den Codeblock als Ganzes auswählen, und der Fokus, der bei verschwundenem
 * Bedienelement in den Editor zurückkommt.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf; die Menüs brauchen die Browser-Fassung.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
vi.mock('../src/integration/mermaid/zeichnen', () => ({
  diagrammZeichnen: async () => ({ art: 'grafik', svg: '<svg viewBox="0 0 100 50"><g></g></svg>' }),
}));
import type { Node as PMKnoten } from '@tiptap/pm/model';
import { NodeSelection, TextSelection } from '@tiptap/pm/state';
import { erstelleEditor } from '../src/editor';
import type { EditorModus, MarkdownCraftEditor } from '../src/editor/vertrag';
import { alsBefehl, BEARBEITEN_AKTIONEN } from '../src/editor/menues/befehle';
import { registrieren } from '../src/kern/befehle';
import { haltQuelleAnmelden } from '../src/editor/erweiterungen/basis/tabhalt';
import { kontext } from './bloecke-hilfe';
import { nochLebend } from './speicher-hilfe';

// Mod+Alt+X und Mod+Alt+P stehen im Befehlsregister; die Tastenbelegung des Editors liest sie von dort.
let abmelden: () => void = () => {};
beforeAll(() => {
  abmelden = registrieren(...BEARBEITEN_AKTIONEN.map((a) => alsBefehl(a, () => null)));
});
afterAll(() => abmelden());

const offen: MarkdownCraftEditor[] = [];
afterEach(() => {
  offen.splice(0).forEach((e) => e.zerstoeren());
  document.body.replaceChildren();
});

// jsdom misst keine Layouts; Menüs und das Rollen ins Bild brauchen die Rechtecke nur zum Platzieren.
const LEER = { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON: () => ({}) } as DOMRect;
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => LEER;
document.elementFromPoint ??= () => null;

const Z = (...bloecke: string[]) => bloecke.join('\n\n') + '\n';

function editor(md: string, modus: EditorModus = 'bearbeiten'): MarkdownCraftEditor {
  const ziel = document.createElement('div');
  document.body.append(ziel);
  const e = erstelleEditor(ziel, md, kontext, { modus });
  offen.push(e);
  return e;
}

function stelle(doc: PMKnoten, passt: (k: PMKnoten) => boolean): number {
  let gefunden = -1;
  doc.descendants((k, pos) => {
    if (gefunden < 0 && passt(k)) gefunden = pos;
    return gefunden < 0;
  });
  if (gefunden < 0) throw new Error('Knoten fehlt');
  return gefunden;
}

const textStelle = (e: MarkdownCraftEditor, text: string) => stelle(e.tiptap.state.doc, (k) => k.isTextblock && k.textContent.includes(text));
const knotenStelle = (e: MarkdownCraftEditor, typ: string) => stelle(e.tiptap.state.doc, (k) => k.type.name === typ);

function schreibmarke(e: MarkdownCraftEditor, text: string): void {
  e.tiptap.view.dispatch(e.tiptap.state.tr.setSelection(TextSelection.create(e.tiptap.state.doc, textStelle(e, text) + 2)));
}

function auswaehlen(e: MarkdownCraftEditor, typ: string): void {
  e.tiptap.view.dispatch(e.tiptap.state.tr.setSelection(NodeSelection.create(e.tiptap.state.doc, knotenStelle(e, typ))));
}

const FOKUSSIERBAR = 'button, input, select, textarea, iframe, [tabindex]';

/** Wie der Browser: Elemente im Editor, die Tab erreicht, in der Reihenfolge der Seite (ohne den Text selbst). */
function halte(e: MarkdownCraftEditor): string[] {
  const dom = e.tiptap.view.dom;
  return [...dom.querySelectorAll<HTMLElement>(FOKUSSIERBAR)]
    .filter((el) => el.tabIndex >= 0 && !(el as HTMLButtonElement).disabled && !el.closest('[hidden]'))
    .map((el) => el.getAttribute('aria-label') || el.title || el.className);
}

function taste(e: MarkdownCraftEditor, key: string, mods: { mod?: boolean; alt?: boolean; shift?: boolean } = {}, ziel: EventTarget = e.tiptap.view.dom): boolean {
  const code = key.length === 1 ? `Key${key.toUpperCase()}` : key;
  const keyCode = key.length === 1 ? key.toUpperCase().charCodeAt(0) : key === 'Tab' ? 9 : 0;
  const ereignis = new KeyboardEvent('keydown', { key, code, keyCode, ctrlKey: !!mods.mod, altKey: !!mods.alt, shiftKey: !!mods.shift, bubbles: true, cancelable: true });
  ziel.dispatchEvent(ereignis);
  return ereignis.defaultPrevented;
}

const REISE = 'Abschnitt "Reise" einklappen';
const SEITE = Z(
  '# Reise',
  '> [!note] Hinweis\n> Hinweistext.',
  ':::details Packliste <!-- kt:offen -->',
  'Ein Koffer.',
  ':::',
  '```js\nlet x = 1;\n```',
  '- [ ] Eins\n- [ ] Zwei',
  '[Bericht](https://beispiel.de/bericht) <!-- kt:vorschau -->',
  '![Bild](assets/bild.png)',
  'Ende.',
);

describe('Halte für Tab beim Bearbeiten', () => {
  it('aus dem Text im Aufklapper erreicht Tab nur dessen Knopf, nicht Hinweisbox, Code, Aufgaben oder Linkvorschau davor', () => {
    const e = editor(SEITE);
    schreibmarke(e, 'Ein Koffer.');
    expect(halte(e)).toEqual(['Zuklappen']);
  });

  it('in einem Absatz ohne eigene Tasten bleibt nur der Pfeil des Abschnitts', () => {
    const e = editor(SEITE);
    schreibmarke(e, 'Ende.');
    expect(halte(e)).toEqual([REISE]);
  });

  it('im Text der Hinweisbox sind Typ und Titel erreichbar, in der Reihenfolge der Seite nach dem Pfeil', () => {
    const e = editor(SEITE);
    schreibmarke(e, 'Hinweistext.');
    expect(halte(e)).toEqual([REISE, 'Typ wählen', 'kt-hinweis-titel']);
  });

  it('in einer Aufgabe ist nur ihr Kästchen erreichbar', () => {
    const e = editor(SEITE);
    schreibmarke(e, 'Zwei');
    expect(halte(e)).toEqual([REISE, 'Aufgabe: Zwei']);
  });

  it('die Karte der Linkvorschau gehört zum Absatz mit dem Link', () => {
    const e = editor(SEITE);
    schreibmarke(e, 'Bericht');
    expect(halte(e)).toEqual([REISE, 'https://beispiel.de/bericht', 'Vorschau ausschalten']);
  });

  it('ein ausgewählter Knoten macht seine Tasten erreichbar, die übrigen bleiben aus', () => {
    const e = editor(SEITE);
    auswaehlen(e, 'bild');
    const liste = halte(e);
    expect(liste[0]).toBe(REISE);
    expect(liste).toContain('Löschen');
    expect(liste).not.toContain('Typ wählen');
    expect(liste).not.toContain('Kopieren');
    expect(liste).not.toContain('Aufgabe: Eins');
  });

  it('ein Bild im Text gehört nicht zum Absatz: seine Tasten sind erst erreichbar, wenn es ausgewählt ist', () => {
    const e = editor(Z('Mit ![Bild](assets/b.png) im Text.'));
    schreibmarke(e, 'Mit');
    expect(halte(e)).toEqual([]);
    auswaehlen(e, 'bildImText');
    expect(halte(e)).toContain('Größe');
  });

  it('von verschachtelten Blöcken mit eigenen Tasten zählt nur der innerste', () => {
    const e = editor(Z('> [!note] Außen\n> Oben.\n>\n> > [!tip] Innen\n> > Unten.'));
    const typen = () => [...e.tiptap.view.dom.querySelectorAll<HTMLElement>('.kt-hinweis-symbol')];
    schreibmarke(e, 'Unten.');
    const [aussen, innen] = typen();
    expect([aussen.tabIndex, innen.tabIndex]).toEqual([-1, 0]);
    schreibmarke(e, 'Oben.');
    expect([aussen.tabIndex, innen.tabIndex]).toEqual([0, -1]);
  });

  it('ein Bedienelement, das eine Ansicht später nachreicht, ist kein Halt, bevor eine Taste es erreichen kann', async () => {
    const e = editor(SEITE);
    schreibmarke(e, 'Ende.');
    const spaet = document.createElement('button');
    spaet.setAttribute('aria-label', 'spät');
    // Ohne Änderung am Dokument, wie eine Leiste nach dem Zeichnen oder ein PDF nach dem Laden.
    e.tiptap.view.dom.querySelector('.kt-hinweis-kopf')!.append(spaet);
    await Promise.resolve();
    expect(spaet.tabIndex).toBe(-1);
    expect(halte(e)).toEqual([REISE]);
    // Gehört es zum Block mit der Schreibmarke, ist es dort Halt.
    schreibmarke(e, 'Hinweistext.');
    expect(halte(e)).toContain('spät');
  });

  it('Tippen und Bewegen im selben Textblock bestimmen die Halte nicht neu, ein Wechsel des Blocks schon', () => {
    const e = editor(SEITE);
    schreibmarke(e, 'Ende.');
    let gefragt = 0;
    const abmeldenQuelle = haltQuelleAnmelden(e.tiptap.view, () => {
      gefragt += 1;
      return { alle: [], halt: null };
    });
    gefragt = 0;
    e.tiptap.view.dispatch(e.tiptap.state.tr.insertText('x'));
    e.tiptap.view.dispatch(e.tiptap.state.tr.setSelection(TextSelection.create(e.tiptap.state.doc, textStelle(e, 'nde.') + 1)));
    expect(gefragt).toBe(0);
    schreibmarke(e, 'Zwei');
    expect(gefragt).toBe(1);
    abmeldenQuelle();
  });

  it('ProseMirror sieht die geänderten tabindex nicht als Eingabe', () => {
    const e = editor(SEITE);
    // `domObserver` ist nicht öffentlich; sein MutationObserver sammelt, was ProseMirror danach als Eingabe liest.
    const pm = (e.tiptap.view as unknown as { domObserver: { observer: MutationObserver } }).domObserver.observer;
    pm.takeRecords();
    for (const text of ['Zwei', 'Hinweistext.', 'Bericht', 'Ende.']) schreibmarke(e, text);
    e.setzeModus('lesen');
    e.setzeModus('bearbeiten');
    expect(pm.takeRecords().filter((m) => m.attributeName === 'tabindex')).toEqual([]);
  });

  it('der Abgleich zeichnet keine Ansicht neu: die Elemente der Aufgaben bleiben dieselben', async () => {
    const e = editor(SEITE);
    const aufgaben = () => [...e.tiptap.view.dom.querySelectorAll('li[data-type="taskItem"]')];
    const vorher = aufgaben();
    for (const text of ['Zwei', 'Ende.', 'Eins', 'Hinweistext.', 'Zwei']) schreibmarke(e, text);
    e.setzeModus('lesen');
    e.setzeModus('bearbeiten');
    // Der Beobachter von ProseMirror liest gesammelte Änderungen verzögert.
    await new Promise((fertig) => setTimeout(fertig, 50));
    expect(aufgaben()).toEqual(vorher);
    expect(vorher.every((li) => li.isConnected)).toBe(true);
  });

  it('verschwindet das Bedienelement mit dem Fokus, holt der Editor den Fokus zurück', () => {
    const e = editor(SEITE);
    schreibmarke(e, 'Hinweistext.');
    const typ = e.tiptap.view.dom.querySelector<HTMLButtonElement>('.kt-hinweis-symbol')!;
    typ.focus();
    expect(document.activeElement).toBe(typ);
    const pos = knotenStelle(e, 'hinweisbox');
    e.tiptap.view.dispatch(e.tiptap.state.tr.delete(pos, pos + e.tiptap.state.doc.nodeAt(pos)!.nodeSize));
    expect(typ.isConnected).toBe(false);
    expect(document.activeElement).toBe(e.tiptap.view.dom);
  });

  it('meldet der Browser das Verlassen, bevor er das Element entfernt, kommt der Fokus trotzdem zurück', () => {
    const e = editor(SEITE);
    schreibmarke(e, 'Hinweistext.');
    const typ = e.tiptap.view.dom.querySelector<HTMLButtonElement>('.kt-hinweis-symbol')!;
    typ.focus();
    typ.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    const pos = knotenStelle(e, 'hinweisbox');
    e.tiptap.view.dispatch(e.tiptap.state.tr.delete(pos, pos + e.tiptap.state.doc.nodeAt(pos)!.nodeSize));
    expect(document.activeElement).toBe(e.tiptap.view.dom);
  });

  it('am Kästchen einer Aufgabe haken Enter und Leertaste ab, der Fokus bleibt; Tab, Umschalt+Tab und Rücktaste ändern nichts', () => {
    const md = Z('- [ ] Eins\n- [ ] Zwei', 'Ende.');
    const e = editor(md);
    schreibmarke(e, 'Zwei');
    const kaestchen = e.tiptap.view.dom.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')[1];
    kaestchen.focus();
    expect(taste(e, 'Enter', {}, kaestchen)).toBe(true);
    expect(e.markdown()).toBe(Z('- [ ] Eins\n- [x] Zwei', 'Ende.'));
    expect(document.activeElement).toBe(kaestchen);
    expect(taste(e, ' ', {}, kaestchen)).toBe(true);
    expect(e.markdown()).toBe(md);
    expect(document.activeElement).toBe(kaestchen);
    // Tab und Umschalt+Tab gehören dem Browser (Reihe der Halte), die Liste bleibt, wie sie ist.
    expect(taste(e, 'Tab', {}, kaestchen)).toBe(false);
    expect(taste(e, 'Tab', { shift: true }, kaestchen)).toBe(false);
    taste(e, 'Backspace', {}, kaestchen);
    expect(e.markdown()).toBe(md);
    // Rückgängig wirkt auch am Kästchen.
    taste(e, 'Enter', {}, kaestchen);
    taste(e, 'z', { mod: true }, kaestchen);
    expect(e.markdown()).toBe(md);
  });

  it('ohne ausgewählten Block bleibt Tab beim Text: in einer Liste rückt es ein, im Code fügt es Einzug ein', () => {
    const e = editor(Z('- Eins\n- Zwei', '```js\nlet x = 1;\n```'));
    schreibmarke(e, 'Zwei');
    expect(taste(e, 'Tab')).toBe(true);
    expect(e.markdown()).toBe(Z('- Eins\n  - Zwei', '```js\nlet x = 1;\n```'));
    const pos = knotenStelle(e, 'codeBlock');
    e.tiptap.view.dispatch(e.tiptap.state.tr.setSelection(TextSelection.create(e.tiptap.state.doc, pos + 1)));
    expect(taste(e, 'Tab')).toBe(true);
    expect(e.markdown()).toBe(Z('- Eins\n  - Zwei', '```js\n  let x = 1;\n```'));
  });

  it('ein entferntes Bedienelement hält die Regel nicht fest, solange der Editor lebt', async () => {
    const e = editor(Z('Text', '```js\nlet x = 1;\n```'));
    const verweise = [...e.tiptap.view.dom.querySelectorAll('.kt-code button')].map((el) => new WeakRef(el));
    expect(verweise.length).toBeGreaterThan(0);
    const pos = knotenStelle(e, 'codeBlock');
    e.tiptap.view.dispatch(e.tiptap.state.tr.delete(pos, pos + e.tiptap.state.doc.nodeAt(pos)!.nodeSize));
    expect(await nochLebend(verweise)).toBe(0);
    expect(e.tiptap.isDestroyed).toBe(false);
  });

  it('ist ein Block in einer Liste ausgewählt, rückt Tab nicht ein, sondern führt zu seinen Tasten', () => {
    const e = editor(Z('- Eins\n- Zwei\n\n  ```js\n  let x = 1;\n  ```'));
    const vorher = e.markdown();
    const pos = knotenStelle(e, 'codeBlock');
    e.tiptap.view.dispatch(e.tiptap.state.tr.setSelection(TextSelection.create(e.tiptap.state.doc, pos + 3)));
    taste(e, 'p', { mod: true, alt: true });
    expect(e.tiptap.state.selection instanceof NodeSelection).toBe(true);
    expect(taste(e, 'Tab')).toBe(false);
    expect(taste(e, 'Tab', { shift: true })).toBe(false);
    expect(e.markdown()).toBe(vorher);
    expect(halte(e)).toEqual(['Sprache', 'Zeilenumbruch', 'Kopieren']);
  });
});

describe('Halte für Tab beim Lesen', () => {
  it('beim Lesen ist alles erreichbar, was dort bedienbar ist, auch nach dem Wechsel des Modus', () => {
    const lesen = halte(editor(SEITE, 'lesen'));
    const e = editor(SEITE);
    schreibmarke(e, 'Ende.');
    e.setzeModus('lesen');
    expect(halte(e)).toEqual(lesen);
    expect(lesen).toEqual(expect.arrayContaining([REISE, 'Zuklappen', 'Kopieren', 'https://beispiel.de/bericht']));
    e.setzeModus('bearbeiten');
    expect(halte(e)).toEqual([REISE]);
  });

  it('Typ wählen an der Hinweisbox wirkt beim Lesen nicht und ist dort kein Halt, auch nach dem Wechsel', () => {
    const e = editor(SEITE);
    const typ = () => e.tiptap.view.dom.querySelector<HTMLButtonElement>('.kt-hinweis-symbol')!;
    e.setzeModus('lesen');
    expect(typ().disabled).toBe(true);
    expect(halte(e)).not.toContain('Typ wählen');
    e.setzeModus('bearbeiten');
    expect(typ().disabled).toBe(false);
  });

  it('Kästchen einer Aufgabe und Titel einer Hinweisbox wirken beim Lesen nicht und sind dort kein Halt', () => {
    const e = editor(SEITE);
    const kaestchen = () => e.tiptap.view.dom.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    e.setzeModus('lesen');
    expect(kaestchen().getAttribute('aria-disabled')).toBe('true');
    expect(halte(e)).not.toEqual(expect.arrayContaining(['Aufgabe: Eins']));
    expect(halte(e)).not.toContain('kt-hinweis-titel');
    expect(halte(editor(SEITE, 'lesen'))).not.toContain('Aufgabe: Eins');
    // Enter am Kästchen ändert beim Lesen nichts.
    const md = e.markdown();
    taste(e, 'Enter', {}, kaestchen());
    expect(e.markdown()).toBe(md);
    e.setzeModus('bearbeiten');
    expect(kaestchen().hasAttribute('aria-disabled')).toBe(false);
    schreibmarke(e, 'Eins');
    expect(halte(e)).toEqual([REISE, 'Aufgabe: Eins']);
  });

  it('wechselt der Modus, während Typ wählen den Fokus hat, geht der Fokus an den Halt davor', () => {
    const e = editor(SEITE);
    schreibmarke(e, 'Hinweistext.');
    const typ = e.tiptap.view.dom.querySelector<HTMLButtonElement>('.kt-hinweis-symbol')!;
    typ.focus();
    e.setzeModus('lesen');
    expect(document.activeElement).toBe(e.tiptap.view.dom.querySelector('h1 .kt-klapp'));
  });
});

describe('Kürzel an Aufgabe und Codeblock', () => {
  it('Mod+Alt+X hakt die Aufgabe mit der Schreibmarke ab und wieder auf', () => {
    const e = editor(Z('- [ ] Eins\n- [ ] Zwei', 'Text'));
    schreibmarke(e, 'Zwei');
    expect(taste(e, 'x', { mod: true, alt: true })).toBe(true);
    expect(e.markdown()).toBe(Z('- [ ] Eins\n- [x] Zwei', 'Text'));
    taste(e, 'x', { mod: true, alt: true });
    expect(e.markdown()).toBe(Z('- [ ] Eins\n- [ ] Zwei', 'Text'));
    // Außerhalb einer Aufgabe bleibt die Taste frei.
    schreibmarke(e, 'Text');
    expect(taste(e, 'x', { mod: true, alt: true })).toBe(false);
    expect(e.markdown()).toBe(Z('- [ ] Eins\n- [ ] Zwei', 'Text'));
  });

  it('Mod+Alt+P wählt den Codeblock als Ganzes aus, dann führt Tab zu seinen Tasten', () => {
    const e = editor(Z('# Reise', '```js\nlet x = 1;\n```', 'Ende.'));
    const pos = knotenStelle(e, 'codeBlock');
    e.tiptap.view.dispatch(e.tiptap.state.tr.setSelection(TextSelection.create(e.tiptap.state.doc, pos + 3)));
    expect(taste(e, 'p', { mod: true, alt: true })).toBe(true);
    const auswahl = e.tiptap.state.selection;
    expect(auswahl instanceof NodeSelection && auswahl.from === pos).toBe(true);
    expect(halte(e)).toEqual([REISE, 'Sprache', 'Zeilenumbruch', 'Kopieren']);
    // Tab rückt dann nicht ein, die Taste gehört dem Browser.
    expect(taste(e, 'Tab')).toBe(false);
    expect(e.markdown()).toBe(Z('# Reise', '```js\nlet x = 1;\n```', 'Ende.'));
    // Außerhalb eines Codeblocks bleibt die Taste frei.
    schreibmarke(e, 'Ende.');
    expect(taste(e, 'p', { mod: true, alt: true })).toBe(false);
  });

  it('nach Mod+Alt+P steht die Schreibmarke mit dem Rückweg aus den Tasten oder mit Esc wieder an ihrer Stelle im Code', () => {
    const e = editor(Z('# Reise', '```js\nlet x = 1;\n```', 'Ende.'));
    const pos = knotenStelle(e, 'codeBlock');
    const imCode = () => {
      const { selection } = e.tiptap.state;
      return selection instanceof TextSelection && selection.empty ? selection.head : null;
    };
    e.tiptap.view.dispatch(e.tiptap.state.tr.setSelection(TextSelection.create(e.tiptap.state.doc, pos + 4)));
    // Tab zur Sprache, Umschalt+Tab zurück in den Text.
    taste(e, 'p', { mod: true, alt: true });
    const sprache = e.tiptap.view.dom.querySelector<HTMLElement>('.kt-code-sprache')!;
    sprache.focus();
    e.tiptap.view.dom.focus();
    expect(imCode()).toBe(pos + 4);
    // Esc im Text.
    taste(e, 'p', { mod: true, alt: true });
    expect(imCode()).toBe(null);
    expect(taste(e, 'Escape')).toBe(true);
    expect(imCode()).toBe(pos + 4);
    // Esc an einer Taste des Blocks.
    taste(e, 'p', { mod: true, alt: true });
    sprache.focus();
    expect(taste(e, 'Escape', {}, sprache)).toBe(true);
    expect(document.activeElement).toBe(e.tiptap.view.dom);
    expect(imCode()).toBe(pos + 4);
    // Ohne Mod+Alt+P davor bleibt Esc frei.
    expect(taste(e, 'Escape')).toBe(false);
  });

  it('die gemerkte Stelle im Code gilt nur, solange ihr Block ausgewählt ist', () => {
    const e = editor(Z('# Reise', '```js\nlet x = 1;\n```', 'Ende.'));
    const pos = knotenStelle(e, 'codeBlock');
    e.tiptap.view.dispatch(e.tiptap.state.tr.setSelection(TextSelection.create(e.tiptap.state.doc, pos + 4)));
    taste(e, 'p', { mod: true, alt: true });
    // Ein Klick in einen anderen Absatz: Esc und der Fokus im Text holen die Stelle nicht mehr.
    schreibmarke(e, 'Ende.');
    const dort = e.tiptap.state.selection.head;
    expect(taste(e, 'Escape')).toBe(false);
    e.tiptap.view.dom.querySelector<HTMLElement>('.kt-code-sprache')!.focus();
    e.tiptap.view.dom.focus();
    expect(e.tiptap.state.selection.head).toBe(dort);
  });

  it('Sprache per Tastatur nach Mod+Alt+P: Esc gibt den Fokus an die Taste zurück, eine Wahl behält die Stelle im Code', async () => {
    const e = editor(Z('# Reise', '```js\nlet x = 1;\n```', 'Ende.'));
    const pos = knotenStelle(e, 'codeBlock');
    const imCode = () => {
      const { selection } = e.tiptap.state;
      return selection instanceof TextSelection && selection.empty ? selection.head : null;
    };
    const sprachwahl = () => {
      sprache.focus();
      sprache.click();
      return document.querySelector<HTMLInputElement>('.kt-code-sprachwahl input')!;
    };
    e.tiptap.view.dispatch(e.tiptap.state.tr.setSelection(TextSelection.create(e.tiptap.state.doc, pos + 4)));
    taste(e, 'p', { mod: true, alt: true });
    const sprache = e.tiptap.view.dom.querySelector<HTMLElement>('.kt-code-sprache')!;
    // Esc in der Suche schließt die Wahl, der Fokus steht wieder auf der Taste, ein zweites Esc führt in den Code.
    let suche = sprachwahl();
    expect(document.activeElement).toBe(suche);
    expect(taste(e, 'Escape', {}, suche)).toBe(true);
    expect(suche.isConnected).toBe(false);
    expect(document.activeElement).toBe(sprache);
    expect(taste(e, 'Escape', {}, sprache)).toBe(true);
    expect(document.activeElement).toBe(e.tiptap.view.dom);
    expect(imCode()).toBe(pos + 4);
    // Eine Wahl mit Enter ändert die Sprache, die Schreibmarke steht danach an derselben Stelle.
    taste(e, 'p', { mod: true, alt: true });
    suche = sprachwahl();
    suche.value = 'pyth';
    suche.dispatchEvent(new Event('input'));
    taste(e, 'Enter', {}, suche);
    expect(e.markdown()).toBe(Z('# Reise', '```python\nlet x = 1;\n```', 'Ende.'));
    await new Promise((fertig) => requestAnimationFrame(fertig));
    expect(document.activeElement).toBe(e.tiptap.view.dom);
    expect(imCode()).toBe(pos + 4);
  });

  it('ersetzt ein Zeichen den ausgewählten Codeblock, holt Mod+Z ihn zurück', () => {
    const md = Z('# Reise', '```js\nlet x = 1;\n```', 'Ende.');
    const e = editor(md);
    const pos = knotenStelle(e, 'codeBlock');
    e.tiptap.view.dispatch(e.tiptap.state.tr.setSelection(TextSelection.create(e.tiptap.state.doc, pos + 4)));
    taste(e, 'p', { mod: true, alt: true });
    e.tiptap.view.dispatch(e.tiptap.state.tr.replaceSelectionWith(e.tiptap.schema.text('q')));
    expect(e.markdown()).not.toContain('let x');
    taste(e, 'z', { mod: true });
    expect(e.markdown()).toBe(md);
  });
});
