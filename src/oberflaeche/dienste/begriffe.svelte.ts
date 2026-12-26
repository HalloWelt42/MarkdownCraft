/**
 * Anbindung der Hülle an die Begriffe: der Dienst aus `kern/begriffe.svelte.ts`, die Auflösung von
 * Wiki-Zielen und ein Stand, an dem abgeleitete Anzeigen neu rechnen.
 */
import type { BegriffeDienst, LinkZiel } from '../../kern/vertrag';
import type { RelPfad } from '../../ablage/schnittstelle';
import { begriffe } from '../../kern/begriffe.svelte';

export const begriffeDienst: BegriffeDienst = begriffe;

/** Steigt bei jeder Änderung der Begriffe, damit abgeleitete Anzeigen neu rechnen. */
export const begriffeStand = $state({ n: 0 });
begriffeDienst.beiAenderung(() => begriffeStand.n++);

/**
 * Wiki-Ziel auflösen: Begriffe samt Varianten, dann Seitentitel, dann Pfad (FORMAT.md). `von` ist die Seite, auf der
 * der Link steht: Begriffe ihrer Mappen gelten zuerst.
 */
export function zielAufloesen(ziel: string, von?: RelPfad): LinkZiel {
  return begriffeDienst.aufloesen(ziel, von);
}
