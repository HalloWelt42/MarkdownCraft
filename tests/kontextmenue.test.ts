/**
 * Eigenes Kontextmenü, Griff auf Abruf am Telefon und Zellauswahl am Finger im echten
 * Editor mit allen Paketen. Jede Prüfung hat ihre Gegenprobe: Umschalt und Rechtsklick, Finger auf Text, Maus statt
 * Finger, Leeren einer einzelnen Zelle.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { NodeSelection, TextSelection } from '@tiptap/pm/state';
import { CellSelection } from '@tiptap/pm/tables';
import { erstelleEditor } from '../src/editor';
import type { EditorKontext, MarkdownCraftEditor } from '../src/editor/vertrag';
import { kontextTeile, zwischenablageFreigabeSetzen } from '../src/editor/menues/kontextmenue';
import { blockAn, blockTeile, obersterBlock } from '../src/editor/menues/blockoperationen';
import { schwebendSchliessen, type MenueTeil } from '../src/editor/erweiterungen/bloecke/gemeinsam/schwebend';
import * as tabelle from '../src/editor/erweiterungen/bloecke/tabelle/aktionen';
import { T } from '../src/texte/editor-menues';
import { TEXTE_BLOECKE } from '../src/texte/editor-bloecke';
import { LANGDRUCK } from '../src/editor/langdruck';

const TB = TEXTE_BLOECKE.tabelle;

const kontext: EditorKontext = {
  seitenPfad: () => 'Seite.md',
  anhangSpeichern: async () => 'assets/datei',
  anhangSchreiben: async () => {},
  anhangLesen: async () => null,
  anzeigeUrl: async (v) => v,
  seitenSuchen: () => [],
  linkAufSeite: (pfad) => pfad,
  linkOeffnen: vi.fn(),
  seiteAnlegen: async () => null,
  unterseiten: () => [],
  melden: vi.fn(),
  dunkel: () => false,
  zeichnungQuelle: () => '',
};

const offen: MarkdownCraftEditor[] = [];
const abraeumen: (() => void)[] = [];
afterEach(() => {
  schwebendSchliessen();
  abraeumen.splice(0).forEach((f) => f());
  offen.splice(0).forEach((e) => e.zerstoeren());
  document.body.replaceChildren();
  vi.clearAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  zwischenablageFreigabeSetzen(false);
});

function editor(markdown: string, modus: 'bearbeiten' | 'lesen' = 'bearbeiten'): MarkdownCraftEditor {
  const ziel = document.createElement('div');
  document.body.append(ziel);
  const e = erstelleEditor(ziel, markdown, kontext, { modus });
  offen.push(e);
  return e;
}

function posVon(e: MarkdownCraftEditor, wort: string): number {
  let von = -1;
  e.tiptap.state.doc.descendants((k, pos) => {
    if (von === -1 && k.isText && k.text?.includes(wort)) von = pos + k.text.indexOf(wort);
  });
  return von;
}

function auswaehlen(e: MarkdownCraftEditor, wort: string): void {
  const von = posVon(e, wort);
  e.tiptap.commands.setTextSelection({ from: von, to: von + wort.length });
}

/** Titel aller Einträge und Köpfe, auch in Gruppen, in Reihenfolge. */
function titel(teile: MenueTeil[]): string[] {
  return teile.flatMap((t) => {
    if (t.art === 'eintrag' || t.art === 'kopf') return [t.titel];
    if (t.art === 'gruppe') return [`[${t.titel}]`, ...titel(t.teile)];
    if (t.art === 'knoepfe') return t.knoepfe.map((k) => `(${k.titel})`);
    return [];
  });
}

function eintrag(teile: MenueTeil[], name: string): Extract<MenueTeil, { art: 'eintrag' }> | undefined {
  for (const t of teile) {
    if (t.art === 'eintrag' && t.titel === name) return t;
    if (t.art === 'gruppe') {
      const innen = eintrag(t.teile, name);
      if (innen) return innen;
    }
  }
  return undefined;
}

/** Tabellenzeilen ohne Füllzeichen, damit Spaltenbreiten den Vergleich nicht stören. */
function flach(text: string): string {
  return text.replace(/ +/g, ' ').replace(/-{3,}/g, '---');
}

function rechtsklick(ziel: Element, werte: MouseEventInit = {}): MouseEvent {
  const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: 5, clientY: 5, ...werte });
  ziel.dispatchEvent(e);
  return e;
}

/**
 * jsdom kennt weder DataTransfer noch ClipboardEvent mit Inhalt: Beides nachbilden, dazu eine Zwischenablage mit den
 * Teilen. Liefert die Art jedes Einfügen-Ereignisses am Dokument.
 */
function zwischenablageNachbilden(teile: { typ: string; inhalt: string }[]): string[] {
  class Daten {
    private readonly texte = new Map<string, string>();
    readonly files: File[] = [];
    readonly items = { add: (datei: File) => this.files.push(datei) };
    get types(): string[] {
      return [...this.texte.keys(), ...(this.files.length ? ['Files'] : [])];
    }
    setData(typ: string, wert: string): void {
      this.texte.set(typ, wert);
    }
    getData(typ: string): string {
      return this.texte.get(typ) ?? '';
    }
  }
  vi.stubGlobal('DataTransfer', Daten);
  vi.stubGlobal('ClipboardEvent', class extends Event {
    readonly clipboardData: Daten | null;
    constructor(art: string, init: EventInit & { clipboardData?: Daten } = {}) {
      super(art, init);
      this.clipboardData = init.clipboardData ?? null;
    }
  });
  const inhalt = teile.map((t) => ({ types: [t.typ], getType: async () => new Blob([t.inhalt], { type: t.typ }) }));
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { read: async () => inhalt } });
  const ereignisse: string[] = [];
  const merken = (e: Event) => ereignisse.push(e.type);
  document.addEventListener('paste', merken);
  abraeumen.push(() => document.removeEventListener('paste', merken));
  return ereignisse;
}

/** Zwei Überschriften mit Text, in jedem Behälter, der Überschriften enthalten kann. */
const INNEN = ['## Innen', 'innen', '## Weiter', 'weiter'].join('\n\n');
const BEHAELTER: [string, string][] = [
  ['Aufklapper', `:::details Titel\n\n${INNEN}\n\n:::\n`],
  ['Spalte', `::::spalten gleich\n\n:::spalte\n\n${INNEN}\n\n:::\n\n:::spalte\n\nrechts\n\n:::\n\n::::\n`],
  ['Hinweisbox', `> [!info]\n> ${INNEN.split('\n\n').join('\n>\n> ')}\n`],
];

function finger(ziel: Element, art: string, x = 5, y = 5): void {
  const e = new MouseEvent(art, { bubbles: true, cancelable: true, clientX: x, clientY: y });
  for (const [k, v] of Object.entries({ pointerId: 1, pointerType: 'touch' })) Object.defineProperty(e, k, { value: v });
  ziel.dispatchEvent(e);
}

describe('Kontextmenü: Teile je Stelle', () => {
  it('im Absatz ohne Auswahl: Einfügen und die Einträge des Blockmenüs', () => {
    const e = editor('Ein Absatz.\n');
    e.tiptap.commands.setTextSelection(3);
    const teile = kontextTeile(e.tiptap, kontext, { pos: 3, ziel: null, finger: false });
    expect(titel(teile)).toEqual([
      T.kontext.einfuegen, T.kontext.block, `[${T.blocktyp.umwandeln}]`,
      ...['text', 'ueberschrift1', 'ueberschrift2', 'ueberschrift3', 'aufzaehlung', 'nummeriert', 'aufgaben', 'zitat', 'code', 'hinweisbox', 'aufklapper'].map(
        (id) => ({ text: T.blocktyp.text, ueberschrift1: T.blocktyp.ueberschrift(1), ueberschrift2: T.blocktyp.ueberschrift(2), ueberschrift3: T.blocktyp.ueberschrift(3), aufzaehlung: T.blocktyp.aufzaehlung, nummeriert: T.blocktyp.nummeriert, aufgaben: T.blocktyp.aufgaben, zitat: T.blocktyp.zitat, code: T.blocktyp.code, hinweisbox: T.blocktyp.hinweisbox, aufklapper: T.blocktyp.aufklapper })[id as 'text'],
      ),
      T.griff.duplizieren, T.griff.nachOben, T.griff.nachUnten, T.griff.alsMarkdown, T.griff.loeschen,
    ]);
    // Einziger Block: Verschieben geht nicht, der Eintrag ist gesperrt statt tot.
    expect(eintrag(teile, T.griff.nachOben)?.gesperrt).toBe(true);
  });

  it('mit Textauswahl: Ausschneiden, Kopieren, Formate, Link setzen; der Block wird zur Gruppe', () => {
    const e = editor('Ein Wort hier.\n');
    auswaehlen(e, 'Wort');
    const namen = titel(kontextTeile(e.tiptap, kontext, { pos: posVon(e, 'Wort'), ziel: null, finger: false }));
    expect(namen.slice(0, 3)).toEqual([T.kontext.ausschneiden, T.kontext.kopieren, T.kontext.einfuegen]);
    expect(namen).toContain(`(${T.format.fett})`);
    expect(namen).toContain(T.kontext.linkSetzen);
    expect(namen).toContain(T.format.entfernen);
    expect(namen).toContain(`[${T.kontext.block}]`);
  });

  it('Einfügen ohne Freigabe nennt die Taste, mit Freigabe fügt es ein', async () => {
    const e = editor('Ein Absatz.\n');
    e.tiptap.commands.setTextSelection(4);
    const ohne = eintrag(kontextTeile(e.tiptap, kontext, { pos: 4, ziel: null, finger: false }), T.kontext.einfuegen)!;
    ohne.aktion();
    expect(kontext.melden).toHaveBeenCalledWith(expect.stringContaining('V'), 'info');
    expect(e.markdown()).toBe('Ein Absatz.\n');

    zwischenablageFreigabeSetzen(true);
    const ereignisse = zwischenablageNachbilden([{ typ: 'text/plain', inhalt: 'XY' }]);
    const mit = eintrag(kontextTeile(e.tiptap, kontext, { pos: 4, ziel: null, finger: false }), T.kontext.einfuegen)!;
    mit.aktion();
    await new Promise((r) => setTimeout(r, 0));
    expect(e.markdown()).toBe('EinXY Absatz.\n');
    // Derselbe Weg wie Mod+V: ein Einfügen-Ereignis am Editor, das die Erweiterungen sehen.
    expect(ereignisse).toEqual(['paste']);
  });

  it('Einfügen über das Menü reicht Bilder der Zwischenablage wie Mod+V als Datei weiter', async () => {
    const e = editor('Ein Absatz.\n');
    e.tiptap.commands.setTextSelection(4);
    zwischenablageFreigabeSetzen(true);
    zwischenablageNachbilden([{ typ: 'image/png', inhalt: 'PNG' }]);
    let dateien: File[] = [];
    e.tiptap.view.dom.addEventListener('paste', (ereignis) => {
      dateien = [...((ereignis as ClipboardEvent).clipboardData?.files ?? [])];
    });
    eintrag(kontextTeile(e.tiptap, kontext, { pos: 4, ziel: null, finger: false }), T.kontext.einfuegen)!.aktion();
    await new Promise((r) => setTimeout(r, 0));
    expect(dateien.map((d) => [d.name, d.type])).toEqual([[`${T.kontext.bildName}.png`, 'image/png']]);
  });

  it('"Löschen" steht an Bild und Tabelle nur einmal; ein Absatz behält es in der Gruppe "Block"', () => {
    const e = editor('Absatz\n\n![Bild](a.png)\n\n| a |\n| --- |\n| x |\n');
    let bildPos = -1;
    e.tiptap.state.doc.forEach((k, pos) => {
      if (k.type.name === 'bild') bildPos = pos;
    });
    const bild = titel(kontextTeile(e.tiptap, kontext, { pos: bildPos, ziel: e.tiptap.view.nodeDOM(bildPos) as Element, finger: false }));
    expect(bild).toContain(`[${T.kontext.block}]`);
    expect(bild.filter((t) => t === T.griff.loeschen)).toHaveLength(1);
    const zelle = posVon(e, 'x');
    e.tiptap.commands.setTextSelection(zelle);
    const tabellenMenue = titel(kontextTeile(e.tiptap, kontext, { pos: zelle, ziel: null, finger: false }));
    expect(tabellenMenue).toContain(TB.tabelleLoeschen);
    expect(tabellenMenue).not.toContain(T.griff.loeschen);
    // Gegenprobe: Im Absatz löscht nur die Gruppe "Block".
    e.tiptap.commands.setTextSelection(2);
    expect(titel(kontextTeile(e.tiptap, kontext, { pos: 2, ziel: null, finger: false }))).toContain(T.griff.loeschen);
  });

  it('auf einem Link: Öffnen, Bearbeiten, Adresse kopieren, Entfernen', () => {
    const e = editor('Siehe [Plan](https://beispiel.de) hier.\n');
    e.tiptap.commands.setTextSelection(posVon(e, 'Plan') + 1);
    const teile = kontextTeile(e.tiptap, kontext, { pos: posVon(e, 'Plan') + 1, ziel: null, finger: false });
    expect(titel(teile)).toEqual(expect.arrayContaining([T.kontext.link, T.kontext.linkOeffnen, T.kontext.linkBearbeiten, T.kontext.linkKopieren, T.kontext.linkEntfernen]));
    eintrag(teile, T.kontext.linkOeffnen)!.aktion();
    expect(kontext.linkOeffnen).toHaveBeenCalledWith('https://beispiel.de');
    eintrag(teile, T.kontext.linkEntfernen)!.aktion();
    expect(e.markdown()).toBe('Siehe Plan hier.\n');
  });

  it('Gegenprobe: ein Wiki-Link hat keine Adresse zum Kopieren', () => {
    const e = editor('Siehe [[Reiseplan]] hier.\n');
    const pos = posVon(e, 'Reiseplan') + 1;
    e.tiptap.commands.setTextSelection(pos);
    const namen = titel(kontextTeile(e.tiptap, kontext, { pos, ziel: null, finger: false }));
    expect(namen).toEqual(expect.arrayContaining([T.kontext.linkOeffnen, T.kontext.linkBearbeiten, T.kontext.linkEntfernen]));
    expect(namen).not.toContain(T.kontext.linkKopieren);
  });

  it('in der Leseansicht nur Kopieren und Link; ohne Auswahl gibt es nichts', () => {
    const e = editor('Ein Wort hier.\n', 'lesen');
    expect(kontextTeile(e.tiptap, kontext, { pos: 3, ziel: null, finger: false })).toEqual([]);
    auswaehlen(e, 'Wort');
    expect(titel(kontextTeile(e.tiptap, kontext, { pos: 3, ziel: null, finger: false }))).toEqual([T.kontext.kopieren]);
  });

  it('in einer Tabellenzelle steht das Zellmenü; "Zellen auswählen" nur am Finger', () => {
    const e = editor('| a | b |\n| --- | --- |\n| c | d |\n');
    const pos = posVon(e, 'c');
    e.tiptap.commands.setTextSelection(pos);
    const maus = titel(kontextTeile(e.tiptap, kontext, { pos, ziel: null, finger: false }));
    expect(maus).toEqual(expect.arrayContaining([TB.zelle, TB.verbinden, TB.teilen, TB.leeren, TB.tabelleLoeschen]));
    expect(maus).not.toContain(TB.zellenAuswaehlen);
    // Am Finger: ohne Zwischenablage und Format (das macht das Gerät), mit "Zellen auswählen".
    const amFinger = titel(kontextTeile(e.tiptap, kontext, { pos, ziel: null, finger: true }));
    expect(amFinger).toContain(TB.zellenAuswaehlen);
    expect(amFinger).not.toContain(T.kontext.einfuegen);
  });
});

describe('Kontextmenü: Rechtsklick und Gegenproben', () => {
  it('Rechtsklick öffnet MarkdownCrafts Menü statt des Browsermenüs', () => {
    const e = editor('Ein Absatz.\n');
    const ereignis = rechtsklick(e.tiptap.view.dom.querySelector('p')!);
    expect(ereignis.defaultPrevented).toBe(true);
    expect(document.querySelector('.kt-kontextmenue')).not.toBeNull();
  });

  it('Umschalt und Rechtsklick lässt das Menü des Browsers', () => {
    const e = editor('Ein Absatz.\n');
    const ereignis = rechtsklick(e.tiptap.view.dom.querySelector('p')!, { shiftKey: true });
    expect(ereignis.defaultPrevented).toBe(false);
    expect(document.querySelector('.kt-kontextmenue')).toBeNull();
  });

  it('kam die letzte Berührung vom Finger, gehört das Menü auf Text dem Gerät', () => {
    const e = editor('Ein Absatz.\n');
    const p = e.tiptap.view.dom.querySelector('p')!;
    finger(p, 'pointerdown');
    finger(p, 'pointerup');
    expect(rechtsklick(p).defaultPrevented).toBe(false);
  });

  it('ohne Einträge (Leseansicht ohne Auswahl) bleibt das Menü des Browsers', () => {
    const e = editor('Ein Absatz.\n', 'lesen');
    expect(rechtsklick(e.tiptap.view.dom.querySelector('p')!).defaultPrevented).toBe(false);
  });

  it('über den Befehl der Hülle öffnet es an der Schreibmarke', () => {
    const e = editor('Ein Absatz.\n');
    e.tiptap.commands.setTextSelection(3);
    expect(e.kontextmenue?.()).toBe(true);
    expect(document.querySelector('.kt-kontextmenue [role="menu"], .kt-kontextmenue')).not.toBeNull();
  });
});

describe('Blockmenü als Daten und Griff auf Abruf', () => {
  it('Umwandeln nur für umwandelbare Blöcke; eine Tabelle hat keins', () => {
    const e = editor('Absatz\n\n| a |\n| --- |\n| x |\n');
    e.tiptap.commands.setTextSelection(2);
    expect(titel(blockTeile(e.tiptap, blockAn(e.tiptap, 0)!, kontext))[0]).toBe(`[${T.blocktyp.umwandeln}]`);
    const tabellenOrt = obersterBlock(e.tiptap, posVon(e, 'x'))!;
    expect(tabellenOrt.node.type.name).toBe('table');
    expect(titel(blockTeile(e.tiptap, tabellenOrt, kontext))).not.toContain(`[${T.blocktyp.umwandeln}]`);
  });

  it('Umwandeln in Überschrift wirkt auf den Block', () => {
    const e = editor('Absatz\n');
    e.tiptap.commands.setTextSelection(2);
    eintrag(blockTeile(e.tiptap, blockAn(e.tiptap, 0)!, kontext), T.blocktyp.ueberschrift(2))!.aktion();
    expect(e.markdown()).toBe('## Absatz\n');
  });

  it('der Griff zeigt sich auf Abruf am Block und geht danach wieder', () => {
    const e = editor('Eins\n\nZwei\n');
    const abruf = e.tiptap.storage.ktGriff.abruf!;
    const rahmen = document.querySelector('.kt-griff-rahmen')!;
    const knopf = abruf.zeigen(blockAn(e.tiptap, 6)!.pos);
    expect(knopf?.matches('button.ziehen')).toBe(true);
    expect(rahmen.classList.contains('kt-griff-gezeigt')).toBe(true);
    abruf.freigeben();
    expect(rahmen.classList.contains('kt-griff-gezeigt')).toBe(false);
  });

  it('langes Drücken auf einen Block ohne Text öffnet das Menü mit dem Block, ohne Zwischenablage', () => {
    vi.useFakeTimers();
    const e = editor('Text davor\n\n---\n\nText danach\n');
    const linie = e.tiptap.view.dom.querySelector('hr')!;
    finger(linie, 'pointerdown');
    vi.advanceTimersByTime(LANGDRUCK.dauerMs);
    const menue = document.querySelector('.kt-kontextmenue');
    expect(menue).not.toBeNull();
    expect(menue!.textContent).toContain(T.griff.loeschen);
    expect(menue!.textContent).not.toContain(T.kontext.einfuegen);
    expect(e.tiptap.state.selection).toBeInstanceOf(NodeSelection);
    finger(linie, 'pointerup');
    vi.advanceTimersByTime(LANGDRUCK.dauerMs);
    // Die Einträge gelten der Linie selbst, nicht dem Block dahinter.
    [...menue!.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === T.griff.loeschen)!.click();
    expect(e.markdown()).toBe('Text davor\n\nText danach\n');
  });

  it('langes Drücken auf den Pfeil einer Überschrift in einem Behälter öffnet das Menü dieser Überschrift', () => {
    vi.useFakeTimers();
    for (const [art, md] of BEHAELTER) {
      const e = editor(`Davor\n\n${md}`);
      const ueberschriften = () => {
        const liste: string[] = [];
        e.tiptap.state.doc.descendants((k, pos) => {
          if (k.type.name === 'heading') liste.push(`${k.textContent} in ${e.tiptap.state.doc.resolve(pos).parent.type.name}`);
        });
        return liste;
      };
      const vorher = ueberschriften();
      expect(vorher, art).toHaveLength(2);
      expect(vorher.filter((u) => u.endsWith(' in doc')), `${art}: beide Überschriften im Behälter`).toEqual([]);
      const pfeil = [...e.tiptap.view.dom.querySelectorAll('h2')].find((h) => h.textContent === 'Innen')!.querySelector('.kt-klapp')!;
      finger(pfeil, 'pointerdown');
      vi.advanceTimersByTime(LANGDRUCK.dauerMs);
      const menue = document.querySelector('.kt-kontextmenue');
      expect(menue, art).not.toBeNull();
      finger(pfeil, 'pointerup');
      vi.advanceTimersByTime(LANGDRUCK.dauerMs);
      // "Nach unten" gilt der inneren Überschrift: Sie rückt im Behälter mit ihrem Abschnitt hinter "Weiter".
      [...menue!.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === T.griff.nachUnten)!.click();
      expect(ueberschriften(), art).toEqual([vorher[1], vorher[0]]);
      expect(e.markdown().startsWith('Davor\n\n'), art).toBe(true);
      schwebendSchliessen();
    }
  });

  it('am Telefon steht nach langem Drücken auf den Pfeil kein Griff auf der Überschrift, das Menü hängt unter ihr', () => {
    vi.useFakeTimers();
    // Telefon: Finger und schmales Fenster, dort erscheint der Griff nur auf Abruf (griff.ts).
    vi.stubGlobal('matchMedia', (abfrage: string) => ({
      matches: abfrage.includes('pointer: coarse'), media: abfrage, onchange: null,
      addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
    }));
    for (const [art, md] of [['oben', `${INNEN}\n`], ...BEHAELTER]) {
      const e = editor(`Davor\n\n${md}`);
      const ueberschrift = [...e.tiptap.view.dom.querySelectorAll('h2')].find((h) => h.textContent === 'Innen')!;
      ueberschrift.getBoundingClientRect = () => ({ x: 40, y: 100, left: 40, top: 100, right: 240, bottom: 130, width: 200, height: 30, toJSON: () => ({}) });
      const pfeil = ueberschrift.querySelector('.kt-klapp')!;
      finger(pfeil, 'pointerdown');
      vi.advanceTimersByTime(LANGDRUCK.dauerMs);
      const menue = document.querySelector<HTMLElement>('.kt-kontextmenue');
      expect(menue, art).not.toBeNull();
      expect(document.querySelector('.kt-griff-gezeigt'), `${art}: kein Griff auf dem Text`).toBeNull();
      expect(parseFloat(menue!.style.top), `${art}: Menü unter der Überschrift`).toBeGreaterThanOrEqual(130);
      finger(pfeil, 'pointerup');
      vi.advanceTimersByTime(LANGDRUCK.dauerMs);
      schwebendSchliessen();
    }
  });

  it('Gegenprobe: langes Drücken auf Text bleibt beim Gerät', () => {
    vi.useFakeTimers();
    const e = editor('Text davor\n\n---\n');
    const absatz = e.tiptap.view.dom.querySelector('p')!;
    finger(absatz, 'pointerdown');
    vi.advanceTimersByTime(LANGDRUCK.dauerMs * 2);
    expect(document.querySelector('.kt-kontextmenue')).toBeNull();
    finger(absatz, 'pointerup');
  });
});

describe('Zellauswahl am Finger', () => {
  const TABELLE = '| a | b | c |\n| --- | --- | --- |\n| d | e | f |\n| g | h | i |\n';

  function zellPos(e: MarkdownCraftEditor, text: string): number {
    return tabelle.zielAusPosition(e.tiptap.state.doc, posVon(e, text))!.zellePos;
  }

  beforeEach(() => {
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => null });
  });

  function beruehren(e: MarkdownCraftEditor, zelle: Element): void {
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => zelle });
    const punkt = { clientX: 10, clientY: 10, identifier: 1, target: zelle } as unknown as Touch;
    const start = new Event('touchstart', { bubbles: true, cancelable: true });
    Object.defineProperty(start, 'touches', { value: [punkt] });
    e.tiptap.view.dom.dispatchEvent(start);
    const ende = new Event('touchend', { bubbles: true, cancelable: true });
    Object.defineProperties(ende, { touches: { value: [] }, changedTouches: { value: [punkt] } });
    e.tiptap.view.dom.dispatchEvent(ende);
  }

  function starten(e: MarkdownCraftEditor, text: string): void {
    const pos = posVon(e, text);
    e.tiptap.commands.setTextSelection(pos);
    eintrag(kontextTeile(e.tiptap, kontext, { pos, ziel: null, finger: true }), TB.zellenAuswaehlen)!.aktion();
  }

  it('beginnt mit einer Zelle, Tippen zieht das Rechteck, Fertig beendet', () => {
    const e = editor(TABELLE);
    starten(e, 'd');
    const leiste = document.querySelector('.kt-tabelle-zellwahl')!;
    expect(leiste).not.toBeNull();
    expect(leiste.textContent).toContain(TB.zellenAnzahl(1));
    const zelleH = e.tiptap.view.nodeDOM(zellPos(e, 'h')) as HTMLElement;
    beruehren(e, zelleH);
    expect(e.tiptap.state.selection).toBeInstanceOf(CellSelection);
    expect(tabelle.auswahlAnzahl(e.tiptap)).toBe(4);
    expect(leiste.textContent).toContain(TB.zellenAnzahl(4));
    [...leiste.querySelectorAll('button')].find((b) => b.textContent === TB.fertig)!.click();
    expect(document.querySelector('.kt-tabelle-zellwahl')).toBeNull();
    expect(e.tiptap.state.selection).toBeInstanceOf(TextSelection);
  });

  it('Verbinden, Leeren und Ausrichten wirken auf die ganze Auswahl', () => {
    const e = editor(TABELLE);
    starten(e, 'd');
    beruehren(e, e.tiptap.view.nodeDOM(zellPos(e, 'e')) as HTMLElement);
    const leiste = document.querySelector('.kt-tabelle-zellwahl')!;
    const knopf = (titelText: string) => leiste.querySelector<HTMLButtonElement>(`button[title="${titelText}"]`)!;
    knopf(TB.leeren).click();
    expect(flach(e.markdown())).toContain('| | | f |');
    tabelle.auswahlAusrichten(e.tiptap, 'center');
    // Markdown kennt die Ausrichtung nur je Spalte: Die beiden Spalten der Auswahl sind mittig, die dritte nicht.
    expect(flach(e.markdown())).toContain('| :-: | :-: | --- |');
    expect(tabelle.auswahlAnzahl(e.tiptap)).toBe(2);
    // Ein Schritt: Rückgängig nimmt die Ausrichtung zurück und lässt die Auswahl, wie sie war (nicht die ganzen Spalten).
    e.tiptap.commands.undo();
    expect(flach(e.markdown())).toContain('| --- | --- | --- |');
    expect(tabelle.auswahlAnzahl(e.tiptap)).toBe(2);
    tabelle.auswahlAusrichten(e.tiptap, 'center');
    knopf(TB.verbinden).click();
    let breite = 0;
    e.tiptap.state.doc.descendants((k) => {
      if (k.type.spec.tableRole === 'cell' && k.attrs.colspan > breite) breite = k.attrs.colspan as number;
    });
    expect(breite).toBe(2);
  });

  it('Gegenprobe: ohne Zellauswahl leert "Leeren" nur die eine Zelle', () => {
    const e = editor(TABELLE);
    e.tiptap.commands.setTextSelection(posVon(e, 'e'));
    tabelle.leeren(e.tiptap, tabelle.zielAusPosition(e.tiptap.state.doc, posVon(e, 'e'))!, 'zelle');
    expect(flach(e.markdown())).toContain('| d | | f |');
    expect(flach(e.markdown())).toContain('| g | h | i |');
  });

  it('Gegenprobe: ein Tippen ohne laufende Zellauswahl ändert die Auswahl nicht', () => {
    const e = editor(TABELLE);
    e.tiptap.commands.setTextSelection(posVon(e, 'd'));
    beruehren(e, e.tiptap.view.nodeDOM(zellPos(e, 'h')) as HTMLElement);
    expect(e.tiptap.state.selection).toBeInstanceOf(TextSelection);
  });
});
