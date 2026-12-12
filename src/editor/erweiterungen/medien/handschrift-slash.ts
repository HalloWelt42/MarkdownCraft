/**
 * Einfügen des Handschrift-Blocks (Stufe 6): Slash-Einträge (damit auch in der Werkzeugleiste "Einfügen" und
 * hinter dem Plus am Griff) und ein Abschnitt im Kontextmenü an einer leeren Zeile. "Handschrift" legt eine neue Notiz
 * nach der Ablageregel der Anhänge an, fügt sie als Bild ein und öffnet sie zum Schreiben; "Handschrift einbinden" zeigt
 * eine vorhandene Notiz. Am Telefon gibt es nur das Einbinden (dort entsteht keine Notiz, iPhone nur lesen). Ohne
 * Anbindung der Hülle gibt es keinen Eintrag.
 */
import { Extension, type Editor, type Range } from '@tiptap/core';
import type { KontextBeitrag } from '../../kontextbeitrag';
import type { HandschriftAnbindung, NotizVerweis, SlashEintrag } from '../../vertrag';
import { TEXTE_MEDIEN } from '../../../texte/editor-medien';
import { nurTextAn } from '../../textstelle';
import type { MedienDienst } from './dienst';
import { KNOTEN } from './knoten/namen';

const S = TEXTE_MEDIEN.slash;

/** Breite eines neuen Blocks in Prozent, wie im Entwurf (`"width=60"`). */
export const BLOCK_BREITE = 60;

/** Setzt die Notiz als Bild an die Stelle, an der der Eintrag gewählt wurde. */
export function notizEinsetzen(editor: Editor, pos: number, notiz: NotizVerweis): number | null {
  if (editor.isDestroyed) return null;
  const ziel = Math.min(pos, editor.state.doc.content.size);
  editor.chain().focus().insertContentAt(ziel, { type: KNOTEN.bild, attrs: { src: notiz.verweis, alt: notiz.titel, breite: BLOCK_BREITE, ausrichtung: 'center' } }).run();
  return ziel;
}

function freiraeumen(editor: Editor, bereich: Range): number {
  editor.chain().focus().deleteRange(bereich).run();
  return editor.state.selection.from;
}

function eintrag(id: string, texte: { titel: string; beschreibung: string; suchwoerter: readonly string[] }, symbol: string, ausfuehren: SlashEintrag['ausfuehren']): SlashEintrag {
  return { id, gruppe: 'diagramme', titel: texte.titel, beschreibung: texte.beschreibung, suchwoerter: [...texte.suchwoerter], symbol, ausfuehren };
}

/** Neue Notiz anlegen, an `pos` einsetzen und zum Schreiben öffnen. */
function neueNotiz(editor: Editor, anbindung: HandschriftAnbindung, pos: number): void {
  void anbindung.anlegen().then((notiz) => {
    if (!notiz) {
      if (!editor.isDestroyed) editor.commands.focus();
      return;
    }
    // Erst steht der Block in der Seite, dann öffnet die leere Notiz zum Schreiben ("Fertig" führt zurück).
    if (notizEinsetzen(editor, pos, notiz) !== null) anbindung.oeffnen(notiz.verweis);
  });
}

/** Vorhandene Notiz wählen und an `pos` einsetzen. */
function notizEinbinden(editor: Editor, anbindung: HandschriftAnbindung, pos: number): void {
  void anbindung.waehlen().then((notiz) => {
    if (notiz) notizEinsetzen(editor, pos, notiz);
    else if (!editor.isDestroyed) editor.commands.focus();
  });
}

export function handschriftSlash(dienst: MedienDienst): SlashEintrag[] {
  const anbindung = dienst.handschrift();
  if (!anbindung) return [];
  const neu = eintrag('medien-handschrift', S.handschrift, 'fa-solid fa-signature', (editor, bereich) => neueNotiz(editor, anbindung, freiraeumen(editor, bereich)));
  const einbinden = eintrag('medien-handschrift-einbinden', S.handschriftEinbinden, 'fa-regular fa-images', (editor, bereich) => notizEinbinden(editor, anbindung, freiraeumen(editor, bereich)));
  return anbindung.nurLesen() ? [einbinden] : [neu, einbinden];
}

/**
 * Abschnitt "Einfügen" im Kontextmenü, nur an einer leeren Zeile (dort fügt man ein; anderswo bleibt das Menü, wie
 * es ist). Der Block ersetzt die leere Zeile. Nicht dort, wo nur ein Absatz stehen darf (leere Tabellenzelle):
 * Ein Block passt dort nicht hinein.
 */
function kontextBeitrag(dienst: MedienDienst): KontextBeitrag {
  return (stelle, editor) => {
    const anbindung = dienst.handschrift();
    if (!anbindung || !editor.isEditable) return null;
    const $pos = editor.state.doc.resolve(Math.min(stelle.pos, editor.state.doc.content.size));
    if ($pos.parent.type.name !== 'paragraph' || $pos.parent.content.size > 0 || $pos.depth === 0 || nurTextAn($pos)) return null;
    const von = $pos.before();
    const zeile = { from: von, to: von + $pos.parent.nodeSize };
    const teile = [
      ...(anbindung.nurLesen() ? [] : [{ art: 'eintrag' as const, titel: S.handschrift.titel, symbol: 'fa-solid fa-signature', aktion: () => neueNotiz(editor, anbindung, freiraeumen(editor, zeile)) }]),
      { art: 'eintrag' as const, titel: S.handschriftEinbinden.titel, symbol: 'fa-regular fa-images', aktion: () => notizEinbinden(editor, anbindung, freiraeumen(editor, zeile)) },
    ];
    return { titel: TEXTE_MEDIEN.kontext.einfuegen, rang: 60, teile };
  };
}

/** Legt den Beitrag zum Kontextmenü im Speicher ab (kontextbeitrag.ts). */
export function handschriftKontext(dienst: MedienDienst) {
  return Extension.create<Record<string, never>, { kontextmenue: KontextBeitrag }>({
    name: 'ktHandschriftKontext',
    addStorage() {
      return { kontextmenue: kontextBeitrag(dienst) };
    },
  });
}
