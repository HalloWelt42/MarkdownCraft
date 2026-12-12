/**
 * Handlungen für die Ablage: Alle Schritte einer Handlung tragen dieselbe Kennung. Eine Ablage, die Umbauten
 * vormerkt, fasst sie darüber zusammen; mit `neu` beim Schreiben heißt sie: Hier entsteht eine neue Seite.
 */
import type { Vorgang, VorgangsArt } from '../ablage/schnittstelle';

export function neuerVorgang(art: VorgangsArt, titel: string, ziel?: string): Vorgang {
  return { id: neueKennung(), art, titel, ...(ziel !== undefined ? { ziel } : {}) };
}

function neueKennung(): string {
  const c = globalThis.crypto;
  if (typeof c?.randomUUID === 'function') return c.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}
