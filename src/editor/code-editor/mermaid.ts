/**
 * Diagramm aus Text im Code-Editor: eigene einfache Hervorhebung (Diagrammart, Schlüsselwörter der Art, Pfeile,
 * Beschriftungen, Kommentare) und Vorschläge: am Anfang die Diagrammarten, danach die Schlüsselwörter der Art am
 * Zeilenanfang und die Pfeilformen hinter einem Knoten. Geprüft wird beim Zeichnen (Befunde aus dem Parser).
 */
import type { Completion, CompletionContext, CompletionResult } from '@codemirror/autocomplete';
import { StreamLanguage, type StringStream } from '@codemirror/language';
import type { EditorView } from '@codemirror/view';
import { DIAGRAMM_ARTEN, RICHTUNGEN, artZeile, artZuWort, type DiagrammArt } from '../../integration/mermaid/sprache';
import { MERMAID_ART_TEXTE, MERMAID_PFEIL_TEXTE, MERMAID_RICHTUNG_TEXTE } from '../../texte/code-editor';
import { inReihenfolge, type CodeSprache } from './editor';

interface Zustand {
  art: DiagrammArt | null;
  artGesehen: boolean;
  vorspann: 'nein' | 'drin' | 'fertig';
  /** Erstes Wort der Zeile (für `style`, `classDef`: dort folgen Eigenschaften). */
  zeilenWort: string | null;
  nachDoppelpunkt: boolean;
}

const WORT = /^[\wÀ-￿]+(?:-(?![-.>=xo])[\wÀ-￿]+)*/;
const STIL_ZEILEN = new Set(['style', 'classDef', 'linkStyle']);
const ALLGEMEINER_PFEIL = /^(?:<<|<\|?|\|)?[-=.]{2,}(?:>>|\|>|[>xo*|}{)])*/;
const FORMEN = [/^\(\([^\n]*?\)\)/, /^\[\[[^\n]*?\]\]/, /^\[[^\]\n]*\]/, /^\([^)\n]*\)/, /^\{\{[^\n]*?\}\}/, /^\{[^}\n]*\}/, /^>[^\]\n]*\]/];

function schluesselwortAm(art: DiagrammArt | null, wort: string): boolean {
  return Boolean(art?.schluessel.some((s) => s.split(' ')[0] === wort));
}

function pfeilLesen(stream: StringStream, art: DiagrammArt | null): boolean {
  const pfeile = [...(art?.pfeile ?? [])].map((p) => p.zeichen).filter((z) => !/\s/.test(z)).sort((a, b) => b.length - a.length);
  for (const zeichen of pfeile) if (stream.match(zeichen)) return true;
  return Boolean(stream.match(ALLGEMEINER_PFEIL) || stream.match(/^-[>)x]>?/));
}

function token(stream: StringStream, z: Zustand): string | null {
  if (stream.sol()) {
    z.nachDoppelpunkt = false;
    z.zeilenWort = null;
    if (z.vorspann === 'drin') {
      if (stream.match(/^---\s*$/)) z.vorspann = 'fertig';
      else stream.skipToEnd();
      return 'meta';
    }
    if (z.vorspann === 'nein' && !z.artGesehen && stream.match(/^---\s*$/)) {
      z.vorspann = 'drin';
      return 'meta';
    }
  }
  if (stream.eatSpace()) return null;
  if (stream.match('%%{')) {
    if (!stream.skipTo('}%%')) stream.skipToEnd();
    else stream.match('}%%');
    return 'meta';
  }
  if (stream.match('%%')) {
    stream.skipToEnd();
    return 'comment';
  }
  if (z.vorspann === 'nein') z.vorspann = 'fertig';
  if (z.nachDoppelpunkt) {
    stream.skipToEnd();
    return 'string';
  }
  if (!z.artGesehen) {
    const wort = stream.match(/^[\w-]+/) as RegExpMatchArray | null;
    if (wort) {
      z.artGesehen = true;
      z.art = artZuWort(wort[0]);
      return z.art ? 'keyword' : null;
    }
    stream.next();
    return null;
  }
  const amAnfang = z.zeilenWort === null;
  if (stream.match(/^"[^"\n]*"?/)) return 'string';
  if (stream.match(/^\|[^|\n]*\|/)) return 'string';
  if (pfeilLesen(stream, z.art)) return 'operator';
  if (stream.match(/^#[0-9a-fA-F]{3,8}\b/)) return 'color';
  if (stream.match(/^\d+(?:\.\d+)?(?:%|ms|[smhdw])?\b/)) {
    z.zeilenWort ??= '';
    return 'number';
  }
  const wort = stream.match(WORT) as RegExpMatchArray | null;
  if (wort) {
    z.zeilenWort ??= wort[0];
    if (amAnfang && schluesselwortAm(z.art, wort[0])) return 'keyword';
    if (z.art?.richtung && /^(TD|TB|BT|LR|RL)$/.test(wort[0])) return 'atom';
    if (STIL_ZEILEN.has(z.zeilenWort) && stream.peek() === ':') return 'propertyName';
    return 'variableName';
  }
  for (const form of FORMEN) if (stream.match(form)) return 'string';
  const zeichen = stream.next();
  if (zeichen === ':') {
    z.nachDoppelpunkt = Boolean(z.art?.textNachDoppelpunkt);
    return 'punctuation';
  }
  if (zeichen === '[' && stream.match('*]')) return 'atom';
  return zeichen && /[;,{}[\]()]/.test(zeichen) ? 'punctuation' : null;
}

export const mermaidSprache = StreamLanguage.define<Zustand>({
  name: 'mermaid',
  startState: () => ({ art: null, artGesehen: false, vorspann: 'nein', zeilenWort: null, nachDoppelpunkt: false }),
  copyState: (z) => ({ ...z }),
  token,
  languageData: { commentTokens: { line: '%%' } },
});

/** Steht sonst nichts im Diagramm, setzt die Wahl gleich die kleine Vorlage der Art ein. */
function artEinsetzen(art: DiagrammArt) {
  return (view: EditorView, _v: Completion, von: number, bis: number) => {
    const { state } = view;
    const zeile = state.doc.lineAt(von);
    const rest = state.sliceDoc(0, zeile.from) + state.sliceDoc(zeile.to);
    const leer = rest.split('\n').every((z) => !z.trim() || z.trim().startsWith('%%'));
    const einfuegen = leer ? art.vorlage : art.name;
    const ende = leer ? zeile.to : bis;
    view.dispatch({ changes: { from: von, to: ende, insert: einfuegen }, selection: { anchor: von + einfuegen.length }, userEvent: 'input.complete' });
  };
}

const PFEIL_ZEICHEN = /^[-=.<*}|][-=.<>|*ox{}()]*$/;

export function mermaidVorschlaege(kontext: CompletionContext): CompletionResult | null {
  const { state, pos } = kontext;
  const zeile = state.doc.lineAt(pos);
  const vorher = state.sliceDoc(zeile.from, pos);
  const zeilen = state.doc.toString().split('\n');
  const nummer = zeile.number - 1;
  const artNummer = artZeile(zeilen);
  if (artNummer === null || artNummer === nummer) {
    const wort = /^\s*([\w-]*)$/.exec(vorher);
    if (wort) {
      return {
        from: pos - wort[1].length,
        options: inReihenfolge(DIAGRAMM_ARTEN.map((a) => ({ label: a.name, type: 'keyword', detail: MERMAID_ART_TEXTE[a.name], apply: artEinsetzen(a) }))),
        validFor: /^[\w-]*$/,
      };
    }
    const richtung = /^\s*([\w-]+)\s+(\w*)$/.exec(vorher);
    if (richtung && artZuWort(richtung[1])?.richtung) {
      return {
        from: pos - richtung[2].length,
        options: RICHTUNGEN.map((r) => ({ label: r, type: 'constant', detail: MERMAID_RICHTUNG_TEXTE[r] })),
        validFor: /^\w*$/,
      };
    }
    return null;
  }
  if (nummer < artNummer) return null;
  const art = artZuWort(zeilen[artNummer].trim().split(/\s+/)[0] ?? '');
  if (!art) return null;
  // Hinter einem Knoten: entweder schon Pfeilzeichen getippt oder ein Leerzeichen nach dem ersten Wort der Zeile.
  const getippt = art.pfeile ? /[\w\])}"]\s*([-=.<*}|][-=.<>|*ox{}()]*)$/.exec(vorher) : null;
  const anfang = getippt ? null : /^\s*([\w-]*)$/.exec(vorher);
  if (anfang) {
    if (!anfang[1] && !kontext.explicit) return null;
    const schluessel = [...new Set(art.schluessel)];
    if (!schluessel.length) return null;
    return { from: pos - anfang[1].length, options: schluessel.map((s) => ({ label: s, type: 'keyword' })), validFor: /^[\w-]*$/ };
  }
  if (!art.pfeile) return null;
  const nachKnoten = /^\s*[\wÀ-￿]+(?:[[({][^\n]*[\])}])?\s+$/.exec(vorher);
  const ersterWort = vorher.trim().split(/\s+/)[0] ?? '';
  if (!getippt && !(nachKnoten && !schluesselwortAm(art, ersterWort)) && !kontext.explicit) return null;
  const von = getippt ? pos - getippt[1].length : pos;
  return {
    from: von,
    options: inReihenfolge(art.pfeile.map((p) => ({ label: p.zeichen, type: 'operator', detail: MERMAID_PFEIL_TEXTE[p.id] }))),
    validFor: PFEIL_ZEICHEN,
  };
}

export const MERMAID_SPRACHE: CodeSprache = {
  erweiterungen: [mermaidSprache, mermaidSprache.data.of({ autocomplete: mermaidVorschlaege })],
};
