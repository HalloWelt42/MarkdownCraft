/**
 * Knopf "Größe" der Medienleiste: öffnet die gemeinsame Größenwahl (src/editor/groessenwahl.ts) als Menü am
 * Knopf; im Kontextmenü erscheint sie als Gruppe.
 */
import { GROESSE_SYMBOL, GROESSE_TITEL, groessenEintraege, type GroessenAngaben } from '../../../groessenwahl';
import type { LeistenAngabe } from './leiste';

export type { Groesse } from '../../../groessenwahl';

export function groessenKnopf(angaben: GroessenAngaben): LeistenAngabe {
  return { symbol: GROESSE_SYMBOL, titel: GROESSE_TITEL, wahl: () => groessenEintraege(angaben) };
}
