/**
 * Karten aus eigenen Diensten im Menü "/": je Dienst ein Eintrag (Videoarchiv, Cloud-Datei, Bildarchiv),
 * der den Suchdialog der Hülle öffnet. Die gewählte Karte kommt als Link mit Vorschau in einen eigenen Absatz
 * (Befehl `vorschauLinkEinsetzen` der Linkvorschau); die Karte holt Titel, Angaben und Bild beim ersten Zeigen.
 * Ein Bild, das der Dienst in voller Größe liefert (Bildarchiv), kommt stattdessen als gewöhnliches Bild in die Seite
 * (`dienstbild.ts`).
 *
 * Einträge gibt es nur, wenn die Hülle Dienstkarten anbietet, und sie stehen nur da, solange der Dienst bereit ist.
 */
import type { Editor, Range } from '@tiptap/core';
import type { DienstkartenAnbindung, SlashEintrag } from '../../vertrag';
import { DIENSTKARTEN, dienstSymbol, type DienstkartenArt } from '../../../kern/dienstkarten';
import { TEXTE_MEDIEN } from '../../../texte/editor-medien';
import type { MedienDienst } from './dienst';
import { dienstbildEinsetzen } from './dienstbild';

function waehlenUndEinsetzen(editor: Editor, dienst: MedienDienst, anbindung: DienstkartenAnbindung, art: DienstkartenArt, bereich: Range): void {
  editor.chain().focus().deleteRange(bereich).run();
  const pos = editor.state.selection.from;
  void anbindung.waehlen(art).then((wahl) => {
    if (editor.isDestroyed) return;
    if (!wahl) {
      editor.commands.focus();
      return;
    }
    const ziel = Math.min(pos, editor.state.doc.content.size);
    const bilder = anbindung.bilder;
    if (bilder?.liefert(wahl.adresse)) {
      editor.commands.focus();
      void dienstbildEinsetzen(editor, { bilder, melden: (text, a) => dienst.melden(text, a) }, wahl, { art: 'stelle', pos: ziel });
      return;
    }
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
      ausfuehren: (editor, bereich) => waehlenUndEinsetzen(editor, dienst, anbindung, art, bereich),
    };
  });
}
