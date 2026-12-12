/**
 * Hat die offene Seite Kommentare? Einzige Stelle für diese Regel: Markdown mit Pfad in einem Bereich mit
 * Ordner, der schreiben kann, mit Blöcken (nicht nur im Quelltext). Nicht in einem Entwurf ohne Ort und nicht in einer
 * einzelnen Datei: Dort gibt es keinen Ort für die Begleitdatei.
 */
import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
import { dokumente } from '../../kern/dokument.svelte';
import { einzelModus } from './modus';
import { sitzung } from './sitzung.svelte';

export function kommentareMoeglich(): boolean {
  const dok = dokumente.zustand.aktuell;
  const bereich = arbeitsbereich.zustand.bereich;
  if (!dok || dok.art !== 'markdown' || !dok.pfad || dok.nurQuelltext || sitzung.sonderansicht) return false;
  return !!bereich?.faehigkeiten.ordner && !!bereich.faehigkeiten.schreiben && !einzelModus(bereich);
}
