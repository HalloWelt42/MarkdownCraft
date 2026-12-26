/**
 * Abbau aller Ansichten: Jede Knotenansicht und jede Ansicht einer Erweiterung räumt beim Abbau auf, was sie
 * angemeldet hat. Die Knotentypen mit eigener Ansicht liest der Test aus dem Editor, nicht aus einer Liste von Hand;
 * für jeden braucht er eine Probe in PROBEN, sonst scheitert er. Je Probe und Bedienweg ein frischer Editor: bedienen,
 * abbauen. Danach darf nichts mehr am Seitenkörper stehen, kein Listener an document oder window mehr angemeldet sein,
 * kein Beobachter (Größe, Sichtbarkeit, Änderungen im DOM) mehr laufen, und der Editor muss frei werden. jsdom kennt
 * ResizeObserver und IntersectionObserver nicht; Attrappen lassen die Ansichten sie anlegen, damit sie mitzählen.
 *
 * Bedienwege je Probe: nur öffnen, Knoten auswählen, Klick und Doppelklick auf die Ansicht, Enter, Kontextmenü, und
 * jeder Knopf, den die Ansicht oder eine Erweiterung (etwa die Griffe der Tabelle) nach dem Auswählen zeigt. Was einer
 * dieser Wege an neuen Knöpfen öffnet (Untermenü, Werkstatt aus dem Formelfeld), wird je Knopf eine Ebene weiter
 * gedrückt. Dazu Wege, die keine Ansicht öffnet (Einfüge-Raster, Link-Fenster, Slash-Menü). Ohne Netz zeigen Ansichten
 * anderes (eine Einbettung wartet auf das Netz): Jede Probe wird auch ohne Netz geöffnet.
 *
 * Mitgezählt werden Listener an document, window und dem sichtbaren Bereich (visualViewport, in jsdom eine Attrappe)
 * sowie Zeitgeber aus dem eigenen Code, die beim Abbau noch ausstehen: Auch ein kurzer hielte den Editor und liefe
 * danach gegen ihn.
 *
 * Die Wege laufen in mehreren Testdateien (abbau-alle-ansichten-*.test.ts), damit vitest sie nebeneinander ausführt.
 * Jede Datei prüft einen Teil der Probengruppen (je Probe alle ihre Wege; die Wege ohne eigene Ansicht sind eine
 * Gruppe für sich); zusammen decken die Teile jede Gruppe genau einmal ab. Die `vi.mock`-Aufrufe stehen in jeder
 * Testdatei, weil vitest sie nur dort vor die Importe hebt.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Editor } from '@tiptap/core';
import { NodeSelection, TextSelection } from '@tiptap/pm/state';
import { erstelleEditor } from '../src/editor';
import type { MarkdownCraftEditor } from '../src/editor/vertrag';
import { rasterOeffnen } from '../src/editor/erweiterungen/bloecke/tabelle/raster';
import { linkFensterOeffnen } from '../src/editor/menues/link';
import { kontext } from './bloecke-hilfe';
import { speicherbereinigung } from './speicher-hilfe';


// jsdom misst keine Layouts; die Menüs brauchen die Rechtecke nur zum Platzieren.
const LEER = { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON: () => ({}) } as DOMRect;
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => LEER;
document.elementFromPoint ??= () => null;

/** Je Knotentyp mit eigener Ansicht mindestens eine Probe; ein neuer Typ ohne Probe lässt den Test scheitern. */
const PROBEN: Record<string, string[]> = {
  diagramm: ['```mermaid\nflowchart LR\n  A --> B\n```'],
  svgBlock: ['```svg\n<svg viewBox="0 0 100 50"></svg>\n```'],
  hinweisbox: ['> [!note]\n> Text'],
  taskItem: ['- [ ] Aufgabe'],
  details: [':::details Titel\n\nInhalt\n\n:::'],
  inhaltsverzeichnis: ['[TOC]\n\n# Eins\n\n## Zwei'],
  unterseiten: ['<!-- kt:unterseiten -->'],
  table: ['| A | B |\n| --- | --- |\n| 1 | 2 |'],
  codeBlock: ['```js\nlet x = 1;\n```'],
  inlineMath: ['Text $x^2$ hier'],
  blockMath: ['$$\nx^2\n$$'],
  bild: ['![Bild](assets/bild.png)', '![Skizze](assets/s.excalidraw.svg)', '![Notiz](assets/notiz.handschrift.svg)'],
  bildImText: ['Text ![Bild](assets/b.png) Text'],
  video: ['![Film](assets/film.mp4)'],
  audio: ['![Ton](assets/ton.m4a)'],
  pdf: ['![Plan](assets/plan.pdf)'],
  anhang: ['[d.zip](assets/d.zip "anhang")'],
  einbettung: ['[Video](https://vimeo.com/76979871 "embed")'],
  tonnotiz: ['[Notiz](~tonnotizen/0f8b1c1e-3a52-4d0e-9b77-2f6a1c0d9e10 "tonnotiz")'],
  status: ['A **ALT**<!-- kt:status grau --> B'],
  spalten: ['::::spalten mitte-breit\n\n:::spalte\n\na\n\n:::\n\n:::spalte\n\nb\n\n:::\n\n::::'],
  rohblock: ['<div class="fremd">alt</div>'],
};

// ---------- Listener an document und window mitzählen ----------
interface Anmeldung {
  ziel: 'document' | 'window' | 'visualViewport';
  typ: string;
  fn: unknown;
  capture: boolean;
}
const angemeldet = new Set<Anmeldung>();
const urAdd = EventTarget.prototype.addEventListener;
const urRemove = EventTarget.prototype.removeEventListener;
/**
 * Listener, die eine Bibliothek einmal je Dokument anmeldet und nie abmeldet; sie gehören keinem Editor und halten
 * keinen. Svelte meldet beim ersten Formularfeld mit Bindung "reset" an (add_form_reset_listener).
 */
const EINMAL_JE_DOKUMENT = new Set(['document reset']);
/** Sichtbarer Bereich wie im Browser; jsdom kennt ihn nicht, ohne ihn meldet `beiSichtbaremBereich` nichts an. */
const sichtbar = Object.assign(new EventTarget(), { width: 1024, height: 768, offsetLeft: 0, offsetTop: 0, pageLeft: 0, pageTop: 0, scale: 1 });
const zielName = (t: EventTarget): Anmeldung['ziel'] | null =>
  t === document ? 'document' : t === window ? 'window' : t === sichtbar ? 'visualViewport' : null;
const mitCapture = (o: boolean | AddEventListenerOptions | EventListenerOptions | undefined) => (typeof o === 'boolean' ? o : !!o?.capture);

function listenerZaehlen(): void {
  Object.defineProperty(window, 'visualViewport', { value: sichtbar, configurable: true });
  EventTarget.prototype.addEventListener = function (typ: string, fn: EventListenerOrEventListenerObject | null, o?: boolean | AddEventListenerOptions) {
    const ziel = zielName(this);
    const signal = typeof o === 'object' ? o.signal : undefined;
    const capture = mitCapture(o);
    if (ziel && fn && !signal?.aborted && ![...angemeldet].some((a) => a.ziel === ziel && a.typ === typ && a.fn === fn && a.capture === capture)) {
      const a: Anmeldung = { ziel, typ, fn, capture };
      angemeldet.add(a);
      signal?.addEventListener('abort', () => angemeldet.delete(a), { once: true });
      if (typeof o === 'object' && o.once) urAdd.call(this, typ, () => angemeldet.delete(a), { once: true, capture });
    }
    urAdd.call(this, typ, fn, o);
  };
  EventTarget.prototype.removeEventListener = function (typ: string, fn: EventListenerOrEventListenerObject | null, o?: boolean | EventListenerOptions) {
    const ziel = zielName(this);
    const capture = mitCapture(o);
    if (ziel) for (const a of angemeldet) if (a.ziel === ziel && a.typ === typ && a.fn === fn && a.capture === capture) angemeldet.delete(a);
    urRemove.call(this, typ, fn, o);
  };
}

function zaehlenBeenden(): void {
  EventTarget.prototype.addEventListener = urAdd;
  EventTarget.prototype.removeEventListener = urRemove;
  MutationObserver.prototype.observe = urMutationObserve;
  MutationObserver.prototype.disconnect = urMutationDisconnect;
  globalThis.setTimeout = urSetTimeout;
  globalThis.clearTimeout = urClearTimeout;
  vi.unstubAllGlobals();
  Reflect.deleteProperty(window, 'visualViewport');
}

// ---------- Zeitgeber aus dem eigenen Code mitzählen ----------
/** Ausstehende Zeitgeber, die eigener Code (src/) gestellt hat, mit der Stelle; Bibliotheken und der Test zählen nicht. */
const ausstehend = new Map<unknown, string>();
const urSetTimeout = globalThis.setTimeout;
const urClearTimeout = globalThis.clearTimeout;

function eigeneStelle(): string | null {
  const zeilen = (new Error().stack ?? '').split('\n').slice(3);
  const erste = zeilen.find((z) => !z.includes('/tests/'));
  if (!erste || erste.includes('node_modules') || !erste.includes('/src/')) return null;
  return erste.replace(/^.*\/src\//, 'src/').replace(/\?[^:]*/, '').replace(/\)$/, '');
}

function zeitgeberZaehlen(): void {
  globalThis.setTimeout = function (rueckruf: (...a: unknown[]) => void, ms?: number, ...a: unknown[]) {
    const stelle = eigeneStelle();
    const id: unknown = urSetTimeout(() => {
      ausstehend.delete(id);
      rueckruf(...a);
    }, ms);
    if (stelle) ausstehend.set(id, stelle);
    return id;
  } as typeof setTimeout;
  globalThis.clearTimeout = function (id?: Parameters<typeof clearTimeout>[0]) {
    ausstehend.delete(id);
    urClearTimeout(id);
  } as typeof clearTimeout;
}

// ---------- Beobachter mitzählen ----------
/** Laufende Beobachter: `observe` gerufen, `disconnect` noch nicht. */
const beobachtend = new Set<object>();
const beobachterArt = new WeakMap<object, string>();
function beobachterAttrappe(art: string) {
  return class {
    constructor() {
      beobachterArt.set(this, art);
    }
    observe() {
      beobachtend.add(this);
    }
    unobserve() {}
    disconnect() {
      beobachtend.delete(this);
    }
    takeRecords() {
      return [];
    }
  };
}
const urMutationObserve = MutationObserver.prototype.observe;
const urMutationDisconnect = MutationObserver.prototype.disconnect;

function beobachterZaehlen(): void {
  vi.stubGlobal('ResizeObserver', beobachterAttrappe('ResizeObserver'));
  vi.stubGlobal('IntersectionObserver', beobachterAttrappe('IntersectionObserver'));
  MutationObserver.prototype.observe = function (ziel: Node, o?: MutationObserverInit) {
    beobachterArt.set(this, 'MutationObserver');
    beobachtend.add(this);
    urMutationObserve.call(this, ziel, o);
  };
  MutationObserver.prototype.disconnect = function () {
    beobachtend.delete(this);
    urMutationDisconnect.call(this);
  };
}

// ---------- Bedienen ----------
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Erster Knoten des Typs und seine Stelle. */
function knotenSuchen(e: Editor, typ: string): { pos: number; atom: boolean } | null {
  let fund: { pos: number; atom: boolean } | null = null;
  e.state.doc.descendants((n, pos) => {
    if (fund) return false;
    if (n.type.name === typ) fund = { pos, atom: n.isAtom };
    return true;
  });
  return fund;
}

/** Wählt den Knoten aus (oder setzt die Schreibmarke hinein) und fährt mit der Maus darüber, an die Schreibmarke. */
function auswaehlen(e: Editor, typ: string): HTMLElement | null {
  const fund = knotenSuchen(e, typ);
  if (!fund) return null;
  const { tr, doc } = e.state;
  if (fund.atom && NodeSelection.isSelectable(doc.nodeAt(fund.pos)!)) e.view.dispatch(tr.setSelection(NodeSelection.create(doc, fund.pos)));
  else e.view.dispatch(tr.setSelection(TextSelection.near(doc.resolve(fund.pos + 1))));
  const ansicht = e.view.nodeDOM(fund.pos) as HTMLElement | null;
  const marke = e.view.domAtPos(e.state.selection.from).node;
  const unterMaus = fund.atom ? ansicht : marke instanceof Element ? marke : marke.parentElement;
  unterMaus?.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 1, clientY: 1 }));
  return ansicht;
}

/** Knöpfe der Ansicht und der Erweiterungen (etwa der Griffe der Tabelle am Seitenkörper), nach dem Auswählen. */
function knoepfe(e: Editor, typ: string): HTMLButtonElement[] {
  const ansicht = auswaehlen(e, typ);
  const eigene = ansicht ? [...ansicht.querySelectorAll<HTMLButtonElement>('button')] : [];
  const daneben = [...document.body.querySelectorAll<HTMLButtonElement>('button')].filter((k) => !e.view.dom.contains(k));
  return [...eigene, ...daneben];
}

const knopfName = (k: HTMLButtonElement) => k.getAttribute('aria-label') || k.title || k.textContent?.trim() || k.className;

/** Ein offener Dateiwahl-Dialog endet, wie im Browser, mit "cancel". */
function dateiwahlBeenden(): void {
  document.querySelectorAll<HTMLInputElement>('input[type="file"]').forEach((f) => f.dispatchEvent(new Event('cancel')));
}

type Bedienung = (e: MarkdownCraftEditor) => void;

interface Weg {
  name: string;
  markdown: string;
  bedienen: Bedienung;
  ohneNetz?: boolean;
}

/** Knöpfe am Seitenkörper außerhalb des Editors, etwa in einem schwebenden Menü. */
function knoepfeDaneben(e: Editor): HTMLButtonElement[] {
  return [...document.body.querySelectorAll<HTMLButtonElement>('button')].filter((k) => !e.view.dom.contains(k));
}

/** Führt `erste` aus und liefert die Knöpfe, die dabei neu am Seitenkörper erschienen sind (die nächste Ebene). */
function naechsteEbene(e: MarkdownCraftEditor, erste: Bedienung): HTMLButtonElement[] {
  const vorher = new Set(knoepfeDaneben(e.tiptap));
  erste(e);
  return knoepfeDaneben(e.tiptap).filter((k) => !vorher.has(k) && k.isConnected);
}

function wegeFuer(typ: string, markdown: string): Weg[] {
  const name = (was: string) => `${typ} (${markdown.split('\n')[0].slice(0, 40)}): ${was}`;
  const wege: Weg[] = [
    { name: name('öffnen'), markdown, bedienen: () => undefined },
    { name: name('öffnen ohne Netz'), markdown, bedienen: () => undefined, ohneNetz: true },
    { name: name('auswählen'), markdown, bedienen: (e) => void auswaehlen(e.tiptap, typ) },
  ];
  // Wege, deren neue Knöpfe eine Ebene weiter gedrückt werden.
  const erste: { was: string; bedienen: Bedienung }[] = [
    { was: 'Klick', bedienen: (e) => auswaehlen(e.tiptap, typ)?.dispatchEvent(new MouseEvent('click', { bubbles: true })) },
    { was: 'Doppelklick', bedienen: (e) => auswaehlen(e.tiptap, typ)?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true })) },
    {
      was: 'Enter',
      bedienen: (e) => {
        auswaehlen(e.tiptap, typ);
        e.tiptap.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      },
    },
    {
      was: 'Kontextmenü',
      bedienen: (e) => {
        auswaehlen(e.tiptap, typ);
        e.kontextmenue?.();
      },
    },
  ];
  // Die Knöpfe zählt ein Editor zur Probe; jeder Knopf bekommt danach seinen eigenen.
  const probe = editorOeffnen(markdown);
  const namen = knoepfe(probe.editor.tiptap, typ).map(knopfName);
  editorSchliessen(probe);
  namen.forEach((knopf, i) =>
    erste.push({
      was: `Knopf ${i + 1} "${knopf}"`,
      bedienen: (e) => {
        knoepfe(e.tiptap, typ)[i]?.click();
        dateiwahlBeenden();
      },
    }),
  );
  for (const weg of erste) wege.push(...mitNaechsterEbene(name(weg.was), markdown, weg.bedienen));
  return wege;
}

/** Der Weg selbst und je Knopf, den er neu öffnet, ein Weg, der diesen Knopf danach drückt. */
function mitNaechsterEbene(name: string, markdown: string, bedienen: Bedienung): Weg[] {
  const ebene = editorOeffnen(markdown);
  const weiter = naechsteEbene(ebene.editor, bedienen).map(knopfName);
  editorSchliessen(ebene);
  document.body.replaceChildren();
  return [
    { name, markdown, bedienen },
    ...weiter.map((knopf, j) => ({
      name: `${name}, dann "${knopf}"`,
      markdown,
      bedienen: (e: MarkdownCraftEditor) => {
        naechsteEbene(e, bedienen)[j]?.click();
        dateiwahlBeenden();
      },
    })),
  ];
}

/** Wege, die keine Ansicht öffnet: Einfügen mit sofortiger Bearbeitung, Einfüge-Raster, Link-Fenster, Slash-Menü. */
function weitereWege(): Weg[] {
  const befehl = (was: string, ausfuehren: (e: Editor) => void): [string, string, Bedienung] => [
    `Einfügen: ${was}`, 'Text', (e) => {
      e.tiptap.commands.focus('end');
      ausfuehren(e.tiptap);
    },
  ];
  const wege: [string, string, Bedienung][] = [
    befehl('Formel im Text', (e) => e.commands.formelEinfuegen()),
    befehl('Formelblock', (e) => e.commands.formelBlockEinfuegen()),
    befehl('Formel in der Werkstatt', (e) => e.commands.formelWerkstattEinfuegen()),
    befehl('Diagramm', (e) => e.commands.diagrammEinfuegen()),
    befehl('SVG', (e) => e.commands.svgEinfuegen()),
    ['Einfüge-Raster der Tabelle', 'Text', (e) => void rasterOeffnen(e.tiptap)],
    ['Link-Fenster', 'Ein Wort hier', (e) => {
      e.tiptap.commands.setTextSelection({ from: 5, to: 9 });
      linkFensterOeffnen(e.tiptap);
    }],
    ['Slash-Menü', 'Text', (e) => {
      e.tiptap.commands.focus('end');
      e.tiptap.commands.insertContent('<p></p>');
      e.tiptap.commands.insertContent('/');
    }],
  ];
  return wege.flatMap(([name, markdown, bedienen]) => mitNaechsterEbene(name, markdown, bedienen));
}

interface Offen {
  editor: MarkdownCraftEditor;
  ziel: HTMLElement;
}

function editorOeffnen(markdown: string): Offen {
  const ziel = document.createElement('div');
  document.body.append(ziel);
  return { editor: erstelleEditor(ziel, markdown, kontext), ziel };
}

function editorSchliessen({ editor, ziel }: Offen): void {
  editor.zerstoeren();
  ziel.remove();
}

interface Befund {
  weg: string;
  koerper: string[];
  listener: string[];
  beobachter: string[];
  zeitgeber: string[];
  verweis: WeakRef<object>;
}

/** Öffnen, bedienen, abbauen; ohne Verweis im Test, der sonst Seite oder Editor hielte. Liefert auch die Zeitgeber aus dem eigenen Code, die beim Abbau noch ausstehen. */
async function durchspielen(weg: Weg): Promise<{ verweis: WeakRef<object>; zeitgeber: string[] }> {
  const netz = weg.ohneNetz ? vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false) : null;
  try {
    const offen = editorOeffnen(weg.markdown);
    await pause(0);
    ausstehend.clear();
    weg.bedienen(offen.editor);
    const verweis = new WeakRef<object>(offen.editor.tiptap);
    editorSchliessen(offen);
    const zeitgeber = [...ausstehend.values()];
    ausstehend.clear();
    return { verweis, zeitgeber };
  } finally {
    netz?.mockRestore();
  }
}

async function pruefen(weg: Weg): Promise<Befund> {
  document.body.replaceChildren();
  const vorher = new Set(angemeldet);
  const beobachterVorher = new Set(beobachtend);
  const { verweis, zeitgeber } = await durchspielen(weg);
  // Zeitgeber der Bibliotheken und spät angemeldete Listener laufen hier ab.
  await pause(40);
  const koerper = [...document.body.children].map((el) => el.className || el.tagName.toLowerCase());
  const listener = [...angemeldet]
    .filter((a) => !vorher.has(a))
    .filter((a) => !EINMAL_JE_DOKUMENT.has(`${a.ziel} ${a.typ}`))
    .map((a) => `${a.ziel} ${a.typ}${typeof a.fn === 'function' && a.fn.name ? ` (${a.fn.name})` : ''}`);
  for (const a of angemeldet) if (!vorher.has(a)) angemeldet.delete(a);
  const beobachter = [...beobachtend].filter((b) => !beobachterVorher.has(b)).map((b) => beobachterArt.get(b) ?? '?');
  for (const b of [...beobachtend]) if (!beobachterVorher.has(b)) beobachtend.delete(b);
  document.body.replaceChildren();
  return { weg: weg.name, koerper, listener, beobachter, zeitgeber, verweis };
}
/** Eine Gruppe von Wegen: alle Wege einer Probe, oder die Wege ohne eigene Ansicht. Die Wege entstehen erst im Teil, der sie prüft. */
interface Gruppe {
  name: string;
  wege: () => Weg[];
}

/** Alle Gruppen in fester Reihenfolge: je Knotentyp und Probe eine, dazu die Wege ohne eigene Ansicht. */
function gruppen(): Gruppe[] {
  const jeProbe = Object.entries(PROBEN).flatMap(([typ, proben]) => proben.map((md): Gruppe => ({ name: typ, wege: () => wegeFuer(typ, md) })));
  return [...jeProbe, { name: 'ohne eigene Ansicht', wege: weitereWege }];
}

/** Gruppen des Teils `teil` (ab 1) von `teile`, reihum verteilt; jede Gruppe gehört genau einem Teil. */
function gruppenDesTeils(teil: number, teile: number): Gruppe[] {
  return gruppen().filter((_, i) => i % teile === teil - 1);
}

/**
 * Meldet die Prüfung für Teil `teil` von `teile` an. Teil 1 prüft zusätzlich, dass jede Knotenansicht eine Probe hat
 * und dass die Teile zusammen jede Gruppe genau einmal abdecken.
 */
export function abbauPruefen(teil: number, teile: number): void {
  describe(`Abbau aller Ansichten, Teil ${teil} von ${teile}`, () => {
    beforeAll(() => {
      listenerZaehlen();
      zeitgeberZaehlen();
      beobachterZaehlen();
    });
    afterAll(zaehlenBeenden);

    if (teil === 1) {
      it('jede Knotenansicht des Editors hat eine Probe', () => {
        const offen = editorOeffnen('');
        const typen = Object.keys((offen.editor.tiptap.view as unknown as { nodeViews: Record<string, unknown> }).nodeViews);
        editorSchliessen(offen);
        expect(typen.length).toBeGreaterThan(15);
        expect(typen.filter((t) => !PROBEN[t])).toEqual([]);
      });

      it('die Teile decken jede Gruppe genau einmal ab', () => {
        const alle = gruppen();
        const verteilt = Array.from({ length: teile }, (_, i) => gruppenDesTeils(i + 1, teile)).flat();
        expect(verteilt.length).toBe(alle.length);
        expect(new Set(verteilt).size).toBe(alle.length);
        expect(alle.length).toBeGreaterThan(teile);
      });
    }

    it('nach dem Abbau bleibt nichts am Seitenkörper, kein Listener an document und window, kein Beobachter und kein Editor', async () => {
      const eigene = gruppenDesTeils(teil, teile);
      const wege = eigene.flatMap((g) => g.wege());
      const befunde: Befund[] = [];
      for (const weg of wege) befunde.push(await pruefen(weg));

      // Der Verlauf merkt sich den zuletzt bearbeiteten Editor, bis eine Änderung in einem anderen ankommt.
      const weiter = editorOeffnen('Weiter');
      weiter.editor.tiptap.commands.insertContent('!');
      const ende = Date.now() + 5000;
      let lebend = befunde.filter((b) => b.verweis.deref());
      while (lebend.length && Date.now() < ende) {
        await pause(30);
        speicherbereinigung();
        lebend = befunde.filter((b) => b.verweis.deref());
      }
      editorSchliessen(weiter);

      const reste = befunde
        .map((b) => ({ weg: b.weg, koerper: b.koerper, listener: b.listener, beobachter: b.beobachter, zeitgeber: b.zeitgeber, lebt: lebend.includes(b) }))
        .filter((b) => b.koerper.length || b.listener.length || b.beobachter.length || b.zeitgeber.length || b.lebt);
      // Jede Gruppe bringt mindestens ihre festen Wege (öffnen, ohne Netz, auswählen, Klick, Doppelklick, Enter, Kontextmenü).
      expect(eigene.length).toBeGreaterThan(0);
      expect(befunde.length).toBeGreaterThanOrEqual(eigene.length * 7);
      expect(reste).toEqual([]);
    }, 600000);
  });
}
