/**
 * Tabellen sind immer GFM. Was GFM nicht fasst (Zellfarben, verbundene Zellen, Kopfspalte, keine Kopfzeile),
 * steht in der Notiz `<!-- kt:tabelle {...} -->` unter der Tabelle. Eine Zelle hält genau einen Absatz: Enter setzt
 * dort einen Umbruch, eingefügte Blöcke kommen als Text, das Slash-Menü zeigt nur Einträge im Text.
 */
import { describe, expect, test } from 'vitest';
import type { JSONContent } from '@tiptap/core';
import { DOMParser as PmDOMParser, Slice } from '@tiptap/pm/model';
import { closeHistory } from '@tiptap/pm/history';
import { CellSelection, TableMap } from '@tiptap/pm/tables';
import { editorMit, erweiterungen, lesen, rundlauf, schreiben, zelleAnsteuern } from './bloecke-hilfe';
import * as aktion from '../src/editor/erweiterungen/bloecke/tabelle/aktionen';
import { notizLesen, notizSchreiben, notizVon } from '../src/editor/erweiterungen/bloecke/tabelle/markdown';
import { alsTextEinfuegen, nurTextAn } from '../src/editor/textstelle';
import { eintraegeAn } from '../src/editor/menues/slash';
import type { SlashEintrag } from '../src/editor/vertrag';

const absatz = (text = ''): JSONContent => (text ? { type: 'paragraph', content: [{ type: 'text', text }] } : { type: 'paragraph' });
const zelle = (text: string, attrs: Record<string, unknown> = {}, kopf = false): JSONContent => ({ type: kopf ? 'tableHeader' : 'tableCell', attrs, content: [absatz(text)] });
const tabelle = (...zeilen: JSONContent[][]): JSONContent => ({ type: 'table', content: zeilen.map((content) => ({ type: 'tableRow', content })) });

/** Vergleichbare Form: Zellart, Text, Spannen und Farbe je Zelle. */
function form(doc: JSONContent): unknown {
  const t = doc.content!.find((b) => b.type === 'table')!;
  return t.content!.map((zeile) =>
    zeile.content!.map((z) => [z.type, z.content?.[0]?.content?.[0]?.text ?? '', z.attrs?.colspan ?? 1, z.attrs?.rowspan ?? 1, z.attrs?.farbe ?? null]),
  );
}

describe('Schreiben und Lesen', () => {
  const FAELLE: Record<string, JSONContent> = {
    'einfach': tabelle([zelle('a', {}, true), zelle('b', {}, true)], [zelle('1'), zelle('2')]),
    'Farben': tabelle([zelle('a', { farbe: 'gelb' }, true), zelle('b', {}, true)], [zelle('1'), zelle('2', { farbe: 'rot' })]),
    'ohne Kopfzeile': tabelle([zelle('a'), zelle('b')], [zelle('1'), zelle('2')]),
    'Kopfspalte': tabelle([zelle('a', {}, true), zelle('b', {}, true)], [zelle('1', {}, true), zelle('2')]),
    'Kopfspalte ohne Kopfzeile': tabelle([zelle('a', {}, true), zelle('b')], [zelle('1', {}, true), zelle('2')]),
    'verbunden über Spalten': tabelle([zelle('Kopf', { colspan: 2 }, true)], [zelle('1'), zelle('2')]),
    'verbunden über Zeilen und Spalten, farbig': tabelle(
      [zelle('A', {}, true), zelle('B', {}, true), zelle('C', {}, true)],
      [zelle('x', { rowspan: 2, colspan: 2, farbe: 'blau' }), zelle('y')],
      [zelle('z', { farbe: 'gruen' })],
    ),
    'alles zusammen': tabelle(
      [zelle('', {}, true), zelle('Mo', { farbe: 'lila' }), zelle('Di')],
      [zelle('Früh', {}, true), zelle('Sport', { colspan: 2 })],
      [zelle('Spät', {}, true), zelle('Kino', { rowspan: 1 }), zelle('', { farbe: 'grau' })],
    ),
  };

  for (const [name, t] of Object.entries(FAELLE)) {
    test(`${name}: GFM, gleich gelesen, stabil`, () => {
      const datei = schreiben({ type: 'doc', content: [t, absatz('Danach')] });
      expect(datei).not.toContain('<table');
      expect(datei.split('\n').filter((z) => z.startsWith('|')).length).toBe(t.content!.length + 1);
      expect(form(lesen(datei))).toEqual(form({ type: 'doc', content: [t] }));
      expect(rundlauf(datei)).toBe(datei);
    });
  }

  test('ohne Besonderheit keine Notiz', () => {
    expect(notizSchreiben(notizVon(FAELLE.einfach))).toBe('');
    expect(schreiben({ type: 'doc', content: [FAELLE.einfach] })).not.toContain('kt:tabelle');
  });

  test('Notiz: Farben je Platz im Raster, am Ende gekürzt, Verbindungen als Zeile, Spalte, Zeilen, Spalten', () => {
    expect(notizVon(FAELLE['verbunden über Zeilen und Spalten, farbig'])).toEqual({
      farben: [[], ['blau'], [null, null, 'gruen']],
      verbunden: [[1, 0, 2, 2]],
    });
    expect(notizVon(FAELLE['Kopfspalte ohne Kopfzeile'])).toEqual({ kopfzeile: false, kopfspalte: true });
  });

  test('Notiz: Unbekanntes und Kaputtes fällt weg', () => {
    expect(notizLesen('{"farben":[["rosa","gelb"]],"verbunden":[[0,0,1],[1,1,-1,2],[0,0,1,2]],"kopfspalte":"ja","neu":1}')).toEqual({
      farben: [[null, 'gelb']],
      verbunden: [[0, 0, 1, 2]],
    });
    expect(notizLesen('kein json')).toEqual({});
  });

  test('ein Programm ohne Notiz-Kenntnis sieht eine normale Tabelle: verbundene Plätze bleiben leer', () => {
    const datei = schreiben({ type: 'doc', content: [FAELLE['verbunden über Spalten']] });
    expect(datei.split('\n').slice(0, 3)).toEqual(['| Kopf |     |', '| ---- | --- |', '| 1    | 2   |']);
  });
});

describe('Zelle mit genau einem Absatz', () => {
  test('Enter setzt in der Zelle einen Umbruch, außerhalb einen neuen Absatz', () => {
    const e = editorMit('| a | b |\n| --- | --- |\n| 1 | 2 |\n\nDanach');
    zelleAnsteuern(e, 1, 0);
    const enter = () => e.view.someProp('handleKeyDown', (f) => f(e.view, new KeyboardEvent('keydown', { key: 'Enter' })));
    enter();
    e.commands.insertContent('x');
    // Die Schreibmarke stand am Anfang der Zelle.
    expect(e.getMarkdown().split('\n')[2]).toBe('| <br>x1 | 2   |');
    e.commands.setTextSelection(e.state.doc.content.size - 1);
    enter();
    expect(e.getJSON().content!.filter((b) => b.type === 'paragraph')).toHaveLength(2);
    e.destroy();
  });

  test('Blöcke in einer Zelle gehen nicht: Überschrift, Liste, Code, Hinweisbox', () => {
    const e = editorMit('| a | b |\n| --- | --- |\n| 1 | 2 |');
    zelleAnsteuern(e, 1, 0);
    const vorher = e.getMarkdown();
    expect(e.commands.setHeading({ level: 1 })).toBe(false);
    expect(e.commands.toggleBulletList()).toBe(false);
    expect(e.commands.setBlockquote()).toBe(false);
    expect(e.getMarkdown()).toBe(vorher);
    e.destroy();
  });

  test('eingefügte Blöcke kommen als Text, die Tabelle bleibt eine', () => {
    const e = editorMit('| a | b |\n| --- | --- |\n| 1 | 2 |');
    zelleAnsteuern(e, 1, 0);
    const html = document.createElement('div');
    html.innerHTML = '<ul><li><strong>x</strong></li><li>y</li></ul><h2>z</h2>';
    let slice = PmDOMParser.fromSchema(e.state.schema).parseSlice(html);
    // Wie beim Einfügen und Ablegen: erst die Umformung der Erweiterungen, dann an der Auswahl einsetzen.
    e.view.someProp('transformPasted', (f) => void (slice = f(slice, e.view, false)));
    e.view.dispatch(e.state.tr.replaceSelection(slice));
    expect(e.getJSON().content!.filter((b) => b.type === 'table')).toHaveLength(1);
    expect(e.getMarkdown().split('\n')[2]).toBe('| **x**<br>y<br>z1 | 2   |');
    e.destroy();
  });

  test('Text und ein Absatz bleiben beim Einfügen, wie sie sind', () => {
    const e = editorMit('Text');
    const { schema } = e.state;
    const einAbsatz = new Slice(schema.nodes.doc.create(null, schema.nodes.paragraph.create(null, schema.text('a'))).content, 1, 1);
    expect(alsTextEinfuegen(einAbsatz, schema)).toBe(einAbsatz);
    e.destroy();
  });

  test('nurTextAn: in der Zelle ja, im Dokument, Listenpunkt und Zitat nein', () => {
    const e = editorMit('| a |\n| --- |\n| 1 |\n\n- Punkt\n\n> Zitat\n\nText');
    const stellen: Record<string, boolean> = {};
    e.state.doc.descendants((k, pos) => {
      if (k.isText) stellen[k.text!] = nurTextAn(e.state.doc.resolve(pos + 1));
    });
    expect(stellen).toEqual({ a: true, 1: true, Punkt: false, Zitat: false, Text: false });
    e.destroy();
  });

  test('Slash in der Zelle zeigt nur Einträge im Text', () => {
    const e = editorMit('| a |\n| --- |\n| 1 |\n\nText');
    const eintraege = [
      { id: 'ueberschrift', imText: false },
      { id: 'formel-text', imText: true },
      { id: 'liste' },
    ] as SlashEintrag[];
    zelleAnsteuern(e, 1, 0);
    expect(eintraegeAn(eintraege, e.state).map((x) => x.id)).toEqual(['formel-text']);
    e.commands.setTextSelection(e.state.doc.content.size - 1);
    expect(eintraegeAn(eintraege, e.state)).toHaveLength(3);
    e.destroy();
  });

  test('alle echten Einträge im Text gehen in einer Zelle, kein Block ist dabei', async () => {
    const { bloeckeSlash } = await import('../src/editor/erweiterungen/bloecke/slash');
    const { basisSlash } = await import('../src/editor/erweiterungen/basis/slash');
    const imText = [...bloeckeSlash(), ...basisSlash()].filter((x) => x.imText).map((x) => x.id);
    // Der Link setzt nur Text mit Verweis, das geht auch in einer Zelle.
    expect(imText).toEqual(['formel-text', 'link']);
    expect(erweiterungen().length).toBeGreaterThan(0);
  });

  test('Verbinden: Text beider Zellen in einer, getrennt durch Umbruch, ein Rückgängig-Schritt', () => {
    const e = editorMit('| a | b |\n| --- | --- |\n| **1** | 2 |\n| 3 | 4 |');
    zelleAnsteuern(e, 1, 0);
    const z = aktion.zielAusPosition(e.state.doc, e.state.selection.from)!;
    let unten = -1;
    e.state.doc.descendants((k, pos) => {
      if (k.isText && k.text === '4') unten = pos - 2;
      return unten < 0;
    });
    e.view.dispatch(e.state.tr.setSelection(CellSelection.create(e.state.doc, z.zellePos, unten)));
    const vorher = e.getMarkdown();
    aktion.verbinden(e);
    const datei = e.getMarkdown();
    expect(datei.split('\n')[2]).toBe('| **1**<br>2<br>3<br>4 |     |');
    expect(datei).toContain('"verbunden":[[1,0,2,2]]');
    expect(rundlauf(datei)).toBe(datei);
    e.commands.undo();
    expect(e.getMarkdown()).toBe(vorher);
    e.destroy();
  });
});

/** Ganze Form der Tabelle: Zellart, Inhalt, Spannen, Farbe und Ausrichtung je Zelle. */
function ganzeForm(doc: JSONContent): unknown {
  const t = doc.content!.find((b) => b.type === 'table')!;
  return t.content!.map((zeile) =>
    zeile.content!.map((z) => [
      z.type,
      JSON.stringify(z.content).replace(/,"content":\[\]/g, ''),
      z.attrs?.colspan ?? 1,
      z.attrs?.rowspan ?? 1,
      z.attrs?.farbe ?? null,
      z.attrs?.align ?? null,
    ]),
  );
}

/** Zelle an Platz (zeile, spalte) im Raster als Ziel der Aktionen. */
function zielBei(e: ReturnType<typeof editorMit>, zeile: number, spalte: number): aktion.ZellZiel {
  const tabelle = e.state.doc.firstChild!;
  const karte = TableMap.get(tabelle);
  return aktion.zielAusPosition(e.state.doc, 1 + karte.map[zeile * karte.width + spalte] + 1)!;
}

describe('Gegenprüfung: was der Editor hält, steht vollständig in der Datei', () => {
  test('Spalte links vor der Kopfspalte: Kopfzellen bleiben, wo sie sind (Notiz "umgekehrt")', () => {
    const e = editorMit('| A | B |\n| --- | --- |\n| 1 | 2 |\n| 3 | 4 |\n\n<!-- kt:tabelle {"kopfspalte":true} -->');
    aktion.einfuegen(e, zielBei(e, 1, 0), 'links');
    const datei = e.getMarkdown();
    expect(datei).toContain('"umgekehrt"');
    expect(ganzeForm(lesen(datei))).toEqual(ganzeForm(e.getJSON()));
    expect(rundlauf(datei)).toBe(datei);
    e.destroy();
  });

  test('alte HTML-Tabelle mit Kopfzelle im Rumpf: bleibt Kopfzelle', () => {
    const alt = '<table class="kt-tabelle">\n<tr><th>A</th><th>B</th></tr>\n<tr><td>1</td><td>2</td></tr>\n<tr><th>Summe</th><td>3</td></tr>\n</table>';
    const doc = lesen(alt);
    const datei = schreiben(doc);
    expect(datei).toContain('<!-- kt:tabelle {"umgekehrt":[[2,0]]} -->');
    expect(ganzeForm(lesen(datei))).toEqual(ganzeForm(doc));
  });

  test('Notiz "umgekehrt": Unpassendes fällt weg, Plätze außerhalb bleiben ungenutzt', () => {
    expect(notizLesen('{"umgekehrt":[[1,0],[1],[-1,2],[0,"a"],[5,5]]}')).toEqual({ umgekehrt: [[1, 0], [5, 5]] });
    const doc = lesen('| A | B |\n| --- | --- |\n| 1 | 2 |\n\n<!-- kt:tabelle {"umgekehrt":[[1,1],[7,7]]} -->');
    expect(ganzeForm(doc)).toEqual(ganzeForm(({ type: 'doc', content: [tabelle([zelle('A', {}, true), zelle('B', {}, true)], [zelle('1'), zelle('2', {}, true)])] })));
  });

  test('Teilen: jeder Teil bekommt die Ausrichtung seiner Spalte, ein Rückgängig-Schritt', () => {
    const e = editorMit('| A | B | C |\n| :-- | :-: | --: |\n| 1 | 2 | 3 |\n| 4 | 5 | 6 |');
    e.view.dispatch(e.state.tr.setSelection(CellSelection.create(e.state.doc, zielBei(e, 1, 0).zellePos, zielBei(e, 2, 2).zellePos)));
    aktion.verbinden(e);
    const verbunden = e.getMarkdown();
    e.view.dispatch(closeHistory(e.state.tr));
    aktion.teilen(e, zielBei(e, 1, 0));
    const datei = e.getMarkdown();
    expect(datei.split('\n')[1].split('|').slice(1, -1).map((t) => t.trim().replace(/-+/g, '-'))).toEqual([':-', ':-:', '-:']);
    expect((e.getJSON() as JSONContent).content![0].content![2].content!.map((z) => z.attrs?.align)).toEqual(['left', 'center', 'right']);
    expect(ganzeForm(lesen(datei))).toEqual(ganzeForm(e.getJSON()));
    e.commands.undo();
    expect(e.getMarkdown()).toBe(verbunden);
    e.destroy();
  });

  test('Teilen greift an der Zielzelle, auch wenn andere Zellen ausgewählt sind', () => {
    const e = editorMit('| A | B |\n| --- | --- |\n| 1 |  |\n| 3 | 4 |\n\n<!-- kt:tabelle {"verbunden":[[1,0,1,2]]} -->');
    const ziel = zielBei(e, 1, 0);
    e.view.dispatch(e.state.tr.setSelection(CellSelection.create(e.state.doc, zielBei(e, 2, 0).zellePos, zielBei(e, 2, 1).zellePos)));
    aktion.teilen(e, ziel);
    expect(e.getMarkdown()).not.toContain('verbunden');
    e.destroy();
  });

  test('zufällige Bearbeitungen (Einfügen, Löschen, Verschieben, Verbinden, Teilen, Kopf, Farbe, Ausrichtung, Text, Sortieren): Datei gibt die Tabelle genau wieder', () => {
    let saat = 1;
    const zufall = (n: number) => {
      saat = (saat * 1103515245 + 12345) % 2147483648;
      return saat % n;
    };
    const fehler: string[] = [];
    for (let lauf = 0; lauf < 120 && !fehler.length; lauf++) {
      saat = lauf + 7;
      const e = editorMit('| A | B | C |\n| --- | :-: | --- |\n| 1 | 2 | 3 |\n| 4 | 5 | 6 |\n| 7 | 8 | 9 |\n\nDanach');
      const schritte: string[] = [];
      for (let schritt = 0; schritt < 30 && !fehler.length; schritt++) {
        const karte = TableMap.get(e.state.doc.firstChild!);
        const z = zufall(karte.height);
        const s = zufall(karte.width);
        const ziel = zielBei(e, z, s);
        const art = zufall(2) ? 'zeile' : 'spalte';
        const op = zufall(10);
        if (op === 0) aktion.einfuegen(e, ziel, (['links', 'rechts', 'oben', 'unten'] as const)[zufall(4)]);
        else if (op === 1 && aktion.kannEntfernen(ziel, art)) aktion.loeschen(e, ziel, art);
        else if (op === 2) aktion.verschiebenNach(e, ziel, art, zufall(art === 'zeile' ? karte.height : karte.width));
        else if (op === 3) {
          const bis = zielBei(e, zufall(karte.height), zufall(karte.width));
          e.view.dispatch(e.state.tr.setSelection(CellSelection.create(e.state.doc, ziel.zellePos, bis.zellePos)));
          if (aktion.kannVerbinden(e)) aktion.verbinden(e);
        } else if (op === 4 && aktion.kannTeilen(e, ziel)) aktion.teilen(e, ziel);
        // Kopfzeile und Kopfspalte schalten die Griffe nur an der ersten Zeile bzw. Spalte.
        else if (op === 5) aktion.kopfUmschalten(e, zielBei(e, 0, 0), art);
        else if (op === 6) aktion.einfaerben(e, ziel, (['zeile', 'spalte', 'auswahl'] as const)[zufall(3)], (['gelb', 'rot', null] as const)[zufall(3)]);
        else if (op === 7) aktion.ausrichten(e, ziel, (['left', 'center', 'right', null] as const)[zufall(4)]);
        else if (op === 8) {
          aktion.cursorInZelle(e, ziel);
          e.commands.insertContent(`x${schritt}|`);
        } else if (op === 9) aktion.sortieren(e, ziel, zufall(2) ? 'auf' : 'ab');
        schritte.push(String(op));
        const datei = e.getMarkdown();
        if (JSON.stringify(ganzeForm(lesen(datei))) !== JSON.stringify(ganzeForm(e.getJSON()))) fehler.push(`Lauf ${lauf}, Schritte ${schritte.join(' ')}:\n${datei}`);
      }
      e.destroy();
    }
    expect(fehler).toEqual([]);
  }, 60000);
});
