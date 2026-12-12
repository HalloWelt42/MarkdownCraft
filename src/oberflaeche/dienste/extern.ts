/**
 * Öffnen nach außen für die Hülle, nach der Regel in `kern/extern.ts`: erlaubte Links in einem neuen Tab,
 * in der App für den Rechner nimmt `src-tauri/src/aussen.rs` die Anfrage an und gibt sie dem Standardprogramm.
 * Alles andere bleibt zu, mit einer Meldung, die sagt, warum.
 */
import { anzeigeErlaubt, externErlaubt, externGesperrtMeldung } from '../../kern/extern';
import { melden } from '../zustand/meldungen.svelte';

/** Link aus einer Seite oder der Hilfe; false, wenn er gesperrt ist. */
export function externOeffnen(adresse: string): boolean {
  if (!externErlaubt(adresse)) {
    melden(externGesperrtMeldung(adresse), 'info');
    return false;
  }
  window.open(adresse, '_blank', 'noopener,noreferrer');
  return true;
}

/** Anzeigeadresse einer Datei im Bereich (eigene Objektadresse oder Adresse des Speichers); false, wenn gesperrt. */
export function anzeigeOeffnen(adresse: string): boolean {
  if (!anzeigeErlaubt(adresse)) {
    melden(externGesperrtMeldung(adresse), 'info');
    return false;
  }
  window.open(adresse, '_blank', 'noopener');
  return true;
}
