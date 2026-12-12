/**
 * Was die Blase über markiertem Text zeigt, eine Regel für `blase.ts` (erscheint sie?) und
 * `Blasenmenue.svelte` (welche Knöpfe). Mit fester Werkzeugleiste stehen die Formate dort; die Blase behält nur, was
 * die Leiste nicht hat: Link, Kommentar und Status.
 */
import type { Editor } from '@tiptap/core';
import { einstellungen } from '../../kern/einstellungen.svelte';
import { statusMoeglich } from './aktionen';
import { linkMoeglich } from './link';
import { kommentarMoeglich } from '../erweiterungen/basis/kommentare';

export interface BlasenUmfang {
  /** Umwandeln, Formate, Farbe, Ausrichtung und Mehr; nur ohne Werkzeugleiste, sonst stehen sie dort. */
  formatieren: boolean;
  link: boolean;
  kommentar: boolean;
  status: boolean;
}

export function blasenUmfang(editor: Editor, mitLeiste: boolean = einstellungen.werkzeugleiste): BlasenUmfang {
  return {
    formatieren: !mitLeiste,
    link: linkMoeglich(editor),
    kommentar: kommentarMoeglich(editor),
    status: statusMoeglich(editor),
  };
}

/** Hat die Blase etwas zu zeigen? Mit Werkzeugleiste und ohne Link, Kommentar und Status bliebe sie leer. */
export function blaseHatInhalt(umfang: BlasenUmfang): boolean {
  return umfang.formatieren || umfang.link || umfang.kommentar || umfang.status;
}
