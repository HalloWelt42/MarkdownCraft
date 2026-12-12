/**
 * Rohblock beim Verlassen. Geht der Fokus aus dem offenen Rohblock woanders hin (Schnellsuche mit Mod+P),
 * übernimmt er seinen Text, holt den Fokus aber nicht zurück; vorher landete das in der Suche Getippte im Editor und
 * ersetzte den gewählten Rohblock. Ist der Block schon aus der Seite genommen (Abbau nach dem Wechsel), schreibt er
 * nichts mehr: Das Dokument gehört dann nicht mehr zur offenen Seite.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { EditorView } from '@codemirror/view';
import { erstelleEditor } from '../src/editor';
import type { MarkdownCraftEditor } from '../src/editor/vertrag';
import { kontext } from './bloecke-hilfe';

const offen: MarkdownCraftEditor[] = [];
afterEach(() => {
  offen.splice(0).forEach((e) => e.zerstoeren());
  document.body.replaceChildren();
});

function rohblockOeffnen(): { e: MarkdownCraftEditor; ziel: HTMLElement; feld: EditorView } {
  const ziel = document.createElement('div');
  document.body.append(ziel);
  const e = erstelleEditor(ziel, 'Vorher\n\n<div class="fremd">alt</div>\n', kontext);
  offen.push(e);
  const block = ziel.querySelector('[data-rohblock]')!;
  block.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
  const feld = EditorView.findFromDOM(block.querySelector<HTMLElement>('.cm-content')!)!;
  feld.dispatch({ changes: { from: 0, to: feld.state.doc.length, insert: '<div class="fremd">neu</div>' } });
  return { e, ziel, feld };
}

describe('Rohblock beim Verlassen', () => {
  it('Fokus geht nach draußen: übernimmt, holt den Fokus aber nicht zurück', () => {
    const { e, feld } = rohblockOeffnen();
    const suche = document.createElement('input');
    document.body.append(suche);
    suche.focus();
    feld.contentDOM.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: suche }));
    expect(e.markdown()).toContain('<div class="fremd">neu</div>');
    expect(document.activeElement).toBe(suche);
  });

  it('Fokus geht in den Editor: übernimmt und bleibt dort', () => {
    const { e, feld } = rohblockOeffnen();
    feld.contentDOM.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: e.tiptap.view.dom }));
    expect(e.markdown()).toContain('<div class="fremd">neu</div>');
    expect(e.tiptap.view.dom.contains(document.activeElement)).toBe(true);
  });

  it('schon aus der Seite genommen: schreibt nichts mehr', () => {
    const { e, ziel, feld } = rohblockOeffnen();
    let aenderungen = 0;
    e.beiAenderung(() => aenderungen++);
    ziel.remove();
    feld.contentDOM.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null }));
    expect(aenderungen).toBe(0);
    expect(e.markdown()).toContain('<div class="fremd">alt</div>');
  });
});
