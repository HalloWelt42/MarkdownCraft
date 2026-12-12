/**
 * Status-Plakette im Text (FORMAT.md, "Text"): fetter Text mit Notiz direkt dahinter,
 * `**FERTIG**<!-- kt:status gruen -->`. Andere Programme zeigen den Text fett, die Notiz bleibt unsichtbar.
 * Farben grau, blau, gruen, gelb, rot, lila; unbekannte Farbnamen bleiben beim Speichern erhalten.
 * Die ältere Form `<span class="kt-status kt-gruen">FERTIG</span>` wird weiter gelesen.
 *
 * Setzen: Befehl `statusSetzen(farbe)` für alle Wege (Blasenmenü, Werkzeugleiste, Slash-Menü,
 * Kontextmenü): markierter Text wird ein Status, an einem ausgewählten Status wechselt die Farbe, sonst entsteht ein
 * leerer Status, dessen Feld sich zum Ausfüllen öffnet. Ein Status trägt nur schlichten Text; steckt in der Auswahl
 * mehr (Knoten im Text, Link, Formate), geht der Befehl nicht, damit nichts verloren geht.
 */
import { Extension, isTextSelection, Node, type Editor, type JSONContent, type MarkdownToken } from '@tiptap/core';
import { NodeSelection, TextSelection } from '@tiptap/pm/state';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { ansichtAus, type MedienOptionen } from './medienknoten';
import { KNOTEN } from './namen';
import { htmlEntschluesseln } from '../schreibweise';
import { findeNotiz, notizSchreiben, ZEILENANFANG_SCHUTZ } from '../../../../markdown/notiz';
import { STATUS_FARB_TITEL, TEXTE_MEDIEN } from '../../../../texte/editor-medien';
import type { KontextBeitrag } from '../../../kontextbeitrag';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    status: {
      /**
       * Status in der Farbe `farbe`: aus dem markierten Text (in einem Absatz), am ausgewählten Status die neue Farbe,
       * ohne Auswahl ein leerer Status, der ausgewählt wird (sein Feld öffnet sich).
       */
      statusSetzen: (farbe: string) => ReturnType;
    };
  }
}

export const STATUS_FARBEN = ['grau', 'blau', 'gruen', 'gelb', 'rot', 'lila'] as const;
export type StatusFarbe = (typeof STATUS_FARBEN)[number];
export const STATUS_VORGABE: StatusFarbe = 'grau';

const STATUS_TOKEN = 'ktStatus';
const STATUS_HTML_TOKEN = 'ktStatusHtml';
/** Art der Notiz hinter dem fetten Text. */
const STATUS_ART = 'status';

// ---------- Schreiben ----------

/** Satzzeichen, die im fetten Text etwas auslösen könnten (CommonMark und Dialekt), bekommen einen Rückstrich. */
const WIRKSAME_ZEICHEN = /[\\`*_[\]<>&~^=$|]/g;

/**
 * Text des Status für `**...**`: wirksame Satzzeichen mit Rückstrich, Leerraum am Rand als Zeichenreferenz (sonst
 * wäre `** x **` in CommonMark nicht fett), Zeilenwechsel als Leerzeichen.
 */
function statusTextSchreiben(text: string): string {
  const maskiert = text.replace(/[\r\n]+/g, ' ').replace(WIRKSAME_ZEICHEN, '\\$&');
  return maskiert.replace(/^[ \t]|[ \t]$/g, (z) => `&#${z.charCodeAt(0)};`);
}

/** Farbe als Wert der Notiz: ein Wort aus Kleinbuchstaben, Ziffern und Bindestrich; sonst die Vorgabe. */
function farbWort(farbe: string): string {
  const wort = farbe.toLowerCase();
  return /^[a-z0-9][a-z0-9-]*$/.test(wort) ? wort : STATUS_VORGABE;
}

/** Status in Dateiform; ein Status ohne Text entfällt (FORMAT.md). */
export function statusSchreiben(farbe: string, text: string): string {
  if (!text) return '';
  return `**${statusTextSchreiben(text)}**${notizSchreiben(STATUS_ART, farbWort(farbe))}`;
}

// ---------- Lesen ----------

const FETT = /^\*\*((?:\\[^\n]|[^\\*\n])+)\*\*/;

/** Liest den fetten Text in einem Durchgang: `\x` ist das Zeichen x, Zeichenreferenzen werden Zeichen. */
function statusTextLesen(roh: string): string {
  return roh.replace(/\\([!-/:-@[-`{-~])|&(?:#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (ganz, zeichen?: string) => zeichen ?? htmlEntschluesseln(ganz));
}

/**
 * Marken, deren Ende aus Sternchen besteht. Steht ein Status direkt dahinter (`**Stand:**` und `**FERTIG**`), läsen
 * CommonMark und MarkdownCraft die Sternchen zusammen (`**Stand:****FERTIG**` ist ein fetter Text); dazwischen steht dann
 * das unsichtbare Zeichen `&#8288;`, das der Leser des Status nicht als Text liest (FORMAT.md, "Text").
 */
const STERN_MARKEN = new Set(['bold', 'italic']);

function endetMitSternen(vorher: JSONContent | null | undefined): boolean {
  if (vorher?.type !== 'text' || /\s$/.test(vorher.text ?? '')) return false;
  return (vorher.marks ?? []).some((m) => STERN_MARKEN.has(m.type));
}

/** Erste Stelle eines Status, samt dem Zeichen `&#8288;` davor. */
function statusAnfang(src: string): number {
  const fett = src.indexOf('**');
  const geschuetzt = src.indexOf(`${ZEILENANFANG_SCHUTZ}**`);
  return geschuetzt >= 0 && (fett < 0 || geschuetzt < fett) ? geschuetzt : fett;
}

/** `**Text**<!-- kt:status farbe -->` am Anfang von `src`; ohne Notiz direkt dahinter ist es nur fetter Text. */
export function findeStatus(src: string): { raw: string; farbe: string; text: string } | null {
  const fett = FETT.exec(src);
  if (!fett) return null;
  const notiz = findeNotiz(src.slice(fett[0].length), STATUS_ART);
  if (!notiz) return null;
  return { raw: fett[0] + notiz.raw, farbe: notiz.wert ?? STATUS_VORGABE, text: statusTextLesen(fett[1]) };
}

/** Farbe aus der Klassenliste der älteren Form: die Klasse neben `kt-status`. */
export function farbeAusKlassen(klassen: string): string {
  const farbe = klassen
    .split(/\s+/)
    .find((klasse) => klasse.startsWith('kt-') && klasse !== 'kt-status');
  return farbe ? farbe.slice(3) : STATUS_VORGABE;
}

const HTML_ANFANG = '<span class="kt-status';
const HTML_MUSTER = /^<span\s+class="([^"]*\bkt-status\b[^"]*)"\s*>([^<]*)<\/span>/;

/** Marke, die ein Status selbst ist: Er steht fett in der Datei. */
const FETT_MARKE = 'bold';

/**
 * Trägt der Bereich nur, was ein Status behält? Nur Text, ohne Knoten im Text (Formel, Status, Bild, Umbruch) und
 * ohne Marken; Fett nur, wenn es den ganzen Bereich deckt (sonst ginge seine Grenze verloren).
 */
function nurStatusText(doc: ProseMirrorNode, von: number, bis: number): boolean {
  let schlicht = true;
  let fett: boolean | null = null;
  doc.nodesBetween(von, bis, (knoten) => {
    if (!schlicht || !knoten.isInline) return schlicht;
    const marken = knoten.marks.map((m) => m.type.name);
    const hatFett = marken.includes(FETT_MARKE);
    if (!knoten.isText || marken.some((name) => name !== FETT_MARKE) || (fett !== null && fett !== hatFett)) schlicht = false;
    fett = hatFett;
    return false;
  });
  return schlicht;
}

/** Ist der ausgewählte Knoten ein Status? Dann bietet das Kontextmenü seine Farben an. */
function statusAusgewaehlt(editor: Editor): boolean {
  const { selection } = editor.state;
  return selection instanceof NodeSelection && selection.node.type.name === KNOTEN.status;
}

/** Kontextmenü: Bei markiertem Text oder einem ausgewählten Status die Farben des Status. */
const statusKontext: KontextBeitrag = (_stelle, editor) => {
  const { selection } = editor.state;
  const markiert = isTextSelection(selection) && !selection.empty;
  if (!editor.isEditable || !(markiert || statusAusgewaehlt(editor)) || !editor.can().statusSetzen(STATUS_VORGABE)) return null;
  const aktuell = statusAusgewaehlt(editor) ? String((selection as NodeSelection).node.attrs.farbe) : null;
  return {
    titel: TEXTE_MEDIEN.status.titel,
    rang: 25,
    teile: [
      {
        art: 'farben',
        farben: STATUS_FARBEN.map((farbe) => ({
          titel: STATUS_FARB_TITEL[farbe],
          flaeche: `var(--kt-mark-${farbe})`,
          aktiv: aktuell === farbe,
          aktion: () => editor.chain().focus().statusSetzen(farbe).run(),
        })),
      },
    ],
  };
};

export const StatusKnoten = Node.create<MedienOptionen, { kontextmenue: KontextBeitrag }>({
  name: KNOTEN.status,
  group: 'inline',
  inline: true,
  atom: true,
  // Wie jeder Knoten im Text greif- und verschiebbar.
  draggable: true,
  selectable: true,
  addOptions: () => ({ ansicht: null }),
  addAttributes: () => ({
    farbe: { default: STATUS_VORGABE, parseHTML: (el) => farbeAusKlassen(el.className) },
    text: { default: '', parseHTML: (el) => el.textContent ?? '' },
  }),
  parseHTML: () => [{ tag: 'span.kt-status' }],
  renderHTML: ({ node }) => ['span', { class: `kt-status kt-${node.attrs.farbe}` }, String(node.attrs.text ?? '')],
  renderText: ({ node }) => String(node.attrs.text ?? ''),
  markdownTokenName: STATUS_TOKEN,
  markdownTokenizer: {
    name: STATUS_TOKEN,
    level: 'inline',
    start: statusAnfang,
    tokenize(src: string): MarkdownToken | undefined {
      const schutz = src.startsWith(ZEILENANFANG_SCHUTZ) ? ZEILENANFANG_SCHUTZ.length : 0;
      const treffer = findeStatus(src.slice(schutz));
      return treffer ? { type: STATUS_TOKEN, raw: src.slice(0, schutz) + treffer.raw, farbe: treffer.farbe, text: treffer.text } : undefined;
    },
  },
  parseMarkdown: (token, helpers) => helpers.createNode(KNOTEN.status, { farbe: token.farbe, text: token.text }),
  renderMarkdown: (knoten, _helpers, kontext) => {
    const markdown = statusSchreiben(String(knoten.attrs?.farbe ?? STATUS_VORGABE), String(knoten.attrs?.text ?? ''));
    return markdown && endetMitSternen(kontext?.previousNode) ? ZEILENANFANG_SCHUTZ + markdown : markdown;
  },
  addNodeView() {
    return ansichtAus(this.options);
  },
  addStorage: () => ({ kontextmenue: statusKontext }),
  addCommands() {
    return {
      statusSetzen:
        (farbe) =>
        ({ state, tr, dispatch }) => {
          const { selection } = state;
          if (selection instanceof NodeSelection && selection.node.type === this.type) {
            if (dispatch) tr.setNodeAttribute(selection.from, 'farbe', farbe);
            return true;
          }
          const { $from, $to } = selection;
          if (!$from.sameParent($to) || !$from.parent.inlineContent || !$from.parent.canReplaceWith($from.index(), $to.index(), this.type)) return false;
          if (selection.empty) {
            if (dispatch) {
              tr.replaceSelectionWith(this.type.create({ farbe, text: '' }), false);
              tr.setSelection(NodeSelection.create(tr.doc, $from.pos));
            }
            return true;
          }
          if (!nurStatusText(state.doc, $from.pos, $to.pos)) return false;
          const text = state.doc.textBetween($from.pos, $to.pos, ' ').replace(/\s+/g, ' ').trim();
          if (!text) return false;
          if (dispatch) {
            tr.replaceWith($from.pos, $to.pos, this.type.create({ farbe, text }));
            tr.setSelection(TextSelection.create(tr.doc, $from.pos + 1));
          }
          return true;
        },
    };
  },
});

/** Liest die ältere Form `<span class="kt-status kt-gruen">FERTIG</span>` als Status. */
export const StatusHtmlLeser = Extension.create({
  name: 'statusHtmlLeser',
  markdownTokenName: STATUS_HTML_TOKEN,
  markdownTokenizer: {
    name: STATUS_HTML_TOKEN,
    level: 'inline',
    start: (src: string) => src.indexOf(HTML_ANFANG),
    tokenize(src: string): MarkdownToken | undefined {
      const treffer = HTML_MUSTER.exec(src);
      if (!treffer) return undefined;
      return { type: STATUS_HTML_TOKEN, raw: treffer[0], farbe: farbeAusKlassen(treffer[1]), text: htmlEntschluesseln(treffer[2]) };
    },
  },
  parseMarkdown: (token, helpers) => helpers.createNode(KNOTEN.status, { farbe: token.farbe, text: token.text }),
});
