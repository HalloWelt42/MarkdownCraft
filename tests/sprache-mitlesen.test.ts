/**
 * Vorlesetext und Mitlesen: welche Teile einer Seite vorgelesen werden, wo jedes Zeichen im Dokument steht
 * und wie lange Texte in Abschnitte für die Vertonung zerfallen.
 */
import { describe, expect, it } from 'vitest';
import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { abschnitte, positionVon, vorlesetext } from '../src/editor/erweiterungen/basis/mitlesen';

function editor(html: string): Editor {
  return new Editor({ extensions: [StarterKit], content: html });
}

describe('vorlesetext', () => {
  it('liest Absätze, Überschriften und Listen, Code bleibt still', () => {
    const e = editor('<h2>Unterkunft</h2><p>Das Gästehaus liegt <strong>nahe</strong> am Hafen.</p><pre><code>fahrplan</code></pre><ul><li><p>Pass</p></li></ul>');
    const v = vorlesetext(e.state.doc);
    expect(v.text).toBe('Unterkunft\n\nDas Gästehaus liegt nahe am Hafen.\n\nPass');
    // Jedes Zeichen zeigt auf dieselbe Stelle im Dokument
    for (const wort of ['Unterkunft', 'Gästehaus', 'nahe', 'Hafen', 'Pass']) {
      const i = v.text.indexOf(wort);
      const pos = positionVon(v, i)!;
      expect(e.state.doc.textBetween(pos, positionVon(v, i + wort.length)!)).toBe(wort);
    }
    e.destroy();
  });

  it('nur der gewählte Bereich', () => {
    const e = editor('<p>Erster Satz. Zweiter Satz.</p><p>Dritter.</p>');
    const v = vorlesetext(e.state.doc, 14, e.state.doc.content.size);
    expect(v.text).toBe('Zweiter Satz.\n\nDritter.');
    e.destroy();
  });
});

describe('abschnitte', () => {
  it('teilt an Leerzeilen, sonst am Satzende', () => {
    const text = 'A'.repeat(50) + '\n\n' + 'B'.repeat(50);
    expect(abschnitte(text, 80).map((a) => a.text)).toEqual(['A'.repeat(50), 'B'.repeat(50)]);
    const saetze = 'Eins ist hier. '.repeat(10).trim();
    const teile = abschnitte(saetze, 50);
    expect(teile.every((t) => t.text.length <= 50 && t.text.endsWith('.'))).toBe(true);
    expect(teile.map((t) => saetze.slice(t.von, t.von + t.text.length))).toEqual(teile.map((t) => t.text));
  });
});
