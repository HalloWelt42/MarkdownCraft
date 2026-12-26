/**
 * Fluchtpunkte zum perspektivischen Zeichnen: ein oder zwei Punkte auf einem gemeinsamen Horizont. Sie
 * gehören zum Bild, werden aber nie gemalt, und dürfen weit neben dem Blatt liegen.
 */
import { abgebildet, GRAD, winkelVon, type Abbildung, type Gerade } from './konstruktion/geometrie';
import type { Ort } from './konstruktion/modell';

export interface Flucht {
  /** Höhe des Horizonts. */
  y: number;
  /** Ein oder zwei Stellen darauf. */
  x: number[];
}
/** So viele Blattlängen darf ein Punkt neben dem Blatt liegen. */
const WEIT = 5;
/** Strahlen je Punkt, die über das Blatt laufen. */
const STRAHLEN = 24;

export const fluchtNeu = (breite: number, hoehe: number, zwei = false): Flucht => ({ y: hoehe / 2, x: zwei ? [0, breite] : [breite / 2] });
/** Ein Punkt mehr oder weniger; der erste bleibt, wo er ist, und der zweite kommt auf die andere Seite des Blatts. */
export function fluchtMit(f: Flucht, n: 1 | 2, breite: number): Flucht {
  const [a, b] = f.x;
  if (n === 1 || b !== undefined) return { ...f, x: f.x.slice(0, n) };
  if (a === breite / 2) return { ...f, x: [0, breite] };
  const drueben = a < breite / 2 ? Math.max(breite, breite - a) : Math.min(0, breite - a);
  return { ...f, x: [a, drueben] };
}
export const fluchtOrte = (f: Flucht): Ort[] => f.x.map((x) => ({ x, y: f.y }));

export function fluchtBegrenzt(f: Flucht, breite: number, hoehe: number): Flucht {
  const weit = WEIT * Math.max(breite, hoehe);
  const halten = (w: number, seite: number): number => Math.min(seite + weit, Math.max(-weit, w));
  return { y: halten(f.y, hoehe), x: f.x.map((x) => halten(x, breite)) };
}

export function fluchtLesen(roh: unknown, breite: number, hoehe: number): Flucht | null {
  const { x, y } = (roh && typeof roh === 'object' ? roh : {}) as Partial<Record<keyof Flucht, unknown>>;
  const zahlen = Array.isArray(x) ? x.filter((w): w is number => Number.isFinite(w)).slice(0, 2) : [];
  return Number.isFinite(y) && zahlen.length ? fluchtBegrenzt({ y: y as number, x: zahlen }, breite, hoehe) : null;
}

/** Auf eine geänderte Leinwand; steht der Horizont danach schräg, fängt das neue Blatt ohne an. */
export function fluchtAbbilden(f: Flucht | null, a: Abbildung): Flucht | null {
  if (!f || a.w % 180) return null;
  const orte = fluchtOrte(f).map((p) => abgebildet(p, a));
  return { y: orte[0].y, x: orte.map((p) => p.x) };
}

/** Geraden von einer Stelle zu den Fluchtpunkten. */
export const fluchtGeraden = (von: Ort, punkte: readonly Ort[]): Gerade[] =>
  punkte.filter((p) => Math.hypot(p.x - von.x, p.y - von.y) > 1).map((p) => ({ x: von.x, y: von.y, w: winkelVon(von, p) }));

/** Woran sich ein Strich im Raum hält: Fluchtlinien, Senkrechte und mit einem Fluchtpunkt auch Waagrechte. */
export const raumGeraden = (von: Ort, punkte: readonly Ort[]): Gerade[] =>
  punkte.length ? [...fluchtGeraden(von, punkte), { x: von.x, y: von.y, w: 90 }, ...(punkte.length === 1 ? [{ x: von.x, y: von.y, w: 0 }] : [])] : [];

/** Winkel der Strahlen eines Punkts: rundum, von draußen nur so weit gefächert, wie das Blatt reicht. */
export function fluchtStrahlen(p: Ort, breite: number, hoehe: number): number[] {
  if (p.x > 0 && p.x < breite && p.y > 0 && p.y < hoehe) return Array.from({ length: STRAHLEN }, (_, i) => (i * 360) / STRAHLEN);
  const mitte = Math.atan2(hoehe / 2 - p.y, breite / 2 - p.x);
  const ab = [[0, 0], [breite, 0], [0, hoehe], [breite, hoehe]].map(([x, y]) => {
    const d = Math.atan2(y - p.y, x - p.x) - mitte;
    return Math.atan2(Math.sin(d), Math.cos(d));
  });
  const [von, bis] = [mitte + Math.min(...ab), mitte + Math.max(...ab)];
  // Gezählt ab dem Horizont, damit ein Strahl genau auf ihm liegt.
  const schritt = (bis - von) / (STRAHLEN / 2);
  const flach = Math.abs(mitte) > Math.PI / 2 ? Math.PI * Math.sign(mitte) : 0;
  const [a, z] = [Math.ceil((von - flach) / schritt), Math.floor((bis - flach) / schritt)];
  return Array.from({ length: z - a + 1 }, (_, i) => (flach + (a + i) * schritt) / GRAD);
}
