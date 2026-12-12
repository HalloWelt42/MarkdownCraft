/**
 * Aufklapper mit Titel als Überschrift und Auszeichnung im Titel, Klappen von Überschriften auf jeder Ebene,
 * Klappzustand je Gerät, alle auf- und zuklappen, Freilegen beim Springen und Suchen, Einpacken und Auflösen.
 * Rundläufe byte-genau mit vielen Kombinationen (Überschriften, Tabellen leer und voll, Code, Formeln, Hinweisboxen,
 * Spalten, Links mit Vorschau, Wiki-Links, Aufklapper in Aufklappern, leere Aufklapper) und die
 * Gegenprobe mit einem CommonMark-Leser (remark-parse). Seit schreibt MarkdownCraft den Behälter `:::details`;
 * die ältere Form `<details>` (KOMBINATIONEN) liest es weiter und lässt sie byte-genau stehen, bis sie sich ändert.
 */
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf; die Menüs brauchen die Browser-Fassung.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import type { JSONContent } from '@tiptap/core';
import type { Node as PMKnoten } from '@tiptap/pm/model';
import { AllSelection, NodeSelection, TextSelection } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import { erstelleEditor } from '../src/editor';
import type { EditorKontext, KlappSpeicher, MarkdownCraftEditor } from '../src/editor/vertrag';
import { blocktyp, blockUmschalten } from '../src/editor/menues/aktionen';
import { FORMAT_AKTIONEN, alsBefehl } from '../src/editor/menues/befehle';
import { registrieren } from '../src/kern/befehle';
import { sucheSetzen, LEERE_ANFRAGE } from '../src/editor/menues/suchen';
import { erstelleMarkedKern, MarkdownBruecke } from '../src/markdown';
import { aufklapperTitelZerlegen, htmlZeichenLesen, ueberschriftInZeile } from '../src/markdown/dialekt';
import { klappSchluessel, klappSpeicher } from '../src/kern/klappzustand';
import { verlaufTaste } from '../src/editor/erweiterungen/basis/tabhalt';
import { ueberschriftenAusMarkdown } from '../src/oberflaeche/logik/text';
import { seiteAnalysieren } from '../src/kern/suche';
import { undo } from '@tiptap/pm/history';
import { kontext as grundKontext } from './bloecke-hilfe';

const offen: MarkdownCraftEditor[] = [];
afterEach(() => {
  offen.splice(0).forEach((e) => e.zerstoeren());
  document.body.replaceChildren();
});

/** Speicher wie im Browser, nur im Speicher des Tests. */
function testSpeicher(): { speicher: KlappSpeicher; daten: Map<string, string> } {
  const daten = new Map<string, string>();
  const lager = { getItem: (k: string) => daten.get(k) ?? null, setItem: (k: string, v: string) => void daten.set(k, v), removeItem: (k: string) => void daten.delete(k) };
  return { speicher: klappSpeicher('bereich', 'Seite.md', lager), daten };
}

function editor(md: string, speicher: KlappSpeicher | null = null, modus: 'bearbeiten' | 'lesen' = 'bearbeiten'): { e: MarkdownCraftEditor; ziel: HTMLElement } {
  const ziel = document.createElement('div');
  document.body.append(ziel);
  const kontext: EditorKontext = { ...grundKontext, klappzustand: () => speicher };
  const e = erstelleEditor(ziel, md, kontext, { modus });
  offen.push(e);
  return { e, ziel };
}

function frisch(e: MarkdownCraftEditor): string {
  return new MarkdownBruecke({ manager: e.tiptap.markdown!, kern: erstelleMarkedKern(), schema: e.tiptap.schema, rohblock: 'rohblock' }).frischSchreiben(
    e.tiptap.state.doc,
  );
}

/** Stelle des ersten Knotens, für den `passt` gilt. */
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
const aufklapperStelle = (e: MarkdownCraftEditor, titel: string) =>
  stelle(e.tiptap.state.doc, (k) => k.type.name === 'details' && k.child(0).textContent === titel);

function schreibmarke(e: MarkdownCraftEditor, pos: number): void {
  e.tiptap.view.dispatch(e.tiptap.state.tr.setSelection(TextSelection.create(e.tiptap.state.doc, pos)));
}

function tippen(view: EditorView, text: string): void {
  for (const zeichen of text) {
    const { from, to } = view.state.selection;
    const einfuegen = () => view.state.tr.insertText(zeichen);
    if (!view.someProp('handleTextInput', (f) => f(view, from, to, zeichen, einfuegen))) view.dispatch(einfuegen());
  }
}

function taste(e: MarkdownCraftEditor, key: string, mods: { mod?: boolean; alt?: boolean; shift?: boolean } = {}): boolean {
  const code = key.length === 1 ? `Key${key.toUpperCase()}` : key;
  const keyCode = key.length === 1 ? key.toUpperCase().charCodeAt(0) : key === 'Enter' ? 13 : key === 'Backspace' ? 8 : 0;
  const ereignis = new KeyboardEvent('keydown', { key, code, keyCode, ctrlKey: !!mods.mod, altKey: !!mods.alt, shiftKey: !!mods.shift, bubbles: true, cancelable: true });
  e.tiptap.view.dom.dispatchEvent(ereignis);
  return ereignis.defaultPrevented;
}

/**
 * Rückgängig rollt die Schreibmarke ins Bild und misst dafür den Text. jsdom kennt keine Rechtecke von Bereichen, ohne
 * Ersatz flöge der Fehler aus der Taste ungefangen heraus. Gilt bis zum Ende des Tests.
 */
function leereRechtecke(): void {
  const { getClientRects, getBoundingClientRect } = Range.prototype;
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON: () => ({}) });
  onTestFinished(() => void Object.assign(Range.prototype, { getClientRects, getBoundingClientRect }));
}

const klick = (el: Element) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
const sichtbar = (ziel: HTMLElement) => [...ziel.querySelectorAll('.kt-eingeklappt')].map((el) => el.textContent);

// ---------- Kombinationen für den Rundlauf ----------

const Z = (...zeilen: string[]) => zeilen.join('\n');

const KOMBINATIONEN: Record<string, string> = {
  'leerer Aufklapper': Z('<details>', '  <summary></summary>', '', '</details>'),
  'leerer Titel mit Inhalt': Z('<details>', '  <summary></summary>', '', 'Inhalt', '', '</details>'),
  'Titel als Überschrift': Z('<details>', '  <summary><h2>Zahlen 2026</h2></summary>', '', 'Inhalt', '', '</details>'),
  'Titel mit Auszeichnung': Z('<details>', '  <summary>', '', '**Fett**, *kursiv*, `Code` und [Link](https://beispiel.de)', '', '</summary>', '', 'Inhalt', '', '</details>'),
  'Überschrift mit Auszeichnung als Titel': Z('<details open>', '  <summary>', '', '### Plan mit **Termin**', '', '</summary>', '', 'Inhalt', '', '</details>'),
  'Titel mit HTML-Auszeichnung': Z('<details>', '<summary><b>Fett</b> und <code>x</code></summary>', '', 'Inhalt', '', '</details>'),
  'Titel mit Wiki-Link und Formel': Z('<details>', '  <summary>', '', 'Siehe [[Projekte/Alpha#Ziele|Ziele]] und $a^2$', '', '</summary>', '', 'Inhalt', '', '</details>'),
  'Überschriften im Aufklapper': Z('<details>', '  <summary>Gliederung</summary>', '', '# Eins', '', 'Text', '', '## Zwei', '', '### Drei', '', 'Mehr', '', '</details>'),
  'Aufklapper im Aufklapper': Z(
    '<details open>',
    '  <summary><h2>Außen</h2></summary>',
    '',
    'A',
    '',
    '<details>',
    '  <summary><h3>Innen</h3></summary>',
    '',
    'B',
    '',
    '<details>',
    '  <summary>Ganz innen</summary>',
    '',
    'C',
    '',
    '</details>',
    '',
    '</details>',
    '',
    '</details>',
  ),
  'leere Tabelle im Aufklapper': Z('<details>', '  <summary>Tabelle</summary>', '', '| |', '|---|', '| |', '', '</details>'),
  'volle Tabelle im Aufklapper': Z('<details>', '  <summary>Tabelle</summary>', '', '| Monat | Summe |', '|---|--:|', '| Januar | **120** |', '| Februar | [[Bericht]] |', '', '</details>'),
  'Code und Formel im Aufklapper': Z('<details>', '  <summary>Technik</summary>', '', '```python', 'print("hallo")', '```', '', '$$', 'E = mc^2', '$$', '', '</details>'),
  'Hinweisbox im Aufklapper': Z('<details>', '  <summary>Hinweis</summary>', '', '> [!warning] Achtung', '> Stufe', '', '</details>'),
  'Aufklapper in Hinweisbox': Z('> [!info] Mit Aufklapper', '> <details>', '>   <summary><h3>Innen</h3></summary>', '>', '> Text', '>', '> </details>'),
  'Spalten im Aufklapper': Z(
    '<details>',
    '  <summary>Spalten</summary>',
    '',
    '<div class="kt-spalten" data-layout="gleich">',
    '  <div class="kt-spalte">',
    '',
    '## Links',
    '',
    'a',
    '',
    '</div>',
    '  <div class="kt-spalte">',
    '',
    '- b',
    '',
    '</div>',
    '</div>',
    '',
    '</details>',
  ),
  'Link mit Vorschau und Wiki-Link im Aufklapper': Z('<details>', '  <summary>Links</summary>', '', '[Bericht](https://beispiel.de/bericht) <!-- kt:vorschau -->', '', '[[Projekte/Alpha]] <!-- kt:vorschau -->', '', 'Text mit [[Begriff]]', '', '</details>'),
  'ältere Form ohne Einrückung': Z('<details>', '<summary>Alt</summary>', '', 'Inhalt', '', '</details>'),
  'Zeichen im Titel': Z('<details>', '  <summary>A &amp; B &lt;C&gt;</summary>', '', 'Inhalt', '', '</details>'),
};

/** Dieselben Fälle in der Schreibweise (FORMAT.md, "Aufklapper"): so schreibt MarkdownCraft neu. */
const NEUE_FORMEN: Record<string, string> = {
  'leerer Aufklapper': Z(':::details', '', ':::'),
  'leerer Titel mit Inhalt': Z(':::details', '', 'Inhalt', '', ':::'),
  'Titel als Überschrift': Z(':::details ## Zahlen 2026', '', 'Inhalt', '', ':::'),
  'Titel mit Auszeichnung': Z(':::details **Fett**, *kursiv*, `Code` und [Link](https://beispiel.de)', '', 'Inhalt', '', ':::'),
  'Überschrift mit Auszeichnung als Titel': Z(':::details ### Plan mit **Termin** <!-- kt:offen -->', '', 'Inhalt', '', ':::'),
  'Titel mit Wiki-Link und Formel': Z(':::details Siehe [[Projekte/Alpha#Ziele|Ziele]] und $a^2$', '', 'Inhalt', '', ':::'),
  'Überschriften im Aufklapper': Z(':::details Gliederung', '', '# Eins', '', 'Text', '', '## Zwei', '', '### Drei', '', 'Mehr', '', ':::'),
  'Aufklapper im Aufklapper': Z(
    ':::::details ## Außen <!-- kt:offen -->',
    '',
    'A',
    '',
    '::::details ### Innen',
    '',
    'B',
    '',
    ':::details Ganz innen',
    '',
    'C',
    '',
    ':::',
    '',
    '::::',
    '',
    ':::::',
  ),
  'volle Tabelle im Aufklapper': Z(':::details Tabelle', '', '| Monat   | Summe       |', '| ------- | ----------: |', '| Januar  | **120**     |', '| Februar | [[Bericht]] |', '', ':::'),
  'Code und Formel im Aufklapper': Z(':::details Technik', '', '```python', 'print("hallo")', '```', '', '$$', 'E = mc^2', '$$', '', ':::'),
  'Hinweisbox im Aufklapper': Z(':::details Hinweis', '', '> [!warning] Achtung', '> Stufe', '', ':::'),
  'Aufklapper in Hinweisbox': Z('> [!info] Mit Aufklapper', '> :::details ### Innen', '>', '> Text', '>', '> :::'),
  'Spalten im Aufklapper': Z(
    ':::::details Spalten',
    '',
    '::::spalten gleich',
    '',
    ':::spalte',
    '',
    '## Links',
    '',
    'a',
    '',
    ':::',
    '',
    ':::spalte',
    '',
    '- b',
    '',
    ':::',
    '',
    '::::',
    '',
    ':::::',
  ),
  'Link mit Vorschau und Wiki-Link im Aufklapper': Z(':::details Links', '', '[Bericht](https://beispiel.de/bericht) <!-- kt:vorschau -->', '', '[[Projekte/Alpha]] <!-- kt:vorschau -->', '', 'Text mit [[Begriff]]', '', ':::'),
  'Zeichen im Titel': Z(':::details A & B &lt;C>', '', 'Inhalt', '', ':::'),
};

describe('Neue Form', () => {
  for (const [name, block] of Object.entries(NEUE_FORMEN)) {
    it(`${name}: byte-genau, neu geschrieben genau so, wie die ältere Form gelesen`, () => {
      const datei = `${block}\n`;
      const { e } = editor(datei);
      expect(e.markdown()).toBe(datei);
      expect(frisch(e)).toBe(datei);
      const alt = KOMBINATIONEN[name];
      if (alt) expect(frisch(editor(`${alt}\n`).e)).toBe(datei);
    });
  }
});

describe('Rundlauf byte-genau', () => {
  for (const [name, block] of Object.entries(KOMBINATIONEN)) {
    it(name, () => {
      for (const datei of [`${block}\n`, `# Seite\n\n${block}\n\nNach dem Block\n`, `${block}\r\n`.replace(/\n/g, '\r\n')]) {
        const { e } = editor(datei);
        expect(e.markdown()).toBe(datei);
      }
    });
  }

  // Je Fall ein Test: Alle in einem Test liefen unter Last nahe an die Frist.
  it.each(Object.entries(KOMBINATIONEN).filter(([, block]) => block.includes('<details')))('%s: fällt nicht auf den Rohblock zurück', (_, block) => {
    const { e } = editor(`${block}\n`);
    const arten: string[] = [];
    e.tiptap.state.doc.descendants((k) => void arten.push(k.type.name));
    expect(arten).not.toContain('rohblock');
    expect(arten).toContain('details');
  });

  it('bleibt byte-genau, wenn anderswo getippt wird', () => {
    const block = KOMBINATIONEN['Titel mit Auszeichnung'];
    const { e } = editor(`Davor\n\n${block}\n`);
    e.tiptap.commands.insertContentAt(1, 'X');
    expect(e.markdown()).toBe(`XDavor\n\n${block}\n`);
  });

  it('Auf- und Zuklappen ändert die Datei nicht', () => {
    const datei = `# Eins\n\nText\n\n${KOMBINATIONEN['Aufklapper im Aufklapper']}\n`;
    const { e, ziel } = editor(datei);
    for (const knopf of ziel.querySelectorAll('.kt-klapp, .kt-aufklapper-knopf')) klick(knopf);
    e.alleKlappen!(true);
    e.alleKlappen!(false);
    expect(e.geaendert()).toBe(false);
    expect(e.markdown()).toBe(datei);
  });

  it('mehr als ein Block im Titel bleibt als Rohblock wörtlich', () => {
    const datei = Z('<details>', '<summary>', '', '- a', '- b', '', '</summary>', '', 'x', '', '</details>', '');
    const { e } = editor(datei);
    expect(e.tiptap.state.doc.firstChild?.type.name).toBe('rohblock');
    expect(e.markdown()).toBe(datei);
  });
});

// ---------- Titel lesen und schreiben ----------

describe('Titel', () => {
  it('liest Überschrift, Auszeichnung und HTML im Titel', () => {
    const { e } = editor(`${KOMBINATIONEN['Überschrift mit Auszeichnung als Titel']}\n\n${KOMBINATIONEN['Titel mit HTML-Auszeichnung']}\n`);
    const [eins, zwei] = e.tiptap.getJSON().content! as JSONContent[];
    expect(eins.content![0]).toMatchObject({ type: 'detailsSummary', attrs: { ebene: 3 } });
    expect((eins.content![0] as JSONContent).content).toEqual([
      { type: 'text', text: 'Plan mit ' },
      { type: 'text', text: 'Termin', marks: [{ type: 'bold' }] },
    ]);
    expect((zwei.content![0] as JSONContent).content).toEqual([
      { type: 'text', text: 'Fett', marks: [{ type: 'bold' }] },
      { type: 'text', text: ' und ' },
      { type: 'text', text: 'x', marks: [{ type: 'code' }] },
    ]);
    expect(eins.attrs?.offenInDatei).toBe(true);
  });

  it('Wiki-Link und Formel im Titel bleiben Link und Formel, auch neu geschrieben', () => {
    const { e } = editor(`${KOMBINATIONEN['Titel mit Wiki-Link und Formel']}\n`);
    const titel = e.tiptap.state.doc.firstChild!.child(0);
    const arten: string[] = [];
    titel.forEach((k) => arten.push(k.isText ? `text${k.marks.map((m) => `+${m.type.name}`).join('')}` : k.type.name));
    expect(arten).toEqual(['text', 'text+link', 'text', 'inlineMath']);
    expect(frisch(e)).toContain('Siehe [[Projekte/Alpha#Ziele|Ziele]] und $a^2$');
  });

  it('Zeichen im Titel werden entschlüsselt und wieder maskiert', () => {
    const { e } = editor(`${KOMBINATIONEN['Zeichen im Titel']}\n`);
    expect(e.tiptap.state.doc.firstChild!.child(0).textContent).toBe('A & B <C>');
    expect(frisch(e)).toContain(':::details A & B &lt;C>\n');
  });

  // Je Fall ein Test.
  it.each<[string, string]>([
    [KOMBINATIONEN['Titel als Überschrift'], ':::details ## Zahlen 2026\n\nInhalt'],
    [KOMBINATIONEN['Titel mit Auszeichnung'], ':::details **Fett**, *kursiv*, `Code` und [Link](https://beispiel.de)\n\nInhalt'],
    [KOMBINATIONEN['Überschrift mit Auszeichnung als Titel'], ':::details ### Plan mit **Termin** <!-- kt:offen -->\n'],
    [KOMBINATIONEN['Titel mit HTML-Auszeichnung'], ':::details **Fett** und `x`\n'],
    [KOMBINATIONEN['leerer Aufklapper'], ':::details\n\n:::'],
    ['<details>\n<summary>Stern * im Text</summary>\n\nx\n\n</details>', ':::details Stern \\* im Text\n'],
    ['<details>\n<summary>\\# Raute</summary>\n\nx\n\n</details>', ':::details \\# Raute\n'],
    ['<details>\n<summary>  Rand  </summary>\n\nx\n\n</details>', ':::details Rand\n'],
  ])('schreibt den Titel als Markdown in die Zaunzeile: %j', (quelle, erwartet) => {
    const { e } = editor(`${quelle}\n`);
    expect(frisch(e)).toContain(erwartet);
    // Die neue Form liest sich wieder genauso.
    const { e: wieder } = editor(frisch(e));
    expect(wieder.tiptap.getJSON()).toEqual(e.tiptap.getJSON());
  });

  it('Formatierung im Titel geht beim Speichern nicht verloren', () => {
    const { e } = editor('<details>\n  <summary>Titel</summary>\n\nx\n\n</details>\n');
    const pos = aufklapperStelle(e, 'Titel');
    e.tiptap.chain().setTextSelection({ from: pos + 2, to: pos + 7 }).toggleBold().run();
    expect(e.markdown()).toBe(':::details **Titel**\n\nx\n\n:::\n');
  });

  it('zerlegt die drei Formen', () => {
    expect(aufklapperTitelZerlegen('Titel')).toEqual({ art: 'zeile', ebene: null, inhalt: 'Titel' });
    expect(aufklapperTitelZerlegen('<h4> Titel </h4>')).toEqual({ art: 'zeile', ebene: 4, inhalt: 'Titel' });
    expect(aufklapperTitelZerlegen('\n\n## Titel\n\n')).toEqual({ art: 'bloecke', inhalt: '## Titel' });
  });
});

// ---------- Gliederung und Anker ----------

describe('Gliederung', () => {
  const datei = Z(
    '# Plan',
    '',
    '<details>',
    '  <summary><h2>Zahlen</h2></summary>',
    '',
    '### Innen',
    '',
    '</details>',
    '',
    '<details>',
    '  <summary>',
    '',
    '## Plan mit **Fett**',
    '',
    '</summary>',
    '',
    'x',
    '',
    '</details>',
    '',
    '<details>',
    '  <summary>Kein Eintrag</summary>',
    '',
    'y',
    '',
    '</details>',
    '',
  );

  it('Aufklapper mit Überschrift als Titel stehen in Gliederung und Inhaltsverzeichnis', () => {
    const { e, ziel } = editor(`${datei}\n[TOC]\n`);
    expect(e.gliederung().map((g) => [g.ebene, g.text, g.anker])).toEqual([
      [1, 'Plan', 'plan'],
      [2, 'Zahlen', 'zahlen'],
      [3, 'Innen', 'innen'],
      [2, 'Plan mit Fett', 'plan-mit-fett'],
    ]);
    expect([...ziel.querySelectorAll('.kt-verzeichnis-eintrag')].map((b) => b.textContent)).toEqual(['Plan', 'Zahlen', 'Innen', 'Plan mit Fett']);
    expect(ziel.querySelector('summary#zahlen')).not.toBeNull();
  });

  it('Quelltext, Abschnitte anderer Seiten und Suche finden dieselben Anker', () => {
    const { e } = editor(datei);
    expect(ueberschriftenAusMarkdown(datei).map((u) => u.anker)).toEqual(e.gliederung().map((g) => g.anker));
    expect(ueberschriftInZeile('  <summary><h3><b>Fett</b> Titel</h3></summary>')).toEqual({ ebene: 3, text: 'Fett Titel' });
    expect(ueberschriftInZeile('<summary>Titel</summary>')).toBeNull();
    expect(ueberschriftInZeile(':::details ### Titel <!-- kt:offen -->')).toEqual({ ebene: 3, text: 'Titel' });
    expect(ueberschriftInZeile('::::details ## Titel ##')).toEqual({ ebene: 2, text: 'Titel' });
    expect(ueberschriftInZeile(':::details Titel')).toBeNull();
  });

  it('Springen zu einem Titel im zugeklappten Aufklapper öffnet beide', () => {
    const { e, ziel } = editor(KOMBINATIONEN['Aufklapper im Aufklapper'] + '\n');
    e.alleKlappen!(true);
    e.springeZu('innen');
    const offen = [...ziel.querySelectorAll('.kt-aufklapper.kt-offen > .kt-aufklapper-rumpf > summary')].map((s) => s.textContent);
    expect(offen).toEqual(['Außen', 'Innen']);
    expect(e.tiptap.state.selection.$from.parent.textContent).toBe('Innen');
  });
});

// ---------- Klappen von Überschriften ----------

describe('Überschriften klappen', () => {
  it('Pfeil vor jeder Überschrift, auch in Aufklappern, Spalten und Hinweisboxen, nicht in Listen', () => {
    const datei = Z(
      '# Oben',
      '',
      KOMBINATIONEN['Überschriften im Aufklapper'],
      '',
      KOMBINATIONEN['Spalten im Aufklapper'],
      '',
      '> [!note]',
      '> ## In der Box',
      '>',
      '> Boxtext',
      '',
      '- ## Im Punkt',
      '',
    );
    const { ziel } = editor(datei);
    const mitPfeil = [...ziel.querySelectorAll(':is(h1, h2, h3, h4, h5, h6):has(> .kt-klapp)')].map((h) => h.textContent);
    expect(mitPfeil).toEqual(['Oben', 'Eins', 'Zwei', 'Drei', 'Links', 'In der Box']);
    // Der Pfeil steht vor dem Text.
    expect(ziel.querySelector('h1')!.firstElementChild?.classList.contains('kt-klapp')).toBe(true);
  });

  it('eine Überschrift ohne Abschnitt hat keinen Pfeil', () => {
    const { ziel } = editor('## Leer\n\n<details>\n  <summary><h2>Gleich hoch</h2></summary>\n\nx\n\n</details>\n\n## Mit Text\n\nText\n\n## Ende\n');
    expect([...ziel.querySelectorAll('h2:has(> .kt-klapp)')].map((h) => h.textContent)).toEqual(['Mit Text']);
  });

  it('nur leere Absätze sind kein Abschnitt, auch nicht der Platz am Ende', () => {
    const { e, ziel } = editor('## Eins\n\n## Zwei\n\nText\n\n## Ende\n');
    const mitPfeil = () => [...ziel.querySelectorAll('h2:has(> .kt-klapp)')].map((h) => h.textContent);
    // Hinter "Ende" steht der leere Absatz zum Weiterschreiben.
    expect(e.tiptap.state.doc.lastChild?.type.name).toBe('paragraph');
    expect(mitPfeil()).toEqual(['Zwei']);
    // Leerer Absatz unter "Eins" (Enter): noch nichts zu klappen; mit Text schon.
    const hinterEins = e.tiptap.state.doc.firstChild!.nodeSize;
    e.tiptap.commands.insertContentAt(hinterEins, { type: 'paragraph' });
    expect(mitPfeil()).toEqual(['Zwei']);
    e.tiptap.commands.insertContentAt(hinterEins + 1, 'x');
    expect(mitPfeil()).toEqual(['Eins', 'Zwei']);
  });

  it('klappt im Aufklapper bis zur nächsten gleichen oder höheren Überschrift', () => {
    const { e, ziel } = editor(KOMBINATIONEN['Überschriften im Aufklapper'] + '\n\nDanach\n');
    klick(ziel.querySelector('h2 .kt-klapp')!);
    expect(sichtbar(ziel)).toEqual(['Drei', 'Mehr']);
    klick(ziel.querySelector('h1 .kt-klapp')!);
    expect(sichtbar(ziel)).toEqual(['Text', 'Zwei', 'Drei', 'Mehr']);
    // Der Aufklapper selbst steht zu (Vorgabe aus der Datei), offen ist nur noch "Drei".
    expect(e.klappStand!()).toEqual({ offen: 1, zu: 3 });
  });

  it('ein Aufklapper mit gleich hoher Überschrift als Titel beendet den Abschnitt', () => {
    const datei = Z('## Eins', '', 'a', '', '<details>', '  <summary><h2>Zwei</h2></summary>', '', 'b', '', '</details>', '', '## Drei', '');
    const { ziel } = editor(datei);
    klick(ziel.querySelector('h2 .kt-klapp')!);
    expect(sichtbar(ziel)).toEqual(['a']);
  });

  it('Lesemodus klappt auch, ohne die Datei zu ändern', () => {
    const datei = '# A\n\nText\n';
    const { e, ziel } = editor(datei, null, 'lesen');
    klick(ziel.querySelector('h1 .kt-klapp')!);
    expect(sichtbar(ziel)).toEqual(['Text']);
    expect(e.markdown()).toBe(datei);
  });

  it('die Schreibmarke verlässt einen Abschnitt, der zuklappt', () => {
    const { e, ziel } = editor('# A\n\nText\n\n# B\n');
    schreibmarke(e, textStelle(e, 'Text') + 2);
    klick(ziel.querySelector('h1 .kt-klapp')!);
    expect(e.tiptap.state.selection.$from.parent.textContent).toBe('A');
  });

  it('der Pfeil ist mit der Tastatur erreichbar und nennt den Abschnitt', () => {
    const { ziel } = editor('# Reise\n\nText\n\n# Kosten\n\nmehr\n');
    const pfeil = ziel.querySelector<HTMLButtonElement>('h1 .kt-klapp')!;
    expect(pfeil.tabIndex).toBe(0);
    expect(pfeil.getAttribute('aria-label')).toBe('Abschnitt "Reise" einklappen');
    expect(pfeil.title).toBe('Abschnitt "Reise" einklappen');
    expect(pfeil.getAttribute('aria-expanded')).toBe('true');
  });

  it('beim Klappen bleibt der Pfeil derselbe und behält den Fokus; Beschriftung und Zustand folgen', () => {
    const { ziel } = editor('# Reise\n\nText\n\n# Kosten\n\nmehr\n');
    const pfeil = ziel.querySelector<HTMLButtonElement>('h1 .kt-klapp')!;
    pfeil.focus();
    klick(pfeil);
    expect(ziel.querySelector('h1 .kt-klapp')).toBe(pfeil);
    expect(document.activeElement).toBe(pfeil);
    expect(pfeil.getAttribute('aria-expanded')).toBe('false');
    expect(pfeil.getAttribute('aria-label')).toBe('Abschnitt "Reise" ausklappen');
    expect(sichtbar(ziel)).toEqual(['Text']);
    klick(pfeil);
    expect(document.activeElement).toBe(pfeil);
    expect(pfeil.getAttribute('aria-expanded')).toBe('true');
    expect(sichtbar(ziel)).toEqual([]);
  });

  it('Tab erreicht aus dem Text nur den Pfeil des Abschnitts mit der Schreibmarke, nicht jeden der Seite', () => {
    const { e, ziel } = editor('# A\n\na\n\n## A1\n\na1\n\n# B\n\nb\n');
    const halte = () => [...ziel.querySelectorAll<HTMLButtonElement>('.kt-klapp')].filter((k) => k.tabIndex >= 0).map((k) => k.closest('h1, h2')!.textContent);
    for (const [text, halt] of [['a1', 'A1'], ['a', 'A'], ['A1', 'A1'], ['b', 'B'], ['B', 'B']]) {
      schreibmarke(e, textStelle(e, text) + 1);
      expect(halte(), text).toEqual([halt]);
    }
    // Zugeklappt bleibt die Überschrift der Halt; die Schreibmarke steht dann in ihr.
    schreibmarke(e, textStelle(e, 'a1') + 1);
    klick(ziel.querySelector('h2 .kt-klapp')!);
    expect(halte()).toEqual(['A1']);
  });

  it('Rückgängig wirkt auch mit dem Fokus auf einem Pfeil, Enter klappt weiter', () => {
    leereRechtecke();
    const { e, ziel } = editor('# Reise\n\nText\n');
    schreibmarke(e, textStelle(e, 'Text') + 5);
    e.tiptap.commands.insertContent('x');
    expect(e.markdown()).toBe('# Reise\n\nTextx\n');
    const pfeil = ziel.querySelector<HTMLButtonElement>('h1 .kt-klapp')!;
    pfeil.focus();
    const taste = (key: string, mod = true) => pfeil.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey: mod, metaKey: false, bubbles: true, cancelable: true }));
    taste('z');
    expect(e.markdown()).toBe('# Reise\n\nText\n');
    taste('y');
    expect(e.markdown()).toBe('# Reise\n\nTextx\n');
    // Andere Tasten behält der Pfeil: Enter schreibt nichts in den Text.
    taste('Enter', false);
    expect(e.markdown()).toBe('# Reise\n\nTextx\n');
  });

  it('die Beschriftung folgt dem Titel; ohne Titel heißt er nur Abschnitt', () => {
    const { e, ziel } = editor('# Reise\n\nText\n');
    const pfeil = ziel.querySelector<HTMLButtonElement>('h1 .kt-klapp')!;
    e.tiptap.commands.insertContentAt(1 + 'Reise'.length, 'n');
    expect(pfeil.getAttribute('aria-label')).toBe('Abschnitt "Reisen" einklappen');
    e.tiptap.commands.deleteRange({ from: 1, to: 1 + 'Reisen'.length });
    expect(ziel.querySelector('h1 .kt-klapp')?.getAttribute('aria-label')).toBe('Abschnitt einklappen');
  });
});

// ---------- Aufklapper klappen ----------

describe('Aufklapper klappen', () => {
  it('Vorgabe ist der Zustand in der Datei, der Knopf schaltet', () => {
    const { ziel } = editor('<details open>\n<summary>Auf</summary>\n\nA\n\n</details>\n\n<details>\n<summary>Zu</summary>\n\nB\n\n</details>\n');
    const [auf, zu] = [...ziel.querySelectorAll<HTMLElement>('.kt-aufklapper')];
    expect(auf.classList.contains('kt-offen')).toBe(true);
    expect(zu.classList.contains('kt-offen')).toBe(false);
    const knopf = zu.querySelector('.kt-aufklapper-knopf')!;
    expect(knopf.getAttribute('aria-expanded')).toBe('false');
    klick(knopf);
    expect(zu.classList.contains('kt-offen')).toBe(true);
    expect(knopf.getAttribute('aria-expanded')).toBe('true');
  });

  it('Suchtreffer in Verborgenem klappt auf', () => {
    const { e, ziel } = editor('# Kopf\n\n<details>\n<summary>T</summary>\n\nVersteckter Schatz\n\n</details>\n');
    klick(ziel.querySelector('h1 .kt-klapp')!);
    expect(e.klappStand!()).toEqual({ offen: 0, zu: 2 });
    sucheSetzen(e.tiptap, { ...LEERE_ANFRAGE, text: 'Schatz' });
    expect(e.klappStand!()).toEqual({ offen: 2, zu: 0 });
    expect(sichtbar(ziel)).toEqual([]);
  });

  it('Tab erreicht aus dem Text nur den Knopf des innersten Aufklappers bzw. Abschnitts mit der Schreibmarke', () => {
    const { e, ziel } = editor(
      Z('# A', '', 'oben', '', '<details open>', '<summary>Auf</summary>', '', 'innen', '', '## U', '', 'unten', '', '</details>', '', 'danach', '', '<details>', '<summary>Zu</summary>', '', 'z', '', '</details>', '', '# B', '', 'hinten', ''),
    );
    const name = (k: HTMLElement) => (k.classList.contains('kt-klapp') ? k.closest('h1, h2')!.textContent : `Aufklapper ${k.closest('.kt-aufklapper')!.querySelector('summary')!.textContent}`);
    const halte = () => [...ziel.querySelectorAll<HTMLButtonElement>('.kt-klapp, .kt-aufklapper-knopf')].filter((k) => k.tabIndex >= 0).map(name);
    for (const [text, halt] of [['oben', 'A'], ['innen', 'Aufklapper Auf'], ['Auf', 'Aufklapper Auf'], ['unten', 'U'], ['U', 'U'], ['danach', 'A'], ['Zu', 'Aufklapper Zu'], ['hinten', 'B']]) {
      schreibmarke(e, textStelle(e, text) + 1);
      expect(halte(), text).toEqual([halt]);
    }
  });

  it('Rückgängig wirkt auch mit dem Fokus auf dem Knopf eines Aufklappers, Enter schreibt nichts', () => {
    leereRechtecke();
    const { e, ziel } = editor(':::details Titel <!-- kt:offen -->\n\nText\n\n:::\n');
    const vorher = e.markdown();
    schreibmarke(e, textStelle(e, 'Text') + 5);
    e.tiptap.commands.insertContent('x');
    const geschrieben = e.markdown();
    expect(geschrieben).not.toBe(vorher);
    const knopf = ziel.querySelector<HTMLButtonElement>('.kt-aufklapper-knopf')!;
    knopf.focus();
    const taste = (key: string, mod = true) => knopf.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey: mod, metaKey: false, bubbles: true, cancelable: true }));
    taste('z');
    expect(e.markdown()).toBe(vorher);
    taste('y');
    expect(e.markdown()).toBe(geschrieben);
    // Andere Tasten behält der Knopf: Enter mitten im Text teilte sonst den Absatz.
    schreibmarke(e, textStelle(e, 'Textx') + 3);
    taste('Enter', false);
    expect(e.markdown()).toBe(geschrieben);
  });

  it('der Knopf gibt nur Rückgängig und Wiederholen an den Editor, wie dessen Tasten sie lesen', () => {
    const taste = (key: string, mehr: KeyboardEventInit = {}) => verlaufTaste(new KeyboardEvent('keydown', { key, ...mehr }));
    expect(taste('z', { ctrlKey: true })).toBe(true);
    expect(taste('Z', { ctrlKey: true, shiftKey: true, keyCode: 90 })).toBe(true);
    expect(taste('y', { ctrlKey: true })).toBe(true);
    expect(taste('я', { ctrlKey: true, keyCode: 90 })).toBe(true);
    expect(taste('ζ', { ctrlKey: true, keyCode: 90 })).toBe(true);
    // Mit Alt ist es eine andere Taste (Strg+Alt unter Windows AltGr), ohne Mod ein Buchstabe.
    expect(taste('z', { ctrlKey: true, altKey: true, keyCode: 90 })).toBe(false);
    expect(taste('z')).toBe(false);
    expect(taste('Enter')).toBe(false);
    expect(taste('a', { ctrlKey: true, keyCode: 65 })).toBe(false);
    expect(taste('b', { ctrlKey: true, keyCode: 66 })).toBe(false);
    expect(verlaufTaste(new KeyboardEvent('keyup', { key: 'z', ctrlKey: true }))).toBe(false);
  });

  it('Rückgängig am Knopf auch bei anderer Belegung der Tastatur, nach derselben Regel wie im Text', () => {
    leereRechtecke();
    const { e, ziel } = editor(':::details Titel <!-- kt:offen -->\n\nText\n\n:::\n');
    const vorher = e.markdown();
    schreibmarke(e, textStelle(e, 'Text') + 5);
    e.tiptap.commands.insertContent('x');
    const geschrieben = e.markdown();
    const knopf = ziel.querySelector<HTMLButtonElement>('.kt-aufklapper-knopf')!;
    knopf.focus();
    const taste = (key: string, keyCode: number) => knopf.dispatchEvent(new KeyboardEvent('keydown', { key, keyCode, ctrlKey: true, bubbles: true, cancelable: true }));
    // Russisch: Die Taste Z schreibt "я".
    taste('я', 90);
    expect(e.markdown()).toBe(vorher);
    taste('y', 89);
    expect(e.markdown()).toBe(geschrieben);
    // Griechisch: Die Taste Z schreibt "ζ", der Editor nimmt die Lage der Taste.
    taste('ζ', 90);
    expect(e.markdown()).toBe(vorher);
  });

  it('andere Kürzel am Knopf ändern weder Text noch Auswahl', () => {
    const { e, ziel } = editor(':::details Titel <!-- kt:offen -->\n\nText im Aufklapper\n\n:::\n');
    const vorher = e.markdown();
    const von = textStelle(e, 'Text im Aufklapper') + 1;
    e.tiptap.view.dispatch(e.tiptap.state.tr.setSelection(TextSelection.create(e.tiptap.state.doc, von, von + 4)));
    const auswahl = e.tiptap.state.selection;
    const knopf = ziel.querySelector<HTMLButtonElement>('.kt-aufklapper-knopf')!;
    knopf.focus();
    for (const [key, keyCode] of [['a', 65], ['b', 66], ['i', 73]] as const) {
      knopf.dispatchEvent(new KeyboardEvent('keydown', { key, keyCode, ctrlKey: true, bubbles: true, cancelable: true }));
      expect(e.markdown(), key).toBe(vorher);
      expect(e.tiptap.state.selection.eq(auswahl), key).toBe(true);
    }
  });

  it('Pfeil und Knopf nehmen dem Text mit der Maus den Fokus nicht und sind kein Text', () => {
    const { ziel } = editor('# Reise\n\nText\n\n:::details Titel <!-- kt:offen -->\n\nInnen\n\n:::\n');
    const knoepfe = [ziel.querySelector<HTMLElement>('h1 .kt-klapp')!, ziel.querySelector<HTMLElement>('.kt-aufklapper-knopf')!];
    for (const knopf of knoepfe) {
      const druck = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
      knopf.dispatchEvent(druck);
      expect(druck.defaultPrevented, knopf.className).toBe(true);
      expect(knopf.contentEditable, knopf.className).toBe('false');
    }
  });

  it('im Lesemodus ist jeder Knopf ein Halt, auch nach dem Wechsel des Modus', () => {
    const { e, ziel } = editor(Z('# Reise', '', 'text', '', ':::details Eins', '', 'e', '', ':::', '', ':::details Zwei', '', 'z', '', ':::', '', '# Kosten', '', 'k', ''), null, 'lesen');
    const indizes = () => [...ziel.querySelectorAll<HTMLElement>('.kt-klapp, .kt-aufklapper-knopf')].map((k) => k.tabIndex);
    expect(indizes()).toEqual([0, 0, 0, 0]);
    e.setzeModus('bearbeiten');
    expect(indizes().filter((i) => i >= 0)).toHaveLength(1);
    e.setzeModus('lesen');
    expect(indizes()).toEqual([0, 0, 0, 0]);
  });

  it('verschwindet der Knopf mit dem Fokus, bleibt der Fokus im Editor', () => {
    leereRechtecke();
    const taste = (el: HTMLElement) => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }));
    // Rückgängig nimmt das Einpacken zurück: Der Aufklapper und sein Knopf gehen.
    const { e, ziel } = editor('Absatz eins.\n\nZwei.\n');
    schreibmarke(e, textStelle(e, 'Absatz eins.') + 2);
    e.tiptap.commands.aufklapperEinpacken();
    const knopf = ziel.querySelector<HTMLButtonElement>('.kt-aufklapper-knopf')!;
    knopf.focus();
    expect(document.activeElement).toBe(knopf);
    taste(knopf);
    expect(e.markdown()).toBe('Absatz eins.\n\nZwei.\n');
    expect(knopf.isConnected).toBe(false);
    expect(document.activeElement).toBe(e.tiptap.view.dom);
    // Ebenso der Pfeil einer Überschrift, die Rückgängig wieder zum Absatz macht.
    const zweiter = editor('Reise\n\nText\n');
    schreibmarke(zweiter.e, textStelle(zweiter.e, 'Reise') + 1);
    zweiter.e.tiptap.commands.setHeading({ level: 1 });
    const pfeil = zweiter.ziel.querySelector<HTMLButtonElement>('h1 .kt-klapp')!;
    pfeil.focus();
    taste(pfeil);
    expect(zweiter.ziel.querySelector('h1')).toBeNull();
    expect(document.activeElement).toBe(zweiter.e.tiptap.view.dom);
  });

  it('ging der Fokus vom Knopf woandershin, holt der Editor ihn später nicht', async () => {
    const { e, ziel } = editor(':::details Titel <!-- kt:offen -->\n\nText\n\n:::\n');
    schreibmarke(e, textStelle(e, 'Text') + 2);
    const knopf = ziel.querySelector<HTMLButtonElement>('.kt-aufklapper-knopf')!;
    knopf.focus();
    // Ein Dialog nimmt den Fokus und geht wieder; der Fokus liegt danach auf der Seite.
    const dialog = document.createElement('div');
    const feld = document.createElement('input');
    dialog.append(feld);
    document.body.append(dialog);
    feld.focus();
    await Promise.resolve();
    dialog.remove();
    expect(document.activeElement).toBe(document.body);
    // Ein Befehl löst den Aufklapper auf, sein Knopf geht: Das ist kein Grund, den Fokus in den Editor zu ziehen.
    e.tiptap.commands.aufklapperAufloesen();
    expect(knopf.isConnected).toBe(false);
    expect(document.activeElement).toBe(document.body);
  });

  it('beim Abbau lässt der Editor keine Lauscher für den Fokus zurück', () => {
    const { e } = editor('# Reise\n\nText\n');
    const dom = e.tiptap.view.dom;
    const entfernt = vi.spyOn(dom, 'removeEventListener');
    e.zerstoeren();
    offen.splice(offen.indexOf(e), 1);
    for (const art of ['focusin', 'focusout']) expect(entfernt.mock.calls.some(([typ]) => typ === art), art).toBe(true);
  });

  it('ist der letzte Block eines Abschnitts als Knoten ausgewählt, ist der Pfeil dieses Abschnitts der Halt', () => {
    const { e, ziel } = editor('# A\n\na\n\n## A1\n\na1\n\n# B\n\nb\n');
    const halte = () => [...ziel.querySelectorAll<HTMLButtonElement>('.kt-klapp')].filter((k) => k.tabIndex >= 0).map((k) => k.closest('h1, h2')!.textContent);
    e.tiptap.view.dispatch(e.tiptap.state.tr.setSelection(NodeSelection.create(e.tiptap.state.doc, textStelle(e, 'a1'))));
    expect(halte()).toEqual(['A1']);
    // Eine Überschrift ohne Abschnitt direkt hinter einem Abschnitt gehört nicht zu ihm.
    const zweiter = editor('# A\n\na\n\n# B\n\n# C\n\nc\n');
    zweiter.e.tiptap.view.dispatch(zweiter.e.tiptap.state.tr.setSelection(NodeSelection.create(zweiter.e.tiptap.state.doc, textStelle(zweiter.e, 'B'))));
    expect([...zweiter.ziel.querySelectorAll<HTMLButtonElement>('.kt-klapp')].filter((k) => k.tabIndex >= 0)).toEqual([]);
    // Alles markiert: Die Marke steht am Ende der Seite, im letzten Abschnitt.
    e.tiptap.view.dispatch(e.tiptap.state.tr.setSelection(new AllSelection(e.tiptap.state.doc)));
    expect(halte()).toEqual(['B']);
  });

  it('die Schreibmarke springt vorwärts über verborgenen Inhalt hinweg', () => {
    const { e } = editor('<details>\n<summary>T</summary>\n\nInnen\n\n</details>\n\nDanach\n');
    schreibmarke(e, 2);
    schreibmarke(e, textStelle(e, 'Innen') + 1);
    expect(e.tiptap.state.selection.$from.parent.textContent).toBe('Danach');
  });
});

// ---------- Zustand je Gerät ----------

describe('Klappzustand je Gerät', () => {
  const datei = Z('# Eins', '', 'a', '', '## Zwei', '', 'b', '', '<details>', '  <summary>Titel</summary>', '', 'c', '', '</details>', '', '<details open>', '  <summary><h2>Offen</h2></summary>', '', 'd', '', '</details>', '');

  it('merkt sich Abweichungen von der Vorgabe je Anker und Titel und stellt sie nach dem Neuladen wieder her', () => {
    const { speicher, daten } = testSpeicher();
    const { e, ziel } = editor(datei, speicher);
    klick(ziel.querySelector('h2 .kt-klapp')!);
    klick(ziel.querySelectorAll('.kt-aufklapper-knopf')[0]);
    klick(ziel.querySelectorAll('.kt-aufklapper-knopf')[1]);
    expect(JSON.parse(daten.get(klappSchluessel('bereich', 'Seite.md'))!)).toEqual({ 'u:zwei': true, 't:titel': false, 'a:offen': true });
    expect(e.markdown()).toBe(datei);

    const { e: neu, ziel: neuZiel } = editor(datei, speicher);
    // "Zwei" verbirgt seinen Abschnitt bis zum Aufklapper mit der Überschrift "Offen" (gleiche Ebene).
    expect(sichtbar(neuZiel)).toEqual(['b', 'Titelc']);
    expect([...neuZiel.querySelectorAll('.kt-aufklapper')].map((a) => a.classList.contains('kt-offen'))).toEqual([true, false]);
    expect(neu.klappStand!()).toEqual({ offen: 2, zu: 2 });
    neu.alleKlappen!(false);
    expect(neu.klappStand!().zu).toBe(0);
    // Alles offen: nur der Aufklapper mit `open` in der Datei weicht nicht ab, der andere schon.
    expect(JSON.parse(daten.get(klappSchluessel('bereich', 'Seite.md'))!)).toEqual({ 't:titel': false });
  });

  it('leerer Zustand entfernt den Eintrag, ohne Speicher gilt er nur für die Sitzung', () => {
    const { speicher, daten } = testSpeicher();
    const { ziel } = editor('# A\n\nx\n', speicher);
    klick(ziel.querySelector('h1 .kt-klapp')!);
    expect(daten.size).toBe(1);
    klick(ziel.querySelector('h1 .kt-klapp')!);
    expect(daten.size).toBe(0);
    const { ziel: ohne } = editor('# A\n\nx\n', null);
    klick(ohne.querySelector('h1 .kt-klapp')!);
    expect(sichtbar(ohne)).toEqual(['x']);
  });

  it('der Zustand folgt der Überschrift, wenn davor eingefügt wird', () => {
    const { speicher } = testSpeicher();
    const { e, ziel } = editor('# A\n\nx\n\n# B\n\ny\n', speicher);
    klick(ziel.querySelectorAll('h1 .kt-klapp')[1]);
    e.tiptap.commands.insertContentAt(0, '<p>Neu</p>');
    expect(sichtbar(ziel)).toEqual(['y']);
  });

  it('kaputter Speicher stört nicht', () => {
    const daten = new Map([[klappSchluessel('bereich', 'Seite.md'), '{kaputt']]);
    const lager = { getItem: (k: string) => daten.get(k) ?? null, setItem: () => { throw new Error('voll'); }, removeItem: () => {} };
    const { ziel } = editor('# A\n\nx\n', klappSpeicher('bereich', 'Seite.md', lager));
    klick(ziel.querySelector('h1 .kt-klapp')!);
    expect(sichtbar(ziel)).toEqual(['x']);
  });
});

// ---------- Einpacken, Auflösen, Eingaberegel, Tasten ----------

describe('Einpacken und Auflösen', () => {
  it('Umwandeln in Aufklapper packt die markierten Blöcke ein, offen mit der Schreibmarke im Titel', () => {
    const { e } = editor('Eins\n\nZwei\n\nDrei\n');
    e.tiptap.commands.setTextSelection({ from: 2, to: textStelle(e, 'Zwei') + 2 });
    blocktyp('aufklapper').umwandeln(e.tiptap);
    const erster = e.tiptap.state.doc.firstChild!;
    expect(erster.type.name).toBe('details');
    expect(erster.child(1).childCount).toBe(2);
    expect(e.tiptap.state.selection.$from.parent.type.name).toBe('detailsSummary');
    expect(e.klappStand!()).toEqual({ offen: 1, zu: 0 });
    tippen(e.tiptap.view, 'Neu');
    expect(e.markdown()).toBe(':::details Neu\n\nEins\n\nZwei\n\n:::\n\nDrei\n');
  });

  it('Mod+Shift+Enter packt ein und löst wieder auf; der Titel als Überschrift wird Überschrift', () => {
    const { e } = editor('Text\n');
    // Die Kürzel des Editors kommen aus dem Befehlsregister, wie in der App.
    const abmelden = registrieren(...FORMAT_AKTIONEN.map((a) => alsBefehl(a, () => e.tiptap)));
    try {
      schreibmarke(e, 2);
      expect(taste(e, 'Enter', { mod: true, shift: true })).toBe(true);
      tippen(e.tiptap.view, '## Kopf');
      expect(e.markdown()).toBe(':::details ## Kopf\n\nText\n\n:::\n');
      expect(taste(e, 'Enter', { mod: true, shift: true })).toBe(true);
      expect(e.markdown()).toBe('## Kopf\n\nText\n');
    } finally {
      abmelden();
    }
  });

  it('Rücktaste am Anfang des Titels löst auf, mitten im Titel löscht sie ein Zeichen', () => {
    const { e } = editor('<details>\n  <summary>Ab😀</summary>\n\nInnen\n\n</details>\n');
    schreibmarke(e, 2 + 'Ab😀'.length);
    taste(e, 'Backspace');
    expect(e.tiptap.state.doc.firstChild!.child(0).textContent).toBe('Ab');
    schreibmarke(e, 2);
    taste(e, 'Backspace');
    expect(e.markdown()).toBe('Ab\n\nInnen\n');
  });

  it('Shift+Enter setzt in Überschrift und Titel keinen Umbruch, im Absatz schon', () => {
    const { e } = editor('## Kopf\n\n:::details Titel <!-- kt:offen -->\n\nInnen\n\n:::\n');
    schreibmarke(e, 3);
    expect(taste(e, 'Enter', { shift: true })).toBe(true);
    schreibmarke(e, textStelle(e, 'Titel') + 3);
    expect(taste(e, 'Enter', { shift: true })).toBe(true);
    expect(e.markdown()).toBe('## Kopf\n\n:::details Titel <!-- kt:offen -->\n\nInnen\n\n:::\n');
    schreibmarke(e, textStelle(e, 'Innen') + 3);
    taste(e, 'Enter', { shift: true });
    expect(e.markdown()).toBe('## Kopf\n\n:::details Titel <!-- kt:offen -->\n\nIn\\\nnen\n\n:::\n');
  });

  it('Eingaberegel :::details und :::aufklapper', () => {
    for (const regel of [':::details ', ':::aufklapper ']) {
      const { e } = editor('');
      tippen(e.tiptap.view, regel);
      expect(e.tiptap.state.doc.firstChild!.type.name).toBe('details');
      expect(e.tiptap.state.selection.$from.parent.type.name).toBe('detailsSummary');
    }
  });

  it('im Titel bietet Umwandeln nur Text, Überschriften und Aufklapper an', () => {
    const { e } = editor('<details>\n<summary>T</summary>\n\nx\n\n</details>\n');
    schreibmarke(e, 3);
    expect(blockUmschalten(e.tiptap, 'ueberschrift2')).toBe(true);
    expect(e.tiptap.state.doc.firstChild!.child(0).attrs.ebene).toBe(2);
    expect(blockUmschalten(e.tiptap, 'ueberschrift2')).toBe(true);
    expect(e.tiptap.state.doc.firstChild!.child(0).attrs.ebene).toBe(null);
    expect(blocktyp('zitat').verfuegbar(e.tiptap)).toBe(false);
    expect(blocktyp('aufzaehlung').verfuegbar(e.tiptap)).toBe(false);
    expect(blocktyp('aufklapper').aktiv(e.tiptap)).toBe(true);
  });

  it('Enter im Titel: offen in den Inhalt, zugeklappt dahinter; Enter im leeren letzten Absatz verlässt ihn', () => {
    const { e } = editor('<details>\n<summary>T</summary>\n\nInnen\n\n</details>\n');
    schreibmarke(e, 3);
    taste(e, 'Enter');
    expect(e.tiptap.state.selection.$from.depth).toBe(1);
    // Der leere Absatz am Seitenende wird genutzt, kein zweiter entsteht.
    expect(e.tiptap.state.doc.childCount).toBe(2);
    expect(e.tiptap.state.selection.$from.index(0)).toBe(1);

    const { e: auf } = editor('<details open>\n<summary>T</summary>\n\nInnen\n\n</details>\n');
    schreibmarke(auf, 3);
    taste(auf, 'Enter');
    expect(auf.tiptap.state.selection.$from.node(-1).type.name).toBe('detailsContent');
    schreibmarke(auf, textStelle(auf, 'Innen') + 6);
    taste(auf, 'Enter');
    taste(auf, 'Enter');
    expect(auf.tiptap.state.selection.$from.depth).toBe(1);
    tippen(auf.tiptap.view, 'Draußen');
    expect(auf.markdown()).toBe(':::details T <!-- kt:offen -->\n\nInnen\n\n:::\n\nDraußen\n');
  });
});

// ---------- Gegenprobe CommonMark ----------

describe('Gegenprobe mit CommonMark', () => {
  type Knoten = { type: string; value?: string; depth?: number; children?: Knoten[] };
  const baum = (md: string) => (unified().use(remarkParse).parse(md) as unknown as Knoten).children!;

  it('Titel mit Auszeichnung: HTML, dann Absatz bzw. Überschrift mit Auszeichnung, dann HTML', () => {
    const [auf, titel, zu, inhalt, ende] = baum(KOMBINATIONEN['Überschrift mit Auszeichnung als Titel']);
    expect(auf).toMatchObject({ type: 'html', value: '<details open>\n  <summary>' });
    expect(titel).toMatchObject({ type: 'heading', depth: 3 });
    expect(titel.children!.map((k) => k.type)).toEqual(['text', 'strong']);
    expect(zu).toMatchObject({ type: 'html', value: '</summary>' });
    expect(inhalt.type).toBe('paragraph');
    expect(ende).toMatchObject({ type: 'html', value: '</details>' });
  });

  it('neue Form: Zaunzeilen als kurze Absätze, Titel und Inhalt als Text', () => {
    const [kopf, inhalt, ende] = baum(NEUE_FORMEN['Titel mit Auszeichnung']);
    expect(kopf.type).toBe('paragraph');
    expect(kopf.children!.map((k) => k.type)).toEqual(['text', 'strong', 'text', 'emphasis', 'text', 'inlineCode', 'text', 'link']);
    expect(inhalt).toMatchObject({ type: 'paragraph', children: [{ type: 'text', value: 'Inhalt' }] });
    expect(ende).toMatchObject({ type: 'paragraph', children: [{ type: 'text', value: ':::' }] });
    expect(baum(NEUE_FORMEN['Aufklapper im Aufklapper']).filter((k) => k.type === 'html')).toEqual([]);
  });

  it('Titel als Überschrift in einer Zeile bleibt ein HTML-Block mit <h2>', () => {
    const [kopf, inhalt] = baum(KOMBINATIONEN['Titel als Überschrift']);
    expect(kopf).toMatchObject({ type: 'html', value: '<details>\n  <summary><h2>Zahlen 2026</h2></summary>' });
    expect(inhalt.type).toBe('paragraph');
  });
});

// ---------- Gegenprüfung: Schreiben an Verborgenem ----------

describe('Schreiben an verborgenem Inhalt', () => {
  const marke = (e: MarkdownCraftEditor) => e.tiptap.state.selection.$from.parent.textContent;

  it('Enter am Ende einer zugeklappten Überschrift klappt auf, der neue Absatz ist sichtbar', () => {
    const { e, ziel } = editor('# A\n\nText\n\n# B\n');
    klick(ziel.querySelector('h1 .kt-klapp')!);
    schreibmarke(e, 2);
    taste(e, 'Enter');
    tippen(e.tiptap.view, 'Neu');
    expect(marke(e)).toBe('Neu');
    expect(sichtbar(ziel)).toEqual([]);
    expect(e.markdown()).toBe('# A\n\nNeu\n\nText\n\n# B\n');
  });

  it('Rücktaste direkt hinter einem zugeklappten Abschnitt klappt ihn auf, statt unsichtbar zu verbinden', () => {
    const datei = '## A\n\nText\n\n## B\n\nNoch\n';
    const { e, ziel } = editor(datei);
    klick(ziel.querySelector('h2 .kt-klapp')!);
    schreibmarke(e, textStelle(e, 'B') + 1);
    expect(taste(e, 'Backspace')).toBe(true);
    expect(sichtbar(ziel)).toEqual([]);
    expect(e.markdown()).toBe(datei);
    expect(marke(e)).toBe('B');
  });

  it('Entf am Ende einer zugeklappten Überschrift klappt auf, statt Verborgenes heranzuziehen', () => {
    const datei = '# A\n\nText\n\n# B\n';
    const { e, ziel } = editor(datei);
    klick(ziel.querySelector('h1 .kt-klapp')!);
    schreibmarke(e, 2);
    expect(taste(e, 'Delete')).toBe(true);
    expect(sichtbar(ziel)).toEqual([]);
    expect(e.markdown()).toBe(datei);
  });

  it('eine Änderung, die die Schreibmarke in einen zugeklappten Abschnitt zieht, klappt ihn auf', () => {
    const { e, ziel } = editor('## A\n\nText\n\n## B\n\nNoch\n');
    klick(ziel.querySelector('h2 .kt-klapp')!);
    schreibmarke(e, textStelle(e, 'B') + 1);
    e.tiptap.commands.setNode('heading', { level: 3 });
    expect(marke(e)).toBe('B');
    expect(sichtbar(ziel)).toEqual([]);
  });

  it('Rückgängig in einem zugeklappten Aufklapper öffnet ihn', () => {
    const { e, ziel } = editor('<details open>\n<summary>T</summary>\n\nInnen\n\n</details>\n');
    schreibmarke(e, textStelle(e, 'Innen') + 6);
    tippen(e.tiptap.view, 'X');
    klick(ziel.querySelector('.kt-aufklapper-knopf')!);
    expect(ziel.querySelector('.kt-aufklapper')!.classList.contains('kt-offen')).toBe(false);
    undo(e.tiptap.state, e.tiptap.view.dispatch);
    expect(ziel.querySelector('.kt-aufklapper')!.classList.contains('kt-offen')).toBe(true);
    expect(e.geaendert()).toBe(false);
  });

  it('Pfeiltasten springen weiter über Verborgenes, ohne aufzuklappen', () => {
    const { e, ziel } = editor('# A\n\nText\n\n# B\n');
    klick(ziel.querySelector('h1 .kt-klapp')!);
    schreibmarke(e, 2);
    schreibmarke(e, textStelle(e, 'Text') + 1);
    expect(marke(e)).toBe('B');
    expect(sichtbar(ziel)).toEqual(['Text']);
  });
});

describe('Anker mit maskierten Zeichen im Titel', () => {
  it('Editor, Quelltext und Suche bilden denselben Anker', () => {
    const neu = Z(':::details ## A &amp; B &lt;C&gt;', '', 'x', '', ':::', '');
    expect(ueberschriftenAusMarkdown(neu).map((u) => u.anker)).toEqual(editor(neu).e.gliederung().map((g) => g.anker));
    expect(seiteAnalysieren(neu).ueberschriften.map((u) => u.anker)).toEqual(['a--b-c']);
    const datei = Z('<details>', '  <summary><h2>A &amp; B &lt;C&gt;</h2></summary>', '', 'x', '', '</details>', '');
    const { e } = editor(datei);
    const imEditor = e.gliederung().map((g) => g.anker);
    expect(imEditor).toEqual(['a--b-c']);
    expect(ueberschriftenAusMarkdown(datei).map((u) => u.anker)).toEqual(imEditor);
    expect(seiteAnalysieren(datei).ueberschriften.map((u) => u.anker)).toEqual(imEditor);
    expect(htmlZeichenLesen('&#38; &#x26; &AMP; &unbekannt; &#0;')).toBe('& & & &unbekannt; &#0;');
    // ATX-Überschriften mit maskierten Zeichen ebenso
    expect(ueberschriftenAusMarkdown('## A &amp; B\n').map((u) => u.anker)).toEqual(editor('## A &amp; B\n').e.gliederung().map((g) => g.anker));
  });
});
