import { afterEach, describe, expect, it } from 'vitest';
import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import {
  aktuellenErsetzen,
  alleErsetzen,
  findeTreffer,
  LEERE_ANFRAGE,
  sucheSetzen,
  Suchen,
  suchZustand,
  trefferWechseln,
  type SuchAnfrage,
} from '../src/editor/menues/suchen';

let editor: Editor | null = null;

function neuerEditor(html: string): Editor {
  editor = new Editor({ element: document.createElement('div'), extensions: [StarterKit, Suchen], content: html });
  return editor;
}

const anfrage = (text: string, mehr: Partial<SuchAnfrage> = {}): SuchAnfrage => ({ ...LEERE_ANFRAGE, text, ...mehr });

function texte(e: Editor, a: SuchAnfrage): string[] {
  const ergebnis = findeTreffer(e.state.doc, a);
  return ergebnis.art === 'treffer' ? ergebnis.treffer.map((t) => e.state.doc.textBetween(t.from, t.to)) : ['UNGÜLTIG'];
}

afterEach(() => {
  editor?.destroy();
  editor = null;
});

describe('Treffer finden', () => {
  it('ohne Groß/Klein, über Formatgrenzen hinweg', () => {
    const e = neuerEditor('<p>Der <strong>Bau</strong>m und der baum</p>');
    expect(texte(e, anfrage('baum'))).toEqual(['Baum', 'baum']);
  });
  it('mit Groß/Klein', () => {
    const e = neuerEditor('<p>Baum baum</p>');
    expect(texte(e, anfrage('baum', { grossKlein: true }))).toEqual(['baum']);
  });
  it('ganzes Wort mit Umlauten als Buchstaben', () => {
    const e = neuerEditor('<p>Bär Bären Eisbär bär</p>');
    expect(texte(e, anfrage('bär', { ganzesWort: true }))).toEqual(['Bär', 'bär']);
  });
  it('regulärer Ausdruck und ungültiger Ausdruck', () => {
    const e = neuerEditor('<p>A1 B22 C333</p>');
    expect(texte(e, anfrage('[A-Z]\\d{2,}', { regulaer: true }))).toEqual(['B22', 'C333']);
    expect(texte(e, anfrage('(', { regulaer: true }))).toEqual(['UNGÜLTIG']);
  });
  it('Sonderzeichen ohne regulären Ausdruck wörtlich', () => {
    const e = neuerEditor('<p>a.b axb (x)</p>');
    expect(texte(e, anfrage('a.b'))).toEqual(['a.b']);
    expect(texte(e, anfrage('(x)'))).toEqual(['(x)']);
  });
  it('Treffer über Absätze getrennt', () => {
    const e = neuerEditor('<p>eins zwei</p><p>zwei drei</p>');
    expect(texte(e, anfrage('zwei'))).toHaveLength(2);
    expect(texte(e, anfrage('zwei zwei'))).toHaveLength(0);
  });
});

describe('Ersetzen', () => {
  it('springt vor und zurück mit Umlauf', () => {
    const e = neuerEditor('<p>x x x</p>');
    sucheSetzen(e, anfrage('x'));
    e.commands.setTextSelection(1);
    sucheSetzen(e, anfrage('x'));
    expect(suchZustand(e.state)?.aktuell).toBe(0);
    trefferWechseln(e, -1);
    expect(suchZustand(e.state)?.aktuell).toBe(2);
    trefferWechseln(e, 1);
    expect(suchZustand(e.state)?.aktuell).toBe(0);
  });
  it('ersetzt den aktuellen und dann alle in einem Schritt', () => {
    const e = neuerEditor('<p>alt alt alt</p>');
    e.commands.setTextSelection(1);
    sucheSetzen(e, anfrage('alt'));
    aktuellenErsetzen(e, 'neu');
    expect(e.state.doc.textContent).toBe('neu alt alt');
    expect(alleErsetzen(e, 'neu')).toBe(2);
    expect(e.state.doc.textContent).toBe('neu neu neu');
    e.commands.undo();
    expect(e.state.doc.textContent).toBe('neu alt alt');
  });
  it('Gruppen im regulären Modus', () => {
    const e = neuerEditor('<p>Müller, Hans</p>');
    sucheSetzen(e, anfrage('(\\p{L}+), (\\p{L}+)', { regulaer: true }));
    alleErsetzen(e, '$2 $1');
    expect(e.state.doc.textContent).toBe('Hans Müller');
  });
  it('Schließen entfernt die Dekorationen', () => {
    const e = neuerEditor('<p>a a</p>');
    sucheSetzen(e, anfrage('a'));
    expect(suchZustand(e.state)?.dekorationen.find().length).toBe(2);
    sucheSetzen(e, null);
    expect(suchZustand(e.state)?.dekorationen.find().length).toBe(0);
  });
});
