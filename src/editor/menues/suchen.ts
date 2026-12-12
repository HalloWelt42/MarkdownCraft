/**
 * Suchen und Ersetzen im Dokument: Treffer als Dekoration, aktueller Treffer hervorgehoben und freigelegt,
 * Ersetzen einzeln oder alle in einem Schritt (ein Rückgängig).
 */
import { Extension, type Editor } from '@tiptap/core';
import type { Node as PmNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, type EditorState, type Transaction } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { freilegen } from '../erweiterungen/basis/klappen';

export interface SuchAnfrage {
  text: string;
  grossKlein: boolean;
  ganzesWort: boolean;
  regulaer: boolean;
}

export interface Treffer {
  from: number;
  to: number;
}

export type SuchErgebnis = { art: 'treffer'; treffer: Treffer[] } | { art: 'ungueltig' };

export interface SuchZustand {
  anfrage: SuchAnfrage | null;
  ergebnis: SuchErgebnis;
  /** Index des aktuellen Treffers. */
  aktuell: number;
  dekorationen: DecorationSet;
}

export const LEERE_ANFRAGE: SuchAnfrage = { text: '', grossKlein: false, ganzesWort: false, regulaer: false };

const WORTZEICHEN = '[\\p{L}\\p{N}_]';

/** Regulärer Ausdruck zur Anfrage; null bei ungültigem Ausdruck. */
export function suchAusdruck(anfrage: SuchAnfrage): RegExp | null {
  let quelle = anfrage.regulaer ? anfrage.text : anfrage.text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (anfrage.ganzesWort) quelle = `(?<!${WORTZEICHEN})(?:${quelle})(?!${WORTZEICHEN})`;
  try {
    return new RegExp(quelle, `gu${anfrage.grossKlein ? '' : 'i'}`);
  } catch {
    return null;
  }
}

/** Text eines Textblocks mit der Dokumentposition jedes Zeichens; andere Inline-Knoten trennen Abschnitte. */
function abschnitte(doc: PmNode): { text: string; start: number }[] {
  const liste: { text: string; start: number }[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    let text = '';
    let start = -1;
    node.forEach((kind, versatz) => {
      const p = pos + 1 + versatz;
      if (kind.isText && kind.text) {
        if (start === -1 || start + text.length !== p) {
          if (text) liste.push({ text, start });
          text = '';
          start = p;
        }
        text += kind.text;
      } else if (text) {
        liste.push({ text, start });
        text = '';
        start = -1;
      }
    });
    if (text) liste.push({ text, start });
    return false;
  });
  return liste;
}

/** Alle Treffer der Anfrage im Dokument, in Dokumentreihenfolge. */
export function findeTreffer(doc: PmNode, anfrage: SuchAnfrage): SuchErgebnis {
  if (!anfrage.text) return { art: 'treffer', treffer: [] };
  const ausdruck = suchAusdruck(anfrage);
  if (!ausdruck) return { art: 'ungueltig' };
  const treffer: Treffer[] = [];
  for (const { text, start } of abschnitte(doc)) {
    ausdruck.lastIndex = 0;
    for (const m of text.matchAll(ausdruck)) {
      if (m[0].length === 0) continue;
      treffer.push({ from: start + m.index, to: start + m.index + m[0].length });
    }
  }
  return { art: 'treffer', treffer };
}

/** Ersatztext für einen Treffer; im regulären Modus mit Gruppen ($1). */
export function ersatzFuer(gefunden: string, ersatz: string, anfrage: SuchAnfrage): string {
  if (!anfrage.regulaer) return ersatz;
  const ausdruck = suchAusdruck(anfrage);
  if (!ausdruck) return ersatz;
  return gefunden.replace(new RegExp(ausdruck.source, ausdruck.flags.replace('g', '')), ersatz);
}

export const SUCHE = new PluginKey<SuchZustand>('ktSuche');

type SuchMeta = { anfrage: SuchAnfrage | null } | { aktuell: number };

function dekorieren(doc: PmNode, ergebnis: SuchErgebnis, aktuell: number): DecorationSet {
  if (ergebnis.art !== 'treffer' || ergebnis.treffer.length === 0) return DecorationSet.empty;
  return DecorationSet.create(
    doc,
    ergebnis.treffer.map((t, i) => Decoration.inline(t.from, t.to, { class: i === aktuell ? 'kt-suchtreffer aktuell' : 'kt-suchtreffer' })),
  );
}

function neuBerechnen(doc: PmNode, anfrage: SuchAnfrage | null, aktuell: number, bei?: number): SuchZustand {
  const ergebnis = anfrage ? findeTreffer(doc, anfrage) : ({ art: 'treffer', treffer: [] } as SuchErgebnis);
  const liste = ergebnis.art === 'treffer' ? ergebnis.treffer : [];
  let index = Math.min(aktuell, Math.max(0, liste.length - 1));
  // Nach Änderungen den Treffer an oder hinter der bisherigen Stelle behalten.
  if (bei !== undefined) {
    const naechster = liste.findIndex((t) => t.from >= bei);
    index = naechster === -1 ? 0 : naechster;
  }
  return { anfrage, ergebnis, aktuell: index, dekorationen: dekorieren(doc, ergebnis, index) };
}

function anwenden(tr: Transaction, alt: SuchZustand): SuchZustand {
  const meta = tr.getMeta(SUCHE) as SuchMeta | undefined;
  if (meta && 'anfrage' in meta) return neuBerechnen(tr.doc, meta.anfrage, 0, tr.selection.from);
  if (meta && 'aktuell' in meta) return { ...alt, aktuell: meta.aktuell, dekorationen: dekorieren(tr.doc, alt.ergebnis, meta.aktuell) };
  if (tr.docChanged && alt.anfrage) {
    const liste = alt.ergebnis.art === 'treffer' ? alt.ergebnis.treffer : [];
    const bisher = liste[alt.aktuell];
    return neuBerechnen(tr.doc, alt.anfrage, alt.aktuell, bisher ? tr.mapping.map(bisher.from) : undefined);
  }
  return alt;
}

export function suchZustand(state: EditorState): SuchZustand | undefined {
  return SUCHE.getState(state);
}

function trefferListe(z: SuchZustand | undefined): Treffer[] {
  return z && z.ergebnis.art === 'treffer' ? z.ergebnis.treffer : [];
}

/** Aktuellen Treffer freilegen (Aufklapper, eingeklappte Abschnitte) und in den sichtbaren Bereich rollen, ohne die Schreibmarke zu bewegen. */
function zeigen(editor: Editor, treffer: Treffer | undefined): void {
  if (!treffer) return;
  freilegen(editor, treffer.from);
  const { node } = editor.view.domAtPos(treffer.from);
  const element = node instanceof HTMLElement ? node : node.parentElement;
  element?.scrollIntoView?.({ block: 'center', inline: 'nearest' });
}

export function sucheSetzen(editor: Editor, anfrage: SuchAnfrage | null): void {
  editor.view.dispatch(editor.state.tr.setMeta(SUCHE, { anfrage } satisfies SuchMeta).setMeta('addToHistory', false));
  const z = suchZustand(editor.state);
  zeigen(editor, trefferListe(z)[z?.aktuell ?? 0]);
}

export function trefferWechseln(editor: Editor, schritt: 1 | -1): void {
  const z = suchZustand(editor.state);
  const liste = trefferListe(z);
  if (!z || liste.length === 0) return;
  const aktuell = (z.aktuell + schritt + liste.length) % liste.length;
  editor.view.dispatch(editor.state.tr.setMeta(SUCHE, { aktuell } satisfies SuchMeta).setMeta('addToHistory', false));
  zeigen(editor, liste[aktuell]);
}

export function aktuellenErsetzen(editor: Editor, ersatz: string): boolean {
  const z = suchZustand(editor.state);
  const t = trefferListe(z)[z?.aktuell ?? 0];
  if (!z?.anfrage || !t) return false;
  const gefunden = editor.state.doc.textBetween(t.from, t.to);
  const text = ersatzFuer(gefunden, ersatz, z.anfrage);
  const tr = editor.state.tr;
  if (text) tr.insertText(text, t.from, t.to);
  else tr.delete(t.from, t.to);
  editor.view.dispatch(tr);
  // Weiter zum Treffer hinter dem eingesetzten Text, auch wenn der Ersatz selbst wieder passt.
  const danach = trefferListe(suchZustand(editor.state));
  const naechster = danach.findIndex((x) => x.from >= t.from + text.length);
  const aktuell = naechster === -1 ? 0 : naechster;
  editor.view.dispatch(editor.state.tr.setMeta(SUCHE, { aktuell } satisfies SuchMeta).setMeta('addToHistory', false));
  zeigen(editor, danach[aktuell]);
  return true;
}

/** Ersetzt alle Treffer in einem Schritt; liefert die Anzahl. */
export function alleErsetzen(editor: Editor, ersatz: string): number {
  const z = suchZustand(editor.state);
  const liste = trefferListe(z);
  if (!z?.anfrage || liste.length === 0) return 0;
  const tr = editor.state.tr;
  for (const t of [...liste].reverse()) {
    const text = ersatzFuer(editor.state.doc.textBetween(t.from, t.to), ersatz, z.anfrage);
    if (text) tr.insertText(text, t.from, t.to);
    else tr.delete(t.from, t.to);
  }
  editor.view.dispatch(tr);
  return liste.length;
}

export const Suchen = Extension.create({
  name: 'ktSuchen',

  addProseMirrorPlugins() {
    return [
      new Plugin<SuchZustand>({
        key: SUCHE,
        state: {
          init: () => ({ anfrage: null, ergebnis: { art: 'treffer', treffer: [] }, aktuell: 0, dekorationen: DecorationSet.empty }),
          apply: anwenden,
        },
        props: {
          decorations: (state) => SUCHE.getState(state)?.dekorationen,
        },
      }),
    ];
  },
});
