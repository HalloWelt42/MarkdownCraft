/**
 * PNG der Seiten: Wahl der Auflösung, Pixelmaße, Namen der Bilder und die Auflösung im PNG selbst. Reine
 * Logik ohne Abhängigkeiten, damit Einstellungen und Dialog sie nutzen, ohne das ZIP-Paket zu laden.
 */

/** Was der Exportdialog aus dem fertigen PDF macht: das PDF selbst oder Bilder seiner Seiten. */
export const SEITEN_DATEITYPEN = ['pdf', 'png'] as const;
export type SeitenDateityp = (typeof SEITEN_DATEITYPEN)[number];

/** Wahl der Auflösung in dpi: Bildschirm, mittel, fein, Druck. */
export const PNG_AUFLOESUNGEN = [96, 150, 200, 300] as const;
export const PNG_AUFLOESUNG_VORGABE = 150;
/**
 * Grenzen einer Auflösung, die gespeichert sein kann. Darüber würde eine Seite so groß, dass Browser auf Tablet und
 * Telefon sie nicht mehr zeichnen (dort sind etwa 16 Millionen Pixel je Fläche die Grenze).
 */
export const PNG_AUFLOESUNG_GRENZEN = { min: 36, max: 300 } as const;

const PUNKT_JE_ZOLL = 72;
const MM_JE_ZOLL = 25.4;
const ZOLL_JE_METER = 1 / 0.0254;

/** Auflösung aus den Einstellungen mit gültigem Wert; Unbekanntes fällt auf die Vorgabe. */
export function aufloesungPruefen(dpi: unknown): number {
  const zahl = Number(dpi);
  return Number.isInteger(zahl) && zahl >= PNG_AUFLOESUNG_GRENZEN.min && zahl <= PNG_AUFLOESUNG_GRENZEN.max ? zahl : PNG_AUFLOESUNG_VORGABE;
}

/** Pixel eines Bilds von `breitePt` mal `hoehePt` Punkt (1/72 Zoll) bei `dpi`. */
export function pixelMasse(breitePt: number, hoehePt: number, dpi: number): { breite: number; hoehe: number } {
  const faktor = dpi / PUNKT_JE_ZOLL;
  return { breite: Math.max(1, Math.round(breitePt * faktor)), hoehe: Math.max(1, Math.round(hoehePt * faktor)) };
}

/** Pixel eines Blatts (Maße in Millimetern) bei `dpi`, für den Hinweis im Exportdialog. */
export function blattPixel(blatt: { breite: number; hoehe: number }, dpi: number): { breite: number; hoehe: number } {
  return pixelMasse((blatt.breite / MM_JE_ZOLL) * PUNKT_JE_ZOLL, (blatt.hoehe / MM_JE_ZOLL) * PUNKT_JE_ZOLL, dpi);
}

/** Namen der Bilder: eine Seite heißt wie das Dokument, mehrere bekommen eine Nummer mit gleich vielen Stellen. */
export function seitenbildNamen(stamm: string, seiten: number): string[] {
  if (seiten === 1) return [`${stamm}.png`];
  const stellen = String(seiten).length;
  return Array.from({ length: seiten }, (_, i) => `${stamm}-${String(i + 1).padStart(stellen, '0')}.png`);
}

// ---- Auflösung im PNG ----

let crcTafel: Uint32Array | null = null;

function crc32(daten: Uint8Array): number {
  if (!crcTafel) {
    crcTafel = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTafel[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (const byte of daten) c = crcTafel[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const SIGNATUR = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function abschnitt(art: string, inhalt: Uint8Array): Uint8Array {
  const teil = new Uint8Array(12 + inhalt.length);
  const sicht = new DataView(teil.buffer);
  sicht.setUint32(0, inhalt.length);
  for (let i = 0; i < 4; i++) teil[4 + i] = art.charCodeAt(i);
  teil.set(inhalt, 8);
  sicht.setUint32(8 + inhalt.length, crc32(teil.subarray(4, 8 + inhalt.length)));
  return teil;
}

/**
 * Setzt die Auflösung eines PNG (Abschnitt `pHYs` gleich nach dem Kopf, in Pixeln je Meter); ein vorhandener weicht.
 * Kein PNG: unverändert zurück.
 */
export function mitAufloesung(png: Uint8Array, dpi: number): Uint8Array {
  if (png.length < 33 || SIGNATUR.some((b, i) => png[i] !== b)) return png;
  const sicht = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const ppm = Math.round(dpi * ZOLL_JE_METER);
  const phys = new Uint8Array(9);
  new DataView(phys.buffer).setUint32(0, ppm);
  new DataView(phys.buffer).setUint32(4, ppm);
  phys[8] = 1;
  const teile: Uint8Array[] = [png.subarray(0, 8)];
  for (let ab = 8; ab + 12 <= png.length; ) {
    const laenge = sicht.getUint32(ab);
    const art = String.fromCharCode(...png.subarray(ab + 4, ab + 8));
    const ende = ab + 12 + laenge;
    if (art !== 'pHYs') teile.push(png.subarray(ab, ende));
    if (art === 'IHDR') teile.push(abschnitt('pHYs', phys));
    ab = ende;
  }
  const ergebnis = new Uint8Array(teile.reduce((s, t) => s + t.length, 0));
  let stelle = 0;
  for (const t of teile) {
    ergebnis.set(t, stelle);
    stelle += t.length;
  }
  return ergebnis;
}
