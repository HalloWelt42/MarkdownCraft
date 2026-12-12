/**
 * Netz aus Sicht der App und die einzige Regel dafür, was ohne Netz geht (`machbar`). Die Oberfläche zeigt
 * nur, was machbar ist; was nicht geht, blendet sie aus, statt es scheitern zu lassen. Umbauten in zentralen Bereichen
 * (Ordner, Verschieben, Umbenennen, Kopieren, Papierkorb) stehen nicht hier: Ohne Netz merkt das Gerät sie vor und
 * holt sie nach (`ablage/zentral-umbauten.ts`).
 *
 * Zustand:
 * - `verbunden`: der Sync-Dienst antwortet;
 * - `ohne_netz`: der Dienst ist nicht zu erreichen (unterwegs, Heimnetz weg);
 * - `anmeldung`: der Proxy verlangt eine neue Anmeldung;
 * - `nur_lokal`: diese Auslieferung hat keinen Sync-Dienst.
 */
import { speicherRegister, zentralerAnschluss } from '../ablage/index';
import { paketBereit } from '../vorrat/anschluss.svelte';

export type NetzZustand = 'verbunden' | 'ohne_netz' | 'anmeldung' | 'nur_lokal';

/**
 * Handlungen, die Netz brauchen können. Neuer Bereich und Übernehmen folgen der Lampe ihres Speichers
 * (`SpeicherEintrag.erreichbar`), Anbindungen ihrem eigenen Zustand (`kern/anbindungen.svelte.ts`); beide sind ohne
 * Netz schon ausgeblendet und stehen darum nicht hier.
 */
export type NetzAktion =
  /** PDF erstellen (der Satz im Browser braucht den Satzkern aus dem Vorrat oder das Netz). */
  | 'pdf'
  /** Nach einer neuen Version der App suchen. */
  | 'version_suchen';

export interface NetzLage {
  zustand: NetzZustand;
  /** Das Gerät meldet Netz (`navigator.onLine`); sagt nichts über das Heimnetz. */
  online: boolean;
  /** Der Satzkern liegt vollständig im Vorrat. */
  satzkern: boolean;
}

/** Was in dieser Lage geht. Einzige Stelle für diese Regel. */
export function machbarIn(l: NetzLage, aktion: NetzAktion): boolean {
  const dienst = l.zustand === 'verbunden';
  /** Die Auslieferung ist erreichbar: über den Dienst bekannt, sonst nach dem Gerät. */
  const auslieferung = dienst || (l.zustand === 'nur_lokal' && l.online);
  switch (aktion) {
    case 'pdf':
      return l.satzkern || auslieferung;
    case 'version_suchen':
      return auslieferung;
  }
}

export function zustandAus(verbindung: string | undefined): NetzZustand {
  switch (verbindung) {
    case undefined:
      return 'nur_lokal';
    case 'getrennt':
      return 'ohne_netz';
    case 'anmeldung':
      return 'anmeldung';
    default:
      return 'verbunden';
  }
}

class Netz {
  zustand = $state<NetzZustand>('nur_lokal');
  online = $state(typeof navigator === 'undefined' ? true : navigator.onLine);

  get lage(): NetzLage {
    return { zustand: this.zustand, online: this.online, satzkern: paketBereit('satzkern') };
  }
}

export const netz = new Netz();

function aktualisieren(): void {
  netz.zustand = zustandAus(zentralerAnschluss()?.dienst.verbindung);
}

speicherRegister.beiAenderung(aktualisieren);
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => (netz.online = true));
  window.addEventListener('offline', () => (netz.online = false));
}

/** Geht diese Handlung jetzt? Reaktiv in Svelte (liest den Zustand). */
export function machbar(aktion: NetzAktion): boolean {
  return machbarIn(netz.lage, aktion);
}
