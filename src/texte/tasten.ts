/**
 * Namen der Tasten in Kürzeln außerhalb des Macs (auf dem Mac stehen Zeichen wie ⌘ und ⇧), in der Sprache der
 * Oberfläche: "Strg+Umschalt+K" auf Deutsch, "Ctrl+Shift+K" auf Englisch.
 */
import { katalog } from '../sprachen/katalog';

/** Wortlaut aus den Katalogen src/sprachen/<sprache>/tasten.json (tools/sprachen/herausziehen.mjs). */
const { m } = katalog('tasten');

export const TASTEN_TEXTE = {
  strg: m('TASTEN_TEXTE.strg'),
  umschalt: m('TASTEN_TEXTE.umschalt'),
  entf: m('TASTEN_TEXTE.entf'),
  leertaste: m('TASTEN_TEXTE.leertaste'),
};
