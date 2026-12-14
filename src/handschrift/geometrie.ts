/**
 * Geometrie der Striche: Umriss als SVG-Pfad (über die Schnittstelle Strichform) und Trefferprüfung des Radierers.
 * Reine Funktionen ohne DOM.
 */
import { abschnitte, bleistiftGroesse, bleistiftPunkte, type Abschnitt } from './bleistift';
import { federPfad, federUmrisse } from './feder';
import type { Gefuehl, Punkt, Rahmen, Strich, StrichArt } from './modell';
import { rahmenVon } from './modell';
import { federDruckAnteil, federWinkel, freihandEinstellung, stiftVon, ueberstand } from './stifte';
import { strichformFreihand, umrissAlsPfad, type StrichEinstellung, type StrichPunkt, type Strichform } from './strichform';

/** Was das Aussehen eines Strichs bestimmt: Art, Stärke, Druckart, Federwinkel und Druckgefühl. */
export type StrichStil = Pick<Strich, 'werkzeug' | 'staerke' | 'ohneDruck' | 'winkel' | 'gefuehl'>;

/** Form des Werkzeugs mit Stärke (`stifte.ts`); mit der Maus schätzen druckabhängige Stifte den Druck aus dem Tempo. */
export function einstellungFuer(staerke: number, ohneDruck: boolean, werkzeug: StrichArt = 'fueller', gefuehl?: Gefuehl): StrichEinstellung {
  if (werkzeug === 'bleistift') return { ...freihandEinstellung('bleistift', bleistiftGroesse(staerke), false) };
  return freihandEinstellung(werkzeug, staerke, ohneDruck, gefuehl);
}

export function strichPunkte(punkte: readonly Punkt[], werkzeug: StrichArt = 'fueller', ohneDruck = false): StrichPunkt[] {
  if (werkzeug === 'bleistift') return bleistiftPunkte(punkte, ohneDruck);
  if (!stiftVon(werkzeug).druck) return punkte.map((p) => [p.x, p.y, 0.5] as const);
  return punkte.map((p) => [p.x, p.y, p.druck] as const);
}

/** Umriss des Strichs als Polygon (Blattpixel); `abgeschlossen` false für den entstehenden Strich. */
export function umrissVon(
  punkte: readonly Punkt[],
  staerke: number,
  ohneDruck: boolean,
  abgeschlossen: boolean,
  werkzeug: StrichArt = 'fueller',
  form: Strichform = strichformFreihand,
  gefuehl?: Gefuehl,
): ReadonlyArray<readonly [number, number]> {
  return form.umriss(strichPunkte(punkte, werkzeug, ohneDruck), einstellungFuer(staerke, ohneDruck, werkzeug, gefuehl), abgeschlossen);
}

/** Umriss des Strichs als SVG-Pfad; `abgeschlossen` false für den entstehenden Strich. */
export function strichPfad(
  punkte: readonly Punkt[],
  staerke: number,
  ohneDruck: boolean,
  abgeschlossen: boolean,
  form: Strichform = strichformFreihand,
  werkzeug: StrichArt = 'fueller',
  gefuehl?: Gefuehl,
): string {
  return umrissAlsPfad(umrissVon(punkte, staerke, ohneDruck, abgeschlossen, werkzeug, form, gefuehl));
}

/**
 * Umriss eines Strichs nach seinem Stil als SVG-Pfad (`stifte.ts`): breite Federn als gerade Polygone, alle anderen
 * Arten über die Strichform. Für fertige, laufende und Proben-Striche derselbe Weg.
 */
export function stilPfad(punkte: readonly Punkt[], stil: StrichStil, abgeschlossen: boolean): string {
  const stift = stiftVon(stil.werkzeug);
  if (stift.form === 'feder') {
    return federPfad(punkte, { staerke: stil.staerke, winkel: federWinkel(stil.werkzeug, stil.winkel), druckAnteil: federDruckAnteil(stil.werkzeug, stil.gefuehl), ohneDruck: stil.ohneDruck }, abgeschlossen);
  }
  return strichPfad(punkte, stil.staerke, stil.ohneDruck, abgeschlossen, strichformFreihand, stil.werkzeug, stil.gefuehl);
}

/**
 * Wie breit zeichnet ein Stift eine gerade Linie in Richtung (dx, dy) bei gleichbleibendem Druck? Gemessen am Umriss
 * selbst, quer zur Richtung: So hat eine Linie am Lineal genau die Breite, die der Stift an dieser Stelle hätte, ob er
 * sich verjüngt (Füller), eine Feder schräg führt oder als Bleistift weicher wird.
 */
export function sichtbareBreite(stil: StrichStil, richtung: { dx: number; dy: number }, druck: number): number {
  const laenge = Math.hypot(richtung.dx, richtung.dy) || 1;
  const ux = richtung.dx / laenge;
  const uy = richtung.dy / laenge;
  const STRECKE = 200;
  const punkte: Punkt[] = Array.from({ length: 9 }, (_, i) => ({ x: (ux * STRECKE * i) / 8, y: (uy * STRECKE * i) / 8, t: i * 16, druck, azimut: 0, hoehe: Math.PI / 2 }));
  const stift = stiftVon(stil.werkzeug);
  const umrisse = stift.form === 'feder'
    ? federUmrisse(punkte, { staerke: stil.staerke, winkel: federWinkel(stil.werkzeug, stil.winkel), druckAnteil: federDruckAnteil(stil.werkzeug, stil.gefuehl), ohneDruck: false }, true)
    : [umrissVon(punkte, stil.staerke, false, true, stil.werkzeug, strichformFreihand, stil.gefuehl)];
  let unten = Infinity;
  let oben = -Infinity;
  for (const umriss of umrisse) {
    for (const [x, y] of umriss) {
      const quer = x * -uy + y * ux;
      unten = Math.min(unten, quer);
      oben = Math.max(oben, quer);
    }
  }
  return oben > unten ? oben - unten : stil.staerke;
}

/** Fertige Striche ändern sich nie (Befehle ersetzen sie), ihr Umriss wird darum je Strich einmal berechnet. */
const pfade = new WeakMap<Strich, string>();

export function pfadVon(s: Strich): string {
  let d = pfade.get(s);
  if (d === undefined) {
    d = stilPfad(s.punkte, s, true);
    pfade.set(s, d);
  }
  return d;
}

/**
 * Umriss aus der Datei übernehmen, statt ihn neu zu berechnen: Ein unveränderter Strich hat denselben Umriss, solange
 * die Strichform gleich bleibt. Spart beim Öffnen und Speichern großer Blätter die Rechnung für jeden Strich. Nur
 * schlichte Pfaddaten (Befehle, Zahlen, Trenner) werden übernommen.
 */
export function pfadMerken(s: Strich, d: string): void {
  if (d && PFADDATEN.test(d)) pfade.set(s, d);
}

const PFADDATEN = /^[MLQCZmlqcz0-9 .,eE+-]+$/;

/** Bleistift: je Abschnitt gleicher Deckung ein Umriss (gezeichnet mit der Körnung dieser Stufe). */
export interface BleistiftTeil extends Abschnitt {
  umriss: ReadonlyArray<readonly [number, number]>;
}

export function bleistiftTeile(s: Pick<Strich, 'punkte' | 'staerke' | 'ohneDruck'>, abgeschlossen = true): BleistiftTeil[] {
  return abschnitte(s.punkte, s.staerke, s.ohneDruck).map((a) => ({
    ...a,
    umriss: umrissVon(s.punkte.slice(a.von, a.bis + 1), s.staerke, s.ohneDruck, abgeschlossen || a.bis < s.punkte.length - 1, 'bleistift'),
  }));
}

function klemme(w: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, w));
}

export function abstandZuStrecke(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const l = dx * dx + dy * dy;
  const t = l ? klemme(((px - ax) * dx + (py - ay) * dy) / l, 0, 1) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Berührt der Radiererkreis (Mitte x, y, Radius r in Blattpixeln) die Mittellinie des Strichs? */
export function radiererTrifft(s: Strich, x: number, y: number, r: number, rahmen: Rahmen = rahmenVon(s)): boolean {
  if (x < rahmen.x0 - r || x > rahmen.x1 + r || y < rahmen.y0 - r || y > rahmen.y1 + r) return false;
  const grenze = r + halbeBreite(s);
  const p = s.punkte;
  if (p.length === 1) return Math.hypot(x - p[0].x, y - p[0].y) < grenze;
  for (let i = 0; i < p.length - 1; i++) {
    if (abstandZuStrecke(x, y, p[i].x, p[i].y, p[i + 1].x, p[i + 1].y) < grenze) return true;
  }
  return false;
}

/**
 * Rahmen des gezeichneten Umrisses (Kacheln). Druckabhängige Stifte werden mit vollem Druck breiter als ihre Stärke
 * (`ueberstand` in `stifte.ts`). `rahmenVon` rechnet mit der halben Stärke (Wachsen des Blatts, Radierer); Kacheln
 * zeichnen und erneuern nach diesem Rahmen, sonst fehlte am Rand einer Kachel ein Streifen des Strichs. Unbekannte
 * Arten zeichnen wie der Füller.
 */
export function umrissRahmen(s: Strich): Rahmen {
  const r = rahmenVon(s);
  const mehr = ueberstand(s.werkzeug, s.staerke, s.gefuehl);
  if (!mehr) return r;
  return { x0: r.x0 - mehr, y0: r.y0 - mehr, x1: r.x1 + mehr, y1: r.y1 + mehr };
}

/** Halbe Breite der Linie für Treffer: beim Bleistift die mittlere (er wird flach gehalten breiter). */
function halbeBreite(s: Strich): number {
  return s.werkzeug === 'bleistift' ? s.staerke : s.staerke / 2;
}

// ---------- Lasso ----------

/** Liegt der Punkt im Polygon (gerade/ungerade-Regel)? */
export function imPolygon(x: number, y: number, polygon: ReadonlyArray<{ x: number; y: number }>): boolean {
  let innen = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i];
    const b = polygon[j];
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) innen = !innen;
  }
  return innen;
}

/** Rahmen eines Polygons. */
export function polygonRahmen(polygon: ReadonlyArray<{ x: number; y: number }>): Rahmen {
  const r = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const p of polygon) {
    r.x0 = Math.min(r.x0, p.x);
    r.y0 = Math.min(r.y0, p.y);
    r.x1 = Math.max(r.x1, p.x);
    r.y1 = Math.max(r.y1, p.y);
  }
  return r;
}

/** Liegt mindestens der Anteil `anteil` der Punkte des Strichs im Lasso? */
export function imLasso(s: Strich, polygon: ReadonlyArray<{ x: number; y: number }>, anteil: number, rahmen: Rahmen = polygonRahmen(polygon)): boolean {
  const r = rahmenVon(s);
  if (r.x1 < rahmen.x0 || r.x0 > rahmen.x1 || r.y1 < rahmen.y0 || r.y0 > rahmen.y1 || !s.punkte.length) return false;
  let innen = 0;
  const noetig = Math.ceil(anteil * s.punkte.length);
  for (const [i, p] of s.punkte.entries()) {
    if (imPolygon(p.x, p.y, polygon)) innen++;
    if (innen >= noetig) return true;
    if (innen + (s.punkte.length - i - 1) < noetig) return false;
  }
  return innen >= noetig;
}

/** Rahmen aller Striche, oder null ohne Striche. */
export function gesamtRahmen(striche: readonly Strich[]): Rahmen | null {
  if (!striche.length) return null;
  const r = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const s of striche) {
    const q = rahmenVon(s);
    r.x0 = Math.min(r.x0, q.x0);
    r.y0 = Math.min(r.y0, q.y0);
    r.x1 = Math.max(r.x1, q.x1);
    r.y1 = Math.max(r.y1, q.y1);
  }
  return r;
}
