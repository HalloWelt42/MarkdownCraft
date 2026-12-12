/**
 * Art des Geräts: Telefon, Tablet oder Rechner. Sie hängt am Gerät, nicht an der Fensterbreite: Ein Tablet im geteilten
 * Bildschirm (schmales Fenster) bleibt ein Tablet. Telefon und Tablet haben einen Finger als hauptsächlichen Zeiger;
 * beim Telefon ist die kurze Seite des Bildschirms unter `TELEFON_BIS` CSS-Pixeln. iPadOS gibt sich als Mac aus, der
 * Zeiger verrät es trotzdem.
 */
export type GeraetArt = 'telefon' | 'tablet' | 'rechner';

export const TELEFON_BIS = 600;

export function geraetArtNach(g: { kurzeSeite: number; grob: boolean }): GeraetArt {
  if (!g.grob || g.kurzeSeite <= 0) return 'rechner';
  return g.kurzeSeite < TELEFON_BIS ? 'telefon' : 'tablet';
}

export function geraetArt(): GeraetArt {
  if (typeof window === 'undefined' || typeof screen === 'undefined') return 'rechner';
  const grob = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  return geraetArtNach({ kurzeSeite: Math.min(screen.width, screen.height), grob });
}
