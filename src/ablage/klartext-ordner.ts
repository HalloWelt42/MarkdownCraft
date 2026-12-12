/**
 * Der Ordner, den MarkdownCraft in jedem Bereich für sich führt (`.klartext/`), und sein Papierkorb. Eigenes Modul, damit
 * Ablagen und die Regeln für Begleitdateien ihn teilen, ohne sich gegenseitig zu laden.
 */
import type { RelPfad } from './schnittstelle';
import { verbinden } from '../kern/pfade';

export const KLARTEXT_ORDNER = '.klartext';
export const PAPIERKORB_ORDNER = `${KLARTEXT_ORDNER}/papierkorb`;

/** Ordner im Papierkorb für einen Zeitpunkt, mit `nummer` > 0 ein weiterer daneben (`<stempel>-<nummer>`). */
export function papierkorbOrdner(jetzt: number, nummer: number): RelPfad {
  const stempel = new Date(jetzt).toISOString().replace(/[:.]/g, '-');
  return verbinden(PAPIERKORB_ORDNER, nummer === 0 ? stempel : `${stempel}-${nummer}`);
}
