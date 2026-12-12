/**
 * Seite, auf der ein Blatt beim nächsten Öffnen steht: Zurückblättern im Stapel kommt auf der letzten Seite
 * des vorigen Blatts an, ein Link mit `#Seite 3` auf der dritten. Wer das Blatt öffnet, setzt das Ziel; die Schreibseite
 * nimmt es beim Aufbau genau einmal. Ohne Ziel öffnet ein Blatt auf seiner ersten Seite.
 */
import type { RelPfad } from '../../ablage/schnittstelle';

/** Seitennummer ab 1 (über die Seitenzahl hinaus die letzte) oder die letzte Seite. */
export type Seitenziel = number | 'letzte';

let gemerkt: { pfad: RelPfad; ziel: Seitenziel } | null = null;

export function seitenzielSetzen(pfad: RelPfad, ziel: Seitenziel): void {
  gemerkt = { pfad, ziel };
}

/** Das Blatt öffnete nicht: Sein Ziel verfällt, damit es nicht beim nächsten Öffnen auf dieser Seite ankommt. */
export function seitenzielVerwerfen(pfad: RelPfad): void {
  if (gemerkt?.pfad === pfad) gemerkt = null;
}

/** Das Ziel für dieses Blatt, danach ist es verbraucht; ein Ziel für ein anderes Blatt verfällt. */
export function seitenzielNehmen(pfad: RelPfad): Seitenziel | undefined {
  const g = gemerkt;
  gemerkt = null;
  return g && g.pfad === pfad ? g.ziel : undefined;
}

/** Seite (0 die erste) zu einem Ziel bei `seiten` Seiten. */
export function seiteAusZiel(ziel: Seitenziel | undefined, seiten: number): number {
  if (ziel === undefined) return 0;
  if (ziel === 'letzte') return Math.max(0, seiten - 1);
  return Math.min(Math.max(0, seiten - 1), Math.max(0, Math.floor(ziel) - 1));
}
