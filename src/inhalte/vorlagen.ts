/**
 * Vorlagen für leere Seiten. Kurz und allgemein, damit sie für jede Notiz passen; der Wortlaut steht in
 * `texte/vorlagen.ts` und kommt in der Sprache der Oberfläche.
 */
import { datum } from '../sprachen/format';
import { VORLAGEN_TEXTE } from '../texte/vorlagen';

export type VorlagenId = 'notiz' | 'aufgaben' | 'besprechung';

function heute(): string {
  return datum(new Date(), { day: 'numeric', month: 'long', year: 'numeric' });
}

export const VORLAGEN: Record<VorlagenId, () => string> = {
  notiz: () => VORLAGEN_TEXTE.notiz,
  aufgaben: () => VORLAGEN_TEXTE.aufgaben,
  besprechung: () => VORLAGEN_TEXTE.besprechung(heute()),
};
