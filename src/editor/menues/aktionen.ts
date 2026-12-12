/**
 * Bearbeitungsaktionen der Menüs als Daten: Blocktypen (Umwandeln in), Formate, Ausrichtung, Farben, Status.
 * Einzige Wahrheit für Blasenmenü, Werkzeugleiste, Blockmenü und Tastenkürzel.
 */
import type { Editor } from '@tiptap/core';
import type {} from '@tiptap/starter-kit';
import type {} from '@tiptap/extension-list';
import type {} from '@tiptap/extension-subscript';
import type {} from '@tiptap/extension-superscript';
import type {} from '@tiptap/extension-text-align';
import type {} from '../erweiterungen/bloecke/formel/knoten';
import type {} from '../erweiterungen/basis/aufklapper';
import { STATUS_FARBEN, STATUS_VORGABE, type StatusFarbe } from '../erweiterungen/medien/knoten/status';
import { FARB_TITEL, T } from '../../texte/editor-menues';
import { farbMarke, hatBefehl, imAufklapperTitel, knotenTyp, type KnotenRolle } from './schema';

// ---------- Blocktypen ----------

export type BlocktypId =
  | 'text' | 'ueberschrift1' | 'ueberschrift2' | 'ueberschrift3'
  | 'aufzaehlung' | 'nummeriert' | 'aufgaben' | 'zitat' | 'code' | 'hinweisbox' | 'aufklapper';

export interface Blocktyp {
  id: BlocktypId;
  titel: string;
  symbol: string;
  verfuegbar(editor: Editor): boolean;
  aktiv(editor: Editor): boolean;
  /** Wandelt die Blöcke der aktuellen Auswahl um. */
  umwandeln(editor: Editor): void;
  /** Hebt den Typ als Schalter wieder auf (Taste); ohne Angabe wird es Text. */
  aufheben?(editor: Editor): void;
}

/** Im Titel eines Aufklappers gibt es nur Text und Überschriften; andere Typen bietet das Menü dort nicht an. */
function nichtImTitel(verfuegbar: (editor: Editor) => boolean) {
  return (editor: Editor) => !imAufklapperTitel(editor) && verfuegbar(editor);
}

function titelEbene(editor: Editor): number | null {
  return (editor.state.selection.$from.parent.attrs.ebene as number | null | undefined) ?? null;
}

function hatKnoten(rolle: KnotenRolle) {
  return (editor: Editor) => knotenTyp(editor, rolle) !== undefined;
}

function istIn(rolle: KnotenRolle) {
  return (editor: Editor) => {
    const typ = knotenTyp(editor, rolle);
    return typ ? editor.isActive(typ.name) : false;
  };
}

function ueberschrift(ebene: 1 | 2 | 3): Blocktyp {
  return {
    id: `ueberschrift${ebene}`,
    titel: T.blocktyp.ueberschrift(ebene),
    symbol: 'fa-solid fa-heading',
    verfuegbar: hatKnoten('ueberschrift'),
    aktiv: (e) => (imAufklapperTitel(e) ? titelEbene(e) === ebene : e.isActive('heading', { level: ebene })),
    umwandeln: (e) => {
      if (imAufklapperTitel(e)) e.chain().focus().aufklapperTitelEbene(ebene).run();
      else e.chain().focus().clearNodes().setHeading({ level: ebene }).run();
    },
  };
}

function liste(id: 'aufzaehlung' | 'nummeriert' | 'aufgaben', titel: string, symbol: string, befehl: 'toggleBulletList' | 'toggleOrderedList' | 'toggleTaskList'): Blocktyp {
  return {
    id,
    titel,
    symbol,
    verfuegbar: nichtImTitel((e) => hatKnoten(id)(e) && hatBefehl(e, befehl)),
    aktiv: istIn(id),
    umwandeln: (e) => {
      if (!istIn(id)(e)) e.chain().focus()[befehl]().run();
    },
  };
}

function umhuellen(id: 'zitat' | 'hinweisbox', titel: string, symbol: string): Blocktyp {
  return {
    id,
    titel,
    symbol,
    verfuegbar: nichtImTitel(hatKnoten(id)),
    aktiv: istIn(id),
    umwandeln: (e) => {
      const typ = knotenTyp(e, id);
      if (typ && !e.isActive(typ.name)) e.chain().focus().clearNodes().wrapIn(typ.name).run();
    },
  };
}

export const BLOCKTYPEN: Blocktyp[] = [
  {
    id: 'text',
    titel: T.blocktyp.text,
    symbol: 'fa-solid fa-paragraph',
    verfuegbar: hatKnoten('absatz'),
    aktiv: (e) => (imAufklapperTitel(e) ? titelEbene(e) === null : e.isActive('paragraph')),
    umwandeln: (e) => {
      if (imAufklapperTitel(e)) e.chain().focus().aufklapperTitelEbene(null).run();
      else e.chain().focus().clearNodes().run();
    },
  },
  ueberschrift(1),
  ueberschrift(2),
  ueberschrift(3),
  liste('aufzaehlung', T.blocktyp.aufzaehlung, 'fa-solid fa-list-ul', 'toggleBulletList'),
  liste('nummeriert', T.blocktyp.nummeriert, 'fa-solid fa-list-ol', 'toggleOrderedList'),
  liste('aufgaben', T.blocktyp.aufgaben, 'fa-solid fa-list-check', 'toggleTaskList'),
  umhuellen('zitat', T.blocktyp.zitat, 'fa-solid fa-quote-left'),
  {
    id: 'code',
    titel: T.blocktyp.code,
    symbol: 'fa-solid fa-code',
    verfuegbar: nichtImTitel((e) => hatKnoten('code')(e) && hatBefehl(e, 'setCodeBlock')),
    aktiv: istIn('code'),
    umwandeln: (e) => {
      if (!istIn('code')(e)) e.chain().focus().clearNodes().setCodeBlock().run();
    },
  },
  umhuellen('hinweisbox', T.blocktyp.hinweisbox, 'fa-solid fa-circle-info'),
  {
    // Packt die Auswahl ein; steht sie schon in einem Aufklapper, löst ein zweites Mal ihn wieder auf.
    id: 'aufklapper',
    titel: T.blocktyp.aufklapper,
    symbol: 'fa-solid fa-square-caret-down',
    verfuegbar: (e) => hatKnoten('aufklapper')(e) && hatBefehl(e, 'aufklapperEinpacken'),
    aktiv: istIn('aufklapper'),
    umwandeln: (e) => {
      if (istIn('aufklapper')(e)) e.chain().focus().aufklapperAufloesen().run();
      else e.chain().focus().aufklapperEinpacken().run();
    },
    aufheben: (e) => {
      e.chain().focus().aufklapperAufloesen().run();
    },
  },
];

/** Reihenfolge, in der der aktuelle Blocktyp bestimmt wird: innere, deutlichere Typen zuerst. */
const ERKENNUNG: BlocktypId[] = ['code', 'aufgaben', 'nummeriert', 'aufzaehlung', 'hinweisbox', 'zitat', 'ueberschrift1', 'ueberschrift2', 'ueberschrift3', 'aufklapper', 'text'];

export function verfuegbareBlocktypen(editor: Editor): Blocktyp[] {
  return BLOCKTYPEN.filter((b) => b.verfuegbar(editor));
}

export function blocktyp(id: BlocktypId): Blocktyp {
  return BLOCKTYPEN.find((b) => b.id === id)!;
}

/** Aktueller Blocktyp der Auswahl, undefined bei anderen Blöcken (etwa Tabelle). */
export function aktuellerBlocktyp(editor: Editor): Blocktyp | undefined {
  for (const id of ERKENNUNG) {
    const b = blocktyp(id);
    if (b.verfuegbar(editor) && b.aktiv(editor)) return b;
  }
  return undefined;
}

/** Blocktyp als Schalter (Taste, Werkzeugleiste): ist er schon gesetzt, wird es wieder Text bzw. die Liste aufgehoben. */
export function blockUmschalten(editor: Editor, id: BlocktypId): boolean {
  const b = blocktyp(id);
  if (!b.verfuegbar(editor)) return false;
  if (!b.aktiv(editor) || id === 'text') {
    b.umwandeln(editor);
    return true;
  }
  if (id === 'aufzaehlung') return editor.chain().focus().toggleBulletList().run();
  if (id === 'nummeriert') return editor.chain().focus().toggleOrderedList().run();
  if (id === 'aufgaben') return editor.chain().focus().toggleTaskList().run();
  if (b.aufheben) {
    b.aufheben(editor);
    return true;
  }
  blocktyp('text').umwandeln(editor);
  return true;
}

// ---------- Formate ----------

export type FormatId = 'fett' | 'kursiv' | 'unterstrichen' | 'durchgestrichen' | 'code' | 'hochgestellt' | 'tiefgestellt';

export interface Format {
  id: FormatId;
  titel: string;
  symbol: string;
  marke: string;
  verfuegbar(editor: Editor): boolean;
  aktiv(editor: Editor): boolean;
  umschalten(editor: Editor): void;
}

type MarkenBefehl = 'toggleBold' | 'toggleItalic' | 'toggleUnderline' | 'toggleStrike' | 'toggleCode' | 'toggleSuperscript' | 'toggleSubscript';

function format(id: FormatId, titel: string, symbol: string, marke: string, befehl: MarkenBefehl): Format {
  return {
    id,
    titel,
    symbol,
    marke,
    verfuegbar: (e) => e.schema.marks[marke] !== undefined && hatBefehl(e, befehl),
    aktiv: (e) => e.isActive(marke),
    umschalten: (e) => {
      e.chain().focus()[befehl]().run();
    },
  };
}

export const FORMATE: Format[] = [
  format('fett', T.format.fett, 'fa-solid fa-bold', 'bold', 'toggleBold'),
  format('kursiv', T.format.kursiv, 'fa-solid fa-italic', 'italic', 'toggleItalic'),
  format('unterstrichen', T.format.unterstrichen, 'fa-solid fa-underline', 'underline', 'toggleUnderline'),
  format('durchgestrichen', T.format.durchgestrichen, 'fa-solid fa-strikethrough', 'strike', 'toggleStrike'),
  format('code', T.format.code, 'fa-solid fa-code', 'code', 'toggleCode'),
  format('hochgestellt', T.format.hochgestellt, 'fa-solid fa-superscript', 'superscript', 'toggleSuperscript'),
  format('tiefgestellt', T.format.tiefgestellt, 'fa-solid fa-subscript', 'subscript', 'toggleSubscript'),
];

export function formatNach(id: FormatId): Format {
  return FORMATE.find((f) => f.id === id)!;
}

/** Formate der Hauptleiste (Blasenmenü, Werkzeugleiste); hoch/tief stehen unter "Mehr". */
export const HAUPTFORMATE: FormatId[] = ['fett', 'kursiv', 'unterstrichen', 'durchgestrichen', 'code'];

export function formatierungEntfernen(editor: Editor): void {
  editor.chain().focus().unsetAllMarks().run();
}

// ---------- Ausrichtung ----------

export type AusrichtungId = 'left' | 'center' | 'right' | 'justify';

export interface Ausrichtung {
  id: AusrichtungId;
  titel: string;
  symbol: string;
}

export const AUSRICHTUNGEN: Ausrichtung[] = [
  { id: 'left', titel: T.ausrichtung.left, symbol: 'fa-solid fa-align-left' },
  { id: 'center', titel: T.ausrichtung.center, symbol: 'fa-solid fa-align-center' },
  { id: 'right', titel: T.ausrichtung.right, symbol: 'fa-solid fa-align-right' },
  { id: 'justify', titel: T.ausrichtung.justify, symbol: 'fa-solid fa-align-justify' },
];

/**
 * Ausrichtungen, die an der Auswahl möglich sind. Welche es gibt, legt die Ausrichtungs-Erweiterung fest
 * (erlaubte Werte, Blockarten); ohne sie oder etwa in einer Tabellenzelle bleibt die Liste leer.
 */
export function ausrichtungen(editor: Editor): Ausrichtung[] {
  if (!editor.isEditable || !hatBefehl(editor, 'setTextAlign')) return [];
  return AUSRICHTUNGEN.filter((a) => editor.can().setTextAlign(a.id));
}

/** Aktuelle Ausrichtung; ohne gesetzten Wert gilt links. */
export function aktuelleAusrichtung(editor: Editor): AusrichtungId {
  return AUSRICHTUNGEN.find((a) => a.id !== 'left' && editor.isActive({ textAlign: a.id }))?.id ?? 'left';
}

/** Links ist die Vorgabe und wird entfernt statt gesetzt, damit die Datei nichts Überflüssiges trägt. */
export function ausrichten(editor: Editor, id: AusrichtungId): void {
  if (id === 'left' && hatBefehl(editor, 'unsetTextAlign')) editor.chain().focus().unsetTextAlign().run();
  else editor.chain().focus().setTextAlign(id).run();
}

// ---------- Formel aus Auswahl ----------

/** Text der Auswahl, wenn er in einer Zeile steht (für Formel aus Auswahl). */
function auswahlEinzeilig(editor: Editor): string | null {
  const { from, to, empty } = editor.state.selection;
  if (empty) return null;
  const text = editor.state.doc.textBetween(from, to, '\n');
  return text.trim() && !text.includes('\n') ? text : null;
}

export function formelMoeglich(editor: Editor): boolean {
  return knotenTyp(editor, 'formel') !== undefined && hatBefehl(editor, 'formelEinfuegen') && auswahlEinzeilig(editor) !== null;
}

/** Ersetzt die Auswahl durch eine Formel im Text mit dem ausgewählten Text als LaTeX. */
export function formelAusAuswahl(editor: Editor): void {
  const latex = auswahlEinzeilig(editor);
  if (latex === null) return;
  editor.chain().focus().deleteSelection().formelEinfuegen(latex).run();
}

// ---------- Farben ----------

export const FARBEN = ['grau', 'braun', 'orange', 'gelb', 'gruen', 'blau', 'lila', 'pink', 'rot'] as const;
export type FarbId = (typeof FARBEN)[number];
export type FarbArt = 'text' | 'markierung';

export function farbTitel(farbe: FarbId): string {
  return FARB_TITEL[farbe];
}

export function farbeVerfuegbar(editor: Editor, art: FarbArt): boolean {
  return farbMarke(editor, art) !== undefined;
}

/**
 * Markierung ohne Farbnamen ist gelb und steht in der Datei als `==x==` (docs/FORMAT.md);
 * farbige Markierungen tragen den Namen (`<mark class="kt-mark-blau">`).
 */
const MARKIERUNG_STANDARD: FarbId = 'gelb';

function istFarbId(wert: unknown): wert is FarbId {
  return (FARBEN as readonly unknown[]).includes(wert);
}

/** Aktuelle Farbe der Auswahl, null für Standard (Text) bzw. keine (Markierung). */
export function aktuelleFarbe(editor: Editor, art: FarbArt): FarbId | null {
  const m = farbMarke(editor, art);
  if (!m || !editor.isActive(m.typ.name)) return null;
  const wert = editor.getAttributes(m.typ.name)[m.attribut];
  if (istFarbId(wert)) return wert;
  return art === 'markierung' ? MARKIERUNG_STANDARD : null;
}

/** Setzt eine Farbe oder entfernt sie (null). */
export function farbeSetzen(editor: Editor, art: FarbArt, farbe: FarbId | null): void {
  const m = farbMarke(editor, art);
  if (!m) return;
  const kette = editor.chain().focus();
  if (farbe === null) {
    kette.unsetMark(m.typ.name).run();
    return;
  }
  const wert = art === 'markierung' && farbe === MARKIERUNG_STANDARD ? null : farbe;
  // Erst entfernen: eine vorhandene Marke behielte sonst ihre alten Attribute neben den neuen.
  kette.unsetMark(m.typ.name).setMark(m.typ.name, { [m.attribut]: wert }).run();
}

// ---------- Status ----------

export { STATUS_FARBEN, type StatusFarbe };

/** Lässt sich an der Auswahl ein Status setzen (Befehl `statusSetzen` des Medien-Pakets)? */
export function statusMoeglich(editor: Editor): boolean {
  return hatBefehl(editor, 'statusSetzen') && editor.can().statusSetzen(STATUS_VORGABE);
}

/** Macht den markierten Text zum Status in der Farbe bzw. setzt einen leeren Status zum Ausfüllen. */
export function statusSetzen(editor: Editor, farbe: StatusFarbe): void {
  editor.chain().focus().statusSetzen(farbe).run();
}
