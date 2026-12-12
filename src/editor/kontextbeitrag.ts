/**
 * Beiträge zum Kontextmenü des Editors. Das Menü selbst (menues/kontextmenue.ts) kennt Zwischenablage,
 * Format, Link und Block; was nur ein Paket weiß (Tabellenzelle, Bild und andere Medien), meldet es über seinen
 * Speicher: Jede Erweiterung darf in `addStorage` eine Funktion `kontextmenue` ablegen. Sie bekommt die Stelle und
 * liefert einen Abschnitt oder null, wenn sie dort nichts anzubieten hat.
 */
import type { Editor } from '@tiptap/core';
import type { Node as PmNode } from '@tiptap/pm/model';
import type { MenueTeil } from './erweiterungen/bloecke/gemeinsam/schwebend';

/** Stelle, für die das Menü aufgeht. */
export interface KontextStelle {
  /** Position im Dokument (Schreibmarke bzw. angeklickte Stelle). */
  pos: number;
  /** Element unter Zeiger oder Finger; bei Aufruf über die Tastatur das Element der Schreibmarke. */
  ziel: Element | null;
  /** Mit dem Finger (langes Drücken) statt Maus oder Tastatur. */
  finger: boolean;
  /**
   * Block, dem die Einträge der Gruppe "Block" gelten: der gedrückte Block, auch in einem Behälter (der Pfeil einer
   * Überschrift in einem Aufklapper meint diese Überschrift). Ohne Angabe der oberste Block an `pos`.
   */
  block?: { pos: number; node: PmNode };
}

/** Ein Abschnitt des Menüs: Überschrift und Einträge. */
export interface KontextAbschnitt {
  titel: string;
  teile: MenueTeil[];
  /** Reihenfolge, kleiner zuerst (Zelle 20, Medium 30). */
  rang: number;
  /**
   * Position des Knotens, den ein Eintrag dieses Abschnitts löscht (etwa "Tabelle löschen", "Löschen" am Bild).
   * Ist das der Block des Menüs, fehlt "Löschen" in der Gruppe "Block": Es stünde sonst zweimal da.
   */
  loescht?: number;
}

export type KontextBeitrag = (stelle: KontextStelle, editor: Editor) => KontextAbschnitt | null;

/** Abschnitte aller Erweiterungen, die an dieser Stelle etwas anbieten, nach Rang. */
export function kontextBeitraege(editor: Editor, stelle: KontextStelle): KontextAbschnitt[] {
  const abschnitte: KontextAbschnitt[] = [];
  const speicher = editor.storage as unknown as Record<string, { kontextmenue?: KontextBeitrag } | undefined>;
  for (const erweiterung of editor.extensionManager.extensions) {
    const beitrag = speicher[erweiterung.name]?.kontextmenue;
    if (typeof beitrag !== 'function') continue;
    const abschnitt = beitrag(stelle, editor);
    if (abschnitt && abschnitt.teile.length) abschnitte.push(abschnitt);
  }
  return abschnitte.sort((a, b) => a.rang - b.rang);
}
