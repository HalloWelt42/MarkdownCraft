/** Farbpaletten: eingebaute mit Namen in den Texten, eigene mit frei gewähltem Namen. */
import { neueKennung } from '../../handschrift/modell';
import { hexNormal } from './umrechnen';

export interface Palette {
  id: string;
  name?: string;
  farben: string[];
}

/** So viele Farben fasst eine Palette. */
export const PALETTE_HOECHSTENS = 60;

const p = (id: string, farben: string): Palette => ({ id, farben: farben.split(' ').map((f) => `#${f}`) });

export const PALETTEN: readonly Palette[] = [
  p('malkasten', 'ffffff f6e27a f7c600 f39a12 e8611a d62f26 a5172c 7a1d4f d9528f 8c4aa8 4b3a94 2440a0 1e6fd0 2fa4dc 7fcfe0 12877f 1d7a45 5faa3a b0c93c d8b98a b5793f 7d4a26 4a2c1d 8f8f8f 4a4a4d 151517'),
  p('haut', 'fff1e6 fbe0cf f5cdb4 ecb899 e0a27f d08b66 b9734f 9d5c3d 81472e 653523 4a261a 321912 f2b8a8 df8d80 c06a62 8f4646 f7d9b8 d9a878 a87a52 6d4a34'),
  p('wald', 'eef2dc cfdcae a8c07a 7fa04f 5b8038 3f6430 2a4a2a 1a3324 c9b48a 9c7f52 6e5436 47341f d8c23e b5762c 6f8f86 344f4e'),
  p('meer', 'f3fbfa d2f0ee a3dfe0 65c5cf 2ea3b9 14809f 0d5f83 0b4367 0c2b4a f4e3c1 e2c391 ff9b7a f2674f 7fd3b2 2f8f7f 1b2030'),
  p('abendrot', 'fff3d6 ffdf9e ffc266 ff9d4d fb7449 ea4d50 c9335f 9c2a6c 6d2a72 46296b 2b2355 171a3a ffb6a3 f7859a b86fb0 7a6bc0'),
  p('blueten', 'fff5f7 ffdbe5 ffb5cb fb87ab ec5a8c cf3a77 a4286b f6c9f0 d893e0 a96bd0 7a4fb8 ffe07a ffc145 9ccf7c 5aa865 2f7550'),
  p('erden', 'f7efe2 ead8bd d9bd93 c49c68 a97b46 8c5f33 6f4628 52321f c5563a a03c2a 7a2a22 d9a03c b88020 7c7a4a 5a5a3a 2f2a24'),
  p('pastell', 'ffd6d6 ffe1c9 fff3c4 e4f5c9 c9f0d6 c4eef0 c9e2fb d3d4fb e8d2f8 fbd2ec f7ecdf e4e0da c4c8d4 a9b8c9 b9a7c9 d9a9b4'),
  p('nacht', '05070f 0b1224 13203e 1d3260 2b4a86 4169a8 6c92c8 a3bfe0 dbe7f5 fff4c2 ffd873 f0a848 3a2458 5c3a80 8a5aa8 233a3f'),
  p('herbst', 'fbeccb f4cf87 eaa93e d9822b c05f22 9c421d 73301a 4c2215 b8322b 861f28 8a8a34 5f6a2c 3d4a26 c79a6b 8f6f58 33251f'),
  p('winter', 'ffffff eef4f8 d8e5ee b9d0e0 93b5cb 6d97b3 4b7694 335a76 213f57 14283a e9e3ee c7bcd6 9a8db5 c9574f 8a9a92 4f635d'),
  p('leuchtfarben', 'ff2d6f ff4fd8 c63cff 7a3cff 3c5bff 1e9bff 00d9ff 00f5c8 2bff7a b6ff2b f7ff2b ffd21e ff8a1e ff4a1e ffffff 0c0c14'),
  p('grautoene', 'ffffff ececeb d6d5d3 bdbbb8 a3a09c 88857f 6d6a64 54514c 3b3936 242321 121211 f0f2f5 cdd3da a1aab5 727d8a 4a5460 2b323b'),
  p('plakat', 'f4e9d8 e6d2b0 e3b23c d9742b c8402f 8f2a2a 2f6f6a 1e4d55 16303f 7fa99b b9c4a3 e8a598 6b4a4a 3a3335 d0c7b8 201c1d'),
  p('himmel', 'f6fbff dcedfb b7daf5 8dc3ee 5fa7e2 3a88cf 2368b0 184b86 fdf0e0 fbd9bd f5b89a e89392 b98bb0 8a8ec0 d5d9e4 a6afc4'),
  p('obst', 'fff2a8 ffd93b ffb01f ff8420 f4512c d92b38 a81c43 6b1846 c9e265 8fc63d 4f9a3a 2a6b3a f7a9b8 e8608a 6a3d86 35204f'),
  p('metall', 'fff6d8 f3dc93 d9b34a b0842c 7c5a1e 4a3614 f5f7f9 cfd6dc 9aa5af 67727d 3c454e 1c2228 f2d1bd d29a7c a0664c 5f3a2c'),
];

const NACH_ID = new Map(PALETTEN.map((x) => [x.id, x]));
export const paletteFinden = (id: string, eigene: readonly Palette[]): Palette | undefined => eigene.find((x) => x.id === id) ?? NACH_ID.get(id);
export const istEingebaut = (id: string): boolean => NACH_ID.has(id);

export const neuePalette = (name: string, farben: readonly string[] = []): Palette => ({ id: neueKennung('palette'), name, farben: [...farben] });

export function paletteLesen(roh: unknown): Palette | null {
  if (!roh || typeof roh !== 'object') return null;
  const o = roh as Record<string, unknown>;
  if (typeof o.id !== 'string' || !o.id || !Array.isArray(o.farben)) return null;
  const farben = o.farben.map(hexNormal).filter((f): f is string => !!f).slice(0, PALETTE_HOECHSTENS);
  const name = typeof o.name === 'string' && o.name.trim() ? { name: o.name.trim().slice(0, 60) } : {};
  return { id: o.id, ...name, farben };
}

/**
 * Wichtigste Farben eines Bildes (RGBA, 8 Bit): teilt die Farben immer dort, wo der Fehler am größten ist (Median Cut
 * nach Fläche und Spannweite). Sortiert von hell nach dunkel.
 */
export function farbenAusBild(daten: Uint8ClampedArray | Uint8Array, anzahl = 16): string[] {
  const pixel: [number, number, number][] = [];
  const schritt = Math.max(1, Math.floor(daten.length / 4 / 20_000));
  for (let i = 0; i < daten.length; i += 4 * schritt) if (daten[i + 3] > 127) pixel.push([daten[i], daten[i + 1], daten[i + 2]]);
  if (!pixel.length) return [];
  const spanne = (k: [number, number, number][]) =>
    ([0, 1, 2] as const).map((c) => {
      let min = 255;
      let max = 0;
      for (const x of k) {
        if (x[c] < min) min = x[c];
        if (x[c] > max) max = x[c];
      }
      return max - min;
    });
  const kaesten = [pixel];
  while (kaesten.length < anzahl) {
    let beste = -1;
    let wert = 0;
    kaesten.forEach((k, i) => {
      const w = Math.max(...spanne(k)) * Math.sqrt(k.length);
      if (k.length > 1 && w > wert) [wert, beste] = [w, i];
    });
    if (beste < 0) break;
    const k = kaesten[beste];
    const s = spanne(k);
    const c = s.indexOf(Math.max(...s));
    k.sort((a, b) => a[c] - b[c]);
    kaesten.splice(beste, 1, k.slice(0, k.length >> 1), k.slice(k.length >> 1));
  }
  const mittel = kaesten.map((k) => k.reduce((s, x) => [s[0] + x[0], s[1] + x[1], s[2] + x[2]], [0, 0, 0]).map((w) => Math.round(w / k.length)));
  mittel.sort((a, b) => b[0] * 0.3 + b[1] * 0.59 + b[2] * 0.11 - (a[0] * 0.3 + a[1] * 0.59 + a[2] * 0.11));
  return [...new Set(mittel.map(([r, g, b]) => `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`))];
}
