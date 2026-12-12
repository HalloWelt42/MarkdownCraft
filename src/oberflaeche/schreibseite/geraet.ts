/**
 * Lesefassung der Schreibseite: Sie hängt am Gerät, nicht an der Fensterbreite. Ein Telefon hat keinen
 * Stift, und Finger zeichnen nie; ein Tablet im geteilten Bildschirm (schmales Fenster) behält den Stift.
 * Was ein Telefon ist, sagt `kern/geraet.ts`.
 */
import { geraetArt, geraetArtNach } from '../../kern/geraet';

export function telefonNach(g: { kurzeSeite: number; grob: boolean }): boolean {
  return geraetArtNach(g) === 'telefon';
}

export function istTelefon(): boolean {
  return geraetArt() === 'telefon';
}

/** Gibt es eine Maus oder ein Trackpad (dann wird "Mit Maus zeichnen" angeboten)? */
export function hatMaus(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(any-pointer: fine)').matches;
}
