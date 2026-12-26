/**
 * Ebenengruppen: Eine Ebene nennt ihre Gruppe, die Gruppe trägt Namen und Sichtbarkeit. Die Ebenen einer
 * Gruppe liegen im Stapel immer beieinander; darum kümmern sich diese Funktionen. Gruppen liegen nie ineinander.
 */
import { neueKennung } from '../handschrift/modell';
import type { Bild, Ebene } from './modell';

export interface Gruppe {
  id: string;
  name: string;
  sichtbar: boolean;
  /** Zugeklappt zeigt die Liste nur die Zeile der Gruppe. */
  zu: boolean;
}
interface Glied {
  id: string;
  gruppe: string | null;
}

export const gruppeNeu = (name: string): Gruppe => ({ id: neueKennung('gruppe'), name, sichtbar: true, zu: false });

export function gruppenLesen(roh: unknown): Gruppe[] {
  const da = new Set<string>();
  return (Array.isArray(roh) ? roh : []).flatMap((g: Partial<Gruppe> | null): Gruppe[] => {
    if (!g || typeof g !== 'object' || typeof g.id !== 'string' || !g.id || da.has(g.id)) return [];
    da.add(g.id);
    return [{ id: g.id, name: typeof g.name === 'string' && g.name.trim() ? g.name.trim().slice(0, 80) : '?', sichtbar: g.sichtbar !== false, zu: g.zu === true }];
  });
}

export const gruppeVon = (b: { gruppen: readonly Gruppe[] }, e: Glied): Gruppe | undefined => (e.gruppe ? b.gruppen.find((g) => g.id === e.gruppe) : undefined);
/** Zu sehen ist eine Ebene nur, wenn auch ihre Gruppe eingeblendet ist. */
export const istSichtbar = (b: { gruppen: readonly Gruppe[] }, e: Glied & { sichtbar: boolean }): boolean => e.sichtbar && gruppeVon(b, e)?.sichtbar !== false;

function letzte<T>(liste: readonly T[], passt: (x: T) => boolean): number {
  for (let i = liste.length - 1; i >= 0; i--) if (passt(liste[i])) return i;
  return -1;
}

/** Holt verstreute Ebenen einer Gruppe unter deren oberste; dieselbe Liste, wenn alles beieinander liegt. */
export function gruppenSammeln<T extends Glied>(ebenen: T[]): T[] {
  const verstreut = ebenen.some((e, i) => e.gruppe && i > 0 && ebenen[i - 1].gruppe !== e.gruppe && ebenen.slice(0, i).some((x) => x.gruppe === e.gruppe));
  if (!verstreut) return ebenen;
  return ebenen.flatMap((e, i) => {
    if (!e.gruppe) return [e];
    return letzte(ebenen, (x) => x.gruppe === e.gruppe) === i ? ebenen.filter((x) => x.gruppe === e.gruppe) : [];
  });
}

/** Die Ebene nimmt Platz und Gruppe einer anderen ein. */
export function aufEbene<T extends Glied>(ebenen: readonly T[], id: string, ziel: string): T[] {
  const [von, nach] = [ebenen.findIndex((e) => e.id === id), ebenen.findIndex((e) => e.id === ziel)];
  if (von < 0 || nach < 0) return [...ebenen];
  const ohne = ebenen.filter((e) => e.id !== id);
  ohne.splice(nach, 0, { ...ebenen[von], gruppe: ebenen[nach].gruppe });
  return ohne;
}
/** Die Ebene kommt als oberste in die Gruppe. */
export function inGruppe<T extends Glied>(ebenen: readonly T[], id: string, gruppe: string): T[] {
  const e = ebenen.find((x) => x.id === id);
  const ohne = ebenen.filter((x) => x.id !== id);
  const oben = letzte(ohne, (x) => x.gruppe === gruppe);
  if (!e || oben < 0) return [...ebenen];
  ohne.splice(oben + 1, 0, { ...e, gruppe });
  return ohne;
}
/** Die Ebene verlässt ihre Gruppe und liegt danach direkt darüber. */
export function ausGruppe<T extends Glied>(ebenen: readonly T[], id: string): T[] {
  const e = ebenen.find((x) => x.id === id);
  if (!e?.gruppe) return [...ebenen];
  const ohne = ebenen.filter((x) => x.id !== id);
  const oben = letzte(ohne, (x) => x.gruppe === e.gruppe);
  ohne.splice(oben < 0 ? ebenen.indexOf(e) : oben + 1, 0, { ...e, gruppe: null });
  return ohne;
}
/** Ein Block (Gruppe oder einzelne Ebene) wechselt auf die andere Seite eines anderen Blocks. */
export function blockTauschen<T extends Glied>(ebenen: readonly T[], block: (e: T) => boolean, ziel: (e: T) => boolean): T[] {
  const [mit, ohne] = [ebenen.filter(block), ebenen.filter((e) => !block(e))];
  if (!mit.length || !ohne.some(ziel)) return [...ebenen];
  const hoch = ebenen.findIndex(block) < ebenen.findIndex(ziel);
  ohne.splice(hoch ? letzte(ohne, ziel) + 1 : ohne.findIndex(ziel), 0, ...mit);
  return ohne;
}

type Stapel = Pick<Bild, 'ebenen' | 'gruppen' | 'aktiv'>;
const ueberAktiver = (b: Stapel): Ebene[] => b.ebenen.slice(b.ebenen.findIndex((e) => e.id === b.aktiv) + 1).filter((e) => istSichtbar(b, e));
/** Konstruktion für neue Figuren: nur eine über der gewählten Ebene. Eine darunter läge verdeckt. */
export const konstruktionUeber = (b: Stapel): Ebene | undefined => ueberAktiver(b).filter((e) => e.zeichnung && !e.gesperrt).at(-1);
/** Gemalte Ebenen über der gewählten, die deckend genug sind, um sie zu verstecken; die oberste zuerst. */
export const deckendUeber = (b: Stapel): Ebene[] =>
  ueberAktiver(b).filter((e) => !e.zeichnung && !e.maske && !e.schnitt && e.modus === 'normal' && e.deckkraft > 0.9).reverse();
