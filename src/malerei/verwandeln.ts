/** Verschieben, Skalieren, Drehen und Spiegeln eines Ausschnitts als Lage, die sich in eine Matrix übersetzt. */
import type { Umfang } from './auswahl';

export interface Lage {
  /** Mitte in Pixeln der Leinwand. */
  x: number;
  y: number;
  /** Faktor je Richtung; negativ heißt gespiegelt. */
  sx: number;
  sy: number;
  /** Bogenmaß. */
  drehung: number;
}

export const GRIFFE = ['nw', 'n', 'no', 'o', 'so', 's', 'sw', 'w', 'drehen'] as const;
export type Griff = (typeof GRIFFE)[number] | 'innen';
type Ort = { x: number; y: number };

export const lageVon = (u: Umfang): Lage => ({ x: u.x + u.b / 2, y: u.y + u.h / 2, sx: 1, sy: 1, drehung: 0 });

/** Von der alten zur neuen Lage, spaltenweise 3 x 3. */
export function lageMatrix(u: Umfang, l: Lage): number[] {
  const [c, s] = [Math.cos(l.drehung), Math.sin(l.drehung)];
  const [mx, my] = [u.x + u.b / 2, u.y + u.h / 2];
  const [a, b, d, e] = [c * l.sx, s * l.sx, -s * l.sy, c * l.sy];
  return [a, b, 0, d, e, 0, l.x - a * mx - d * my, l.y - b * mx - e * my, 1];
}

/** Ort der Griffe; der Griff zum Drehen steht `abstand` über der oberen Kante. */
export function griffOrte(u: Umfang, l: Lage, abstand: number): Record<(typeof GRIFFE)[number], Ort> {
  const [c, s] = [Math.cos(l.drehung), Math.sin(l.drehung)];
  const ort = (fx: number, fy: number, mehr = 0): Ort => {
    const x = (fx * u.b * l.sx) / 2;
    const y = (fy * u.h * l.sy) / 2 + (l.sy < 0 ? -mehr : mehr) * fy;
    return { x: l.x + c * x - s * y, y: l.y + s * x + c * y };
  };
  return { nw: ort(-1, -1), n: ort(0, -1), no: ort(1, -1), o: ort(1, 0), so: ort(1, 1), s: ort(0, 1), sw: ort(-1, 1), w: ort(-1, 0), drehen: ort(0, -1, abstand) };
}

const RASTEN = Math.PI / 4;

/** Neue Lage, wenn `griff` von `von` nach `nach` gezogen wird. Ecken behalten das Seitenverhältnis, Kanten strecken. */
export function ziehen(u: Umfang, start: Lage, griff: Griff, von: Ort, nach: Ort): Lage {
  if (griff === 'innen') return { ...start, x: start.x + nach.x - von.x, y: start.y + nach.y - von.y };
  if (griff === 'drehen') {
    const winkel = Math.atan2(nach.y - start.y, nach.x - start.x) - Math.atan2(von.y - start.y, von.x - start.x);
    const neu = start.drehung + winkel;
    const fest = Math.round(neu / RASTEN) * RASTEN;
    return { ...start, drehung: Math.abs(neu - fest) < 0.05 ? fest : neu };
  }
  // Die gegenüberliegende Seite bleibt stehen.
  const fx = griff.includes('w') ? -1 : griff.includes('o') ? 1 : 0;
  const fy = griff.startsWith('n') ? -1 : griff.startsWith('s') ? 1 : 0;
  const [c, s] = [Math.cos(start.drehung), Math.sin(start.drehung)];
  const [dx, dy] = [nach.x - von.x, nach.y - von.y];
  const [lx, ly] = [c * dx + s * dy, -s * dx + c * dy];
  const [b, h] = [u.b * start.sx, u.h * start.sy];
  let [kx, ky] = [fx ? 1 + (lx * fx) / b : 1, fy ? 1 + (ly * fy) / h : 1];
  if (fx && fy) {
    // Weg entlang der Diagonale zählt für beide Richtungen.
    const k = 1 + (lx * fx * b + ly * fy * h) / (b * b + h * h);
    [kx, ky] = [k, k];
  }
  const klein = (k: number, seite: number) => (Math.abs(k * seite) < 2 ? 2 / Math.abs(seite) : k);
  [kx, ky] = [klein(kx, b), klein(ky, h)];
  const [vx, vy] = [((kx - 1) * b * fx) / 2, ((ky - 1) * h * fy) / 2];
  return { ...start, sx: start.sx * kx, sy: start.sy * ky, x: start.x + c * vx - s * vy, y: start.y + s * vx + c * vy };
}

/** Größtmöglich ins Blatt, Mitte auf Mitte. */
export function einpassen(u: Umfang, breite: number, hoehe: number): Lage {
  const k = Math.min(breite / u.b, hoehe / u.h);
  return { x: breite / 2, y: hoehe / 2, sx: k, sy: k, drehung: 0 };
}

/** Freie Ecken beim Verzerren: links oben, rechts oben, rechts unten, links unten des Ausschnitts. */
export type Ecken = readonly [Ort, Ort, Ort, Ort];
const ECKEN_JE_GRIFF: Partial<Record<Griff, readonly number[]>> = { nw: [0], n: [0, 1], no: [1], o: [1, 2], so: [2], s: [2, 3], sw: [3], w: [3, 0], innen: [0, 1, 2, 3] };

export function eckenVon(u: Umfang, l: Lage): Ecken {
  const { nw, no, so, sw } = griffOrte(u, l, 0);
  return [nw, no, so, sw];
}
/** Ohne Griff zum Drehen: Freie Ecken drehen sich von Hand. */
export function eckenOrte([a, b, c, d]: Ecken): Partial<Record<Griff, Ort>> {
  const halb = (p: Ort, q: Ort): Ort => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
  return { nw: a, n: halb(a, b), no: b, o: halb(b, c), so: c, s: halb(c, d), sw: d, w: halb(d, a) };
}
/** Alle Ecken biegen in dieselbe Richtung ab und keine liegt auf der Verbindung ihrer Nachbarn. */
export function brauchbar(e: Ecken): boolean {
  const drehsinn = e.map((p, i) => {
    const [q, r] = [e[(i + 1) % 4], e[(i + 2) % 4]];
    return (q.x - p.x) * (r.y - q.y) - (q.y - p.y) * (r.x - q.x);
  });
  return drehsinn.every((w) => w > 4) || drehsinn.every((w) => w < -4);
}
/** Neue Ecken nach dem Zug an einem Griff; überschlägt sich das Viereck, bleibt es, wie es war. */
export function eckenZiehen(start: Ecken, griff: Griff, von: Ort, nach: Ort): Ecken | null {
  const mit = ECKEN_JE_GRIFF[griff] ?? [];
  const neu = start.map((p, i) => (mit.includes(i) ? { x: p.x + nach.x - von.x, y: p.y + nach.y - von.y } : p)) as unknown as Ecken;
  return brauchbar(neu) ? neu : null;
}
const mitteVon = (e: Ecken): Ort => ({ x: (Math.min(...e.map((p) => p.x)) + Math.max(...e.map((p) => p.x))) / 2, y: (Math.min(...e.map((p) => p.y)) + Math.max(...e.map((p) => p.y))) / 2 });
export function eckenSpiegeln(e: Ecken, waagrecht: boolean): Ecken {
  const m = mitteVon(e);
  return e.map((p) => (waagrecht ? { x: 2 * m.x - p.x, y: p.y } : { x: p.x, y: 2 * m.y - p.y })) as unknown as Ecken;
}
export function eckenDrehen(e: Ecken): Ecken {
  const m = mitteVon(e);
  return e.map((p) => ({ x: m.x - (p.y - m.y), y: m.y + (p.x - m.x) })) as unknown as Ecken;
}
/** Perspektivische Abbildung des Umfangs auf die vier Ecken, spaltenweise 3 x 3. */
export function eckenMatrix(u: Umfang, [p0, p1, p2, p3]: Ecken): number[] {
  const [ax, ay, bx, by] = [p1.x - p2.x, p1.y - p2.y, p3.x - p2.x, p3.y - p2.y];
  const [sx, sy] = [p0.x - p1.x + p2.x - p3.x, p0.y - p1.y + p2.y - p3.y];
  const det = ax * by - bx * ay;
  const g = (sx * by - bx * sy) / det;
  const h = (ax * sy - sx * ay) / det;
  const s0 = [p1.x - p0.x + g * p1.x, p1.y - p0.y + g * p1.y, g].map((w) => w / u.b);
  const s1 = [p3.x - p0.x + h * p3.x, p3.y - p0.y + h * p3.y, h].map((w) => w / u.h);
  return [...s0, ...s1, ...[p0.x, p0.y, 1].map((w, i) => w - s0[i] * u.x - s1[i] * u.y)];
}
