/** Verhalten von `erstelleEditor` und `MarkdownCraftEditor` über die reine Brücke hinaus. */
import { afterEach, describe, expect, it, vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf; die Menüs brauchen die Browser-Fassung.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import type { EditorView as PMView } from '@tiptap/pm/view';
import { EditorView } from '@codemirror/view';
import { erstelleEditor } from '../src/editor';
import { basisSlash } from '../src/editor/erweiterungen/basis/slash';
import type { EditorKontext, MarkdownCraftEditor } from '../src/editor/vertrag';
import { TEXTE_EDITOR_BASIS as T } from '../src/texte/editor-basis';

function testKontext(): EditorKontext {
  return {
    seitenPfad: () => 'Seite.md',
    anhangSpeichern: async () => 'assets/datei',
    anhangSchreiben: async () => {},
    anhangLesen: async () => null,
    anzeigeUrl: async (v) => v,
    seitenSuchen: (anfrage) => (anfrage === 'Plan' ? [{ titel: 'Plan', pfad: 'Projekte/Plan.md', ort: 'Projekte' }] : []),
    linkAufSeite: (pfad, anker) => (anker ? `${pfad}#${anker}` : pfad),
    linkOeffnen: vi.fn(),
    seiteAnlegen: async () => null,
    unterseiten: () => [{ titel: 'Kind', pfad: 'Seite/Kind.md', ort: 'Seite' }],
    melden: vi.fn(),
    dunkel: () => false,
    zeichnungQuelle: () => '',
  };
}

const offen: MarkdownCraftEditor[] = [];
afterEach(() => offen.splice(0).forEach((e) => e.zerstoeren()));

function editor(markdown: string, kontext = testKontext(), modus: 'bearbeiten' | 'lesen' = 'bearbeiten') {
  const ziel = document.createElement('div');
  document.body.append(ziel);
  const e = erstelleEditor(ziel, markdown, kontext, { modus });
  offen.push(e);
  return { e, ziel, kontext };
}

/** Tippt Zeichen für Zeichen wie eine Tastatur (Eingaberegeln greifen). */
function tippen(view: PMView, text: string): void {
  for (const zeichen of text) {
    const { from, to } = view.state.selection;
    const einfuegen = () => view.state.tr.insertText(zeichen);
    if (!view.someProp('handleTextInput', (f) => f(view, from, to, zeichen, einfuegen))) view.dispatch(einfuegen());
  }
}

const klick = (el: Element, init: MouseEventInit = {}) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...init }));

describe('Änderungsstand', () => {
  it('Laden ist keine Änderung, Tippen schon, Rückgängig wieder nicht', () => {
    const { e } = editor('# Titel\n\nText\n');
    expect(e.geaendert()).toBe(false);
    e.tiptap.commands.insertContentAt(3, 'X');
    expect(e.geaendert()).toBe(true);
    e.tiptap.commands.undo();
    expect(e.geaendert()).toBe(false);
  });

  it('alsGespeichertMarkieren setzt den Stand zurück', () => {
    const { e } = editor('Text');
    e.tiptap.commands.insertContentAt(1, 'Mehr ');
    e.alsGespeichertMarkieren();
    expect(e.geaendert()).toBe(false);
    expect(e.markdown()).toBe('Mehr Text');
  });

  it('setzeMarkdown ersetzt den Inhalt ohne Rückgängig-Verlauf und ohne Änderungsmeldung', () => {
    const { e } = editor('Alt');
    const aenderung = vi.fn();
    e.beiAenderung(aenderung);
    e.tiptap.commands.insertContentAt(1, 'X');
    expect(aenderung).toHaveBeenCalledTimes(1);
    e.setzeMarkdown('# Neu\n');
    expect(aenderung).toHaveBeenCalledTimes(1);
    expect(e.markdown()).toBe('# Neu\n');
    expect(e.geaendert()).toBe(false);
    expect(e.tiptap.can().undo()).toBe(false);
  });

  it('Rückrufe lassen sich abmelden', () => {
    const { e } = editor('Text');
    const zustand = vi.fn();
    const abmelden = e.beiZustand(zustand);
    e.setzeModus('lesen');
    expect(zustand).toHaveBeenCalled();
    abmelden();
    zustand.mockClear();
    e.setzeModus('bearbeiten');
    expect(zustand).not.toHaveBeenCalled();
  });
});

describe('Modus', () => {
  it('Lesen sperrt die Bearbeitung und kennzeichnet den Inhalt', () => {
    const { e, ziel } = editor('Text');
    e.setzeModus('lesen');
    expect(e.tiptap.isEditable).toBe(false);
    expect(ziel.querySelector('.kt-inhalt')?.getAttribute('data-modus')).toBe('lesen');
    expect(e.geaendert()).toBe(false);
  });
});

describe('Überschriften', () => {
  const text = '# Start\n\nA\n\n## Teil\n\nB\n\n## Teil\n\nC\n\n# Ende\n';

  it('Gliederung mit eindeutigen Ankern, IDs im DOM', () => {
    const { e, ziel } = editor(text);
    expect(e.gliederung().map((u) => [u.ebene, u.anker])).toEqual([
      [1, 'start'],
      [2, 'teil'],
      [2, 'teil-1'],
      [1, 'ende'],
    ]);
    expect([...ziel.querySelectorAll('h1, h2')].map((h) => h.id)).toEqual(['start', 'teil', 'teil-1', 'ende']);
  });

  it('Einklappen verbirgt den Abschnitt, ändert aber die Datei nicht', () => {
    const { e, ziel } = editor(text);
    klick(ziel.querySelector('h1 .kt-klapp')!);
    const verborgen = [...ziel.querySelectorAll('.kt-eingeklappt')].map((el) => el.textContent);
    expect(verborgen).toEqual(['A', 'Teil', 'B', 'Teil', 'C']);
    expect(e.geaendert()).toBe(false);
    expect(e.markdown()).toBe(text);
    klick(ziel.querySelector('h1 .kt-klapp')!);
    expect(ziel.querySelectorAll('.kt-eingeklappt')).toHaveLength(0);
  });

  it('springeZu setzt die Auswahl und klappt den Abschnitt frei', () => {
    const { e, ziel } = editor(text);
    klick(ziel.querySelector('h1 .kt-klapp')!);
    e.springeZu('teil-1');
    expect(e.tiptap.state.selection.$from.parent.textContent).toBe('Teil');
    expect(e.tiptap.state.selection.from).toBeGreaterThan(e.gliederung()[1].pos);
    expect(ziel.querySelectorAll('.kt-eingeklappt')).toHaveLength(0);
  });

  it('Inhaltsverzeichnis zeigt die Überschriften, Klick springt', () => {
    const { e, ziel } = editor(`[TOC]\n\n${text}`);
    const eintraege = [...ziel.querySelectorAll('.kt-verzeichnis-eintrag')];
    expect(eintraege.map((el) => el.textContent)).toEqual(['Start', 'Teil', 'Teil', 'Ende']);
    klick(eintraege[3]);
    expect(e.tiptap.state.selection.$from.parent.textContent).toBe('Ende');
  });
});

describe('Platzhalter', () => {
  it('leere Seite und leerer Absatz', () => {
    const { e, ziel } = editor('');
    expect(ziel.querySelector('p')?.getAttribute('data-placeholder')).toBe(T.platzhalter.leereSeite);
    e.setzeMarkdown('Text\n\n');
    e.tiptap.commands.insertContentAt(e.tiptap.state.doc.content.size, { type: 'paragraph' });
    e.tiptap.commands.setTextSelection(e.tiptap.state.doc.content.size - 1);
    expect(ziel.querySelector('p.kt-leer')?.getAttribute('data-placeholder')).toBe(T.platzhalter.absatz);
  });
});

describe('Eingaberegeln', () => {
  it(':::info und > [!tip] erzeugen Hinweisboxen', () => {
    const a = editor('').e;
    tippen(a.tiptap.view, ':::info Hallo');
    expect(a.markdown()).toBe('> [!info]\n> Hallo\n');

    const b = editor('').e;
    tippen(b.tiptap.view, '> [!tip] Tipp');
    expect(b.markdown()).toBe('> [!tip]\n> Tipp\n');
  });

  it('Hoch- und Tiefstellung beim Tippen', () => {
    const { e } = editor('');
    tippen(e.tiptap.view, 'H~2~O und x^2^');
    expect(e.markdown()).toBe('H~2~O und x^2^\n');
    const marken = (e.tiptap.getJSON().content![0].content ?? []).flatMap((k) => (k.marks ?? []).map((m) => m.type));
    expect(marken).toEqual(['subscript', 'superscript']);
  });

  it('übliche Markdown-Kürzel', () => {
    const faelle: [string, string][] = [
      ['# Titel', '# Titel\n'],
      ['- Punkt', '- Punkt\n'],
      ['1. Eins', '1. Eins\n'],
      ['[ ] Aufgabe', '- [ ] Aufgabe\n'],
      ['> Zitat', '> Zitat\n'],
    ];
    for (const [eingabe, ergebnis] of faelle) {
      const { e } = editor('');
      tippen(e.tiptap.view, eingabe);
      expect(e.markdown()).toBe(ergebnis);
    }
  });
});

describe('Links', () => {
  const text = '[Plan](Projekte/Plan.md) und [[Plan#Ziele|die Ziele]] und [[Fehlt]]';

  it('im Lesemodus öffnet ein Klick, Wiki-Links werden aufgelöst, ein fehlendes Ziel bietet "Seite anlegen" an', async () => {
    const kontext = { ...testKontext(), seiteAnlegen: vi.fn(async (titel: string) => `${titel}.md`) };
    const { ziel } = editor(text, kontext, 'lesen');
    const links = ziel.querySelectorAll('a');
    klick(links[0]);
    expect(kontext.linkOeffnen).toHaveBeenLastCalledWith('Projekte/Plan.md');
    klick(links[1]);
    expect(kontext.linkOeffnen).toHaveBeenLastCalledWith('Projekte/Plan.md#Ziele');
    klick(links[2]);
    const angebot = document.querySelector('.kt-link-anlegen .kt-menue-eintrag')!;
    expect(angebot.textContent).toBe(T.link.seiteAnlegen('Fehlt'));
    klick(angebot);
    await Promise.resolve();
    expect(kontext.seiteAnlegen).toHaveBeenCalledWith('Fehlt');
    await vi.waitFor(() => expect(kontext.linkOeffnen).toHaveBeenLastCalledWith('Fehlt.md'));
    expect(document.querySelector('.kt-link-anlegen')).toBeNull();
  });

  it('beim Bearbeiten nur mit Mod-Taste, nie Browser-Navigation', () => {
    const { ziel, kontext } = editor(text);
    const link = ziel.querySelector('a')!;
    const ohne = new MouseEvent('click', { bubbles: true, cancelable: true });
    link.dispatchEvent(ohne);
    expect(ohne.defaultPrevented).toBe(true);
    expect(kontext.linkOeffnen).not.toHaveBeenCalled();
    klick(link, { ctrlKey: true, metaKey: true });
    expect(kontext.linkOeffnen).toHaveBeenCalledWith('Projekte/Plan.md');
  });
});

describe('Ansichten', () => {
  it('Rohblock: Doppelklick öffnet den Code-Editor, Verlassen übernimmt', () => {
    const { e, ziel } = editor('<div class="fremd">alt</div>\n');
    const block = ziel.querySelector('.kt-rohblock')!;
    expect(block.querySelector('.kt-rohblock-hinweis')?.textContent).toBe(T.rohblock.hinweis);
    block.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
    const view = EditorView.findFromDOM(block.querySelector<HTMLElement>('.kt-rohblock-feld .cm-content')!)!;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: '<div class="fremd">neu</div>' } });
    block.querySelector('.kt-rohblock-feld')!.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null }));
    expect(e.markdown()).toBe('<div class="fremd">neu</div>\n');
    expect(block.querySelector('.kt-rohblock-feld')).toBeNull();
  });

  it('Hinweisbox: Typwahl über das Symbol, schwebend am Seitenkörper', () => {
    const { e, ziel } = editor('> [!WARNING]\n> Text\n');
    klick(ziel.querySelector('.kt-hinweis-symbol')!);
    // Nicht in der Box: dort schnitte sie ein Rahmen mit overflow ab, etwa der einer Tabelle.
    expect(ziel.querySelector('.kt-hinweis-menue')).toBeNull();
    const menue = document.querySelector<HTMLElement>('body > .kt-hinweis-menue')!;
    expect(menue.style.position).toBe('fixed');
    const eintraege = [...menue.querySelectorAll<HTMLElement>('.kt-menue-eintrag')];
    expect(eintraege.slice(0, 9).map((el) => el.textContent)).toEqual(Object.values(T.hinweis.typen));
    expect(eintraege[2].dataset.hinweis).toBe('tip');
    klick(eintraege[2]);
    expect(e.markdown()).toBe('> [!tip]\n> Text\n');
    expect(document.querySelector('.kt-hinweis-menue')).toBeNull();
  });

  it('Hinweisbox: zweiter Klick auf das Symbol schließt die Typwahl, ebenso ein Klick daneben', () => {
    const { ziel } = editor('> [!note]\n> Text\n');
    const symbol = ziel.querySelector('.kt-hinweis-symbol')!;
    klick(symbol);
    symbol.dispatchEvent(new Event('pointerdown', { bubbles: true, cancelable: true }));
    klick(symbol);
    expect(document.querySelector('.kt-hinweis-menue')).toBeNull();
    klick(symbol);
    expect(document.querySelector('.kt-hinweis-menue')).not.toBeNull();
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true, cancelable: true }));
    expect(document.querySelector('.kt-hinweis-menue')).toBeNull();
  });

  it('Unterseiten zeigen die Seiten aus dem Kontext', () => {
    const { ziel, kontext } = editor('<!-- kt:unterseiten -->\n<!-- /kt:unterseiten -->\n');
    const eintrag = ziel.querySelector('.kt-verzeichnis-eintrag')!;
    expect(eintrag.textContent).toBe('Kind');
    klick(eintrag);
    expect(kontext.linkOeffnen).toHaveBeenCalledWith('Seite/Kind.md');
  });
});

describe('Slash-Einträge', () => {
  const eintraege = basisSlash();

  it('eindeutig, in den Gruppen des Pakets, mit deutschen Texten', () => {
    expect(new Set(eintraege.map((s) => s.id)).size).toBe(eintraege.length);
    for (const s of eintraege) {
      expect(['text', 'listen', 'bloecke', 'einfuegen']).toContain(s.gruppe);
      expect(s.titel).not.toBe('');
      expect(s.symbol).toMatch(/^fa-(solid|regular) fa-/);
    }
  });

  it('jeder Eintrag ersetzt das Schrägstrich-Kürzel durch seinen Block', () => {
    const erwartet: Record<string, string> = {
      absatz: 'paragraph',
      'ueberschrift-1': 'heading',
      zitat: 'blockquote',
      aufzaehlung: 'bulletList',
      nummeriert: 'orderedList',
      aufgaben: 'taskList',
      hinweisbox: 'hinweisbox',
      aufklapper: 'details',
      trennlinie: 'horizontalRule',
      seitenumbruch: 'seitenumbruch',
      inhaltsverzeichnis: 'inhaltsverzeichnis',
      unterseiten: 'unterseiten',
    };
    for (const [id, typ] of Object.entries(erwartet)) {
      const { e } = editor('/');
      eintraege.find((s) => s.id === id)!.ausfuehren(e.tiptap, { from: 1, to: 2 });
      expect(e.tiptap.state.doc.firstChild?.type.name, id).toBe(typ);
      expect(e.tiptap.state.doc.textContent.includes('/'), id).toBe(false);
    }
  });
});
