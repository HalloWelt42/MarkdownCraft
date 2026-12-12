/**
 * Menü-Aktionen im echten Editor (alle Pakete): das geschriebene Markdown folgt docs/FORMAT.md,
 * und jede Funktion der Menüs findet ihren Knoten bzw. ihre Marke im Schema.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf; die Menüs brauchen die Browser-Fassung.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { erstelleEditor } from '../src/editor';
import type { EditorKontext, MarkdownCraftEditor } from '../src/editor/vertrag';
import {
  aktuelleFarbe,
  blocktyp,
  farbeSetzen,
  farbeVerfuegbar,
  formatierungEntfernen,
  formelAusAuswahl,
  formelMoeglich,
  verfuegbareBlocktypen,
} from '../src/editor/menues/aktionen';
import { alsMarkdown, blockAn } from '../src/editor/menues/blockoperationen';
import { linkOeffnen, vorschlagAnwenden } from '../src/editor/menues/links';
import { istUmwandelbar } from '../src/editor/menues/schema';
import { aktuellenErsetzen, sucheSetzen, suchZustand, LEERE_ANFRAGE } from '../src/editor/menues/suchen';

const kontext: EditorKontext = {
  seitenPfad: () => 'Seite.md',
  anhangSpeichern: async () => 'assets/datei',
  anhangSchreiben: async () => {},
  anhangLesen: async () => null,
  anzeigeUrl: async (v) => v,
  seitenSuchen: (a) => (a ? [{ titel: 'Plan', pfad: 'Projekte/Plan.md', ort: 'Projekte' }] : []),
  linkAufSeite: (pfad, anker) => `../${pfad}${anker ? `#${anker}` : ''}`,
  linkOeffnen: vi.fn(),
  seiteAnlegen: async (titel) => `${titel}.md`,
  unterseiten: () => [],
  melden: vi.fn(),
  dunkel: () => false,
  zeichnungQuelle: () => '',
};

const offen: MarkdownCraftEditor[] = [];
afterEach(() => {
  offen.splice(0).forEach((e) => e.zerstoeren());
  vi.clearAllMocks();
});

function editor(markdown: string): MarkdownCraftEditor {
  const ziel = document.createElement('div');
  document.body.append(ziel);
  const e = erstelleEditor(ziel, markdown, kontext);
  offen.push(e);
  return e;
}

/** Wählt den Text `wort` im Dokument aus. */
function auswaehlen(e: MarkdownCraftEditor, wort: string): void {
  let von = -1;
  e.tiptap.state.doc.descendants((k, pos) => {
    if (von === -1 && k.isText && k.text?.includes(wort)) von = pos + k.text.indexOf(wort);
  });
  e.tiptap.commands.setTextSelection({ from: von, to: von + wort.length });
}

describe('Farben im Dialekt', () => {
  it('Textfarbe schreibt die Spanne mit dem Namen der Palette', () => {
    const e = editor('Ein Wort hier.\n');
    expect(farbeVerfuegbar(e.tiptap, 'text')).toBe(true);
    auswaehlen(e, 'Wort');
    farbeSetzen(e.tiptap, 'text', 'rot');
    expect(e.markdown()).toBe('Ein <!-- kt:farbe rot -->Wort<!-- /kt:farbe --> hier.\n');
    expect(aktuelleFarbe(e.tiptap, 'text')).toBe('rot');
    farbeSetzen(e.tiptap, 'text', 'blau');
    expect(e.markdown()).toBe('Ein <!-- kt:farbe blau -->Wort<!-- /kt:farbe --> hier.\n');
    farbeSetzen(e.tiptap, 'text', null);
    expect(e.markdown()).toBe('Ein Wort hier.\n');
  });

  it('Markierung gelb ist ==x==, andere Farben mit Notiz dahinter', () => {
    const e = editor('Ein Wort hier.\n');
    auswaehlen(e, 'Wort');
    farbeSetzen(e.tiptap, 'markierung', 'gelb');
    expect(e.markdown()).toBe('Ein ==Wort== hier.\n');
    expect(aktuelleFarbe(e.tiptap, 'markierung')).toBe('gelb');
    farbeSetzen(e.tiptap, 'markierung', 'blau');
    expect(e.markdown()).toBe('Ein ==Wort==<!-- kt:mark blau --> hier.\n');
    expect(aktuelleFarbe(e.tiptap, 'markierung')).toBe('blau');
    farbeSetzen(e.tiptap, 'markierung', null);
    expect(e.markdown()).toBe('Ein Wort hier.\n');
    expect(aktuelleFarbe(e.tiptap, 'markierung')).toBeNull();
  });

  it('gelesene Markierung zeigt ihre Farbe', () => {
    const e = editor('Ein ==Wort== und <mark class="kt-mark-gruen">mehr</mark>.\n');
    auswaehlen(e, 'Wort');
    expect(aktuelleFarbe(e.tiptap, 'markierung')).toBe('gelb');
    auswaehlen(e, 'mehr');
    expect(aktuelleFarbe(e.tiptap, 'markierung')).toBe('gruen');
  });
});

describe('Umwandeln in', () => {
  it('alle Blocktypen sind im Schema vorhanden', () => {
    const e = editor('Text\n');
    expect(verfuegbareBlocktypen(e.tiptap).map((b) => b.id)).toEqual([
      'text', 'ueberschrift1', 'ueberschrift2', 'ueberschrift3', 'aufzaehlung', 'nummeriert', 'aufgaben', 'zitat', 'code', 'hinweisbox', 'aufklapper',
    ]);
  });

  it('Hinweisbox, Aufgaben, Code und Überschrift im Dateiformat', () => {
    const e = editor('Achtung\n');
    e.tiptap.commands.setTextSelection(2);
    blocktyp('hinweisbox').umwandeln(e.tiptap);
    expect(e.markdown()).toBe('> [!info]\n> Achtung\n');
    blocktyp('text').umwandeln(e.tiptap);
    blocktyp('aufgaben').umwandeln(e.tiptap);
    expect(e.markdown()).toBe('- [ ] Achtung\n');
    blocktyp('text').umwandeln(e.tiptap);
    blocktyp('ueberschrift2').umwandeln(e.tiptap);
    expect(e.markdown()).toBe('## Achtung\n');
    blocktyp('code').umwandeln(e.tiptap);
    expect(e.markdown()).toBe('```\nAchtung\n```\n');
  });

  it('Tabelle ist nicht umwandelbar, Absatz schon', () => {
    const e = editor('| a |\n| - |\n| 1 |\n\nText\n');
    const [tabelle, absatz] = [e.tiptap.state.doc.child(0), e.tiptap.state.doc.child(1)];
    expect(istUmwandelbar(e.tiptap, tabelle.type)).toBe(false);
    expect(istUmwandelbar(e.tiptap, absatz.type)).toBe(true);
  });
});

describe('Mehr', () => {
  it('Formel aus Auswahl schreibt $x$', () => {
    const e = editor('Es gilt a^2 heute.\n');
    auswaehlen(e, 'a^2');
    expect(formelMoeglich(e.tiptap)).toBe(true);
    formelAusAuswahl(e.tiptap);
    expect(e.markdown()).toBe('Es gilt $a^2$ heute.\n');
  });

  it('Formatierung entfernen nimmt alle Marken', () => {
    const e = editor('Ein **fettes** und *schräges* Wort.\n');
    e.tiptap.commands.selectAll();
    formatierungEntfernen(e.tiptap);
    expect(e.markdown()).toBe('Ein fettes und schräges Wort.\n');
  });
});

describe('Links', () => {
  it('Seitenlink ist immer ein Wiki-Link mit dem Titel', async () => {
    const e = editor('Siehe Plan.\n');
    auswaehlen(e, 'Plan');
    const { from, to } = e.tiptap.state.selection;
    await vorschlagAnwenden(e.tiptap, { from, to }, { art: 'seite', treffer: kontext.seitenSuchen('p')[0] }, kontext, false);
    expect(e.markdown()).toBe('Siehe [[Plan]].\n');
  });

  it('Seitenlink auf anderen Text als [[Seite|Text]], Öffnen löst den Titel auf', async () => {
    const e = editor('Siehe dort.\n');
    auswaehlen(e, 'dort');
    const { from, to } = e.tiptap.state.selection;
    await vorschlagAnwenden(e.tiptap, { from, to }, { art: 'seite', treffer: kontext.seitenSuchen('p')[0] }, kontext, false);
    expect(e.markdown()).toBe('Siehe [[Plan|dort]].\n');
    linkOeffnen(kontext, { href: 'Plan#Ziele', schreibweise: 'wiki' });
    expect(kontext.linkOeffnen).toHaveBeenCalledWith('../Projekte/Plan.md#Ziele');
  });

  it('Seite anlegen über [[ fügt den Titel als Text ein, nie als HTML', async () => {
    const e = editor('A [[<b>Neu\n');
    const ende = e.tiptap.state.doc.content.size - 1;
    await vorschlagAnwenden(e.tiptap, { from: 3, to: ende }, { art: 'anlegen', titel: '<b>Neu' }, kontext, true);
    expect(e.tiptap.state.doc.textContent).toBe('A <b>Neu ');
    expect(e.tiptap.getJSON().content?.[0].content?.[1].marks?.[0].attrs).toMatchObject({ href: '<b>Neu', schreibweise: 'wiki' });
  });

  it('Adresse im Link-Fenster ersetzt eine frühere wiki-Schreibweise', async () => {
    const e = editor('Siehe [[Plan]].\n');
    auswaehlen(e, 'Plan');
    const { from, to } = e.tiptap.state.selection;
    await vorschlagAnwenden(e.tiptap, { from, to }, { art: 'adresse', href: 'https://example.org' }, kontext, false);
    expect(e.markdown()).toBe('Siehe [Plan](https://example.org).\n');
  });
});

describe('Blockmenü', () => {
  it('Als Markdown kopieren nutzt den Dialekt', () => {
    const e = editor('> [!warning] Achtung\n> Text mit ==Markierung==\n');
    const md = alsMarkdown(e.tiptap, blockAn(e.tiptap, 0)!);
    expect(md).toBe('> [!warning] Achtung\n> Text mit ==Markierung==');
  });
});

describe('Ersetzen', () => {
  it('springt hinter den Ersatz, auch wenn er selbst wieder passt', () => {
    const e = editor('a b a\n');
    sucheSetzen(e.tiptap, { ...LEERE_ANFRAGE, text: 'a' });
    aktuellenErsetzen(e.tiptap, 'aa');
    expect(e.tiptap.state.doc.textContent).toBe('aa b a');
    const z = suchZustand(e.tiptap.state)!;
    expect(z.ergebnis.art === 'treffer' && z.ergebnis.treffer[z.aktuell].from).toBe(6);
  });
});
