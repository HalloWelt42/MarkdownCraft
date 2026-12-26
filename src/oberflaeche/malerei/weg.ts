/** Meldung, nachdem Eigenes verschwunden oder Mitgeliefertes zurückgesetzt ist, mit dem Weg zurück. */
import { M } from '../../texte/malerei';
import { melden } from '../zustand/meldungen.svelte';

export function wegMelden(name: string, zurueckgesetzt: boolean, zurueck: () => void): void {
  melden((zurueckgesetzt ? M.zurueckgesetzt : M.vorlagen.entfernt)(name), 'info', { titel: M.bausteine.zurueck, ausfuehren: zurueck });
}
