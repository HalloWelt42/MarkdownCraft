/**
 * "Ausprobieren" an jedem Beispiel der Hilfe: öffnet das Markdown des Beispiels als neues Dokument ohne Ort,
 * wie "Neues Dokument" auf der Startseite. Unverändert bleibt nichts zurück; ab der ersten Änderung sichert es sich im
 * Browser bzw. in der App, einen Ort gibt "Speichern unter". Die Hilfe tritt dabei zurück.
 */
import { T } from '../../texte/huelle';
import { neuesDokument, speicherOrte, type DokumentVorlage } from '../start/oeffnen';
import { hilfeSchliessen } from './zustand.svelte';
import type { HilfeBeispiel } from './logik';

/** Nur anbieten, wo ein Entwurf sich auch speichern lässt (dieselbe Regel wie "Neues Dokument"). */
export function ausprobierenMoeglich(): boolean {
  return speicherOrte().length > 0;
}

export function beispielVorlage(beispiel: HilfeBeispiel): DokumentVorlage {
  return { titel: T.hilfe.beispielTitel(beispiel.abschnitt), text: beispiel.markdown };
}

/** Öffnet das Beispiel als Entwurf; false, wenn der bisherige Bereich offen bleibt (Nachfrage abgelehnt). */
export async function beispielAusprobieren(beispiel: HilfeBeispiel): Promise<boolean> {
  const offen = await neuesDokument('markdown', beispielVorlage(beispiel));
  if (offen) hilfeSchliessen();
  return offen;
}
