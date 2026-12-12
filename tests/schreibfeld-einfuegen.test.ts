/**
 * Übernahme aus dem Schreibfeld in den Editor: erkannter Text kommt als Text an die Schreibmarke, nie als
 * Markdown. Was wie Markdown aussieht (*, _, #, [, |, <, $, ^, ==), bleibt nach Speichern und Laden derselbe Text, am
 * Zeilenanfang wie mittendrin, in Absätzen, Überschriften, Listen und Tabellenzellen; im Codeblock steht er roh.
 * Jede Übernahme ist ein eigener Schritt für Rückgängig; ein gewählter Baustein wird nicht ersetzt. Ein Wort über die
 * Abschnittsgrenze ("Schreib-" aus dem Feld im Text, "feld" danach) wird an der Schreibmarke verbunden; der Trennstrich
 * fällt nur weg, wenn das Wort im Feld am Zeilenende stand.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { NodeSelection, TextSelection } from '@tiptap/pm/state';
import { erstelleEditor } from '../src/editor';
import type { EditorKontext, MarkdownCraftEditor } from '../src/editor/vertrag';
import { anSchreibmarke, type Erkannt } from '../src/handschrift/schreiben/woerter';
import { Schreibfeld, type FeldStrich } from '../src/handschrift/schreiben/feld.svelte';
import { neueKennung } from '../src/handschrift/modell';

function kontext(): EditorKontext {
  return {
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
}

const offen: MarkdownCraftEditor[] = [];
afterEach(() => offen.splice(0).forEach((e) => e.zerstoeren()));

function editor(markdown: string): MarkdownCraftEditor {
  const ziel = document.createElement('div');
  document.body.append(ziel);
  const e = erstelleEditor(ziel, markdown, kontext());
  offen.push(e);
  return e;
}

/** Schreibmarke direkt hinter `nach` (im ersten Textknoten, der es enthält); leer: Anfang des ersten Textblocks. */
function marke(e: MarkdownCraftEditor, nach: string): void {
  const doc = e.tiptap.state.doc;
  let ziel = -1;
  doc.descendants((knoten, pos) => {
    if (ziel >= 0) return false;
    if (knoten.isText && knoten.text?.includes(nach)) ziel = pos + (knoten.text.indexOf(nach) + nach.length);
    return true;
  });
  if (ziel < 0) throw new Error(`"${nach}" nicht gefunden`);
  e.tiptap.view.dispatch(e.tiptap.state.tr.setSelection(TextSelection.create(doc, ziel)));
}

/** Übernahme wie aus dem Schreibfeld (die Hülle); `neueZeile`: Der Text begann im Feld in einer neuen Zeile. */
function uebernehmen(e: MarkdownCraftEditor, text: string, neueZeile = false): void {
  e.textEinfuegen?.((davor, fortsetzung) => anSchreibmarke(text, davor, fortsetzung && neueZeile));
}

/** Text an der Schreibmarke, als käme er eben aus dem Schreibfeld, ohne Leerzeichen davor. */
function eingefuegt(e: MarkdownCraftEditor, text: string): void {
  e.textEinfuegen?.(() => ({ text, ersetzt: 0 }));
}

/** Dokument ohne leere Absätze am Ende (die setzt der Editor hinter einen Block, die Datei kennt sie nicht). */
function ohneLeeresEnde(e: MarkdownCraftEditor): unknown[] {
  const bloecke = e.tiptap.state.doc.toJSON().content as { type: string; content?: unknown[] }[];
  while (bloecke.length && bloecke.at(-1)?.type === 'paragraph' && !bloecke.at(-1)?.content?.length) bloecke.pop();
  return bloecke;
}

/** Speichern und neu laden ergibt dasselbe Dokument. */
function rundlauf(e: MarkdownCraftEditor): string {
  const md = e.markdown();
  expect(ohneLeeresEnde(editor(md))).toEqual(ohneLeeresEnde(e));
  return md;
}

const HEIKEL = ['*fett*', '_schräg_', '# Titel', '[Link](ziel)', 'a | b', '<div>', '$x$', '^hoch^', '==mark==', '- Liste', '1. Punkt', '> Zitat', '`code`', '~~weg~~', '\\'];

describe('Übernahme an der Schreibmarke', () => {
  it.each(HEIKEL)('am Zeilenanfang eines leeren Absatzes: %s', (text) => {
    const e = editor('Davor\n');
    marke(e, 'Davor');
    e.absatz?.();
    uebernehmen(e, text);
    rundlauf(e);
    expect(e.tiptap.state.doc.lastChild?.textContent).toBe(text);
  });

  it.each(HEIKEL)('mitten im Text: %s', (text) => {
    const e = editor('Anfang Ende\n');
    marke(e, 'Anfang');
    uebernehmen(e, text);
    rundlauf(e);
    expect(e.tiptap.state.doc.textContent).toBe(`Anfang ${text} Ende`);
  });

  it('in Überschrift, Liste und Tabellenzelle bleibt der Block, der Text bleibt Text', () => {
    const e = editor('# Kopf\n\n- eins\n- zwei\n\n| A | B |\n| --- | --- |\n| zelle | d |\n');
    marke(e, 'Kopf');
    uebernehmen(e, '*a* | # b');
    marke(e, 'eins');
    uebernehmen(e, '- c [d]');
    marke(e, 'zelle');
    uebernehmen(e, 'x | y <z>');
    rundlauf(e);
    const doc = e.tiptap.state.doc;
    expect(doc.child(0).type.name).toBe('heading');
    expect(doc.child(0).textContent).toBe('Kopf *a* | # b');
    expect(doc.child(1).childCount).toBe(2);
    expect(doc.child(1).child(0).textContent).toBe('eins - c [d]');
    expect(doc.child(2).type.name).toBe('table');
    expect(doc.child(2).textContent).toContain('zelle x | y <z>');
  });

  it('im Codeblock roh', () => {
    const e = editor('```\nlet a\n```\n');
    marke(e, 'let a');
    uebernehmen(e, '= *b* # c');
    const md = rundlauf(e);
    expect(md).toContain('let a = *b* # c');
  });

  it('Satzzeichen ohne Leerzeichen, am Absatzanfang keins', () => {
    const e = editor('Hallo\n');
    marke(e, 'Hallo');
    uebernehmen(e, ', Welt.');
    expect(e.tiptap.state.doc.textContent).toBe('Hallo, Welt.');
  });

  it('jede Übernahme ist ein eigener Schritt für Rückgängig', () => {
    const e = editor('Text\n');
    marke(e, 'Text');
    uebernehmen(e, 'eins');
    uebernehmen(e, 'zwei');
    e.absatz?.();
    uebernehmen(e, 'drei');
    expect(e.tiptap.state.doc.textContent).toBe('Text eins zweidrei');
    e.tiptap.commands.undo();
    expect(e.tiptap.state.doc.childCount).toBe(2);
    expect(e.tiptap.state.doc.textContent).toBe('Text eins zwei');
    e.tiptap.commands.undo();
    expect(e.tiptap.state.doc.childCount).toBe(1);
    e.tiptap.commands.undo();
    expect(e.tiptap.state.doc.textContent).toBe('Text eins');
    e.tiptap.commands.undo();
    expect(e.tiptap.state.doc.textContent).toBe('Text');
  });

  it('ein gewählter Baustein wird nicht ersetzt, der Text kommt dahinter', () => {
    const e = editor('Vor $x^2$ nach\n');
    let formel = -1;
    e.tiptap.state.doc.descendants((k, pos) => {
      if (formel < 0 && k.isAtom && k.isInline) formel = pos;
    });
    expect(formel).toBeGreaterThan(0);
    e.tiptap.view.dispatch(e.tiptap.state.tr.setSelection(NodeSelection.create(e.tiptap.state.doc, formel)));
    uebernehmen(e, 'neu');
    const md = rundlauf(e);
    expect(md).toContain('$x^2$');
    expect(md).toContain('neu');
  });
});

// ---------- ein Wort über die Abschnittsgrenze ----------

describe('Wort über die Abschnittsgrenze', () => {
  it('am Zeilenende: Trennstrich vor der Schreibmarke fällt weg, Bindestrich bleibt, Ergänzungsstrich trennt', () => {
    const FAELLE: [string, string, string][] = [
      ['Das Schreib-', 'feld ist da.', 'Das Schreibfeld ist da.'],
      ['Die E-', 'Mail kam', 'Die E-Mail kam'],
      ['Nord-', 'Süd', 'Nord-Süd'],
      ['Ein-', 'und Ausgang', 'Ein- und Ausgang'],
    ];
    for (const [davor, text, erwartet] of FAELLE) {
      const e = editor('Text\n');
      marke(e, 'Text');
      uebernehmen(e, davor);
      uebernehmen(e, text, true);
      expect(e.tiptap.state.doc.textContent, davor).toBe(`Text ${erwartet}`);
      rundlauf(e);
    }
  });

  it('mitten in der Zeile bleibt der Strich, das Wort ist eins', () => {
    const e = editor('Text\n');
    marke(e, 'Text');
    uebernehmen(e, 'Die Deutsch-');
    uebernehmen(e, 'französische Freundschaft', false);
    expect(e.tiptap.state.doc.textContent).toBe('Text Die Deutsch-französische Freundschaft');
  });

  it('ein getipptes Wort stand nie im Schreibfeld: sein Strich bleibt', () => {
    const getippt = editor('Das Schreib-\n');
    marke(getippt, 'Schreib-');
    uebernehmen(getippt, 'feld', true);
    expect(getippt.tiptap.state.doc.textContent).toBe('Das Schreib-feld');
    // Hinter dem Eingefügten getippt: Das Wort davor ist das getippte.
    const dahinter = editor('Text\n');
    marke(dahinter, 'Text');
    uebernehmen(dahinter, 'Schreib-');
    dahinter.tiptap.view.dispatch(dahinter.tiptap.state.tr.insertText(' Haus-'));
    uebernehmen(dahinter, 'tür', true);
    expect(dahinter.tiptap.state.doc.textContent).toBe('Text Schreib- Haus-tür');
    // Ein Leerzeichen dahinter getippt: nichts verbindet sich.
    const leer = editor('Text\n');
    marke(leer, 'Text');
    uebernehmen(leer, 'Das Schreib-');
    leer.tiptap.view.dispatch(leer.tiptap.state.tr.insertText(' '));
    uebernehmen(leer, 'feld', true);
    expect(leer.tiptap.state.doc.textContent).toBe('Text Das Schreib- feld');
  });

  it('die Schreibmarke woanders und zurück: das Wort aus dem Feld verbindet sich weiter', () => {
    const e = editor('Text\n\nNoch ein Absatz\n');
    marke(e, 'Text');
    uebernehmen(e, 'Schreib-');
    marke(e, 'Noch');
    // Anderswo eingefügt: Dort setzt nichts fort.
    uebernehmen(e, 'feld', true);
    expect(e.tiptap.state.doc.child(1).textContent).toBe('Noch feld ein Absatz');
    e.tiptap.commands.undo();
    marke(e, 'Schreib-');
    uebernehmen(e, 'feld', true);
    expect(e.tiptap.state.doc.child(0).textContent).toBe('Text Schreib-feld');
    const zurueck = editor('Text\n\nNoch ein Absatz\n');
    marke(zurueck, 'Text');
    uebernehmen(zurueck, 'Schreib-');
    marke(zurueck, 'Noch');
    marke(zurueck, 'Schreib-');
    uebernehmen(zurueck, 'feld', true);
    expect(zurueck.tiptap.state.doc.child(0).textContent).toBe('Text Schreibfeld');
  });

  it('Gegenprüfung: kein Zeichen geht verloren nach Ergänzungsstrich mit Abkürzung, nach "10,-", mit Auswahl und im Code', () => {
    const FAELLE: [string, string, string][] = [
      ['Ein-', 'u. Ausgang', 'Ein- u. Ausgang'],
      ['Ein-', 'resp. Ausgang', 'Ein- resp. Ausgang'],
      ['Ein-', 'und/oder Ausgang', 'Ein- und/oder Ausgang'],
      ['Preis 10,-', 'pro Stück', 'Preis 10,- pro Stück'],
    ];
    for (const [davor, text, erwartet] of FAELLE) {
      const e = editor('Text\n');
      marke(e, 'Text');
      uebernehmen(e, davor);
      uebernehmen(e, text, true);
      expect(e.tiptap.state.doc.textContent, davor).toBe(`Text ${erwartet}`);
    }
    // Mit einer Auswahl ersetzt der Text die Auswahl, das Zeichen davor bleibt.
    const gewaehlt = editor('Das Know-how hier\n');
    marke(gewaehlt, 'Know-');
    const von = gewaehlt.tiptap.state.selection.from;
    gewaehlt.tiptap.view.dispatch(gewaehlt.tiptap.state.tr.setSelection(TextSelection.create(gewaehlt.tiptap.state.doc, von, von + 3)));
    uebernehmen(gewaehlt, 'what', true);
    expect(gewaehlt.tiptap.state.doc.textContent).toBe('Das Know-what hier');
    // Im Codeblock und in Code im Text gehört der Strich zum Code, auch am Zeilenende.
    const block = editor('```css\nfont\n```\n');
    marke(block, 'font');
    eingefuegt(block, '-');
    uebernehmen(block, 'size', true);
    expect(block.tiptap.state.doc.textContent).toBe('font-size');
    const imText = editor('Nimm `font` hier\n');
    marke(imText, 'font');
    eingefuegt(imText, '-');
    uebernehmen(imText, 'size', true);
    expect(imText.tiptap.state.doc.textContent).toBe('Nimm font-size hier');
    expect(imText.markdown()).toBe('Nimm `font-size` hier\n');
  });

  it('die Korrektur und der neue Text sind ein Schritt für Rückgängig', () => {
    const e = editor('Text\n');
    marke(e, 'Text');
    uebernehmen(e, 'Das Schreib-');
    uebernehmen(e, 'feld', true);
    expect(e.tiptap.state.doc.textContent).toBe('Text Das Schreibfeld');
    e.tiptap.commands.undo();
    expect(e.tiptap.state.doc.textContent).toBe('Text Das Schreib-');
  });

  it('ausgezeichneter Wortteil: die Fortsetzung kommt mit der Auszeichnung an der Schreibmarke', () => {
    const e = editor('Das **Schreib**\n');
    marke(e, 'Schreib');
    eingefuegt(e, '-');
    uebernehmen(e, 'feld', true);
    expect(e.tiptap.state.doc.textContent).toBe('Das Schreibfeld');
    expect(rundlauf(e)).toBe('Das **Schreibfeld**\n');
  });

  /** Schreibfeld, das in den Editor `e` übernimmt wie die Hülle (src/oberflaeche/zustand/schreibfeld.svelte.ts). */
  function feldAn(e: MarkdownCraftEditor) {
    const auftraege: { striche: readonly FeldStrich[]; erledigen: (x: Erkannt) => void }[] = [];
    const uhren: (() => void)[] = [];
    const feld = new Schreibfeld({
      erkennen: (striche) => new Promise<Erkannt>((erledigen) => auftraege.push({ striche, erledigen })),
      einfuegen: (text, neueZeile) => (e.textEinfuegen?.((davor, fortsetzung) => anSchreibmarke(text, davor, fortsetzung && neueZeile)), true),
      absatz: () => (e.absatz?.(), true),
      pauseMs: () => 1500,
      erkenner: () => 'beide',
      planen: (f) => (uhren.push(f), () => {}),
    });
    feld.zeilen = 2;
    return { feld, auftraege, pause: () => uhren.at(-1)?.() };
  }
  const warten = () => new Promise((fertig) => setTimeout(fertig, 0));

  it('vom Schreibfeld: "Schreib-" schon im Text, "feld" nach einer Pause im nächsten Abschnitt', async () => {
    const e = editor('Text\n');
    marke(e, 'Text');
    const { feld, auftraege, pause } = feldAn(e);
    // Erster Abschnitt in der ersten Zeile, nach der Pause erkannt.
    feld.strich(feldStrich(100, 100));
    pause();
    auftraege[0].erledigen(antwortIn(auftraege[0].striche, ['Schreib-']));
    await warten();
    // Weiter in der nächsten Zeile: Der erste Abschnitt geht in den Text, der zweite ist offen.
    feld.strich(feldStrich(100, 364));
    expect(e.tiptap.state.doc.textContent).toBe('Text Schreib-');
    feld.uebernehmen();
    auftraege[1].erledigen(antwortIn(auftraege[1].striche, ['feld']));
    await warten();
    expect(e.tiptap.state.doc.textContent).toBe('Text Schreibfeld');
    expect(feld.leer).toBe(true);
    e.tiptap.commands.undo();
    expect(e.tiptap.state.doc.textContent).toBe('Text Schreib-');
  });

  it('vom Schreibfeld mitten in der Zeile: nach einer Pause dahinter weiter, der Strich bleibt', async () => {
    const e = editor('Text\n');
    marke(e, 'Text');
    const { feld, auftraege, pause } = feldAn(e);
    feld.strich(feldStrich(100, 100));
    pause();
    auftraege[0].erledigen(antwortIn(auftraege[0].striche, ['Deutsch-']));
    await warten();
    feld.strich(feldStrich(400, 100));
    feld.uebernehmen();
    auftraege[1].erledigen(antwortIn(auftraege[1].striche, ['französische']));
    await warten();
    expect(e.tiptap.state.doc.textContent).toBe('Text Deutsch-französische');
  });

  it('vom Schreibfeld im vollen Feld: in der letzten Zeile dahinter weiter, der Strich bleibt auch nach dem Nachrücken', async () => {
    const e = editor('Text\n');
    marke(e, 'Text');
    const { feld, auftraege, pause } = feldAn(e);
    // Zwei Zeilen in einem Abschnitt, das Feld ist voll; weiter in der letzten Zeile hinter dem Text.
    feld.strich(feldStrich(100, 100));
    feld.strich(feldStrich(100, 364));
    pause();
    auftraege[0].erledigen(antwortIn(auftraege[0].striche, ['Hallo', 'Schreib-']));
    await warten();
    feld.strich(feldStrich(400, 364));
    expect(e.tiptap.state.doc.textContent).toBe('Text Hallo');
    feld.uebernehmen();
    auftraege[1].erledigen(antwortIn(auftraege[1].striche, ['feld']));
    await warten();
    expect(e.tiptap.state.doc.textContent).toBe('Text Hallo Schreib-feld');
  });

  it('vom Schreibfeld im vollen Feld: zurück an den Anfang der letzten Zeile, nach dem Nachrücken verbindet sich das Wort', async () => {
    const e = editor('Text\n');
    marke(e, 'Text');
    const { feld, auftraege, pause } = feldAn(e);
    // "Schreib-" am Ende der letzten Zeile, dann zurück an ihren Anfang.
    feld.strich(feldStrich(100, 100));
    feld.strich(feldStrich(600, 364));
    pause();
    auftraege[0].erledigen(antwortIn(auftraege[0].striche, ['Hallo', 'Schreib-']));
    await warten();
    feld.strich(feldStrich(60, 364));
    expect(e.tiptap.state.doc.textContent).toBe('Text Hallo');
    feld.uebernehmen();
    auftraege[1].erledigen(antwortIn(auftraege[1].striche, ['feld']));
    await warten();
    expect(e.tiptap.state.doc.textContent).toBe('Text Hallo Schreibfeld');
  });
});

/** Ein Strich als Haken in einem Kasten ab (x, y). */
function feldStrich(x: number, y: number): FeldStrich {
  const punkte: [number, number][] = [[x, y + 60], [x + 15, y], [x + 30, y + 60]];
  return { id: neueKennung(), werkzeug: 'fueller', farbe: 'text', staerke: 4, beginn: 0, ohneDruck: false, punkte: punkte.map(([px, py], i) => ({ x: px, y: py, t: i * 100, druck: 0.5, azimut: 0, hoehe: Math.PI / 2 })) };
}

/** Antwort der Erkennung: je Strich ein Wort aus `texte`, je Strich eine Zeile (von oben). */
function antwortIn(striche: readonly FeldStrich[], texte: string[]): Erkannt {
  const zeilen = striche.map((s, i) => {
    const xs = s.punkte.map((p) => p.x);
    const ys = s.punkte.map((p) => p.y);
    const rahmen = { x: Math.min(...xs), y: Math.min(...ys), breite: Math.max(...xs) - Math.min(...xs), hoehe: Math.max(...ys) - Math.min(...ys) };
    const wort = { text: texte[i], rahmen, striche: [s.id], zuverlaessigkeit: 1 };
    return { text: texte[i], rahmen, striche: [s.id], woerter: [wort], woerter_zugeordnet: true };
  });
  return { text: texte.join('\n'), zeilen };
}
