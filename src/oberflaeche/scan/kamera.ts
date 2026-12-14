/**
 * Kamera im Browser für die Scanmappe (Stufe B): Zugang öffnen, kleine Graubilder für die Erkennung und die
 * Aufnahme in voller Auflösung, gerade gerückt und bei Doppelseiten geteilt. Die Rechnung steht in `scan/erkennen.ts`.
 */
import { entzerrenRgba, falzFinden, grauAusRgba, zielMassVon, type GrauBild, type Viereck } from '../../scan/erkennen';

/** Lange Kante des Bilds für die Erkennung. */
export const ERKENNUNG_LANG = 360;
/** Lange Kante, mit der die Aufnahme gerechnet wird (etwa 300 dpi auf A4). */
const QUELLE_LANG = 3600;
/** Lange Kante einer fertigen Seite (etwa 250 dpi auf A4). */
const SEITE_LANG = 2900;
const JPEG_GUETE = 0.9;
/** Anteil der Breite, der links und rechts des Falzes einer Doppelseite wegfällt. */
const FALZ_RAND = 0.008;

export type KameraFehler = 'verweigert' | 'keine' | 'belegt' | 'unsicher' | 'unbekannt';

/** Kann der Browser hier eine Kamera öffnen (sichere Verbindung und Schnittstelle vorhanden)? */
export function kameraMoeglich(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && (typeof isSecureContext === 'undefined' || isSecureContext);
}

/** Rückkamera in hoher Auflösung, sonst irgendeine. */
export async function kameraOeffnen(): Promise<{ ok: true; strom: MediaStream } | { ok: false; fehler: KameraFehler }> {
  if (!kameraMoeglich()) return { ok: false, fehler: 'unsicher' };
  try {
    const strom = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } },
    });
    return { ok: true, strom };
  } catch (e) {
    const name = (e as { name?: string })?.name;
    if (name === 'NotAllowedError' || name === 'SecurityError') return { ok: false, fehler: 'verweigert' };
    if (name === 'NotFoundError' || name === 'OverconstrainedError') return { ok: false, fehler: 'keine' };
    if (name === 'NotReadableError' || name === 'AbortError') return { ok: false, fehler: 'belegt' };
    return { ok: false, fehler: 'unbekannt' };
  }
}

/** Kann die Kamera ihr Licht einschalten? */
export function lichtMoeglich(strom: MediaStream): boolean {
  const spur = strom.getVideoTracks()[0];
  const faehig = spur?.getCapabilities?.() as (MediaTrackCapabilities & { torch?: boolean }) | undefined;
  return !!faehig?.torch;
}

export async function lichtSetzen(strom: MediaStream, an: boolean): Promise<boolean> {
  const spur = strom.getVideoTracks()[0];
  try {
    await spur?.applyConstraints({ advanced: [{ torch: an } as MediaTrackConstraintSet] });
    return true;
  } catch {
    return false;
  }
}

export function kameraSchliessen(strom: MediaStream | null): void {
  for (const spur of strom?.getTracks() ?? []) spur.stop();
}

function leinwand(breite: number, hoehe: number): { c: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(breite));
  c.height = Math.max(1, Math.round(hoehe));
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('canvas');
  return { c, ctx };
}

/** Kleines Graubild des aktuellen Bilds und der Faktor zurück auf die Pixel des Videos. */
export function kleinesGrau(video: HTMLVideoElement, ziel: { c: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null):
  { grau: GrauBild; faktor: number; ziel: { c: HTMLCanvasElement; ctx: CanvasRenderingContext2D } } | null {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return null;
  const faktor = Math.max(vw, vh) / ERKENNUNG_LANG;
  const breite = Math.round(vw / faktor);
  const hoehe = Math.round(vh / faktor);
  const z = ziel && ziel.c.width === breite && ziel.c.height === hoehe ? ziel : leinwand(breite, hoehe);
  z.ctx.drawImage(video, 0, 0, breite, hoehe);
  const pixel = z.ctx.getImageData(0, 0, breite, hoehe);
  return { grau: grauAusRgba(pixel.data, breite, hoehe), faktor, ziel: z };
}

function alsJpeg(c: HTMLCanvasElement): Promise<Blob> {
  return new Promise((ja, nein) => c.toBlob((b) => (b ? ja(b) : nein(new Error('toBlob'))), 'image/jpeg', JPEG_GUETE));
}

/**
 * Nimmt das aktuelle Bild auf: mit `ecken` (in Pixeln des Videos) gerade gerückt und zugeschnitten, sonst das ganze
 * Bild. Mit `doppelseite` am Falz in linke und rechte Seite geteilt. Liefert die Seiten als JPEG in ihrer Reihenfolge.
 */
export async function aufnehmen(video: HTMLVideoElement, ecken: Viereck | null, doppelseite: boolean): Promise<Blob[]> {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const f = Math.min(1, QUELLE_LANG / Math.max(vw, vh));
  const quelle = leinwand(vw * f, vh * f);
  quelle.ctx.drawImage(video, 0, 0, quelle.c.width, quelle.c.height);
  let seite: HTMLCanvasElement = quelle.c;
  if (ecken) {
    const v = ecken.map((p) => ({ x: p.x * f, y: p.y * f })) as Viereck;
    const mass = zielMassVon(v);
    const g = Math.min(1, SEITE_LANG / Math.max(mass.breite, mass.hoehe));
    const breite = Math.max(1, Math.round(mass.breite * g));
    const hoehe = Math.max(1, Math.round(mass.hoehe * g));
    const pixel = quelle.ctx.getImageData(0, 0, quelle.c.width, quelle.c.height);
    const gerade = entzerrenRgba({ daten: pixel.data, breite: pixel.width, hoehe: pixel.height }, v, breite, hoehe);
    const ziel = leinwand(breite, hoehe);
    ziel.ctx.putImageData(new ImageData(gerade as Uint8ClampedArray<ArrayBuffer>, breite, hoehe), 0, 0);
    seite = ziel.c;
  }
  const haelften = doppelseite ? teilen(seite) : [];
  return haelften.length ? Promise.all(haelften.map(alsJpeg)) : [await alsJpeg(seite)];
}

/** Doppelseite am Falz in zwei Leinwände teilen. */
function teilen(c: HTMLCanvasElement): HTMLCanvasElement[] {
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx || c.width < 20) return [];
  // Helligkeit je Spalte aus einem schmalen Streifen in der Höhenmitte (ohne Kopf- und Fußzeilen).
  const y0 = Math.round(c.height * 0.2);
  const h = Math.max(1, Math.round(c.height * 0.6));
  const daten = ctx.getImageData(0, y0, c.width, h).data;
  const spalten = new Float64Array(c.width);
  for (let y = 0; y < h; y += 4) for (let x = 0; x < c.width; x++) {
    const i = (y * c.width + x) * 4;
    spalten[x] += daten[i] * 0.299 + daten[i + 1] * 0.587 + daten[i + 2] * 0.114;
  }
  const falz = falzFinden(spalten);
  // Der Falz selbst gehört zu keiner Seite: links und rechts davon ein schmaler Streifen weg.
  const rand = Math.max(1, Math.round(c.width * FALZ_RAND));
  return [[0, falz - rand], [falz + rand, c.width]].map(([von, bis]) => {
    const t = leinwand(bis - von, c.height);
    t.ctx.drawImage(c, von, 0, bis - von, c.height, 0, 0, bis - von, c.height);
    return t.c;
  });
}
