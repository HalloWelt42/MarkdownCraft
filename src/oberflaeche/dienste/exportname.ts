/** Name der offenen Seite beim Export, nach der Regel in `logik/exportname.ts`. */
import type { JSONContent } from '@tiptap/core';
import { dokumentModell } from '../../editor/modell';
import { dokumente } from '../../kern/dokument.svelte';
import { KERN_TEXTE } from '../../texte/kern';
import { editorKontext } from '../editorKontext';
import { alsDateiname, exportTitel, istVorgabeName, type UeberschriftLesen } from '../logik/exportname';
import { aktuellerText } from './text';

/** Text, den der Editor von Inline-Inhalt zeigt: Text bleibt, eingebettete Teile wie Bild oder Formel fallen weg. */
function sichtbarerText(inhalt: readonly JSONContent[]): string {
  return inhalt.map((k) => (k.type === 'text' ? (k.text ?? '') : ' ')).join('');
}

/**
 * Liest eine Überschrift mit dem Editor (`UeberschriftLesen`). Gelesen wird sie als Überschrift, nicht als Absatz,
 * sonst würde aus "1. Kapitel" eine Liste.
 */
export const ueberschriftLesen: UeberschriftLesen = (inline) => {
  const modell = dokumentModell(`# ${inline}`, editorKontext);
  try {
    return sichtbarerText(modell.doc.content?.find((k) => k.type === 'heading')?.content ?? []);
  } finally {
    modell.freigeben();
  }
};

/** Titel der offenen Seite für Dokumenttitel von HTML, PDF und Druck. */
export function exportTitelDerSeite(): string {
  const dok = dokumente.zustand.aktuell;
  if (!dok) return KERN_TEXTE.ohneTitel;
  return exportTitel({ titel: dok.titel, art: dok.art, text: aktuellerText() }, KERN_TEXTE.ohneTitel, ueberschriftLesen);
}

/** Dateiname ohne Endung für den Export der offenen Seite. */
export function exportDateiname(): string {
  return alsDateiname(exportTitelDerSeite(), KERN_TEXTE.ohneTitel);
}

/** Hat die offene Seite noch den vorgegebenen Namen, weil sie neu und unbenannt ist? */
export function seiteUnbenannt(): boolean {
  const dok = dokumente.zustand.aktuell;
  return !!dok && (!dok.titel.trim() || istVorgabeName(dok.titel, KERN_TEXTE.ohneTitel));
}
