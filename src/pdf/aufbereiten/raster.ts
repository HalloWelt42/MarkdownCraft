/**
 * Rasterbilder: Format und Pixelmaße aus dem Dateikopf, ohne das Bild zu dekodieren. Der Satz kennt PNG, JPEG,
 * GIF und WebP; alles andere (HEIC vom iPhone, AVIF, BMP) wandelt die Aufbereitung vorher um.
 */

export type Rasterformat = 'png' | 'jpg' | 'gif' | 'webp';

export interface RasterKopf {
  format: Rasterformat;
  breite: number | null;
}

function ascii(daten: Uint8Array, von: number, laenge: number): string {
  return String.fromCharCode(...daten.subarray(von, von + laenge));
}

function jpegBreite(daten: Uint8Array): number | null {
  let i = 2;
  while (i + 9 < daten.length) {
    if (daten[i] !== 0xff) return null;
    const marke = daten[i + 1];
    const laenge = (daten[i + 2] << 8) | daten[i + 3];
    // SOF0 bis SOF15 ohne DHT (C4), JPG (C8) und DAC (CC) tragen die Maße.
    if (marke >= 0xc0 && marke <= 0xcf && marke !== 0xc4 && marke !== 0xc8 && marke !== 0xcc) {
      return (daten[i + 7] << 8) | daten[i + 8];
    }
    i += 2 + laenge;
  }
  return null;
}

function webpBreite(daten: Uint8Array): number | null {
  const art = ascii(daten, 12, 4);
  if (art === 'VP8X') return 1 + (daten[24] | (daten[25] << 8) | (daten[26] << 16));
  if (art === 'VP8L') return 1 + (daten[21] | ((daten[22] & 0x3f) << 8));
  if (art === 'VP8 ') return (daten[26] | (daten[27] << 8)) & 0x3fff;
  return null;
}

/** Format und Breite in Pixeln; null, wenn der Satz das Format nicht kennt. */
export function rasterKopf(daten: Uint8Array): RasterKopf | null {
  if (daten.length < 32) return null;
  if (daten[0] === 0x89 && ascii(daten, 1, 3) === 'PNG') {
    return { format: 'png', breite: ((daten[16] << 24) | (daten[17] << 16) | (daten[18] << 8) | daten[19]) >>> 0 };
  }
  if (daten[0] === 0xff && daten[1] === 0xd8) return { format: 'jpg', breite: jpegBreite(daten) };
  if (ascii(daten, 0, 4) === 'GIF8') return { format: 'gif', breite: daten[6] | (daten[7] << 8) };
  if (ascii(daten, 0, 4) === 'RIFF' && ascii(daten, 8, 4) === 'WEBP') return { format: 'webp', breite: webpBreite(daten) };
  return null;
}

/** Inhalt einer `data:`-Adresse; null, wenn sie nicht lesbar ist. */
export function datenAdresse(adresse: string): Uint8Array | null {
  const treffer = /^data:[^,]*?(;base64)?,(.*)$/s.exec(adresse);
  if (!treffer) return null;
  try {
    if (!treffer[1]) return new TextEncoder().encode(decodeURIComponent(treffer[2]));
    const roh = atob(treffer[2]);
    return Uint8Array.from(roh, (z) => z.charCodeAt(0));
  } catch {
    return null;
  }
}
