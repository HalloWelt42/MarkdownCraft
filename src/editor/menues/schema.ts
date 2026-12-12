/**
 * Namen der Knoten und Marken, die die Menüs bedienen. Die Erweiterungen liefern andere Pakete
 * (Basis: `hinweisbox`, `details` als Aufklapper, `textfarbe`, Markierung als `highlight`; Blöcke: `inlineMath`); hier steht an
 * genau einer Stelle, unter welchen Namen die Menüs sie im Schema suchen.
 * Fehlt ein Name im Schema, bieten die Menüs die zugehörige Funktion nicht an (keine toten Knöpfe).
 */
import type { Editor } from '@tiptap/core';
import type { MarkType, NodeType } from '@tiptap/pm/model';
import type { EditorState } from '@tiptap/pm/state';

export const KNOTEN = {
  absatz: ['paragraph'],
  ueberschrift: ['heading'],
  aufzaehlung: ['bulletList'],
  nummeriert: ['orderedList'],
  aufgaben: ['taskList'],
  zitat: ['blockquote'],
  code: ['codeBlock'],
  hinweisbox: ['hinweisbox'],
  aufklapper: ['details'],
  aufklapperTitel: ['detailsSummary'],
  formel: ['inlineMath'],
  tabelle: ['table'],
} as const;

/** Farbmarken: Name der Marke und Attribut, das den Farbnamen (grau ... rot) trägt. */
export interface FarbMarke {
  marke: string;
  attribut: string;
}

export const FARB_MARKEN: Record<'text' | 'markierung', FarbMarke> = {
  text: { marke: 'textfarbe', attribut: 'farbe' },
  markierung: { marke: 'highlight', attribut: 'color' },
};

export type KnotenRolle = keyof typeof KNOTEN;

export function knotenTyp(editor: Editor, rolle: KnotenRolle): NodeType | undefined {
  for (const name of KNOTEN[rolle]) {
    const typ = editor.schema.nodes[name];
    if (typ) return typ;
  }
  return undefined;
}

export function markeTyp(editor: Editor, name: string): MarkType | undefined {
  return editor.schema.marks[name];
}

/** Farbmarke, wenn sie im Schema mit dem Attribut für den Farbnamen vorkommt. */
export function farbMarke(editor: Editor, art: 'text' | 'markierung'): { typ: MarkType; attribut: string } | undefined {
  const { marke, attribut } = FARB_MARKEN[art];
  const typ = editor.schema.marks[marke];
  return typ && attribut in (typ.spec.attrs ?? {}) ? { typ, attribut } : undefined;
}

/** Rollen der Blöcke, die "Umwandeln in" bedient (nicht Tabelle, Bild, Diagramm). */
const UMWANDELBARE_ROLLEN: KnotenRolle[] = ['absatz', 'ueberschrift', 'aufzaehlung', 'nummeriert', 'aufgaben', 'zitat', 'code', 'hinweisbox'];

/** Ist der Knotentyp ein Block, den "Umwandeln in" in einen anderen Blocktyp überführen kann? */
export function istUmwandelbar(editor: Editor, typ: NodeType): boolean {
  return UMWANDELBARE_ROLLEN.some((rolle) => knotenTyp(editor, rolle) === typ);
}

/** Steht die Schreibmarke im Titel eines Aufklappers? Dort gelten nur Text und Überschrift als Blocktyp. */
export function imAufklapperTitel(editor: Editor): boolean {
  const typ = knotenTyp(editor, 'aufklapperTitel');
  return !!typ && editor.state.selection.$from.parent.type === typ;
}

/** Ist ein Tiptap-Befehl registriert? */
export function hatBefehl(editor: Editor, name: string): boolean {
  return typeof (editor.commands as unknown as Record<string, unknown>)[name] === 'function';
}

/** Liegt die Auswahl in Code (Codeblock oder Inline-Code)? Dort sind Menüs und Formate gesperrt. */
export function inCode(state: EditorState): boolean {
  const { $from, empty } = state.selection;
  if ($from.parent.type.spec.code) return true;
  const marken = empty ? (state.storedMarks ?? $from.marks()) : $from.marks();
  return marken.some((m) => m.type.spec.code === true);
}

/** Liegt die Auswahl in einem Codeblock? */
export function imCodeblock(state: EditorState): boolean {
  return state.selection.$from.parent.type.spec.code === true;
}
