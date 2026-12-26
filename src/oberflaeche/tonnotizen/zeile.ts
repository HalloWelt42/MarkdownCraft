/** Was unter dem Namen einer Tonnotiz steht: Fortschritt, Anfang des Textes oder dass er noch fehlt. */
import { TEXTE_TON as T } from '../../texte/tonnotizen';
import type { Tonnotiz } from '../../tonnotizen/modell';

export function unterzeile(n: Tonnotiz): string {
  if (n.arbeit) return n.arbeit.fortschritt === null ? T.schreibtMit : T.schreibtMitStand(Math.floor(n.arbeit.fortschritt * 100));
  return n.anfang || (n.mitText ? T.keineSprache : T.ohneText);
}

export const notizSymbol = (n: Tonnotiz) => (n.art === 'text' ? 'fa-solid fa-align-left' : n.art === 'video' ? 'fa-solid fa-film' : 'fa-solid fa-microphone');
