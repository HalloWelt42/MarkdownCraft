/**
 * Meldungen der App für den Rechner zum Öffnen nach außen (`src-tauri/src/aussen.rs`): Eine Adresse, die
 * die Webansicht in einem neuen Fenster öffnen wollte, war gesperrt, oder das System fand kein Programm dafür. Links
 * aus Seiten, Hilfe und Knotenansichten prüft die Oberfläche schon vorher (`dienste/extern.ts`); hier kommen die
 * übrigen an, etwa angeklickte Links in eingebetteten Seiten. Dazu kommt eine Adresse, die sich ohne Klick in MarkdownCraft
 * öffnen wollte, etwa aus einer eingebetteten Seite: Sie bleibt immer zu.
 */
import type { TauriAufrufe } from '../../ablage/tauri';
import { externGesperrtMeldung } from '../../kern/extern';
import { KERN_TEXTE } from '../../texte/kern';

/** Ereignisse der Rust-Seite (`EREIGNIS_GESPERRT`, `EREIGNIS_FEHLER`, `EREIGNIS_LADEN_GESPERRT` in `aussen.rs`); Nutzlast ist die Adresse. */
export const AUSSEN_EREIGNISSE = {
  gesperrt: 'kt://extern-gesperrt',
  fehler: 'kt://extern-fehler',
  ladenGesperrt: 'kt://laden-gesperrt',
} as const;

/** Wirt einer Adresse für die Meldung; null ohne Wirt (etwa `file:` oder `data:`). */
function wirtVon(adresse: string): string | null {
  try {
    return new URL(adresse).hostname || null;
  } catch {
    return null;
  }
}

type Melden = (text: string, art: 'info' | 'fehler') => void;

/** Meldet alle Fälle verständlich; die Rückgabe meldet ab. */
export async function aussenMeldungenAnmelden(tauri: Pick<TauriAufrufe, 'hoeren'>, melden: Melden): Promise<() => void> {
  const ab = await Promise.all([
    tauri.hoeren<string>(AUSSEN_EREIGNISSE.gesperrt, (adresse) => melden(externGesperrtMeldung(adresse), 'info')),
    tauri.hoeren<string>(AUSSEN_EREIGNISSE.fehler, () => melden(KERN_TEXTE.externFehler, 'fehler')),
    tauri.hoeren<string>(AUSSEN_EREIGNISSE.ladenGesperrt, (adresse) => melden(KERN_TEXTE.ladenGesperrt(wirtVon(adresse)), 'info')),
  ]);
  return () => ab.forEach((f) => f());
}
