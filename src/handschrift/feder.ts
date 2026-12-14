/**
 * Breite Feder: Breitfeder und Kalligrafie-Marker. Die Spitze ist eine Strecke der Breite `staerke` im
 * Federwinkel; der Strich ist alles, was sie beim Ziehen überstreicht. Zieht sie quer zur Kante, entsteht der breite
 * Grundstrich, entlang der Kante der Haarstrich. Reine Funktionen ohne DOM.
 *
 * Umriss: Die Mittellinie wird geglättet und in Abschnitte gleicher Laufrichtung gegen die Kante geteilt. Jeder Abschnitt
 * ist ein Band zwischen den beiden Enden der Spitze, als Polygon gegen den Uhrzeigersinn umlaufend. Alle Polygone
 * zusammen sind der Strich: Mit der Füllregel "nonzero" deckt jede Stelle, die ein Band trifft, und kein Band hebt ein
 * anderes auf. Eine dünne Linie entlang der Mitte hält Haarstriche sichtbar, auch genau parallel zur Kante.
 */
import type { Punkt } from './modell';
import { strichformFreihand, type Umriss } from './strichform';

export interface FederStil {
  /** Breite der Spitze in Blattpixeln. */
  staerke: number;
  /** Federwinkel in Grad gegen die Waagrechte, gegen den Uhrzeigersinn. */
  winkel: number;
  /** Anteil des Drucks an der Breite (0 gleichbleibend). */
  druckAnteil: number;
  ohneDruck: boolean;
}

/** Glättung der Mittellinie (Anteil, mit dem ein Punkt dem vorigen geglätteten folgt). */
const NACHZIEHEN = 0.3;
/** Haarlinie: Anteil der Breite, mindestens so viele Blattpixel. */
const HAAR_ANTEIL = 0.06;
const HAAR_MINDESTENS = 0.7;
/** Punkte enger als das gelten als einer. */
const GLEICH = 0.05;

/** Fläche eines Polygons mit Vorzeichen (positiv gegen den Uhrzeigersinn im Bild, die y-Achse zeigt nach unten). */
export function flaecheMitVorzeichen(p: Umriss): number {
  let a = 0;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += (p[j][0] - p[i][0]) * (p[j][1] + p[i][1]);
  return a / 2;
}

/** Polygon so umlaufend, dass seine Fläche positiv ist. */
function gleichsinnig(p: [number, number][]): [number, number][] {
  return flaecheMitVorzeichen(p) < 0 ? p.reverse() : p;
}

/** Geglättete Mittellinie mit Druck; beim fertigen Strich endet sie genau am letzten Punkt. */
function mittellinie(punkte: readonly Punkt[], abgeschlossen: boolean): { x: number; y: number; druck: number }[] {
  const linie: { x: number; y: number; druck: number }[] = [];
  for (const p of punkte) {
    const v = linie.at(-1);
    const q = v ? { x: v.x + (p.x - v.x) * (1 - NACHZIEHEN), y: v.y + (p.y - v.y) * (1 - NACHZIEHEN), druck: p.druck } : { x: p.x, y: p.y, druck: p.druck };
    if (!v || Math.hypot(q.x - v.x, q.y - v.y) > GLEICH) linie.push(q);
  }
  const letzter = punkte.at(-1);
  const ende = linie.at(-1);
  if (abgeschlossen && letzter && ende && Math.hypot(letzter.x - ende.x, letzter.y - ende.y) > GLEICH) linie.push({ x: letzter.x, y: letzter.y, druck: letzter.druck });
  return linie;
}

/** Alle Polygone des Strichs (gleichsinnig umlaufend). */
export function federUmrisse(punkte: readonly Punkt[], stil: FederStil, abgeschlossen: boolean): Umriss[] {
  if (!punkte.length) return [];
  const a = (stil.winkel * Math.PI) / 180;
  const halb = stil.staerke / 2;
  // Halbe Spitze als Vektor: im Bild zeigt y nach unten, ein Winkel gegen den Uhrzeigersinn hebt die Spitze also an.
  const nx = Math.cos(a) * halb;
  const ny = -Math.sin(a) * halb;
  const linie = mittellinie(punkte, abgeschlossen);
  const breite = (d: number) => (stil.ohneDruck || !stil.druckAnteil ? 1 : 1 - stil.druckAnteil / 2 + stil.druckAnteil * d);
  const haar = Math.max(HAAR_MINDESTENS, stil.staerke * HAAR_ANTEIL);

  if (linie.length === 1) {
    // Ein Tupfer: die Spitze selbst, so dick wie die Haarlinie.
    const p = linie[0];
    const f = breite(p.druck);
    const qx = (-ny / halb) * (haar / 2);
    const qy = (nx / halb) * (haar / 2);
    return [gleichsinnig([
      [p.x + nx * f + qx, p.y + ny * f + qy],
      [p.x - nx * f + qx, p.y - ny * f + qy],
      [p.x - nx * f - qx, p.y - ny * f - qy],
      [p.x + nx * f - qx, p.y + ny * f - qy],
    ])];
  }

  const umrisse: Umriss[] = [];
  // Abschnitte gleicher Richtung gegen die Kante: das Vorzeichen des Kreuzprodukts aus Laufrichtung und Spitze.
  let von = 0;
  let richtung = 0;
  const band = (bis: number) => {
    const oben: [number, number][] = [];
    const unten: [number, number][] = [];
    for (let i = von; i <= bis; i++) {
      const p = linie[i];
      const f = breite(p.druck);
      oben.push([p.x + nx * f, p.y + ny * f]);
      unten.push([p.x - nx * f, p.y - ny * f]);
    }
    umrisse.push(gleichsinnig([...oben, ...unten.reverse()]));
  };
  for (let i = 0; i + 1 < linie.length; i++) {
    const dx = linie[i + 1].x - linie[i].x;
    const dy = linie[i + 1].y - linie[i].y;
    const kreuz = Math.sign(dx * ny - dy * nx);
    if (kreuz && richtung && kreuz !== richtung) {
      band(i);
      von = i;
    }
    if (kreuz) richtung = kreuz;
  }
  band(linie.length - 1);

  const haarlinie = strichformFreihand.umriss(
    linie.map((p) => [p.x, p.y, 0.5] as const),
    { staerke: haar, verduennung: 0, glaettung: 0.5, nachziehen: 0, druckSchaetzen: false },
    abgeschlossen,
  );
  if (haarlinie.length > 2) umrisse.push(gleichsinnig(haarlinie.map(([x, y]) => [x, y])));
  return umrisse;
}

const rund = (wert: number): string => (Math.round(wert * 100) / 100).toString();

/** Polygone als SVG-Pfad mit geraden Kanten (die Ecken der Spitze bleiben scharf), für `Path2D` und die Datei. */
export function polygonePfad(umrisse: readonly Umriss[]): string {
  return umrisse
    .filter((u) => u.length > 2)
    .map((u) => `M${u.map(([x, y]) => `${rund(x)} ${rund(y)}`).join('L')}Z`)
    .join('');
}

export function federPfad(punkte: readonly Punkt[], stil: FederStil, abgeschlossen: boolean): string {
  return polygonePfad(federUmrisse(punkte, stil, abgeschlossen));
}
