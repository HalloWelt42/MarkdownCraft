/** Auflösung im JPEG: Der JFIF-Kopf trägt sie, damit andere Programme das Bild in seiner wirklichen Größe drucken. */

const JFIF = [0x4a, 0x46, 0x49, 0x46, 0x00];

/** Setzt die Auflösung in Pixeln je Zoll. Ohne JFIF-Kopf am Anfang bleibt die Datei, wie sie ist. */
export function jpegMitAufloesung(jpeg: Uint8Array, dpi: number): Uint8Array {
  const kopf = jpeg.length > 20 && jpeg[0] === 0xff && jpeg[1] === 0xd8 && jpeg[2] === 0xff && jpeg[3] === 0xe0 && JFIF.every((b, i) => jpeg[6 + i] === b);
  if (!kopf) return jpeg;
  const neu = jpeg.slice();
  const sicht = new DataView(neu.buffer);
  neu[13] = 1; // Pixel je Zoll
  const wert = Math.min(0xffff, Math.max(1, Math.round(dpi)));
  sicht.setUint16(14, wert);
  sicht.setUint16(16, wert);
  return neu;
}
