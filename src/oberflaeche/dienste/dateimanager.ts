/**
 * "Im Dateimanager zeigen": Die Schnittstelle meldet nur die Fähigkeit. Solange der Arbeitsbereich dafür
 * keine Methode im Vertrag hat, wird eine vorhandene Methode der Umsetzung genutzt (Tauri), sonst bleibt
 * der Eintrag verborgen.
 */
import type { Arbeitsbereich, RelPfad } from '../../ablage/schnittstelle';
import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';

type MitDateimanager = Arbeitsbereich & { imDateimanagerZeigen?: (pfad: RelPfad) => Promise<unknown> | void };

function bereich(): MitDateimanager | null {
  return arbeitsbereich.zustand.bereich as MitDateimanager | null;
}

export function kannImDateimanagerZeigen(): boolean {
  const b = bereich();
  return !!b?.faehigkeiten.imDateimanagerZeigen && typeof b.imDateimanagerZeigen === 'function';
}

export async function imDateimanagerZeigen(pfad: RelPfad): Promise<void> {
  if (kannImDateimanagerZeigen()) await bereich()?.imDateimanagerZeigen?.(pfad);
}
