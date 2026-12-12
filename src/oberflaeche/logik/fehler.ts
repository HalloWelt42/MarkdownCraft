/**
 * Verständliche Meldungen aus Ablagefehlern: was ging nicht, und was folgt daraus. Nie rohe Ausnahmetexte.
 */
import type { AblageFehler } from '../../ablage/schnittstelle';
import { T } from '../../texte/huelle';
import { zuGrossMeldung } from '../../texte/kern';

export type Vorgang = keyof typeof T.fehler.vorgaenge;

export function fehlerText(fehler: AblageFehler, vorgang: Vorgang): string {
  // Eine verfallene Nutzergeste ist kein Scheitern des Vorgangs: Es braucht nur einen neuen Klick.
  if (fehler.art === 'ohne_geste') return T.fehler.arten.ohne_geste;
  const grund = fehler.art === 'zu_gross' ? zuGrossMeldung(fehler.angaben) : (T.fehler.arten[fehler.art] ?? T.fehler.arten.unbekannt);
  return `${T.fehler.vorgaenge[vorgang]}. ${grund}`;
}

/** Wie laut die Meldung zu einem Ablagefehler ist: ein Hinweis, wo nur ein neuer Klick fehlt, sonst ein Fehler. */
export function fehlerStufe(fehler: AblageFehler): 'fehler' | 'info' {
  return fehler.art === 'ohne_geste' ? 'info' : 'fehler';
}

/** Abgebrochene Auswahl (Dialog geschlossen) ist kein Fehler und wird nicht gemeldet. */
export function istAbbruch(fehler: AblageFehler): boolean {
  return fehler.art === 'abgebrochen';
}
