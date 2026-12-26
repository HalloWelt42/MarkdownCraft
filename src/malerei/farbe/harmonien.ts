/** Farbharmonien: Farbtöne im festen Abstand zur gewählten Farbe. */
import { farbton, hexAus, hsvZuRgb, rgbVon, rgbZuHsv, type Hsv } from './umrechnen';

export const HARMONIEN = {
  komplementaer: [0, 180],
  geteilt: [0, 150, 210],
  aehnlich: [0, -30, 30],
  dreiklang: [0, 120, 240],
  vierklang: [0, 90, 180, 270],
  rechteck: [0, 60, 180, 240],
} as const;
export type Harmonie = keyof typeof HARMONIEN;
export const HARMONIE_NAMEN = Object.keys(HARMONIEN) as Harmonie[];

export function harmonie(farbe: Hsv, art: Harmonie): Hsv[] {
  return HARMONIEN[art].map((d) => ({ ...farbe, h: farbton(farbe.h + d) }));
}

/** Abstufungen einer Farbe von hell nach dunkel; der Farbton wandert wie bei Licht und Schatten leicht mit. */
export function abstufungen(hex: string, anzahl = 7): string[] {
  const f = rgbZuHsv(rgbVon(hex));
  return Array.from({ length: anzahl }, (_, i) => {
    const t = i / (anzahl - 1);
    // Zum Licht hin Richtung Gelb (60 Grad), zum Schatten Richtung Blau (240 Grad).
    const ziel = t < 0.5 ? 60 : 240;
    const weg = Math.abs(t - 0.5) * 2;
    const d = ((ziel - f.h + 540) % 360) - 180;
    const h = f.h + (f.s > 0.05 ? Math.sign(d) * Math.min(Math.abs(d), 18) * weg : 0);
    const v = t < 0.5 ? f.v + (0.98 - f.v) * weg * 0.85 : f.v * (1 - weg * 0.72);
    const s = t < 0.5 ? f.s * (1 - weg * 0.7) : Math.min(1, f.s * (1 + weg * 0.15));
    return hexAus(hsvZuRgb({ h, s, v }));
  });
}
