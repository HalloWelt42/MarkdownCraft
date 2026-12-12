/**
 * Geometrie der Formen ohne DOM: gedrehter Rahmen, Eckpunkte, Umriss als SVG-Pfad, Begrenzung, Treffer für
 * Antippen, Radierer und Lasso. Alles in Blattpixeln.
 */
import type { Rahmen } from '../modell';
import { VORGABEN } from '../vorgaben';
import { istOffen, type Form, type GeschlosseneForm, type Kasten, type OffeneForm, type Ort } from './modell';

const F = VORGABEN.formen;
export const GRAD = Math.PI / 180;

export function abstand(a: Ort, b: Ort): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function abstandZuStrecke(p: Ort, a: Ort, b: Ort): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)) : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Rahmen einer Punktmenge (ohne Breite). */
export function rahmenVonOrten(punkte: readonly Ort[]): Rahmen & { breite: number; hoehe: number } {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of punkte) {
    if (p.x < x0) x0 = p.x;
    if (p.x > x1) x1 = p.x;
    if (p.y < y0) y0 = p.y;
    if (p.y > y1) y1 = p.y;
  }
  return { x0, y0, x1, y1, breite: x1 - x0, hoehe: y1 - y0 };
}

// ---------- Gedrehter Rahmen ----------

/** Lokaler Punkt (Ursprung in der Mitte, ungedreht) zum Ort im Blatt. */
export function welt(k: Kasten, p: Ort): Ort {
  const c = Math.cos(k.drehung * GRAD);
  const s = Math.sin(k.drehung * GRAD);
  return { x: k.cx + p.x * c - p.y * s, y: k.cy + p.x * s + p.y * c };
}

/** Ort im Blatt zum lokalen Punkt des Rahmens. */
export function lokal(k: Kasten, p: Ort): Ort {
  const c = Math.cos(k.drehung * GRAD);
  const s = Math.sin(k.drehung * GRAD);
  const dx = p.x - k.cx;
  const dy = p.y - k.cy;
  return { x: dx * c + dy * s, y: -dx * s + dy * c };
}

/** Winkel (Grad) auf die nächste Vierteldrehung, wenn er näher als `fang` Grad daran liegt. */
export function winkelFangen(grad: number, fang: number = F.winkelFangGrad): number {
  const viertel = Math.round(grad / 90) * 90;
  return Math.abs(grad - viertel) < fang ? viertel : grad;
}

/** Ende b so gedreht, dass die Strecke genau waagrecht oder senkrecht liegt, wenn sie fast so liegt. */
export function streckeFangen(a: Ort, b: Ort, fang: number = F.winkelFangGrad): Ort {
  const l = abstand(a, b);
  const w = Math.atan2(b.y - a.y, b.x - a.x) / GRAD;
  const g = winkelFangen(w, fang);
  if (g === w) return { ...b };
  return { x: a.x + l * Math.cos(g * GRAD), y: a.y + l * Math.sin(g * GRAD) };
}

// ---------- Umriss ----------

/** Die beiden Enden der Pfeilspitze (vom Ende b zurück). */
export function pfeilSpitze(f: OffeneForm): [Ort, Ort] {
  const w = Math.atan2(f.b.y - f.a.y, f.b.x - f.a.x);
  const p = F.pfeilSpitze;
  const laenge = Math.max(p.min, f.staerke * p.faktor);
  const ende = (x: number): Ort => ({ x: f.b.x + laenge * Math.cos(x), y: f.b.y + laenge * Math.sin(x) });
  return [ende(w + Math.PI - p.winkel), ende(w + Math.PI + p.winkel)];
}

/** Ecken einer geschlossenen Form im Blatt; die Ellipse als Vieleck mit `ellipseEcken` Ecken. */
export function eckpunkte(f: GeschlosseneForm, ecken: number = F.ellipseEcken): Ort[] {
  const { breite: w, hoehe: h } = f.kasten;
  if (f.art === 'rechteck') return [{ x: -w / 2, y: -h / 2 }, { x: w / 2, y: -h / 2 }, { x: w / 2, y: h / 2 }, { x: -w / 2, y: h / 2 }].map((p) => welt(f.kasten, p));
  if (f.art === 'dreieck') return (f.ecken ?? []).map((e) => welt(f.kasten, { x: e.x * w, y: e.y * h }));
  return Array.from({ length: ecken }, (_, i) => {
    const t = (2 * Math.PI * i) / ecken;
    return welt(f.kasten, { x: (w / 2) * Math.cos(t), y: (h / 2) * Math.sin(t) });
  });
}

/**
 * Linienzüge der Form im Blatt (offen oder als geschlossener Ring mit wiederholtem ersten Punkt): beim Pfeil Schaft
 * und Spitze. Grundlage für Lasso, Radierer und den Export als Striche.
 */
export function linienzuege(f: Form, ecken: number = F.ellipseEcken): Ort[][] {
  if (istOffen(f)) {
    if (f.art === 'linie') return [[f.a, f.b]];
    const [k1, k2] = pfeilSpitze(f);
    return [[f.a, f.b], [k1, f.b, k2]];
  }
  const e = eckpunkte(f, ecken);
  return [[...e, e[0]]];
}

function zahl(w: number): string {
  const r = Math.round(w * 100) / 100;
  return Object.is(r, -0) ? '0' : String(r);
}

const pt = (p: Ort) => `${zahl(p.x)} ${zahl(p.y)}`;

/** Umriss als SVG-Pfad zum Nachziehen (Strich mit runden Enden); geschlossene Formen sind geschlossen (zum Füllen). */
export function formPfad(f: Form): string {
  if (istOffen(f)) {
    const d = `M${pt(f.a)}L${pt(f.b)}`;
    if (f.art !== 'pfeil') return d;
    const [k1, k2] = pfeilSpitze(f);
    return `${d}M${pt(k1)}L${pt(f.b)}L${pt(k2)}`;
  }
  if (f.art === 'ellipse') {
    const rx = f.kasten.breite / 2;
    const ry = f.kasten.hoehe / 2;
    const p1 = welt(f.kasten, { x: rx, y: 0 });
    const p2 = welt(f.kasten, { x: -rx, y: 0 });
    const bogen = `A${zahl(rx)} ${zahl(ry)} ${zahl(f.kasten.drehung)} 1 1`;
    return `M${pt(p1)}${bogen} ${pt(p2)}${bogen} ${pt(p1)}Z`;
  }
  return `M${eckpunkte(f).map(pt).join('L')}Z`;
}

/** Begrenzungsrahmen in Blattpixeln, um die halbe Stärke erweitert. */
export function formRahmen(f: Form): Rahmen {
  const r = rahmenVonOrten(linienzuege(f).flat());
  const h = f.staerke / 2;
  return { x0: r.x0 - h, y0: r.y0 - h, x1: r.x1 + h, y1: r.y1 + h };
}

/** Rahmen, der alle Formen umfasst, oder null. */
export function formenRahmen(formen: readonly Form[]): Rahmen | null {
  if (!formen.length) return null;
  const r = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const f of formen) {
    const q = formRahmen(f);
    r.x0 = Math.min(r.x0, q.x0);
    r.y0 = Math.min(r.y0, q.y0);
    r.x1 = Math.max(r.x1, q.x1);
    r.y1 = Math.max(r.y1, q.y1);
  }
  return r;
}

// ---------- Treffer ----------

export function imVieleck(p: Ort, vieleck: readonly Ort[]): boolean {
  let innen = false;
  for (let i = 0, j = vieleck.length - 1; i < vieleck.length; j = i++) {
    const a = vieleck[i];
    const b = vieleck[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) innen = !innen;
  }
  return innen;
}

/** Abstand des Punkts zum Umriss (Mittellinie). */
export function abstandZumUmriss(f: Form, p: Ort): number {
  let d = Infinity;
  for (const zug of linienzuege(f)) for (let i = 0; i < zug.length - 1; i++) d = Math.min(d, abstandZuStrecke(p, zug[i], zug[i + 1]));
  return d;
}

/** Getroffen (Antippen, Radierer mit Radius `toleranz`): nah am Umriss, eine gefüllte Form auch innen. */
export function formTrifft(f: Form, p: Ort, toleranz: number): boolean {
  const r = formRahmen(f);
  if (p.x < r.x0 - toleranz || p.x > r.x1 + toleranz || p.y < r.y0 - toleranz || p.y > r.y1 + toleranz) return false;
  if (abstandZumUmriss(f, p) <= toleranz + f.staerke / 2) return true;
  return !istOffen(f) && f.fuellung && imVieleck(p, eckpunkte(f));
}

/** In der gewählten Form (zum Verschieben): Linie und Pfeil nah am Strich, sonst im gedrehten Rahmen. */
export function formInnen(f: Form, p: Ort, toleranz: number): boolean {
  if (istOffen(f)) return abstandZumUmriss(f, p) <= toleranz + f.staerke / 2;
  const q = lokal(f.kasten, p);
  return Math.abs(q.x) <= f.kasten.breite / 2 + toleranz / 2 && Math.abs(q.y) <= f.kasten.hoehe / 2 + toleranz / 2;
}

/** Punkte entlang des Umrisses höchstens `schritt` Blattpixel auseinander (Lasso, Export als Strich). */
export function umrissPunkte(f: Form, schritt = 8): Ort[][] {
  return linienzuege(f).map((zug) => {
    const aus: Ort[] = [zug[0]];
    for (let i = 1; i < zug.length; i++) {
      const a = zug[i - 1];
      const b = zug[i];
      const n = Math.max(1, Math.ceil(abstand(a, b) / schritt));
      for (let k = 1; k <= n; k++) aus.push({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n });
    }
    return aus;
  });
}

/** Liegt mindestens der Anteil `anteil` des Umrisses im Lasso (wie bei Strichen)? */
export function formImLasso(f: Form, polygon: readonly Ort[], anteil: number, lassoRahmen: Rahmen = rahmenVonOrten(polygon)): boolean {
  const r = formRahmen(f);
  if (r.x1 < lassoRahmen.x0 || r.x0 > lassoRahmen.x1 || r.y1 < lassoRahmen.y0 || r.y0 > lassoRahmen.y1) return false;
  const punkte = umrissPunkte(f).flat();
  let innen = 0;
  for (const p of punkte) if (imVieleck(p, polygon)) innen++;
  return innen >= Math.ceil(anteil * punkte.length);
}
