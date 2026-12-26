/**
 * Hilfslinien: Geraden zum Ausrichten, die zum Bild gehören, aber nie gemalt werden. `w` ist der Winkel in
 * Grad, 0 waagrecht, 90 senkrecht; der Punkt (x, y) liegt auf der Geraden.
 */
import { neueKennung } from '../handschrift/modell';
import { rasterPunkt, type RasterNetz } from './konstruktion/einrasten';
import { abgebildet, GRAD, richtung, type Abbildung, type Gerade } from './konstruktion/geometrie';
import type { Ort } from './konstruktion/modell';

export interface Hilfslinie extends Gerade {
  id: string;
}
/** Woran sich ein Pinselstrich hält, wenn er dort beginnt und in die Richtung läuft. */
export const FOLGEN = ['aus', 'hilfslinien', 'alles'] as const;
export type Folgen = (typeof FOLGEN)[number];

export const HILFSLINIEN_MAX = 100;

const winkel = (w: number): number => ((w % 180) + 180) % 180;
export const hilfslinieNeu = (x: number, y: number, w: number): Hilfslinie => ({ id: neueKennung('hilfe'), x, y, w: winkel(w) });

/** Neue Hilfslinie in der Mitte des Blatts; liegt dort schon eine, der nächste freie Platz daneben, erst hin, dann zurück. */
export function hilfslinieFrei(da: readonly Hilfslinie[], breite: number, hoehe: number, w: number, abstand: number): Hilfslinie {
  const mitte = hilfslinieNeu(breite / 2, hoehe / 2, w);
  const liegend = mitte.w === 0;
  const halb = (liegend ? hoehe : breite) / 2;
  const um = (d: number): Hilfslinie => (liegend ? { ...mitte, y: mitte.y + d } : { ...mitte, x: mitte.x + d });
  const belegt = (l: Hilfslinie): boolean => da.some((x) => x.w === l.w && Math.hypot(x.x - l.x, x.y - l.y) < 1);
  // Ist das Blatt voll, geht es im halben Abstand weiter; nach wenigen Halbierungen ist Platz für HILFSLINIEN_MAX.
  for (let a = abstand; a >= 1; a /= 2) {
    const schritte = Math.floor(halb / a);
    for (const zeichen of [1, -1]) {
      for (let i = 0; i <= schritte; i++) {
        const l = um(zeichen * i * a);
        if (!belegt(l)) return l;
      }
    }
  }
  return mitte;
}

export const hilfslinieAbbilden = (l: Hilfslinie, a: Abbildung): Hilfslinie => ({ ...l, ...abgebildet(l, a), w: winkel(a.w + a.s * l.w) });

export function hilfslinienLesen(roh: unknown): Hilfslinie[] {
  const da = new Set<string>();
  const aus: Hilfslinie[] = [];
  for (const r of Array.isArray(roh) ? roh : []) {
    const { id, x, y, w } = (r && typeof r === 'object' ? r : {}) as Record<string, unknown>;
    if (typeof id !== 'string' || !id || da.has(id) || ![x, y, w].every((n) => Number.isFinite(n))) continue;
    da.add(id);
    aus.push({ id, x: x as number, y: y as number, w: winkel(w as number) });
  }
  return aus.slice(0, HILFSLINIEN_MAX);
}

/** Schnitt der Geraden mit dem Blatt; null, wenn sie daran vorbeiläuft. */
export function imBlatt(l: Gerade, breite: number, hoehe: number): [Ort, Ort] | null {
  const { x: dx, y: dy } = richtung(l.w);
  let [von, bis] = [-Infinity, Infinity];
  for (const [p, d, ende] of [[l.x, dx, breite], [l.y, dy, hoehe]] as const) {
    if (Math.abs(d) < 1e-9) {
      if (p < 0 || p > ende) return null;
      continue;
    }
    const [a, b] = [-p / d, (ende - p) / d];
    von = Math.max(von, Math.min(a, b));
    bis = Math.min(bis, Math.max(a, b));
  }
  if (!(von < bis)) return null;
  return [{ x: l.x + dx * von, y: l.y + dy * von }, { x: l.x + dx * bis, y: l.y + dy * bis }];
}

/** Parallel verschoben, sodass sie durch p läuft; der Bezugspunkt wandert nur quer zur Linie. */
export function durch(l: Hilfslinie, p: Ort): Hilfslinie {
  const { x: nx, y: ny } = richtung(l.w + 90);
  const d = (p.x - l.x) * nx + (p.y - l.y) * ny;
  return { ...l, x: l.x + nx * d, y: l.y + ny * d };
}

/** Beim Verschieben rastet die Linie an diesen Punkten ein: der nächste innerhalb der Weite. */
export function rastend(l: Hilfslinie, p: Ort, punkte: readonly Ort[], weite: number): Hilfslinie {
  const { x: nx, y: ny } = richtung(l.w + 90);
  let [d, ziel] = [weite, p];
  for (const q of punkte) {
    const e = Math.abs((q.x - p.x) * nx + (q.y - p.y) * ny);
    if (e < d) [d, ziel] = [e, q];
  }
  return durch(l, ziel);
}

/** Linien des Rasters, die an p vorbeilaufen. */
function rasterGeraden(p: Ort, r: NonNullable<RasterNetz>): Gerade[] {
  const q = rasterPunkt(p, r);
  return (r.art === 'quadrat' ? [0, 90] : [90, 30, 150]).map((w) => ({ ...q, w }));
}

/**
 * Die Gerade, der ein Strich folgt: Er beginnt nah an ihr und läuft auf dem ersten Stück ungefähr in ihre Richtung. So
 * bleibt ein Strich quer über eine Hilfslinie frei.
 */
export function geradeZumStrich(von: Ort, nach: Ort, linien: readonly Gerade[], raster: RasterNetz, weite: number, toleranzGrad: number): Gerade | null {
  const strich = Math.atan2(nach.y - von.y, nach.x - von.x) / GRAD;
  let beste: Gerade | null = null;
  let [d, schief] = [weite, Infinity];
  for (const l of [...linien, ...(raster ? rasterGeraden(von, raster) : [])]) {
    const ab = Math.abs(winkel(strich - l.w + 90) - 90);
    const e = Math.abs((von.x - l.x) * -Math.sin(l.w * GRAD) + (von.y - l.y) * Math.cos(l.w * GRAD));
    // Laufen mehrere durch den Anfang des Strichs, zählt die, zu der seine Richtung am besten passt.
    if (ab <= toleranzGrad && (e < d - 1e-6 || (e < d + 1e-6 && ab < schief))) [d, beste, schief] = [e, l, ab];
  }
  return beste;
}
