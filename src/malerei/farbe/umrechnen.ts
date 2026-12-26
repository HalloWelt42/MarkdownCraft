/** Farben umrechnen: sRGB als Werte von 0 bis 1, HSV mit Farbton in Grad, Hex mit sechs Stellen. */
export interface Rgb {
  r: number;
  g: number;
  b: number;
}

export interface Hsv {
  /** Farbton 0 bis unter 360. */
  h: number;
  /** Sättigung 0 bis 1. */
  s: number;
  /** Helligkeit 0 bis 1. */
  v: number;
}

export const begrenzt = (w: number, min = 0, max = 1): number => (w < min ? min : w > max ? max : w);

/** Farbton in den Bereich 0 bis unter 360. */
export const farbton = (grad: number): number => ((grad % 360) + 360) % 360;

export function rgbZuHsv({ r, g, b }: Rgb): Hsv {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
  }
  return { h: farbton(h * 60), s: max > 0 ? d / max : 0, v: max };
}

export function hsvZuRgb({ h, s, v }: Hsv): Rgb {
  const f = (n: number) => {
    const k = (n + farbton(h) / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return { r: f(5), g: f(3), b: f(1) };
}

/** `#rrggbb`. */
export function hexAus({ r, g, b }: Rgb): string {
  const teil = (w: number) => Math.round(begrenzt(w) * 255).toString(16).padStart(2, '0');
  return `#${teil(r)}${teil(g)}${teil(b)}`;
}

/** Liest `#rrggbb`, `rrggbb` und die kurze Form `#rgb`; sonst null. */
export function rgbAusHex(text: unknown): Rgb | null {
  if (typeof text !== 'string') return null;
  let t = text.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(t)) t = [...t].map((c) => c + c).join('');
  if (!/^[0-9a-f]{6}$/i.test(t)) return null;
  const n = parseInt(t, 16);
  return { r: (n >> 16) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255 };
}

/** Schreibweise mit sechs Stellen in Kleinbuchstaben; null, wenn es keine Farbe ist. */
export function hexNormal(text: unknown): string | null {
  const rgb = rgbAusHex(text);
  return rgb ? hexAus(rgb) : null;
}

/** Wie `rgbAusHex`, Schwarz statt null. */
export const rgbVon = (hex: string): Rgb => rgbAusHex(hex) ?? { r: 0, g: 0, b: 0 };

export const linear = (w: number): number => (w <= 0.04045 ? w / 12.92 : ((w + 0.055) / 1.055) ** 2.4);
export const gamma = (w: number): number => (w <= 0.0031308 ? w * 12.92 : 1.055 * Math.max(w, 0) ** (1 / 2.4) - 0.055);

/** Helligkeit nach dem Auge, 0 bis 1 (aus linearen Anteilen). */
export const leuchtdichte = ({ r, g, b }: Rgb): number => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
