/**
 * Karten aus eigenen Diensten im Menü "/": je Dienst ein Eintrag (Videoarchiv, Cloud-Datei, Bildarchiv),
 * der den Suchdialog der Hülle öffnet. Die gewählte Karte kommt als Link mit Vorschau in einen eigenen Absatz
 * (Befehl `vorschauLinkEinsetzen` der Linkvorschau); die Karte holt Titel, Angaben und Bild beim ersten Zeigen.
 *
 * Einträge gibt es nur, wenn die Hülle Dienstkarten anbietet, und sie stehen nur da, solange der Dienst bereit ist.
 */
import type { Editor, Range } from '@tiptap/core';
import type { DienstkartenAnbindung, SlashEintrag } from '../../vertrag';
import { DIENSTKARTEN, dienstSymbol, type DienstkartenArt } from '../../../kern/dienstkarten';
import { TEXTE_MEDIEN } from '../../../texte/editor-medien';
import type { MedienDienst } from './dienst';

function waehlenUndEinsetzen(editor: Editor, anbindung: DienstkartenAnbindung, art: DienstkartenArt, bereich: Range): void {
  editor.chain().focus().deleteRange(bereich).run();
  const pos = editor.state.selection.from;
  void anbindung.waehlen(art).then((wahl) => {
    if (editor.isDestroyed) return;
    if (!wahl) {
      editor.commands.focus();
      return;
    }
    const ziel = Math.min(pos, editor.state.doc.content.size);
    editor.chain().focus().vorschauLinkEinsetzen({ from: ziel, to: ziel }, wahl, true).run();
  });
}

export function dienstkartenSlash(dienst: MedienDienst): SlashEintrag[] {
  const anbindung = dienst.dienstkarten();
  if (!anbindung) return [];
  return DIENSTKARTEN.map((art) => {
    const texte = TEXTE_MEDIEN.slash[art];
    return {
      id: `medien-dienstkarte-${art}`,
      gruppe: 'einbetten',
      titel: texte.titel,
      beschreibung: texte.beschreibung,
      suchwoerter: [...texte.suchwoerter],
      symbol: dienstSymbol(art) ?? 'fa-solid fa-link',
      verfuegbar: () => anbindung.bereit(art),
      ausfuehren: (editor, bereich) => waehlenUndEinsetzen(editor, anbindung, art, bereich),
    };
  });
}
