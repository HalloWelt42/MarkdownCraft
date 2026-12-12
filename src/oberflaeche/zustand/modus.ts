/**
 * Einzeldatei-Modus: ein Dokument ohne Seitenbaum, also ein Bereich ohne Ordner (auch ein neues Dokument
 * ohne Ort). Dort gibt es keine Seitenleiste, der schlanke Kopf der Datei reicht. Einzige Stelle für diese Regel.
 */
import type { Arbeitsbereich } from '../../ablage/schnittstelle';
import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';

export function einzelModus(bereich: Arbeitsbereich | null = arbeitsbereich.zustand.bereich): boolean {
  return !!bereich && !bereich.faehigkeiten.ordner;
}
