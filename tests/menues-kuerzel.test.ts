/**
 * Kürzel im Editor: Format- und Blockbefehle stehen im Befehlsregister, und die Tastenbelegung des Editors
 * nimmt ihre Kürzel von dort. Gegenproben: Ohne angemeldete Befehle greift keins, die globale Tastenbehandlung übergeht
 * sie (Mod+B in einem Feld ändert nichts), Mod+K ohne Auswahl geht weiter an die Schnellsuche, freigegebene Kürzel
 * bleiben frei.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { flushSync } from 'svelte';
import { Editor, getExtensionField } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { befehl, passt, registrieren, tastenAnmelden } from '../src/kern/befehle';
import { erstelleEditor } from '../src/editor';
import type { EditorKontext, MarkdownCraftEditor } from '../src/editor/vertrag';
import { BEARBEITEN_AKTIONEN, FORMAT_AKTIONEN, alsBefehl, einfuegeAktionen } from '../src/editor/menues/befehle';
import { editorBefehlZurTaste, FREIGEGEBENE_KUERZEL, istFreigegeben, kuerzelAusfuehren, Tastatur } from '../src/editor/menues/tastatur';
import { schwebendSchliessen } from '../src/editor/erweiterungen/bloecke/gemeinsam/schwebend';
import { T } from '../src/texte/editor-menues';
import { huellenBefehle } from '../src/oberflaeche/befehle';
import { befehlsPunkte, menueAufbauen, type MenuePunkt, type Untermenue } from '../src/oberflaeche/tauri/menue';
import { TAURI_TEXTE } from '../src/texte/tauri';
import { kontext as volleAnbindung } from './bloecke-hilfe';

// jsdom kennt keine Maße von Textbereichen; das Link-Fenster richtet sich nach der Auswahl.
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect();

/** Taste wie im Browser: deutsche Tastatur, Strg als Mod (Prüfumgebung ist kein Mac). */
function taste(key: string, code: string, keyCode: number, mods: { shift?: boolean; alt?: boolean } = {}): KeyboardEvent {
  return new KeyboardEvent('keydown', { key, code, keyCode, ctrlKey: true, shiftKey: !!mods.shift, altKey: !!mods.alt, bubbles: true, cancelable: true });
}

const kuerzelVon = (id: string) => FORMAT_AKTIONEN.find((a) => a.id === id)?.kuerzel?.alle;

describe('Kürzel der Formatbefehle', () => {
  it('enthält die geforderte Belegung', () => {
    expect({
      fett: kuerzelVon('format.zeichen.fett'), kursiv: kuerzelVon('format.zeichen.kursiv'), unterstrichen: kuerzelVon('format.zeichen.unterstrichen'),
      durchgestrichen: kuerzelVon('format.zeichen.durchgestrichen'), code: kuerzelVon('format.zeichen.code'), link: kuerzelVon('format.link'),
      text: kuerzelVon('format.block.text'), ueberschrift1: kuerzelVon('format.block.ueberschrift1'), ueberschrift2: kuerzelVon('format.block.ueberschrift2'),
      ueberschrift3: kuerzelVon('format.block.ueberschrift3'), aufzaehlung: kuerzelVon('format.block.aufzaehlung'), aufgaben: kuerzelVon('format.block.aufgaben'),
      nummeriert: kuerzelVon('format.block.nummeriert'), aufklapper: kuerzelVon('format.block.aufklapper'),
    }).toEqual({
      fett: 'Mod+B', kursiv: 'Mod+I', unterstrichen: 'Mod+U', durchgestrichen: 'Mod+Shift+X', code: 'Mod+E', link: 'Mod+K',
      text: 'Mod+Alt+0', ueberschrift1: 'Mod+Alt+1', ueberschrift2: 'Mod+Alt+2', ueberschrift3: 'Mod+Alt+3',
      aufzaehlung: 'Mod+Shift+8', aufgaben: 'Mod+Shift+9', nummeriert: 'Mod+Shift+7', aufklapper: 'Mod+Shift+Enter',
    });
  });

  it('jede Taste nur einmal, Mod+/ bleibt frei, freigegebene überschneiden sich nicht', () => {
    const tasten = FORMAT_AKTIONEN.flatMap((a) => (a.kuerzel?.alle ? [a.kuerzel.alle] : []));
    expect(new Set(tasten).size).toBe(tasten.length);
    expect(tasten).not.toContain('Mod+/');
    for (const k of FREIGEGEBENE_KUERZEL) expect(tasten).not.toContain(k);
  });

  it('jede Kennung nur einmal, Blöcke und Ausrichtung mit kurzem Namen fürs Menü', () => {
    const ids = FORMAT_AKTIONEN.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    const block = FORMAT_AKTIONEN.find((a) => a.id === 'format.block.ueberschrift1')!;
    expect(block).toMatchObject({ titel: 'Block: Überschrift 1', kurz: 'Überschrift 1', gruppe: 'format' });
    expect(FORMAT_AKTIONEN.find((a) => a.id === 'format.link')?.hinweis).toBe(T.kuerzel.linkHinweis);
  });
});

describe('Belegung im Editor aus dem Register', () => {
  let editor: Editor | null = null;
  let abmelden: (() => void) | null = null;

  function neuerEditor(html: string, anmelden = true): Editor {
    const ziel = document.createElement('div');
    document.body.appendChild(ziel);
    const e = new Editor({ element: ziel, extensions: [StarterKit, TaskList, TaskItem, Tastatur], content: html });
    editor = e;
    if (anmelden) abmelden = registrieren(...FORMAT_AKTIONEN.map((a) => alsBefehl(a, () => e)));
    return e;
  }

  function druecken(e: Editor, ereignis: KeyboardEvent): boolean {
    e.view.dom.dispatchEvent(ereignis);
    return ereignis.defaultPrevented;
  }

  function allesAuswaehlen(e: Editor) {
    e.commands.setTextSelection({ from: 1, to: e.state.doc.content.size - 1 });
  }

  afterEach(() => {
    abmelden?.();
    abmelden = null;
    editor?.destroy();
    editor = null;
    document.body.replaceChildren();
  });

  it('Mod+B fett, Mod+Shift+X durchgestrichen', () => {
    const e = neuerEditor('<p>Hallo</p>');
    allesAuswaehlen(e);
    expect(druecken(e, taste('b', 'KeyB', 66))).toBe(true);
    expect(e.isActive('bold')).toBe(true);
    druecken(e, taste('X', 'KeyX', 88, { shift: true }));
    expect(e.isActive('strike')).toBe(true);
  });

  it('Mod+Alt+2 Überschrift, nochmal wieder Text', () => {
    const e = neuerEditor('<p>Titel</p>');
    e.commands.setTextSelection(2);
    druecken(e, taste('2', 'Digit2', 50, { alt: true }));
    expect(e.isActive('heading', { level: 2 })).toBe(true);
    druecken(e, taste('2', 'Digit2', 50, { alt: true }));
    expect(e.isActive('paragraph')).toBe(true);
  });

  it('Mod+Shift+7 auf deutscher Tastatur (Zeichen "/") wird nummerierte Liste', () => {
    const e = neuerEditor('<p>Punkt</p>');
    e.commands.setTextSelection(2);
    druecken(e, taste('/', 'Digit7', 55, { shift: true }));
    expect(e.isActive('orderedList')).toBe(true);
  });

  it('Mod+Shift+9 Aufgabenliste, Mod+Shift+8 Aufzählung', () => {
    const e = neuerEditor('<p>Erledigen</p>');
    e.commands.setTextSelection(2);
    druecken(e, taste(')', 'Digit9', 57, { shift: true }));
    expect(e.isActive('taskList')).toBe(true);
    druecken(e, taste('(', 'Digit8', 56, { shift: true }));
    expect(e.isActive('bulletList')).toBe(true);
  });

  it('ein geändertes Kürzel im Register gilt sofort auch im Editor', () => {
    const e = neuerEditor('<p>Hallo</p>');
    allesAuswaehlen(e);
    const fett = befehl('format.zeichen.fett')!;
    const ab = registrieren({ ...fett, kuerzel: { alle: 'Mod+Alt+B' } });
    try {
      druecken(e, taste('b', 'KeyB', 66, { alt: true }));
      expect(e.isActive('bold')).toBe(true);
    } finally {
      ab();
    }
  });

  it('Gegenprobe: ohne angemeldete Befehle greift kein MarkdownCraft-Kürzel', () => {
    const e = neuerEditor('<p>Titel</p>', false);
    e.commands.setTextSelection(2);
    expect(druecken(e, taste('0', 'Digit0', 48, { alt: true }))).toBe(false);
  });

  it('Gegenprobe: die globale Tastenbehandlung übergeht die Befehle des Editors', () => {
    const e = neuerEditor('<p>Hallo</p>');
    allesAuswaehlen(e);
    const ab = tastenAnmelden(window);
    try {
      const feld = document.createElement('input');
      document.body.append(feld);
      const ereignis = taste('b', 'KeyB', 66);
      feld.dispatchEvent(ereignis);
      expect(ereignis.defaultPrevented).toBe(false);
      expect(e.isActive('bold')).toBe(false);
    } finally {
      ab();
    }
  });

  it('Gegenprobe: Ausrichtung und altes Durchstreichen sind freigegeben', () => {
    const e = neuerEditor('<p>Frei</p>');
    allesAuswaehlen(e);
    const ereignis = taste('S', 'KeyS', 83, { shift: true });
    expect(istFreigegeben(ereignis)).toBe(true);
    expect(druecken(e, ereignis)).toBe(false);
    expect(e.isActive('strike')).toBe(false);
    expect(istFreigegeben(taste('E', 'KeyE', 69, { shift: true }))).toBe(true);
  });

  it('Gegenprobe: AltGr außerhalb des Macs (Strg+Alt mit Zeichen) tippt "}", "²" und "³", statt den Block zu wandeln', () => {
    const e = neuerEditor('<p>Code</p>');
    e.commands.setTextSelection(2);
    // Deutsche Tastatur unter Windows: AltGr+0 ist "}", AltGr+2 "²", AltGr+3 "³"; der Browser meldet Strg+Alt.
    for (const [zeichen, code, keyCode] of [['}', 'Digit0', 48], ['²', 'Digit2', 50], ['³', 'Digit3', 51]] as const) {
      const ereignis = taste(zeichen, code, keyCode, { alt: true });
      expect(passt(ereignis, `Mod+Alt+${code.slice(-1)}`), zeichen).toBe(false);
      expect(editorBefehlZurTaste(ereignis), zeichen).toBeUndefined();
      expect(kuerzelAusfuehren(e, ereignis), zeichen).toBe(false);
    }
    expect(e.isActive('paragraph')).toBe(true);
    // Mit der Ziffer selbst (Strg+Alt ohne AltGr-Zeichen) bleibt es das Kürzel.
    expect(kuerzelAusfuehren(e, taste('2', 'Digit2', 50, { alt: true }))).toBe(true);
    expect(e.isActive('heading', { level: 2 })).toBe(true);
  });

  it('Gegenprobe: andere Belegung (Dvorak), Mod+C und Mod+X bleiben Kopieren und Ausschneiden', () => {
    const e = neuerEditor('<p>Hallo</p>');
    allesAuswaehlen(e);
    // Dvorak: "c" liegt auf der Taste KeyI, "x" auf KeyB. Die Taste liefert selbst einen Buchstaben, der zählt.
    for (const ereignis of [taste('c', 'KeyI', 67), taste('x', 'KeyB', 88)]) {
      expect(editorBefehlZurTaste(ereignis), ereignis.key).toBeUndefined();
      expect(kuerzelAusfuehren(e, ereignis), ereignis.key).toBe(false);
    }
    expect(e.isActive('italic') || e.isActive('bold')).toBe(false);
    // Liefert die Taste keinen lateinischen Buchstaben (kyrillisch), gilt weiter der Tastencode: Mod+B ist fett.
    expect(kuerzelAusfuehren(e, taste('и', 'KeyB', 66))).toBe(true);
    expect(e.isActive('bold')).toBe(true);
  });
});

describe('Link und Einfügen im ganzen Editor', () => {
  const kontext: EditorKontext = {
    seitenPfad: () => 'Seite.md',
    anhangSpeichern: async () => 'assets/datei',
    anhangSchreiben: async () => {},
    anhangLesen: async () => null,
    anzeigeUrl: async (v) => v,
    seitenSuchen: () => [],
    linkAufSeite: (pfad) => pfad,
    linkOeffnen: () => {},
    seiteAnlegen: async () => null,
    unterseiten: () => [],
    melden: () => {},
    dunkel: () => false,
    zeichnungQuelle: () => '',
  };
  let ed: MarkdownCraftEditor | null = null;
  let abmelden: (() => void) | null = null;

  function voll(markdown: string): MarkdownCraftEditor {
    const ziel = document.createElement('div');
    document.body.append(ziel);
    const e = erstelleEditor(ziel, markdown, kontext, { modus: 'bearbeiten' });
    ed = e;
    const aktionen = [...FORMAT_AKTIONEN, ...einfuegeAktionen(e.tiptap)];
    abmelden = registrieren(...aktionen.map((a) => alsBefehl(a, () => e.tiptap)));
    return e;
  }

  const fenster = () => document.querySelector(`[role="dialog"][aria-label="${T.link.fenster}"]`);

  afterEach(() => {
    schwebendSchliessen();
    abmelden?.();
    abmelden = null;
    ed?.zerstoeren();
    ed = null;
    document.body.replaceChildren();
  });

  it('Mod+K nur mit Auswahl, sonst geht das Ereignis an die Hülle', () => {
    const e = voll('Seite\n');
    e.tiptap.commands.setTextSelection(2);
    const ohne = taste('k', 'KeyK', 75);
    e.tiptap.view.dom.dispatchEvent(ohne);
    flushSync();
    expect(ohne.defaultPrevented).toBe(false);
    expect(fenster()).toBeNull();
    e.tiptap.commands.setTextSelection({ from: 1, to: 6 });
    const mit = taste('k', 'KeyK', 75);
    e.tiptap.view.dom.dispatchEvent(mit);
    flushSync();
    expect(mit.defaultPrevented).toBe(true);
    expect(fenster()).not.toBeNull();
  });

  it('Einfügen nimmt die Slash-Einträge ohne Blockarten und ohne Doppel zu Format', () => {
    const e = voll('Text\n');
    const ids = einfuegeAktionen(e.tiptap).map((a) => a.id);
    expect(ids).toEqual(expect.arrayContaining(['einfuegen.bloecke.tabelle', 'einfuegen.einfuegen.trennlinie', 'einfuegen.diagramme.svg']));
    // Blockarten (Text, Listen) und Einträge mit derselben Kennung wie ein Format stehen unter Format.
    for (const doppelt of ['ueberschrift-1', 'aufzaehlung', 'code', 'hinweisbox', 'aufklapper', 'link']) {
      expect(ids.some((id) => id.endsWith(`.${doppelt}`)), doppelt).toBe(false);
    }
  });

  it('Einfügen über das Register setzt den Block an die Schreibmarke', () => {
    const e = voll('Vorher\n');
    e.tiptap.commands.setTextSelection(e.tiptap.state.doc.content.size - 1);
    expect(befehl('einfuegen.einfuegen.trennlinie')?.verfuegbar?.()).toBe(true);
    befehl('einfuegen.einfuegen.trennlinie')!.ausfuehren();
    expect(e.markdown()).toContain('---');
  });

  it('Menü der App: Format und Einfügen sind gefüllt, Mod+K bleibt dort bei der Schnellsuche', () => {
    const e = voll('Text\n');
    const befehle = [...huellenBefehle(), ...einfuegeAktionen(e.tiptap).map((a) => alsBefehl(a, () => e.tiptap))];
    const leiste = menueAufbauen({ befehle, plattform: 'mac', kuerzel: (b) => b.kuerzel?.alle ?? null, zuletzt: [] });
    const unter = (punkte: MenuePunkt[], titel: string): Untermenue => {
      const m = punkte.find((p): p is Untermenue => p.art === 'unter' && p.titel === titel);
      if (!m) throw new Error(`Menü ${titel} fehlt`);
      return m;
    };
    const bearbeiten = unter(leiste, TAURI_TEXTE.menue.bearbeiten).punkte;
    const format = unter(bearbeiten, TAURI_TEXTE.menue.format).punkte;
    const einfuegen = unter(bearbeiten, TAURI_TEXTE.menue.einfuegen).punkte;
    const ids = (punkte: MenuePunkt[]) => befehlsPunkte(punkte).map((p) => p.id);
    expect(ids(format)).toEqual(FORMAT_AKTIONEN.map((a) => a.id));
    expect(ids(unter(format, TAURI_TEXTE.menue.block).punkte).every((id) => id.startsWith('format.block.'))).toBe(true);
    expect(ids(unter(format, TAURI_TEXTE.menue.ausrichtung).punkte)).toHaveLength(4);
    expect(ids(einfuegen)).toEqual(expect.arrayContaining(['einfuegen.bloecke.tabelle', 'einfuegen.einfuegen.trennlinie']));
    expect(ids(einfuegen).every((id) => id.startsWith('einfuegen.'))).toBe(true);
    const punkt = (id: string) => befehlsPunkte(leiste).find((p) => p.id === id);
    expect(punkt('format.zeichen.fett')).toMatchObject({ titel: T.format.fett, beschleuniger: 'CmdOrCtrl+B', schalter: true });
    expect(punkt('format.block.ueberschrift1')?.titel).toBe(T.blocktyp.ueberschrift(1));
    expect(punkt('navigation.palette')?.beschleuniger).toBe('CmdOrCtrl+K');
    expect(punkt('format.link')?.beschleuniger).toBeUndefined();
    const darstellung = unter(unter(leiste, TAURI_TEXTE.menue.ansicht).punkte, TAURI_TEXTE.menue.darstellung).punkte;
    expect(ids(unter(darstellung, TAURI_TEXTE.menue.schrift).punkte)).toEqual(['ansicht.schrift.sans', 'ansicht.schrift.serif', 'ansicht.schrift.mono']);
  });

  it('Gegenprobe: im Lesemodus geht kein Befehl des Editors', () => {
    const e = voll('Text\n');
    e.setzeModus('lesen');
    expect(befehl('format.zeichen.fett')?.verfuegbar?.()).toBe(false);
    expect(befehl('einfuegen.einfuegen.trennlinie')?.verfuegbar?.()).toBe(false);
  });
});

/**
 * Keine Taste eines Bausteins am Register vorbei: Jede Belegung mit Mod, Strg oder Alt und einem Buchstaben
 * oder einer Ziffer, die eine Erweiterung des Editors mitbringt, steht im Befehlsregister (mit Titel, in der Palette,
 * in den Einstellungen und im Menü der App) oder hier mit Grund. Ein neues Kürzel eines Bausteins fällt so auf.
 */
const MITGELIEFERT: Record<string, string> = {
  'Mod+Z': 'Rückgängig, Verlauf der Grundausstattung',
  'Mod+Shift+Z': 'Wiederholen, Verlauf der Grundausstattung',
  'Mod+Y': 'Wiederholen, Verlauf der Grundausstattung',
  'Mod+Я': 'Rückgängig auf kyrillischer Tastatur, Verlauf der Grundausstattung',
  'Mod+Shift+Я': 'Wiederholen auf kyrillischer Tastatur, Verlauf der Grundausstattung',
  'Mod+A': 'alles markieren, in Tabellen zuerst die Zelle',
  'Mod+Alt+C': 'Codeblock der Grundausstattung',
  'Mod+Shift+H': 'Hervorheben der Grundausstattung',
  'Mod+Alt+4': 'Überschrift 4 der Grundausstattung',
  'Mod+Alt+5': 'Überschrift 5 der Grundausstattung',
  'Mod+Alt+6': 'Überschrift 6 der Grundausstattung',
};

const MODIFIKATOREN = ['Mod', 'Ctrl', 'Alt', 'Shift', 'Meta'];

/** Kürzel in eine Schreibweise: Modifikatoren in fester Folge, die Taste groß. */
function einheitlich(kuerzel: string, trenner: '-' | '+'): string {
  const teile = kuerzel.split(trenner);
  const zeichen = teile.pop() ?? '';
  const mods = teile.map((m) => (m === 'Cmd' ? 'Mod' : m)).sort((a, b) => MODIFIKATOREN.indexOf(a) - MODIFIKATOREN.indexOf(b));
  return [...mods, zeichen.toUpperCase()].join('+');
}

describe('Tasten der Bausteine und das Befehlsregister', () => {
  afterEach(() => document.body.replaceChildren());

  it('keine Taste mit Mod, Strg oder Alt ist am Register vorbei verdrahtet', () => {
    const ziel = document.createElement('div');
    document.body.append(ziel);
    const e = erstelleEditor(ziel, 'Text\n', volleAnbindung, { modus: 'bearbeiten' });
    const register = new Set(
      huellenBefehle()
        .flatMap((b) => [b.kuerzel?.alle, b.kuerzel?.mac, b.kuerzel?.andere, b.kuerzel?.web])
        .filter((k): k is string => !!k)
        .map((k) => einheitlich(k, '+')),
    );
    const erlaubt = new Set([...FREIGEGEBENE_KUERZEL, ...Object.keys(MITGELIEFERT)].map((k) => einheitlich(k, '+')));
    const vorbei: string[] = [];
    const editor = e.tiptap;
    for (const erweiterung of editor.extensionManager.extensions) {
      const kontextDerErweiterung = {
        name: erweiterung.name, options: erweiterung.options, storage: erweiterung.storage, editor,
        type: editor.schema.nodes[erweiterung.name] ?? editor.schema.marks[erweiterung.name],
      };
      const tasten = getExtensionField<() => Record<string, unknown>>(erweiterung, 'addKeyboardShortcuts', kontextDerErweiterung)?.() ?? {};
      for (const taste of Object.keys(tasten)) {
        if (!/^(?:(?:Mod|Ctrl|Alt|Shift|Meta|Cmd)-)+[\p{L}\d]$/u.test(taste) || !/Mod|Ctrl|Alt|Meta|Cmd/.test(taste)) continue;
        const k = einheitlich(taste, '-');
        if (!register.has(k) && !erlaubt.has(k)) vorbei.push(`${erweiterung.name}: ${taste}`);
      }
    }
    e.zerstoeren();
    expect(vorbei).toEqual([]);
  });

  it('Aufgabe abhaken und Codeblock auswählen stehen im Register und greifen nur dort, wo sie wirken', () => {
    const ziel = document.createElement('div');
    document.body.append(ziel);
    const e = erstelleEditor(ziel, '- [ ] Eins\n\n```js\nx\n```\n\nText\n', volleAnbindung, { modus: 'bearbeiten' });
    const abmeldenHier = registrieren(...BEARBEITEN_AKTIONEN.map((a) => alsBefehl(a, () => e.tiptap)));
    const stelleIn = (text: string) => {
      let pos = -1;
      e.tiptap.state.doc.descendants((k, p) => {
        if (pos < 0 && k.isTextblock && k.textContent === text) pos = p + 1;
        return pos < 0;
      });
      e.tiptap.commands.setTextSelection(pos);
    };
    expect(huellenBefehle().find((b) => b.id === 'bearbeiten.aufgabeAbhaken')?.kuerzel?.alle).toBe('Mod+Alt+X');
    expect(huellenBefehle().find((b) => b.id === 'bearbeiten.codeblockAuswaehlen')?.kuerzel?.alle).toBe('Mod+Alt+P');
    stelleIn('Eins');
    expect(befehl('bearbeiten.aufgabeAbhaken')?.verfuegbar?.()).toBe(true);
    expect(befehl('bearbeiten.codeblockAuswaehlen')?.verfuegbar?.()).toBe(false);
    stelleIn('x');
    expect(befehl('bearbeiten.codeblockAuswaehlen')?.verfuegbar?.()).toBe(true);
    stelleIn('Text');
    expect(befehl('bearbeiten.aufgabeAbhaken')?.verfuegbar?.()).toBe(false);
    e.setzeModus('lesen');
    stelleIn('Eins');
    expect(befehl('bearbeiten.aufgabeAbhaken')?.verfuegbar?.()).toBe(false);
    abmeldenHier();
    e.zerstoeren();
  });
});
