/** Namen und Zeichen der Malfläche: Eigenes heißt, wie der Nutzer es nennt, Mitgeliefertes nach den Texten. */
import type { Arbeitsplatz } from '../../malerei/arbeitsplatz';
import type { FingerRolle } from '../../malerei/eingabe/gesten';
import type { Palette } from '../../malerei/farbe/paletten';
import { STELLEN, type Massstab } from '../../malerei/konstruktion/masse';
import type { KombiWeise } from '../../malerei/konstruktion/modell';
import type { Pinsel } from '../../malerei/pinsel/modell';
import { zahl } from '../../sprachen/format';
import { M } from '../../texte/malerei';

export const pinselName = (p: Pick<Pinsel, 'id' | 'name'>): string => p.name ?? M.pinselNamen[p.id] ?? p.id;
export const palettenName = (p: Palette): string => p.name ?? M.paletten[p.id] ?? p.id;
export const platzName = (a: Pick<Arbeitsplatz, 'id' | 'name'>): string => a.name ?? M.arbeitsplaetze[a.id] ?? a.id;
export const prozent = (w: number): string => `${Math.round(w * 100)} %`;

/** Länge auf dem Blatt in der Einheit der Konstruktion, etwa "52,3 mm". */
export const laengeText = (px: number, m: Massstab): string => `${zahl(px / m.px, { maximumFractionDigits: STELLEN[m.einheit] })} ${m.einheit}`;

/** Fläche in der Einheit der Konstruktion, etwa "12,5 cm²". */
export const flaecheText = (px: number, m: Massstab): string => `${zahl(px / m.px ** 2, { maximumFractionDigits: STELLEN[m.einheit] })} ${m.einheit}²`;
export const gradText = (w: number): string => `${zahl(w, { maximumFractionDigits: 1 })}°`;

export const KOMBI_SYMBOL: Record<KombiWeise, string> = { vereinen: 'fa-solid fa-plus', abziehen: 'fa-solid fa-minus', schneiden: 'fa-solid fa-circle-half-stroke', ausschliessen: 'fa-solid fa-xmark' };

export const FINGER_SYMBOL: Record<FingerRolle, string> = {
  bewegen: 'fa-solid fa-up-down-left-right',
  wischen: 'fa-solid fa-hand-sparkles',
  malen: 'fa-solid fa-paintbrush',
  radieren: 'fa-solid fa-eraser',
  pipette: 'fa-solid fa-eye-dropper',
  aus: 'fa-solid fa-ban',
};
