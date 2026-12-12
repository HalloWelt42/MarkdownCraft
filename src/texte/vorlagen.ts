/**
 * Wortlaut der Vorlagen für leere Seiten (`inhalte/vorlagen.ts`): Markdown, kurz und allgemein, damit sie für jede
 * Notiz passen.
 */
import { katalog } from '../sprachen/katalog';

/** Wortlaut aus den Katalogen src/sprachen/<sprache>/vorlagen.json (tools/sprachen/herausziehen.mjs). */
const { m } = katalog('vorlagen');

export const VORLAGEN_TEXTE = {
  notiz: m('VORLAGEN_TEXTE.notiz'),
  aufgaben: m('VORLAGEN_TEXTE.aufgaben'),
  /** Besprechung; `datum` ist das heutige Datum, ausgeschrieben ("12. Dezember 2026"). */
  besprechung: (datum: string) => m('VORLAGEN_TEXTE.besprechung', { datum }),
};
