/** Geometrie der Konstruktion: Umrisse, Schlüsselpunkte, Treffer, Abbilden. Alles rein, in Blattpixeln. */
import { innerhalb, umlaufen, umrisseWaehlen, type QuellZug, type Zug } from './anordnung';
import { ellipsenTeil, flach, kreisbogen, mal, teilAbbilden, type Matrix } from './kurve';
import type { Aussehen, Bogen, Knoten, Kombi, Kurve, Mass, Objekt, Ort, Teilpfad } from './modell';

export const GRAD = Math.PI / 180;
/** So weit darf ein Vieleck höchstens von seiner Rundung abweichen. */
const GENAU = 0.05;

export const weit = (a: Ort, b: Ort): number => Math.hypot(b.x - a.x, b.y - a.y);
export const zwischenpunkt = (a: Ort, b: Ort, t = 0.5): Ort => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
/** Winkel auf 0 bis unter 360 Grad. */
export const winkelNormal = (w: number): number => ((w % 360) + 360) % 360;
export const winkelVon = (a: Ort, b: Ort): number => winkelNormal(Math.atan2(b.y - a.y, b.x - a.x) / GRAD);
/** Richtung eines Winkels als Strecke der Länge 1; waagrecht und senkrecht ohne Rundungsrest. */
export function richtung(w: number): Ort {
  const viertel = w / 90;
  if (Number.isInteger(viertel)) return [{ x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 0, y: -1 }][((viertel % 4) + 4) % 4];
  return { x: Math.cos(w * GRAD), y: Math.sin(w * GRAD) };
}
export function polar(m: Ort, r: number, w: number): Ort {
  const d = richtung(w);
  return { x: m.x + r * d.x, y: m.y + r * d.y };
}
/** Punkt im gedrehten Rahmen um `m`. */
const gedreht = (m: Ort, x: number, y: number, w: number): Ort => {
  const { x: c, y: s } = richtung(w);
  return { x: m.x + c * x - s * y, y: m.y + s * x + c * y };
};
/** Umkehrung von `gedreht`. */
export const imRahmen = (m: Ort, p: Ort, w: number): Ort => gedreht({ x: 0, y: 0 }, p.x - m.x, p.y - m.y, -w);

const schritte = (r: number, grad: number): number => Math.max(2, Math.ceil((Math.abs(grad) * GRAD) / (2 * Math.acos(Math.max(0, 1 - GENAU / Math.max(r, GENAU * 2))))));
function bogenPunkte(m: Ort, r: number, von: number, weite: number): Ort[] {
  const n = schritte(r, weite);
  return Array.from({ length: n + 1 }, (_, i) => polar(m, r, von + (weite * i) / n));
}

export const rechteckEcken = (o: { x: number; y: number; b: number; h: number; w: number }): Ort[] =>
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => gedreht(o, (x * o.b) / 2, (y * o.h) / 2, o.w));

/** Rundet jede Ecke mit dem Radius, so weit die Seiten reichen. */
const eckenRunden = (punkte: readonly Ort[], zu: boolean, radius: number): Ort[] => ecken(punkte, zu, radius, bogenPunkte);
/** `bogen` macht aus Mitte, Radius, Anfang und Weite die Punkte der Rundung. */
function ecken<T extends Ort>(punkte: readonly T[], zu: boolean, radius: number, bogen: (m: Ort, r: number, von: number, weite: number) => T[]): T[] {
  if (radius <= 0 || punkte.length < 3) return [...punkte];
  const n = punkte.length;
  const aus: T[] = [];
  for (let i = 0; i < n; i++) {
    const p = punkte[i];
    if (!zu && (i === 0 || i === n - 1)) {
      aus.push(p);
      continue;
    }
    const [a, b] = [punkte[(i + n - 1) % n], punkte[(i + 1) % n]];
    const [la, lb] = [weit(p, a), weit(p, b)];
    if (la < 1e-6 || lb < 1e-6) continue;
    const [ua, ub] = [{ x: (a.x - p.x) / la, y: (a.y - p.y) / la }, { x: (b.x - p.x) / lb, y: (b.y - p.y) / lb }];
    const halb = Math.acos(Math.min(1, Math.max(-1, ua.x * ub.x + ua.y * ub.y))) / 2;
    if (halb < 0.01 || halb > Math.PI / 2 - 0.001) {
      aus.push(p);
      continue;
    }
    const strecke = Math.min(radius / Math.tan(halb), la / 2, lb / 2);
    const r = strecke * Math.tan(halb);
    const m = { x: p.x + ((ua.x + ub.x) * strecke) / (2 * Math.cos(halb) ** 2), y: p.y + ((ua.y + ub.y) * strecke) / (2 * Math.cos(halb) ** 2) };
    const [von, bis] = [winkelVon(m, { x: p.x + ua.x * strecke, y: p.y + ua.y * strecke }), winkelVon(m, { x: p.x + ub.x * strecke, y: p.y + ub.y * strecke })];
    aus.push(...bogen(m, r, von, ((bis - von + 540) % 360) - 180));
  }
  return aus;
}

const gemerkt = new WeakMap<Objekt, Zug[]>();
/** Umriss als Linienzüge; Rundungen sind fein genug aufgelöst, dass man es nie sieht. Maße haben keinen. */
export function umriss(o: Objekt): Zug[] {
  let z = gemerkt.get(o);
  if (!z) gemerkt.set(o, (z = umrissRechnen(o)));
  return z;
}
function umrissRechnen(o: Objekt): Zug[] {
  switch (o.art) {
    case 'pfad': return [{ punkte: eckenRunden(o.punkte, o.zu, o.rundung), zu: o.zu }];
    case 'rechteck': return [{ punkte: eckenRunden(rechteckEcken(o), true, o.rundung), zu: true }];
    case 'text': case 'bild': return [{ punkte: rechteckEcken(o), zu: true }];
    case 'kurve': return o.teile.map((t) => ({ punkte: flach(t, GENAU), zu: t.zu }));
    case 'ellipse': {
      const n = schritte(Math.max(o.rx, o.ry), 360);
      return [{ punkte: Array.from({ length: n }, (_, i) => gedreht(o, o.rx * Math.cos((i / n) * 2 * Math.PI), o.ry * Math.sin((i / n) * 2 * Math.PI), o.w)), zu: true }];
    }
    case 'bogen': return [{ punkte: bogenPunkte(o, o.r, o.von, o.weite), zu: false }];
    case 'vieleck': return [{ punkte: eckenRunden(vieleckEcken(o), true, o.rundung), zu: true }];
    case 'flaeche': return o.ringe.map((punkte) => ({ punkte, zu: true }));
    case 'gruppe': return o.kinder.flatMap(umriss);
    case 'kombi': return kombiRinge(o).map((punkte) => ({ punkte, zu: true }));
    case 'mass': return [];
  }
}
export const vieleckEcken = (o: { x: number; y: number; r: number; ecken: number; w: number }): Ort[] => Array.from({ length: o.ecken }, (_, i) => polar(o, o.r, o.w + (360 / o.ecken) * i));

/** Schließt das Objekt eine Fläche ein, die sich füllen und kombinieren lässt? */
export const istGeschlossen = (o: Objekt): boolean =>
  o.art === 'text' || o.art === 'bild' ? false : o.art === 'pfad' ? o.zu : o.art === 'kurve' ? o.teile.some((t) => t.zu) : o.art === 'gruppe' ? o.kinder.some(istGeschlossen) : o.art !== 'bogen' && o.art !== 'mass';
/** Text hat Buchstaben zum Füllen, auch wenn er keine Fläche einschließt. */
export const istFuellbar = (o: Objekt): boolean => istGeschlossen(o) || o.art === 'text' || (o.art === 'kurve' && !!o.fuellung);
const ringeVon = (o: Objekt): (readonly Ort[])[] => umriss(o).filter((z) => z.zu).map((z) => z.punkte);

function kombiRinge(o: Kombi): Ort[][] {
  const teile = o.kinder.filter(istGeschlossen).map((k) => (k.art === 'gruppe' ? blaetter([k]).map(ringeVon).filter((r) => r.length) : [ringeVon(k)]));
  const voll = new Set(o.kinder.flatMap((k) => blaetter([k])).filter((k) => k.art === 'kurve' && k.voll).map((k) => umriss(k)[0]?.punkte));
  const in_ = (teil: (readonly Ort[])[][], p: Ort) => teil.some((r) => (voll.has(r[0] as Ort[]) ? umlaufen : innerhalb)(p, r));
  const zuege = teile.flatMap((t, i) => t.flat().map((punkte): QuellZug => ({ punkte, zu: true, quelle: String(i) })));
  return umrisseWaehlen(zuege, (p) => {
    const drin = teile.map((t) => in_(t, p));
    switch (o.weise) {
      case 'vereinen': return drin.some(Boolean);
      case 'schneiden': return drin.every(Boolean);
      case 'abziehen': return drin[0] && !drin.slice(1).some(Boolean);
      case 'ausschliessen': return drin.filter(Boolean).length % 2 === 1;
    }
  });
}

/** Alle Objekte ohne die Gruppen darum; eine Kombination zählt als eines. */
export const blaetter = (objekte: readonly Objekt[]): Objekt[] => objekte.flatMap((o) => (o.art === 'gruppe' ? blaetter(o.kinder) : [o]));

// ---------- Schlüsselpunkte ----------

export type PunktArt = 'ende' | 'mitte' | 'zentrum' | 'viertel';
export interface Schluesselpunkt extends Ort {
  art: PunktArt;
}
const mit = (p: Ort, art: PunktArt): Schluesselpunkt => ({ x: p.x, y: p.y, art });
/** Ecken, dann Seitenmitten, dann die Mitte: Die Reihenfolge steht fest, Maße merken sich die Nummer. */
function vomVieleck(ecken: readonly Ort[], zu: boolean, mitte?: Ort): Schluesselpunkt[] {
  const mitten = ecken.slice(0, zu ? undefined : -1).map((p, i) => mit(zwischenpunkt(p, ecken[(i + 1) % ecken.length]), 'mitte'));
  return [...ecken.map((p) => mit(p, 'ende')), ...mitten, ...(mitte ? [mit(mitte, 'zentrum')] : [])];
}
export function schluesselpunkte(o: Objekt): Schluesselpunkt[] {
  switch (o.art) {
    case 'pfad': return vomVieleck(o.punkte, o.zu);
    case 'rechteck': return vomVieleck(rechteckEcken(o), true, o);
    case 'vieleck': return vomVieleck(vieleckEcken(o), true, o);
    case 'ellipse': return [...[[o.rx, 0], [0, o.ry], [-o.rx, 0], [0, -o.ry]].map(([x, y]) => mit(gedreht(o, x, y, o.w), 'viertel')), mit(o, 'zentrum')];
    case 'bogen': return [mit(polar(o, o.r, o.von), 'ende'), mit(polar(o, o.r, o.von + o.weite), 'ende'), mit(polar(o, o.r, o.von + o.weite / 2), 'mitte'), mit(o, 'zentrum')];
    case 'gruppe': case 'kombi': return o.kinder.flatMap(schluesselpunkte);
    case 'kurve': return o.teile.flatMap((t) => t.knoten.map((p) => mit(p, 'ende')));
    case 'text': case 'bild': return vomVieleck(rechteckEcken(o), true, o);
    case 'flaeche': case 'mass': return [];
  }
}

// ---------- Rahmen und Treffer ----------

export interface Rahmen {
  x: number;
  y: number;
  b: number;
  h: number;
}
/** Maßlinie und Hilfslinien. */
export function massLinien(o: Mass): { a: Ort; b: Ort; hilfen: [Ort, Ort][] } {
  const l = weit(o.a, o.b) || 1;
  const [nx, ny] = [(o.b.y - o.a.y) / l, -(o.b.x - o.a.x) / l];
  const versetzt = (p: Ort, d: number): Ort => ({ x: p.x + nx * d, y: p.y + ny * d });
  const [a, b] = [versetzt(o.a, o.abstand), versetzt(o.b, o.abstand)];
  const v = Math.sign(o.abstand);
  const luecke = Math.min(Math.abs(o.abstand), o.schrift * 0.25) * v;
  return { a, b, hilfen: Math.abs(o.abstand) < 1 ? [] : [o.a, o.b].map((p): [Ort, Ort] => [versetzt(p, luecke), versetzt(p, o.abstand + v * o.schrift * 0.25)]) };
}
/** Punkte, aus denen der Rahmen folgt. */
function randpunkte(o: Objekt): readonly Ort[] {
  if (o.art === 'mass') return Object.values(massLinien(o)).flat(2) as Ort[];
  // Ein Ausschnitt begrenzt, was von der Gruppe zu sehen ist.
  if (o.art === 'gruppe') return (o.ausschnitt ?? o.kinder).flatMap(randpunkte);
  return umriss(o).flatMap((z) => z.punkte);
}
export function rahmenVon(objekte: readonly Objekt[]): Rahmen | null {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const o of objekte) {
    for (const p of randpunkte(o)) {
      x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x);
      y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
    }
  }
  return x0 <= x1 ? { x: x0, y: y0, b: x1 - x0, h: y1 - y0 } : null;
}

/** Nächster Punkt auf a-b. */
export function lot(p: Ort, a: Ort, b: Ort): Ort {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const l2 = dx * dx + dy * dy;
  return zwischenpunkt(a, b, l2 ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0);
}
/** Unbegrenzte Gerade durch einen Punkt im Winkel `w` (Grad). */
export interface Gerade extends Ort {
  w: number;
}
/** Fußpunkt auf einer Geraden. */
export function fusspunkt(p: Ort, g: Gerade): Ort {
  const { x: dx, y: dy } = richtung(g.w);
  const t = (p.x - g.x) * dx + (p.y - g.y) * dy;
  return { x: g.x + dx * t, y: g.y + dy * t };
}
/** Schnittpunkt zweier Geraden; null, wenn sie parallel laufen. */
export function geradenSchnitt(a: Gerade, b: Gerade): Ort | null {
  const [{ x: ax, y: ay }, { x: bx, y: by }] = [richtung(a.w), richtung(b.w)];
  const nenner = ax * by - ay * bx;
  if (Math.abs(nenner) < 1e-6) return null;
  const t = ((b.x - a.x) * by - (b.y - a.y) * bx) / nenner;
  return { x: a.x + ax * t, y: a.y + ay * t };
}
export interface Naechster { p: Ort; a: Ort; b: Ort; weit: number }
/** Nächste Stelle auf den Linien der Züge. */
export function naechsteStelle(p: Ort, zuege: readonly Zug[]): Naechster | null {
  let bester: Naechster | null = null;
  for (const { punkte, zu } of zuege) {
    for (let i = 0; i < (zu ? punkte.length : punkte.length - 1); i++) {
      const [a, b] = [punkte[i], punkte[(i + 1) % punkte.length]];
      const q = lot(p, a, b);
      const d = weit(p, q);
      if (!bester || d < bester.weit) bester = { p: q, a, b, weit: d };
    }
  }
  return bester;
}
export function trifft(o: Objekt, p: Ort, toleranz: number): boolean {
  if (o.art === 'gruppe') return (!o.ausschnitt || o.ausschnitt.some((k) => innerhalb(p, ringeVon(k)))) && o.kinder.some((k) => trifft(k, p, toleranz));
  if (o.art === 'text' || o.art === 'bild') return innerhalb(p, ringeVon(o)) || (naechsteStelle(p, umriss(o))?.weit ?? Infinity) <= toleranz;
  if (o.art === 'mass') {
    const { a, b } = massLinien(o);
    return weit(p, lot(p, a, b)) <= Math.max(toleranz, o.schrift * 0.7);
  }
  const zuege = umriss(o);
  // Offene Kurven füllen sich bis zur Verbindung ihrer Enden.
  if (o.fuellung && (o.art === 'kurve' ? (o.voll ? umlaufen : innerhalb)(p, zuege.map((z) => z.punkte)) : innerhalb(p, ringeVon(o)))) return true;
  return (naechsteStelle(p, zuege)?.weit ?? Infinity) <= toleranz + (o.farbe ? o.staerke / 2 : 0);
}
/** Das oberste Objekt an dieser Stelle; Linien gehen vor Flächen, damit Füllungen nichts verdecken. */
export function objektAn(objekte: readonly Objekt[], p: Ort, toleranz: number): Objekt | null {
  const treffer = objekte.filter((o) => trifft(o, p, toleranz)).reverse();
  return treffer.find((o) => o.art !== 'flaeche') ?? treffer[0] ?? null;
}
export const liegtImRahmen = (o: Objekt, r: Rahmen): boolean => {
  const p = randpunkte(o);
  return p.length > 0 && p.every((q) => q.x >= r.x && q.y >= r.y && q.x <= r.x + r.b && q.y <= r.y + r.h);
};

// ---------- Abbilden ----------

/** Verschieben, drehen, gleichmäßig vergrößern und spiegeln: erst `y` mal `s`, dann `k`, `w` Grad und der Versatz. */
export interface Abbildung {
  k: number;
  w: number;
  s: 1 | -1;
  x: number;
  y: number;
}
export const verschiebung = (x: number, y: number): Abbildung => ({ k: 1, w: 0, s: 1, x, y });
export const abgebildet = (p: Ort, a: Abbildung): Ort => gedreht(a, p.x * a.k, p.y * a.k * a.s, a.w);
/** Abbildung um einen festen Punkt. */
export function umPunkt(m: Ort, a: Omit<Abbildung, 'x' | 'y'>, nach: Ort = m): Abbildung {
  const q = abgebildet(m, { ...a, x: 0, y: 0 });
  return { ...a, x: nach.x - q.x, y: nach.y - q.y };
}

/** Verlauf im eigenen Raum eines Objekts, das um `w` Grad gedreht an `nach` steht; `a` ist seine Lage auf dem Blatt. */
export function verlaufIm<V extends { m: Matrix }>(v: V, a: Ort & { w: number }, nach: Ort = { x: 0, y: 0 }): V {
  return { ...v, m: mal(alsMatrix(umPunkt(a, { k: 1, w: -a.w, s: 1 }, nach)), v.m) };
}
export const alsMatrix = (a: Abbildung): Matrix => {
  const d = richtung(a.w);
  const [c, s] = [d.x * a.k, d.y * a.k];
  return [c, s, -s * a.s, c * a.s, a.x, a.y];
};
/** Verläufe gehen mit; Linien werden nur dicker, wo es so eingestellt ist oder `linien` es verlangt. */
function aussehenAbbilden(o: Aussehen, a: Abbildung, linien: boolean): Partial<Aussehen> {
  const m = o.verlauf || o.linienVerlauf ? alsMatrix(a) : null;
  return {
    ...(m && o.verlauf ? { verlauf: { ...o.verlauf, m: mal(m, o.verlauf.m) } } : {}),
    ...(m && o.linienVerlauf ? { linienVerlauf: { ...o.linienVerlauf, m: mal(m, o.linienVerlauf.m) } } : {}),
    ...((o.waechst || linien) && a.k !== 1 ? { staerke: o.staerke * a.k, ...(o.takt ? { takt: o.takt.map((x) => x * a.k) } : {}) } : {}),
  };
}

/** `linien`: Auch Linien und die Schrift der Maße wachsen mit, etwa wenn das ganze Bild größer wird. */
export function abbilden<T extends Objekt>(o: T, a: Abbildung, linien?: boolean): T;
export function abbilden(alt: Objekt, a: Abbildung, linien = false): Objekt {
  const o: Objekt = { ...alt, ...aussehenAbbilden(alt, a, linien) };
  const p = (q: Ort): Ort => abgebildet(q, a);
  const w = (alt: number): number => winkelNormal(a.w + a.s * alt);
  switch (o.art) {
    case 'pfad': return { ...o, punkte: o.punkte.map(p), rundung: o.rundung * a.k };
    case 'rechteck': return { ...o, ...p(o), b: o.b * a.k, h: o.h * a.k, w: w(o.w), rundung: o.rundung * a.k };
    case 'ellipse': return { ...o, ...p(o), rx: o.rx * a.k, ry: o.ry * a.k, w: w(o.w) };
    case 'bogen': return { ...o, ...p(o), r: o.r * a.k, von: w(a.s > 0 ? o.von : o.von + o.weite) };
    case 'vieleck': return { ...o, ...p(o), r: o.r * a.k, w: w(o.w), rundung: o.rundung * a.k };
    case 'mass': return { ...o, a: p(o.a), b: p(o.b), abstand: o.abstand * a.k * a.s, ...(linien ? { schrift: o.schrift * a.k } : {}) };
    case 'kurve': return { ...o, teile: o.teile.map((t) => teilAbbilden(t, p)) };
    // Text bleibt auch gespiegelt lesbar, er wechselt nur den Platz.
    case 'text': return { ...o, ...p(o), b: o.b * a.k, h: o.h * a.k, groesse: o.groesse * a.k, w: w(o.w) };
    case 'bild': return { ...o, ...p(o), b: o.b * a.k, h: o.h * a.k, w: w(o.w), spiegel: a.s < 0 ? !o.spiegel : o.spiegel };
    case 'flaeche': return { ...o, ort: p(o.ort), ringe: o.ringe.map((r) => r.map(p)) };
    case 'gruppe': return { ...o, kinder: o.kinder.map((k) => abbilden(k, a, linien)), ...(o.ausschnitt ? { ausschnitt: o.ausschnitt.map((k) => abbilden(k, a, linien)) } : {}) };
    case 'kombi': return { ...o, kinder: o.kinder.map((k) => abbilden(k, a, linien)) };
  }
}

/** Die Form als Kurve mit freien Knoten; null, wo das keinen Sinn ergibt. */
export function alsKurve(o: Objekt): Kurve | null {
  const zug = (punkte: readonly Ort[], zu: boolean, rundung: number): Teilpfad => ({ zu, knoten: ecken<Knoten>(punkte.map((p) => ({ x: p.x, y: p.y })), zu, rundung, kreisbogen) });
  const teil = (): Teilpfad | null => {
    switch (o.art) {
      case 'pfad': return zug(o.punkte, o.zu, o.rundung);
      case 'rechteck': return zug(rechteckEcken(o), true, o.rundung);
      case 'vieleck': return zug(vieleckEcken(o), true, o.rundung);
      case 'ellipse': return ellipsenTeil(mal(alsMatrix({ k: 1, w: o.w, s: 1, x: o.x, y: o.y }), [o.rx, 0, 0, o.ry, 0, 0]));
      case 'bogen': return { zu: false, knoten: kreisbogen(o, o.r, o.von, o.weite) };
      default: return null;
    }
  };
  const t = teil();
  if (!t) return null;
  const { id, farbe, staerke, strich, fuellung, verlauf, linienVerlauf, deckung, fuellDeckung, linienDeckung, kappe, ecke, takt, waechst } = o;
  const stil = Object.fromEntries(Object.entries({ verlauf, linienVerlauf, deckung, fuellDeckung, linienDeckung, kappe, ecke, takt, waechst }).filter(([, w]) => w !== undefined));
  return { id, farbe, staerke, strich, fuellung, ...stil, art: 'kurve', teile: [t], voll: false };
}

/** Bogen durch Anfang, Ende und einen Punkt dazwischen; null, wenn die drei auf einer Geraden liegen. */
export function bogenDurch(a: Ort, b: Ort, durch: Ort): Pick<Bogen, 'x' | 'y' | 'r' | 'von' | 'weite'> | null {
  const [bx, by, cx, cy] = [b.x - a.x, b.y - a.y, durch.x - a.x, durch.y - a.y];
  const d = 2 * (bx * cy - by * cx);
  if (Math.abs(d) < 1e-3 * weit(a, b)) return null;
  const [b2, c2] = [bx * bx + by * by, cx * cx + cy * cy];
  const m = { x: a.x + (cy * b2 - by * c2) / d, y: a.y + (bx * c2 - cx * b2) / d };
  const [wa, wb, wd] = [winkelVon(m, a), winkelVon(m, b), winkelVon(m, durch)];
  const vorn = winkelNormal(wd - wa) < winkelNormal(wb - wa);
  return { ...m, r: weit(m, a), von: vorn ? wa : wb, weite: winkelNormal(vorn ? wb - wa : wa - wb) || 360 };
}

/** Linien, an denen gefangen und zwischen denen gefüllt wird. */
export const quellZuege = (objekte: readonly Objekt[]): QuellZug[] => blaetter(objekte).filter((o) => o.art !== 'flaeche' && o.art !== 'text' && o.art !== 'bild').flatMap((o) => umriss(o).map((z) => ({ ...z, quelle: o.id })));
