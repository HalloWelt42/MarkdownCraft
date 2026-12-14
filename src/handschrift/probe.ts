/**
 * Strichproben: ein kurzer Bogen, gezeichnet genau wie ein Strich des Stifts (`stilPfad`), für Leiste,
 * Stiftmenü und Lieblinge. Statt Punkten zeigt jede Breite so, wie sie auf dem Blatt aussieht.
 */
import { stilPfad, type StrichStil } from './geometrie';
import type { Punkt } from './modell';

/** Punkte eines Bogens in einem Kasten `breite` x `hoehe` (Blattpixel), mit Druck, der zur Mitte zunimmt. */
export function probePunkte(breite: number, hoehe: number, rand: number): Punkt[] {
  const n = 28;
  const innen = Math.max(1, breite - 2 * rand);
  const hub = Math.max(0, hoehe / 2 - rand);
  return Array.from({ length: n }, (_, i) => {
    const t = i / (n - 1);
    return {
      x: rand + t * innen,
      y: hoehe / 2 - Math.sin(t * Math.PI * 1.6 - 0.3) * hub,
      t: i * 12,
      druck: 0.35 + 0.5 * Math.sin(t * Math.PI),
      azimut: 0,
      hoehe: 1,
    };
  });
}

/**
 * Pfad einer Probe in einem Kasten der Größe `breite` x `hoehe` (Bildschirmpunkte). `massstab` rechnet Blattpixel in
 * Punkte um; der Rand hält die breiteste Stelle im Kasten.
 */
export function probePfad(stil: StrichStil, breite: number, hoehe: number, massstab: number): string {
  const b = breite / massstab;
  const h = hoehe / massstab;
  const rand = Math.min(h / 2, stil.staerke / 2 + 1);
  return stilPfad(probePunkte(b, h, rand), { ...stil, ohneDruck: false }, true);
}
