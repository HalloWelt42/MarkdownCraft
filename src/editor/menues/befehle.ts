/**
 * Befehle des Editors für das Befehlsregister: Zeichenformate, Link, Blockarten und Ausrichtung unter
 * "Format", die Slash-Einträge unter "Einfügen", Aufgabe abhaken und Codeblock auswählen unter "Bearbeiten". Jede Wirkung steht hier genau einmal als `EditorAktion`. Die Hülle
 * meldet sie über `alsBefehl` für den Editor der Seite an; die Tastenbelegung des Editors (tastatur.ts) liest die
 * Kürzel aus dem Register und führt die Aktion zur Kennung für sich selbst aus (`editorAktion`).
 *
 * Kürzel in der Schreibweise des Registers ("Mod+Shift+X", Mod = Cmd auf dem Mac, Strg sonst). Auf der deutschen
 * Tastatur liefern Shift- und Alt-Kombinationen andere Zeichen; der Vergleich geht dann über den Tastencode, deshalb
 * sind nur Buchstaben, Ziffern und Enter belegt. "Mod+/" bleibt frei.
 */
import type { Editor } from '@tiptap/core';
import type {} from './link';
import type { Befehl, Kuerzel } from '../../kern/befehle';
import type { SlashEintrag } from '../vertrag';
import { T } from '../../texte/editor-menues';
import {
  AUSRICHTUNGEN, BLOCKTYPEN, FORMATE, aktuelleAusrichtung, ausrichten, ausrichtungen, blockUmschalten, formatierungEntfernen,
  type Ausrichtung, type Blocktyp, type BlocktypId, type Format, type FormatId,
} from './aktionen';
import { eintraegeAn, eintragAnSchreibmarke } from './slash';

export interface EditorAktion {
  /** Kennung im Register, etwa "format.zeichen.fett" oder "einfuegen.medien.medien-bild". */
  id: string;
  titel: string;
  /** Name im Menü, wo das Untermenü den Rest sagt ("Überschrift 1" unter Format > Block). */
  kurz?: string;
  gruppe: 'format' | 'einfuegen' | 'bearbeiten';
  symbol: string;
  kuerzel?: Kuerzel;
  /** Zusatz zum Kürzel für die Übersicht, etwa "mit Textauswahl". */
  hinweis?: string;
  suchwoerter?: string[];
  /** Geht die Aktion an der Auswahl? Lesemodus und Schreibschutz prüft `moeglich`. */
  verfuegbar(editor: Editor): boolean;
  /** Greift das Kürzel hier? Ohne Angabe wie `verfuegbar`; sonst geht die Taste weiter (Mod+K ohne Auswahl an die Schnellsuche). */
  tasteGreift?(editor: Editor): boolean;
  /** Schalter: ist das Format oder die Blockart an der Auswahl gesetzt? */
  an?(editor: Editor): boolean;
  ausfuehren(editor: Editor): void;
}

const ZEICHEN_KUERZEL: Partial<Record<FormatId, string>> = {
  fett: 'Mod+B', kursiv: 'Mod+I', unterstrichen: 'Mod+U', durchgestrichen: 'Mod+Shift+X', code: 'Mod+E',
};

const BLOCK_KUERZEL: Partial<Record<BlocktypId, string>> = {
  text: 'Mod+Alt+0', ueberschrift1: 'Mod+Alt+1', ueberschrift2: 'Mod+Alt+2', ueberschrift3: 'Mod+Alt+3',
  aufzaehlung: 'Mod+Shift+8', aufgaben: 'Mod+Shift+9', nummeriert: 'Mod+Shift+7', aufklapper: 'Mod+Shift+Enter',
};

const BLOCK_HINWEIS: Partial<Record<BlocktypId, string>> = { aufklapper: T.kuerzel.aufklapperHinweis };

function mitKuerzel(taste: string | undefined): Kuerzel | undefined {
  return taste ? { alle: taste } : undefined;
}

function zeichenAktion(f: Format): EditorAktion {
  return {
    id: `format.zeichen.${f.id}`, titel: f.titel, gruppe: 'format', symbol: f.symbol, kuerzel: mitKuerzel(ZEICHEN_KUERZEL[f.id]),
    suchwoerter: T.befehl.suche.zeichen,
    verfuegbar: f.verfuegbar, an: (e) => f.verfuegbar(e) && f.aktiv(e), ausfuehren: f.umschalten,
  };
}

function linkVerfuegbar(editor: Editor): boolean {
  return !!editor.schema.marks.link && editor.storage.ktLinks?.kontext != null;
}

/** Link: im Menü an der Auswahl oder an der Schreibmarke; das Kürzel Mod+K nur mit Textauswahl, sonst gehört es der Schnellsuche. */
const LINK_AKTION: EditorAktion = {
  id: 'format.link', titel: T.format.link, gruppe: 'format', symbol: 'fa-solid fa-link', kuerzel: { alle: 'Mod+K' },
  hinweis: T.kuerzel.linkHinweis, suchwoerter: T.befehl.suche.link,
  verfuegbar: linkVerfuegbar,
  tasteGreift: (e) => linkVerfuegbar(e) && !e.state.selection.empty,
  ausfuehren: (e) => void e.commands.linkFensterAnSchreibmarke(),
};

const ENTFERNEN_AKTION: EditorAktion = {
  id: 'format.entfernen', titel: T.format.entfernen, gruppe: 'format', symbol: 'fa-solid fa-text-slash',
  suchwoerter: T.befehl.suche.entfernen,
  verfuegbar: (e) => !e.state.selection.empty,
  ausfuehren: formatierungEntfernen,
};

function blockAktion(b: Blocktyp): EditorAktion {
  return {
    id: `format.block.${b.id}`, titel: T.befehl.block(b.titel), kurz: b.titel, gruppe: 'format', symbol: b.symbol,
    kuerzel: mitKuerzel(BLOCK_KUERZEL[b.id]), hinweis: BLOCK_HINWEIS[b.id], suchwoerter: T.befehl.suche.block,
    verfuegbar: b.verfuegbar, an: (e) => b.verfuegbar(e) && b.aktiv(e), ausfuehren: (e) => void blockUmschalten(e, b.id),
  };
}

function ausrichtungAktion(a: Ausrichtung): EditorAktion {
  return {
    id: `format.ausrichtung.${a.id}`, titel: T.befehl.ausrichtung(a.titel), kurz: a.titel, gruppe: 'format', symbol: a.symbol,
    suchwoerter: T.befehl.suche.ausrichtung,
    verfuegbar: (e) => ausrichtungen(e).some((x) => x.id === a.id),
    an: (e) => ausrichtungen(e).length > 0 && aktuelleAusrichtung(e) === a.id,
    ausfuehren: (e) => ausrichten(e, a.id),
  };
}

// ---------- Bearbeiten ----------

/**
 * Aufgabe abhaken: Mod+Alt+X, das X wie in `- [x]`, auch noch einmal zum Wegnehmen des Hakens. Codeblock
 * auswählen: Mod+Alt+P (wie Programmcode), danach erreicht Tab seine Tasten; Esc bleibt dem Verlassen des Fokus. Beide
 * Tasten sind sonst nirgends belegt: nicht in MarkdownCraft, nicht in Tiptap und ProseMirror, nicht in den Code-Editoren
 * (dort Mod+Alt+G: Gehe zu Zeile), nicht im Menü der App, in Browsern (Cmd+Opt mit B, I, J, C, U, K, E, R, L, W, F, T),
 * unter Windows (Bildschirmlupe Strg+Alt mit F, L, D, M, I, R), unter Linux (KDE Strg+Alt+A) und nicht als AltGr-Zeichen
 * der deutschen Tastatur (Q, E, M). Außerhalb einer Aufgabe bzw. eines Codeblocks gehen sie weiter.
 */
export const BEARBEITEN_AKTIONEN: readonly EditorAktion[] = [
  {
    id: 'bearbeiten.aufgabeAbhaken', titel: T.befehl.aufgabeAbhaken, gruppe: 'bearbeiten', symbol: 'fa-regular fa-square-check',
    kuerzel: { alle: 'Mod+Alt+X' }, suchwoerter: T.befehl.suche.aufgabeAbhaken,
    verfuegbar: (e) => !!e.can().aufgabeAbhaken?.(),
    ausfuehren: (e) => void e.commands.aufgabeAbhaken?.(),
  },
  {
    id: 'bearbeiten.codeblockAuswaehlen', titel: T.befehl.codeblockAuswaehlen, gruppe: 'bearbeiten', symbol: 'fa-solid fa-code',
    kuerzel: { alle: 'Mod+Alt+P' }, suchwoerter: T.befehl.suche.codeblockAuswaehlen,
    verfuegbar: (e) => !!e.can().codeblockAuswaehlen?.(),
    ausfuehren: (e) => void e.commands.codeblockAuswaehlen?.(),
  },
];

/** Alle Aktionen unter "Format", in der Reihenfolge der Menüs. */
export const FORMAT_AKTIONEN: readonly EditorAktion[] = [
  ...FORMATE.map(zeichenAktion),
  LINK_AKTION,
  ENTFERNEN_AKTION,
  ...BLOCKTYPEN.map(blockAktion),
  ...AUSRICHTUNGEN.map(ausrichtungAktion),
];

const FEST_NACH_ID = new Map([...FORMAT_AKTIONEN, ...BEARBEITEN_AKTIONEN].map((a) => [a.id, a]));

// ---------- Einfügen ----------

/** Gruppen des Slash-Menüs, die eine Blockart setzen; sie stehen unter Format > Block, nicht unter Einfügen. */
const BLOCKART_GRUPPEN = new Set<SlashEintrag['gruppe']>(['text', 'listen']);

/** Kennungen der Formate ohne Vorsilbe ("code", "aufklapper", "link"): ein Slash-Eintrag mit derselben steht schon unter Format. */
const FORMAT_KENNUNGEN = new Set(FORMAT_AKTIONEN.map((a) => a.id.split('.').pop()));

export function einfuegenId(eintrag: SlashEintrag): string {
  return `einfuegen.${eintrag.gruppe}.${eintrag.id}`;
}

/** Slash-Einträge, die unter Einfügen stehen: ohne Blockarten und ohne die, die als Format schon da sind. */
export function einfuegeEintraege(eintraege: readonly SlashEintrag[]): SlashEintrag[] {
  return eintraege.filter((e) => !BLOCKART_GRUPPEN.has(e.gruppe) && !FORMAT_KENNUNGEN.has(e.id));
}

function slashEintraege(editor: Editor): readonly SlashEintrag[] {
  return editor.storage.ktSlash?.eintraege ?? [];
}

/** Aktion zu einem Slash-Eintrag; ausgeführt wird der Eintrag des Editors, für den sie läuft (gleiche Kennung). */
export function einfuegeAktion(vorlage: SlashEintrag): EditorAktion {
  const id = einfuegenId(vorlage);
  const eigener = (e: Editor) => slashEintraege(e).find((x) => einfuegenId(x) === id);
  return {
    id, titel: T.befehl.einfuegen(vorlage.titel), kurz: vorlage.titel, gruppe: 'einfuegen', symbol: vorlage.symbol,
    suchwoerter: [...vorlage.suchwoerter, ...T.befehl.suche.einfuegen],
    verfuegbar: (e) => {
      const eintrag = eigener(e);
      return !!eintrag && eintraegeAn([eintrag], e.state).length > 0;
    },
    ausfuehren: (e) => {
      const eintrag = eigener(e);
      if (eintrag) eintragAnSchreibmarke(e, eintrag);
    },
  };
}

/** Aktionen unter "Einfügen" für die Slash-Einträge eines Editors. */
export function einfuegeAktionen(editor: Editor): EditorAktion[] {
  return einfuegeEintraege(slashEintraege(editor)).map(einfuegeAktion);
}

// ---------- Für Register und Tasten ----------

/** Geht die Aktion in diesem Editor: bearbeitbar und an der Auswahl möglich. */
export function moeglich(aktion: EditorAktion, editor: Editor): boolean {
  return editor.isEditable && !editor.isDestroyed && aktion.verfuegbar(editor);
}

/** Greift ihr Kürzel in diesem Editor? */
export function tasteGreift(aktion: EditorAktion, editor: Editor): boolean {
  return moeglich(aktion, editor) && (aktion.tasteGreift?.(editor) ?? true);
}

/** Aktion zu einer Kennung des Registers, für diesen Editor (Format und Bearbeiten immer, Einfügen nach seinen Slash-Einträgen). */
export function editorAktion(editor: Editor, id: string): EditorAktion | undefined {
  const fest = FEST_NACH_ID.get(id);
  if (fest) return fest;
  const eintrag = slashEintraege(editor).find((e) => einfuegenId(e) === id);
  return eintrag ? einfuegeAktion(eintrag) : undefined;
}

/** Befehl fürs Register: wirkt auf den Editor, den `ziel` gerade nennt; ohne Ziel ist er nicht verfügbar. */
export function alsBefehl(aktion: EditorAktion, ziel: () => Editor | null): Befehl {
  const mitZiel = (frage: (e: Editor) => boolean) => () => {
    const e = ziel();
    return !!e && frage(e);
  };
  return {
    id: aktion.id, titel: aktion.titel, kurz: aktion.kurz, gruppe: aktion.gruppe, symbol: aktion.symbol, kuerzel: aktion.kuerzel,
    hinweis: aktion.hinweis, suchwoerter: aktion.suchwoerter, imEditor: true,
    verfuegbar: mitZiel((e) => moeglich(aktion, e)),
    ...(aktion.an ? { an: mitZiel((e) => moeglich(aktion, e) && aktion.an!(e)) } : {}),
    ausfuehren: () => {
      const e = ziel();
      if (e && moeglich(aktion, e)) aktion.ausfuehren(e);
    },
  };
}
