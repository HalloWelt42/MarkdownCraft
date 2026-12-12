/**
 * Beitrag der Medien zum Kontextmenü: An einem Bild, Video, PDF oder einer Einbettung bietet das Menü
 * genau die Knöpfe der Leiste des Mediums an (Ausrichtung, Größe, Bildunterschrift, Ersetzen, Löschen ...); ein Knopf
 * mit Wahl erscheint als aufklappbare Gruppe. Im Lesemodus nur die Knöpfe, die nichts ändern (`liest`).
 */
import { Extension } from '@tiptap/core';
import type { Node as PmNode } from '@tiptap/pm/model';
import type { EditorView } from '@tiptap/pm/view';
import type { KontextBeitrag } from '../../kontextbeitrag';
import type { MenueTeil } from '../bloecke/gemeinsam/schwebend';
import { TEXTE_MEDIEN } from '../../../texte/editor-medien';
import { leistenAktionen, type LeistenKnopf } from './bedienung/leiste';
import { KNOTEN, type KnotenName } from './knoten/namen';

const NAMEN = new Set<string>(Object.values(KNOTEN));

/** Knoten, dessen Ansicht `dom` ist, samt Position; null, wenn `dom` keine Knotenansicht ist. */
function knotenVon(view: EditorView, dom: Element): { pos: number; knoten: PmNode } | null {
  try {
    const innen = view.posAtDOM(dom, 0);
    for (const pos of [innen, innen - 1]) {
      const knoten = pos >= 0 ? view.state.doc.nodeAt(pos) : null;
      if (knoten && view.nodeDOM(pos) === dom) return { pos, knoten };
    }
  } catch {
    return null;
  }
  return null;
}

/** Ein gesperrter Knopf ist im Menü gesperrt und nennt denselben Grund als Hinweis. */
function eintragAus(k: LeistenKnopf): MenueTeil {
  const grund = k.gesperrt?.() ?? null;
  return { art: 'eintrag', titel: k.titel, symbol: k.symbol, aktiv: k.aktiv?.(), gefahr: k.gefahr, gesperrt: grund !== null, hinweis: grund ?? undefined, aktion: k.aktion };
}

const beitrag: KontextBeitrag = (stelle, editor) => {
  const { view } = editor;
  const dom: Node | null = stelle.ziel ?? view.nodeDOM(stelle.pos);
  if (!dom || !view.dom.contains(dom)) return null;
  const gefunden = leistenAktionen(dom, view.dom);
  // Im Lesemodus nur, was nichts ändert: die Leiste ist dort nur ausgeblendet, ihre Knöpfe gibt es weiter.
  const leiste = gefunden && (editor.isEditable ? gefunden : { ...gefunden, knoepfe: gefunden.knoepfe.filter((k) => k.liest) });
  if (!leiste?.knoepfe.length) return null;
  const medium = knotenVon(view, leiste.medium);
  const name = medium && NAMEN.has(medium.knoten.type.name) ? (medium.knoten.type.name as KnotenName) : KNOTEN.bild;
  return {
    // Ein Bild auf eine Handschrift-Notiz ist ein Handschrift-Block.
    titel: leiste.medium instanceof HTMLElement && leiste.medium.dataset.art === 'handschrift' ? TEXTE_MEDIEN.kontext.handschrift : TEXTE_MEDIEN.kontext[name],
    rang: 30,
    // "Löschen" der Leiste entfernt genau diesen Knoten.
    loescht: medium && leiste.knoepfe.some((k) => k.gefahr) ? medium.pos : undefined,
    teile: leiste.knoepfe.map((k): MenueTeil =>
      k.wahl
        ? {
            art: 'gruppe',
            titel: k.titel,
            symbol: k.symbol,
            teile: k.wahl().map((w) => ({ art: 'eintrag' as const, titel: w.titel, aktiv: w.aktiv, aktion: w.aktion })),
          }
        : eintragAus(k),
    ),
  };
};

/** Legt den Beitrag im Speicher ab (kontextbeitrag.ts). */
export const MedienKontext = Extension.create<Record<string, never>, { kontextmenue: KontextBeitrag }>({
  name: 'ktMedienKontext',
  addStorage() {
    return { kontextmenue: beitrag };
  },
});
