/**
 * Bilder der Scanmappe im Browser umrechnen: verkleinern, Farbe, Graustufen oder Schwarzweiß, Format und
 * Kompression; dazu Drehen. Alles läuft auf dem Gerät, ohne Dienst. Die Regeln (Stufen, Maße, Schwelle) stehen in
 * `qualitaet.ts`.
 */
import { grauwert, MEDIENTYP, otsuSchwelle, zielMass, type BildFormat, type QualitaetsWahl } from './qualitaet';

export interface Bild {
  blob: Blob;
  breite: number;
  hoehe: number;
}

/** Leinwand für die Arbeit: ohne Dokument (Worker) die freie, sonst eine des Dokuments. */
type Leinwand = OffscreenCanvas | HTMLCanvasElement;

function leinwand(breite: number, hoehe: number): Leinwand {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(breite, hoehe);
  const c = document.createElement('canvas');
  c.width = breite;
  c.height = hoehe;
  return c;
}

function zeichenflaeche(c: Leinwand): OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D {
  const ctx = c.getContext('2d', { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null;
  if (!ctx) throw new Error('Keine Zeichenfläche');
  return ctx;
}

async function alsBlob(c: Leinwand, format: BildFormat, qualitaet: number): Promise<Blob> {
  const typ = MEDIENTYP[format];
  const q = format === 'png' ? undefined : qualitaet / 100;
  if ('convertToBlob' in c) return c.convertToBlob({ type: typ, quality: q });
  return new Promise((ja, nein) => c.toBlob((b) => (b ? ja(b) : nein(new Error('Bild nicht erzeugt'))), typ, q));
}

/** Bild öffnen; Fotos der Kamera stehen nach ihrer Lageangabe aufrecht. */
export function bildOeffnen(blob: Blob): Promise<ImageBitmap> {
  return createImageBitmap(blob, { imageOrientation: 'from-image' });
}

/** Maß eines Bilds in Pixeln. */
export async function bildMass(blob: Blob): Promise<{ breite: number; hoehe: number }> {
  const b = await bildOeffnen(blob);
  const mass = { breite: b.width, hoehe: b.height };
  b.close();
  return mass;
}

/** Rechnet ein Bild nach der Wahl um: Maß, Farbe, Format, Kompression. */
export async function umrechnen(blob: Blob, wahl: QualitaetsWahl): Promise<Bild> {
  const quelle = await bildOeffnen(blob);
  try {
    const { breite, hoehe } = zielMass(quelle.width, quelle.height, wahl.dpi);
    const c = leinwand(breite, hoehe);
    const ctx = zeichenflaeche(c);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    // JPEG kennt keine Durchsicht: weißer Grund statt Schwarz hinter durchsichtigen Stellen.
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, breite, hoehe);
    ctx.drawImage(quelle, 0, 0, breite, hoehe);
    if (wahl.farbe !== 'farbe') farbeWandeln(ctx, breite, hoehe, wahl.farbe);
    return { blob: await alsBlob(c, wahl.format, wahl.qualitaet), breite, hoehe };
  } finally {
    quelle.close();
  }
}

function farbeWandeln(ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D, breite: number, hoehe: number, farbe: 'grau' | 'sw'): void {
  const daten = ctx.getImageData(0, 0, breite, hoehe);
  const p = daten.data;
  const verteilung = new Uint32Array(256);
  for (let i = 0; i < p.length; i += 4) {
    const g = grauwert(p[i], p[i + 1], p[i + 2]);
    p[i] = p[i + 1] = p[i + 2] = g;
    verteilung[g]++;
  }
  if (farbe === 'sw') {
    const schwelle = otsuSchwelle(verteilung);
    for (let i = 0; i < p.length; i += 4) p[i] = p[i + 1] = p[i + 2] = p[i] > schwelle ? 255 : 0;
  }
  ctx.putImageData(daten, 0, 0);
}

/** Dreht ein Bild um 90 Grad im Uhrzeigersinn (oder gegen ihn) und schreibt es im selben Format. */
export async function drehen(blob: Blob, format: BildFormat, richtung: 1 | -1 = 1): Promise<Bild> {
  const quelle = await bildOeffnen(blob);
  try {
    const breite = quelle.height;
    const hoehe = quelle.width;
    const c = leinwand(breite, hoehe);
    const ctx = zeichenflaeche(c);
    ctx.translate(breite / 2, hoehe / 2);
    ctx.rotate((richtung * Math.PI) / 2);
    ctx.drawImage(quelle, -quelle.width / 2, -quelle.height / 2);
    // Neu kodiert in hoher Güte; ein Bild verliert dabei sichtbar nichts.
    return { blob: await alsBlob(c, format, 92), breite, hoehe };
  } finally {
    quelle.close();
  }
}

const formatGeprueft = new Map<BildFormat, Promise<boolean>>();

/**
 * Kann dieses Gerät Bilder in `format` schreiben? Manche Browser schreiben statt WebP stillschweigend PNG; dann
 * bietet die Mappe WebP nicht an.
 */
export function formatMoeglich(format: BildFormat): Promise<boolean> {
  let geprueft = formatGeprueft.get(format);
  if (!geprueft) {
    geprueft = (async () => {
      try {
        const c = leinwand(2, 2);
        zeichenflaeche(c).fillRect(0, 0, 1, 1);
        return (await alsBlob(c, format, 80)).type === MEDIENTYP[format];
      } catch {
        return false;
      }
    })();
    formatGeprueft.set(format, geprueft);
  }
  return geprueft;
}
