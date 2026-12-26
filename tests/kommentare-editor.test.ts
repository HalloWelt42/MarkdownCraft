/** Kommentare im Editor: Lesetext, Stellen finden, mitwandern, neu verankern; die Seite bleibt unverändert. */
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { TextSelection } from '@tiptap/pm/state';
import { erstelleEditor } from '../src/editor';
import { indexAus, lesetext, posAus } from '../src/editor/erweiterungen/basis/kommentare';
import type { EditorKontext, MarkdownCraftEditor } from '../src/editor/vertrag';
import type { KommentarAnker, TextAnker } from '../src/kern/kommentare/modell';
import { ankerAus } from '../src/kern/kommentare/anker';
import { kontext as grundKontext } from './bloecke-hilfe';
import { blockAn, blockTeile, verschieben } from '../src/editor/menues/blockoperationen';
import { blockKommentarBeginnen } from '../src/editor/erweiterungen/basis/kommentare';
import type { BlockAnker } from '../src/kern/kommentare/modell';

// jsdom misst keine Layouts; ProseMirror braucht die Rechtecke nur zum Rollen ("Nach unten" rollt zum Block).
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => ({ x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON: () => ({}) }) as DOMRect;

const offen: MarkdownCraftEditor[] = [];
afterEach(() => {
  offen.splice(0).forEach((e) => e.zerstoeren());
  document.body.replaceChildren();
});

function editor(markdown: string, extra: Partial<EditorKontext> = {}) {
  const ziel = document.createElement('div');
  document.body.append(ziel);
  const neu: KommentarAnker[] = [];
  const gewaehlt: string[] = [];
  const kontext: EditorKontext = {
    ...grundKontext,
    seitenPfad: () => 'Seite.md',
    kommentare: { moeglich: () => true, neu: (a) => void neu.push(a), gewaehlt: (id) => void gewaehlt.push(id) },
    ...extra,
  };
  const e = erstelleEditor(ziel, markdown, kontext);
  offen.push(e);
  return { e, neu, gewaehlt, ziel };
}

function waehlen(e: MarkdownCraftEditor, stueck: string): void {
  const l = lesetext(e.tiptap.state.doc);
  const i = l.text.indexOf(stueck);
  const von = posAus(l, i, 'anfang');
  const bis = posAus(l, i + stueck.length, 'ende');
  e.tiptap.view.dispatch(e.tiptap.state.tr.setSelection(TextSelection.create(e.tiptap.state.doc, von, bis)));
}

const TEXT = '# Titel\n\nDer **Hund** bellt laut im Hof.\n\n- eins\n- zwei mit $x^2$ Formel\n';

describe('Kommentare im Editor', () => {
  it('bildet den Lesetext aus den Textblöcken und findet Stellen hin und zurück', () => {
    const { e } = editor(TEXT);
    const l = lesetext(e.tiptap.state.doc);
    expect(l.text).toBe('Titel\nDer Hund bellt laut im Hof.\neins\nzwei mit ￼ Formel');
    const i = l.text.indexOf('Hund');
    const von = posAus(l, i, 'anfang');
    expect(e.tiptap.state.doc.textBetween(von, posAus(l, i + 4, 'ende'))).toBe('Hund');
    expect(indexAus(l, von)).toBe(i);
  });

  it('beginnt einen Kommentar zur Auswahl und hinterlegt Stellen, ohne die Seite zu ändern', () => {
    const { e, neu, ziel } = editor(TEXT);
    waehlen(e, 'bellt laut');
    expect(e.kommentarBeginnen!()).toBe(true);
    expect(neu).toHaveLength(1);
    expect(neu[0]).toMatchObject({ zitat: 'bellt laut', vorher: 'Titel\nDer Hund ', nachher: ' im Hof.\neins\nzwei mit ￼ Formel' });
    expect(ziel.querySelectorAll('.kt-kommentar.aktiv')).toHaveLength(1);
    e.kommentarBeenden!();
    e.kommentareSetzen!([{ id: 'k-1', anker: neu[0], erledigt: false }]);
    expect(ziel.querySelector('.kt-kommentar')?.textContent).toBe('bellt laut');
    expect(e.kommentarStellen!().map((s) => s.id)).toEqual(['k-1']);
    expect(e.geaendert()).toBe(false);
    expect(e.markdown()).toBe(TEXT);
  });

  it('lässt die Stelle beim Schreiben mitwandern und bildet den neuen Anker', () => {
    const { e } = editor(TEXT);
    waehlen(e, 'Hof');
    const anker = { zitat: 'Hof', vorher: 'Der Hund bellt laut im ', nachher: '.', stelle: lesetext(e.tiptap.state.doc).text.indexOf('Hof') };
    e.kommentareSetzen!([{ id: 'k-1', anker, erledigt: false }]);
    expect(e.kommentarStellen!()).toHaveLength(1);
    e.tiptap.commands.insertContentAt(1, 'Neuer ');
    const neu = e.kommentarAnker!().get('k-1') as TextAnker | undefined;
    expect(neu?.zitat).toBe('Hof');
    expect(neu?.vorher).toHaveLength(32);
    expect(neu?.vorher.endsWith('Titel\nDer Hund bellt laut im ')).toBe(true);
    expect(neu?.stelle).toBe(lesetext(e.tiptap.state.doc).text.indexOf('Hof'));
    expect(neu?.stelle).toBe(anker.stelle + 'Neuer '.length);
  });

  it('nimmt ein ersetztes oder weitergeschriebenes Wort am Rand ganz in die Stelle, Schreiben nach einem Leerzeichen nicht', () => {
    const { e, ziel } = editor(TEXT);
    const l = lesetext(e.tiptap.state.doc);
    const stelle = l.text.indexOf('bellt laut');
    e.kommentareSetzen!([{ id: 'k-1', anker: { zitat: 'bellt laut', vorher: 'Der Hund ', nachher: ' im Hof.', stelle }, erledigt: false }]);
    // "laut" markieren und Buchstabe für Buchstabe durch "leise" ersetzen, wie beim Tippen
    waehlen(e, 'laut');
    for (const z of 'leise') e.tiptap.view.dispatch(e.tiptap.state.tr.insertText(z));
    expect(ziel.querySelector('.kt-kommentar')?.textContent).toBe('bellt leise');
    // Nach einem Leerzeichen hinter der Stelle weiterschreiben bleibt draußen
    const ende = e.kommentarStellen!()[0].bis;
    e.tiptap.view.dispatch(e.tiptap.state.tr.insertText(' sehr', ende));
    expect(ziel.querySelector('.kt-kommentar')?.textContent).toBe('bellt leise');
    expect((e.kommentarAnker!().get('k-1') as TextAnker | undefined)?.zitat).toBe('bellt leise');
  });

  it('zieht mit, wenn ihr Block als Ganzes umzieht (Abschnitt verschieben, Rückgängig),', () => {
    const { e, ziel } = editor('# A\n\nDer Hund bellt.\n\n# B\n\nNoch ein Hund.\n');
    const stelle = lesetext(e.tiptap.state.doc).text.indexOf('Hund');
    e.kommentareSetzen!([{ id: 'k-1', anker: { zitat: 'Hund', vorher: 'A\nDer ', nachher: ' bellt.', stelle }, erledigt: false }]);
    const wo = () => e.kommentarStellen!().map((s) => {
      const $von = e.tiptap.state.doc.resolve(s.von);
      return `${e.tiptap.state.doc.textBetween(s.von, s.bis)} in "${$von.parent.textContent}"`;
    });
    expect(wo()).toEqual(['Hund in "Der Hund bellt."']);
    expect(verschieben(e.tiptap, blockAn(e.tiptap, 0)!, 1)).toBe(true);
    expect(e.markdown()).toBe('# B\n\nNoch ein Hund.\n\n# A\n\nDer Hund bellt.\n');
    expect(wo()).toEqual(['Hund in "Der Hund bellt."']);
    expect(ziel.querySelector('.kt-kommentar')?.closest('p')?.textContent).toBe('Der Hund bellt.');
    e.tiptap.commands.undo();
    expect(e.markdown()).toBe('# A\n\nDer Hund bellt.\n\n# B\n\nNoch ein Hund.\n');
    expect(wo()).toEqual(['Hund in "Der Hund bellt."']);
    // Ein gelöschter Block nimmt seine Stelle weiter mit.
    e.tiptap.commands.deleteRange({ from: 0, to: e.tiptap.state.doc.child(0).nodeSize + e.tiptap.state.doc.child(1).nodeSize });
    expect(e.kommentarStellen!()).toHaveLength(0);
  });

  it('beim Umzug bleibt sie in ihrem eigenen Block, auch neben einem gleichen, und behält ihre Grenzen im Wort,', () => {
    const { e } = editor('# A\n\nDer Hund bellt.\n\n# B\n\nDer Hund bellt.\n');
    const text = lesetext(e.tiptap.state.doc).text;
    const anker = (stueck: string) => ankerAus(text, text.indexOf(stueck), text.indexOf(stueck) + stueck.length);
    e.kommentareSetzen!([{ id: 'k-1', anker: anker('Hund'), erledigt: false }, { id: 'k-2', anker: anker('ell'), erledigt: false }]);
    // Text der Stelle und die Überschrift vor ihrem Block.
    const wo = () => e.kommentarStellen!().map((s) => {
      const doc = e.tiptap.state.doc;
      return `${doc.textBetween(s.von, s.bis)} unter ${doc.child(doc.resolve(s.von).index(0) - 1).textContent}`;
    });
    expect(wo()).toEqual(['Hund unter A', 'ell unter A']);
    expect(verschieben(e.tiptap, blockAn(e.tiptap, 0)!, 1)).toBe(true);
    expect(e.markdown()).toBe('# B\n\nDer Hund bellt.\n\n# A\n\nDer Hund bellt.\n');
    expect(wo()).toEqual(['Hund unter A', 'ell unter A']);
    e.tiptap.commands.undo();
    expect(wo()).toEqual(['Hund unter A', 'ell unter A']);
  });

  it('meldet eine gelöschte Stelle als nicht mehr gefunden und sucht nach neuem Inhalt neu', () => {
    const { e } = editor(TEXT);
    e.kommentareSetzen!([{ id: 'k-1', anker: { zitat: 'bellt', vorher: 'Der Hund ', nachher: ' laut', stelle: 15 }, erledigt: false }]);
    expect(e.kommentarStellen!()).toHaveLength(1);
    e.setzeMarkdown('# Titel\n\nGanz anderer Text.\n');
    expect(e.kommentarStellen!()).toHaveLength(0);
    e.setzeMarkdown(TEXT);
    expect(e.kommentarStellen!()).toHaveLength(1);
  });

  it('zeigt erledigte Fäden nicht hinterlegt, außer sie sind gewählt', () => {
    const { e, ziel } = editor(TEXT);
    const anker = { zitat: 'Hund', vorher: 'Der ', nachher: ' bellt', stelle: 10 };
    e.kommentareSetzen!([{ id: 'k-1', anker, erledigt: true }]);
    expect(ziel.querySelectorAll('.kt-kommentar')).toHaveLength(0);
    e.kommentarZeigen!('k-1');
    expect(ziel.querySelectorAll('.kt-kommentar.aktiv')).toHaveLength(1);
    e.kommentarZeigen!(null);
    expect(ziel.querySelectorAll('.kt-kommentar')).toHaveLength(0);
  });

  it('bietet ohne Kommentare im Kontext nichts an', () => {
    const { e } = editor(TEXT, { kommentare: undefined });
    waehlen(e, 'Hund');
    expect(e.kommentarBeginnen!()).toBe(false);
  });

  describe('an ganzen Blöcken', () => {
    const SEITE = 'Vorher.\n\n```mermaid\nflowchart LR\n  A --> B\n```\n\nDazwischen.\n\n$$a^2$$\n';
    const diagrammPos = (e: MarkdownCraftEditor): number => {
      let pos = -1;
      e.tiptap.state.doc.forEach((k, p) => {
        if (pos < 0 && k.type.name !== 'paragraph') pos = p;
      });
      return pos;
    };

    it('beginnt am Griff einen Kommentar zum Diagramm, hinterlegt den Block und setzt eine Marke', () => {
      const { e, neu, ziel } = editor(SEITE);
      expect(blockKommentarBeginnen(e.tiptap, diagrammPos(e))).toBe(true);
      expect(neu).toHaveLength(1);
      expect((neu[0] as BlockAnker).block).toMatchObject({ art: 'diagramm', nr: 1, auszug: 'flowchart LR A --> B' });
      expect(ziel.querySelectorAll('.kt-kommentar-block.aktiv')).toHaveLength(1);
      e.kommentarBeenden!();
      e.kommentareSetzen!([{ id: 'k-1', anker: neu[0], erledigt: false }]);
      expect(ziel.querySelectorAll('.kt-kommentar-block')).toHaveLength(1);
      expect(ziel.querySelector('.kt-kommentar-marke')?.textContent).toBe('1');
      expect(e.kommentarStellen!().map((s) => s.id)).toEqual(['k-1']);
      expect(e.markdown()).toBe(SEITE);
    });

    it('wählt den Faden mit einem Tipp auf die Marke', () => {
      const { e, neu, gewaehlt, ziel } = editor(SEITE);
      blockKommentarBeginnen(e.tiptap, diagrammPos(e));
      e.kommentarBeenden!();
      e.kommentareSetzen!([{ id: 'k-1', anker: neu[0], erledigt: false }]);
      (ziel.querySelector('.kt-kommentar-marke') as HTMLButtonElement).click();
      expect(gewaehlt).toEqual(['k-1']);
    });

    it('findet einen verschobenen Block wieder und nennt den neuen Anker eines geänderten', () => {
      const { e, neu } = editor(SEITE);
      blockKommentarBeginnen(e.tiptap, diagrammPos(e));
      const anker = neu[0] as BlockAnker;
      e.kommentarBeenden!();
      // Block nach oben über "Vorher." schieben: Er bleibt kommentiert.
      e.kommentareSetzen!([{ id: 'k-1', anker, erledigt: false }]);
      expect(verschieben(e.tiptap, blockAn(e.tiptap, diagrammPos(e))!, -1)).toBe(true);
      expect(e.kommentarStellen!()).toHaveLength(1);
      expect((e.kommentarAnker!().get('k-1') as BlockAnker).block.abdruck).toBe(anker.block.abdruck);
      // Neu geladen mit geändertem Inhalt: über Art und Nummer gefunden, der Anker trägt den neuen Abdruck.
      const { e: e2 } = editor(SEITE.replace('A --> B', 'A --> C'));
      e2.kommentareSetzen!([{ id: 'k-1', anker, erledigt: false }]);
      expect(e2.kommentarStellen!()).toHaveLength(1);
      const neuerAnker = e2.kommentarAnker!().get('k-1') as BlockAnker;
      expect(neuerAnker.block.abdruck).not.toBe(anker.block.abdruck);
      expect(neuerAnker.block.auszug).toBe('flowchart LR A --> C');
    });

    it('meldet einen gelöschten Block nicht mehr als Stelle', () => {
      const { e, neu } = editor(SEITE);
      blockKommentarBeginnen(e.tiptap, diagrammPos(e));
      e.kommentarBeenden!();
      e.kommentareSetzen!([{ id: 'k-1', anker: neu[0], erledigt: false }]);
      const pos = diagrammPos(e);
      e.tiptap.view.dispatch(e.tiptap.state.tr.delete(pos, pos + e.tiptap.state.doc.nodeAt(pos)!.nodeSize));
      expect(e.kommentarStellen!()).toHaveLength(0);
    });

    it('nimmt bei einem Absatz am Griff seinen ganzen Text als Stelle', () => {
      const { e, neu } = editor(SEITE);
      expect(blockKommentarBeginnen(e.tiptap, 0)).toBe(true);
      expect(neu[0]).toMatchObject({ zitat: 'Vorher.' });
    });

    it('bietet im Griffmenü "Kommentieren" nur, wo Kommentare gehen', () => {
      const titel = (e: MarkdownCraftEditor) =>
        blockTeile(e.tiptap, blockAn(e.tiptap, diagrammPos(e))!, null).flatMap((t) => ('titel' in t && t.art === 'eintrag' ? [t.titel] : []));
      expect(titel(editor(SEITE).e)).toContain('Kommentieren');
      expect(titel(editor(SEITE, { kommentare: undefined }).e)).not.toContain('Kommentieren');
    });
  });
});
