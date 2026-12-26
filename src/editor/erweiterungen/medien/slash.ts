/**
 * Slash-Einträge der Baugruppe in den Gruppen medien, einbetten, diagramme und einfügen.
 */
import type { Editor, JSONContent, Range } from '@tiptap/core';
import type { SlashEintrag, SlashGruppe } from '../../vertrag';
import { STATUS_FARB_TITEL, TEXTE_MEDIEN, datumText } from '../../../texte/editor-medien';
import { alleSuchwoerter } from '../../../integration/einbettung/anbieter';
import { dateienWaehlen } from './bedienung/dateiwahl';
import { AUSWAHL_TYPEN, type MedienArt } from './dateiarten';
import { dateienEinfuegen } from './ablegen';
import type { MedienDienst } from './dienst';
import { skizzeBearbeiten, zeichnungBearbeiten } from './editoren';
import { handschriftSlash } from './handschrift-slash';
import { tonnotizSlash } from './tonnotiz-slash';
import { dienstkartenSlash } from './dienstkarten';
import { textstellenSlash } from './textstellen-slash';
import { KNOTEN } from './knoten/namen';
import { STATUS_FARBEN, STATUS_VORGABE } from './knoten/status';
import { spaltenInhalt } from './knoten/spalten';

const S = TEXTE_MEDIEN.slash;

type Texte = { titel: string; beschreibung: string; suchwoerter: readonly string[] };

function eintrag(id: string, gruppe: SlashGruppe, texte: Texte, symbol: string, ausfuehren: (editor: Editor, bereich: Range) => void, kuerzel?: string, imText = false): SlashEintrag {
  return { id, gruppe, titel: texte.titel, beschreibung: texte.beschreibung, suchwoerter: [...texte.suchwoerter], symbol, kuerzel, ausfuehren, imText };
}

/** Entfernt den Slash-Text und liefert die Einfügestelle. */
function freiraeumen(editor: Editor, bereich: Range): number {
  editor.chain().focus().deleteRange(bereich).run();
  return editor.state.selection.from;
}

function einfuegen(editor: Editor, bereich: Range, inhalt: JSONContent | string): void {
  editor.chain().focus().deleteRange(bereich).insertContent(inhalt).run();
}

function dateiEintrag(dienst: MedienDienst, id: string, art: MedienArt, texte: Texte, symbol: string): SlashEintrag {
  return eintrag(id, 'medien', texte, symbol, (editor, bereich) => {
    const pos = freiraeumen(editor, bereich);
    // Die Auswahl öffnet noch in derselben Nutzergeste.
    void dateienWaehlen({ typen: AUSWAHL_TYPEN[art], mehrere: art !== 'pdf' }).then((dateien) => {
      if (dateien.length > 0) void dateienEinfuegen(editor, dienst, dateien, pos, art);
    });
    // Bilder gehen auch in eine Tabellenzelle, dort als Bild im Text.
  }, undefined, art === 'bild');
}

function editorEintrag(dienst: MedienDienst, id: string, texte: Texte, symbol: string, bearbeiten: typeof skizzeBearbeiten): SlashEintrag {
  return eintrag(id, 'diagramme', texte, symbol, (editor, bereich) => {
    const pos = freiraeumen(editor, bereich);
    void bearbeiten(dienst, null).then((verweis) => {
      if (editor.isDestroyed) return;
      if (!verweis) {
        editor.commands.focus();
        return;
      }
      const ziel = Math.min(pos, editor.state.doc.content.size);
      editor.chain().focus().insertContentAt(ziel, { type: KNOTEN.bild, attrs: { src: verweis, alt: texte.titel } }).run();
    });
  });
}

/** Öffnet die Emoji-Auswahl: ":" braucht davor ein Leerzeichen oder den Zeilenanfang. */
function emojiAuswahlOeffnen(editor: Editor, bereich: Range): void {
  editor.chain().focus().deleteRange(bereich).run();
  const { $from } = editor.state.selection;
  const davor = $from.parent.textBetween(Math.max(0, $from.parentOffset - 1), $from.parentOffset, undefined, '\ufffc');
  editor.chain().focus().insertContent(davor === '' || /\s/.test(davor) ? ':' : ' :').run();
}

/** Fügt einen Knoten ein und wählt ihn aus (die Einbettung öffnet dann ihr Eingabefeld). */
function nodeAuswaehlenNach(editor: Editor, bereich: Range, inhalt: JSONContent): void {
  editor.chain().focus().deleteRange(bereich).insertContent(inhalt).run();
  const ende = editor.state.selection.from;
  let gefunden: number | null = null;
  editor.state.doc.nodesBetween(Math.max(0, bereich.from - 2), Math.min(editor.state.doc.content.size, ende), (knoten, pos) => {
    if (knoten.type.name === inhalt.type) gefunden = pos;
  });
  if (gefunden !== null) editor.commands.setNodeSelection(gefunden);
}

/** Status an der Einfügestelle in der Farbe; ein leerer Status öffnet sein Feld (Befehl `statusSetzen`). */
function statusEinfuegen(farbe: string): (editor: Editor, bereich: Range) => void {
  return (editor, bereich) => void editor.chain().focus().deleteRange(bereich).statusSetzen(farbe).run();
}

/** Status mit den Farben als Wahl im Eintrag; der Eintrag selbst nimmt die Vorgabe. */
function statusEintrag(): SlashEintrag {
  return {
    // Der Status steht im Text, also auch in einer Tabellenzelle.
    ...eintrag('medien-status', 'einfuegen', S.status, 'fa-solid fa-tag', statusEinfuegen(STATUS_VORGABE), undefined, true),
    wahl: {
      titel: TEXTE_MEDIEN.status.farbe,
      optionen: STATUS_FARBEN.map((farbe) => ({ id: farbe, titel: STATUS_FARB_TITEL[farbe], klasse: `kt-status-farbwahl kt-${farbe}`, ausfuehren: statusEinfuegen(farbe) })),
    },
  };
}

export function medienSlash(dienst: MedienDienst): SlashEintrag[] {
  return [
    dateiEintrag(dienst, 'medien-bild', 'bild', S.bild, 'fa-regular fa-image'),
    dateiEintrag(dienst, 'medien-video', 'video', S.video, 'fa-solid fa-film'),
    dateiEintrag(dienst, 'medien-audio', 'audio', S.audio, 'fa-solid fa-music'),
    dateiEintrag(dienst, 'medien-pdf', 'pdf', S.pdf, 'fa-regular fa-file-pdf'),
    dateiEintrag(dienst, 'medien-datei', 'datei', S.anhang, 'fa-solid fa-paperclip'),
    eintrag('medien-einbetten', 'einbetten', { ...S.einbetten, suchwoerter: [...S.einbetten.suchwoerter, ...alleSuchwoerter()] }, 'fa-solid fa-photo-film', (editor, bereich) =>
      nodeAuswaehlenNach(editor, bereich, { type: KNOTEN.einbettung }),
    ),
    ...dienstkartenSlash(dienst),
    ...textstellenSlash(dienst),
    editorEintrag(dienst, 'medien-skizze', S.skizze, 'fa-solid fa-pen-nib', skizzeBearbeiten),
    editorEintrag(dienst, 'medien-zeichnung', S.zeichnung, 'fa-solid fa-diagram-project', zeichnungBearbeiten),
    ...handschriftSlash(dienst),
    ...tonnotizSlash(dienst),
    statusEintrag(),
    eintrag('medien-emoji', 'einfuegen', S.emoji, 'fa-regular fa-face-smile', emojiAuswahlOeffnen, ':', true),
    eintrag('medien-datum', 'einfuegen', S.datum, 'fa-regular fa-calendar', (editor, bereich) => einfuegen(editor, bereich, datumText(new Date())), undefined, true),
    ...([2, 3, 4] as const).map((anzahl) =>
      eintrag(`medien-spalten-${anzahl}`, 'einfuegen', S[`spalten${anzahl}`], 'fa-solid fa-table-columns', (editor, bereich) => einfuegen(editor, bereich, spaltenInhalt(anzahl))),
    ),
  ];
}
