/** Kleine Striche zur Vorschau eines Pinsels, vom Malkern selbst gezeichnet und je Pinsel gemerkt. */
import { geloest } from '../../malerei/format/png';
import type { Pinsel } from '../../malerei/pinsel/modell';
import { strichRechnen, type MalPunkt } from '../../malerei/pinsel/strich';
import type { Studio } from './studio.svelte';

const HOECHSTENS = 160;
const gemerkt = new Map<string, ImageData>();

function welle(b: number, h: number, rand: number): MalPunkt[] {
  return Array.from({ length: 33 }, (_, i) => {
    const t = i / 32;
    return { x: rand + (b - rand * 2) * t, y: h / 2 - (h / 2 - rand) * 0.6 * Math.sin(t * Math.PI * 2), druck: 0.15 + 0.85 * Math.sin(Math.PI * t) ** 0.7, neigung: 0, azimut: 0.6, t: i * 14 };
  });
}

/** Zeichnet die Probe auf `c`. Die Größe ist auf die Fläche begrenzt, damit auch riesige Pinsel ihre Spitze zeigen. */
export function probeZeichnen(studio: Studio, c: HTMLCanvasElement, pinsel: Pinsel, farbe: string): void {
  const [b, h] = [c.width, c.height];
  const schluessel = `${b}x${h}|${farbe}|${JSON.stringify(pinsel)}`;
  let bild = gemerkt.get(schluessel);
  if (!bild) {
    if (!studio.maler || studio.malt || studio.maler.gl.gl.isContextLost()) return;
    const groesse = Math.min(h * 0.62, Math.max(3, pinsel.groesse * 0.8));
    const stempel = strichRechnen(welle(b, h, Math.max(8, groesse / 2)), { pinsel, groesse, farbe, zweitfarbe: studio.wahl.zweitfarbe, start: 7 });
    bild = new ImageData(new Uint8ClampedArray(geloest(studio.maler.probe(pinsel, stempel, b, h))), b, h);
    if (gemerkt.size >= HOECHSTENS) gemerkt.delete(gemerkt.keys().next().value as string);
    gemerkt.set(schluessel, bild);
  }
  c.getContext('2d')?.putImageData(bild, 0, 0);
}
