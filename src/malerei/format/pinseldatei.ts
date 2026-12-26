/** Pinsel als Datei zum Weitergeben: `<Name>.pinsel.json`, alle Werte samt eigener Spitze. */
import { neueKennung } from '../../handschrift/modell';
import { pinselLesen, type Pinsel } from '../pinsel/modell';

export const PINSEL_ENDUNG = '.pinsel.json';

export const pinselSchreiben = (p: Pinsel, name: string): string => `${JSON.stringify({ fassung: 1, art: 'pinsel', pinsel: { ...p, name } }, null, 2)}\n`;

/** Pinsel aus einer Datei, mit neuer Kennung unter den eigenen; null, wenn die Datei keinen enthält. */
export function pinselAusDatei(text: string): Pinsel | null {
  try {
    const o = JSON.parse(text) as { art?: unknown; pinsel?: Record<string, unknown> } | null;
    const p = o?.art === 'pinsel' ? pinselLesen({ ...o.pinsel, id: neueKennung('pinsel') }) : null;
    return p?.name ? { ...p, familie: 'eigene' } : null;
  } catch {
    return null;
  }
}
