/**
 * Lineal und Geodreieck (Stufe 2): Lage, Drehung, Einrasten und die Kanten, an denen ein Strich gerade
 * entlangläuft. Reine Rechnung in CSS-Pixeln der Fläche; die Hilfe liegt auf dem Bildschirm, das Blatt rollt darunter.
 *
 * Bedient wird sie mit Fingern (oder der Maus): Ein Finger verschiebt, zwei Finger drehen und verschieben zugleich, der
 * runde Griff dreht mit einem Finger. Der Stift greift sie nie, er zeichnet weiter (`gesten.ts` leitet nur Finger und
 * Maus hierher).
 */
import { VORGABEN } from './vorgaben';

const H = VORGABEN.hilfe;

export const HILFE_ARTEN = ['lineal', 'geodreieck'] as const;
export type HilfeArt = (typeof HILFE_ARTEN)[number];

/** Einrasten: frei in Zehntelgrad, auf ganze Grad oder auf 15 Grad. */
export const RASTEN = ['frei', 'grad', 'typisch'] as const;
export type Rasten = (typeof RASTEN)[number];

/** Länge eines Strichs an der Kante: Anfang und Ende rasten auf Millimeter, auf ganze Zentimeter oder gar nicht ein. */
export const LAENGEN_RASTER = ['frei', 'mm', 'cm'] as const;
export type LaengenRaster = (typeof LAENGEN_RASTER)[number];

/**
 * Lage einer Hilfe. Lineal: `x`, `y` ist die Ecke am Anfang der Skalenkante; Geodreieck: die Mitte der Zeichenkante
 * (Hypotenuse), die Spitze zeigt bei 0 Grad nach unten. `winkel` in Grad, im Uhrzeigersinn.
 */
export interface HilfeLage {
  art: HilfeArt;
  x: number;
  y: number;
  winkel: number;
  /** Steht sie gerade auf einem Rastwinkel? (Die Gradzahl zeigt es.) */
  rastet: boolean;
}

/** Eine gerade Kante: Anfangspunkt, Richtung (Einheitsvektor), Länge und wo auf ihr die Skala bei 0 steht. */
export interface Kante {
  x: number;
  y: number;
  dx: number;
  dy: number;
  laenge: number;
  /** Abstand der Null der Skala vom Anfang der Kante (CSS-Pixel). */
  null: number;
}

/** Die Null der Skala liegt beim Lineal so weit nach dem Anfang (CSS-Pixel), beim Geodreieck in der Mitte. */
export const LINEAL_NULL = 8;

/** Maße einer Hilfe für eine Fläche dieser Breite. */
export function masse(art: HilfeArt, flaechenBreite: number): { laenge: number; tiefe: number } {
  if (art === 'lineal') return { laenge: Math.round(Math.min(H.linealHoechstens, flaechenBreite * H.linealAnteil)), tiefe: H.linealTiefe };
  const laenge = Math.round(Math.min(H.geoHoechstens, flaechenBreite * H.geoAnteil));
  return { laenge, tiefe: laenge / 2 };
}

/** Winkel zum Anzeigen: von -180 bis 180 Grad. */
export function anzeigeWinkel(w: number): number {
  let a = ((w % 360) + 360) % 360;
  if (a > 180) a -= 360;
  return Math.round(a * 10) / 10;
}

/** Nahe an einem Rastwinkel springt die Hilfe hin; dazwischen bleibt sie frei, auf Zehntelgrad. */
export function gerastet(w: number, rasten: Rasten): { winkel: number; rastet: boolean } {
  const zehntel = Math.round(w * 10) / 10;
  if (rasten === 'frei') return { winkel: zehntel, rastet: false };
  const schritt = rasten === 'typisch' ? 15 : 1;
  const ziel = Math.round(w / schritt) * schritt;
  if (Math.abs(w - ziel) <= (rasten === 'typisch' ? H.rastenTypisch : H.rastenGrad)) return { winkel: ziel, rastet: true };
  return { winkel: zehntel, rastet: false };
}

/** Schritt für Mausrad und Tasten: ein Grad bzw. 15 Grad, frei ein Zehntel. */
export function rastSchritt(rasten: Rasten): number {
  return rasten === 'typisch' ? 15 : rasten === 'grad' ? 1 : 0.1;
}

const richtung = (w: number) => {
  const a = (w * Math.PI) / 180;
  return { dx: Math.cos(a), dy: Math.sin(a) };
};

/** Lage eines Punkts im Bezug der Hilfe: `u` entlang der Kante, `v` quer dazu (in die Hilfe hinein positiv). */
function ortIn(h: HilfeLage, p: { x: number; y: number }): { u: number; v: number } {
  const { dx, dy } = richtung(h.winkel);
  const rx = p.x - h.x;
  const ry = p.y - h.y;
  return { u: rx * dx + ry * dy, v: -rx * dy + ry * dx };
}

/** Punkt aus dem Bezug der Hilfe zurück auf die Fläche. */
function ortAus(h: Pick<HilfeLage, 'x' | 'y' | 'winkel'>, u: number, v: number): { x: number; y: number } {
  const { dx, dy } = richtung(h.winkel);
  return { x: h.x + u * dx - v * dy, y: h.y + u * dy + v * dx };
}

/** Die Kanten, an denen gezeichnet wird: beim Lineal beide Längskanten, beim Geodreieck die Zeichenkante. */
export function kanten(h: HilfeLage, flaechenBreite: number): Kante[] {
  const { laenge, tiefe } = masse(h.art, flaechenBreite);
  const { dx, dy } = richtung(h.winkel);
  if (h.art === 'lineal') {
    const unten = ortAus(h, 0, tiefe);
    return [{ x: h.x, y: h.y, dx, dy, laenge, null: LINEAL_NULL }, { x: unten.x, y: unten.y, dx, dy, laenge, null: LINEAL_NULL }];
  }
  const anfang = ortAus(h, -laenge / 2, 0);
  return [{ x: anfang.x, y: anfang.y, dx, dy, laenge, null: laenge / 2 }];
}

/** Liegt der Punkt auf der Hilfe (dann greift ein Finger sie)? */
export function trifft(h: HilfeLage, flaechenBreite: number, p: { x: number; y: number }): boolean {
  const { laenge, tiefe } = masse(h.art, flaechenBreite);
  const { u, v } = ortIn(h, p);
  if (h.art === 'lineal') return u >= 0 && u <= laenge && v >= 0 && v <= tiefe;
  return v >= 0 && v <= tiefe - Math.abs(u);
}

/** Mitte des runden Griffs zum Drehen. */
export function griffOrt(h: HilfeLage, flaechenBreite: number): { x: number; y: number } {
  const { laenge, tiefe } = masse(h.art, flaechenBreite);
  if (h.art === 'lineal') return ortAus(h, laenge - H.griffAbstand - H.griffRadius, tiefe / 2);
  return ortAus(h, laenge / 2 - H.griffAbstand - H.griffRadius, H.griffAbstand + H.griffRadius - 8);
}

/** Ort der Gradzahl: Mitte des Lineals; beim Geodreieck unter der Winkelskala, damit sie keine Zahl verdeckt. */
export function gradOrt(h: HilfeLage, flaechenBreite: number): { x: number; y: number } {
  const { laenge, tiefe } = masse(h.art, flaechenBreite);
  return h.art === 'lineal' ? ortAus(h, laenge / 2, tiefe / 2) : ortAus(h, 0, tiefe * 0.64);
}

/** Drehpunkt: Mitte des Lineals bzw. Schwerpunkt des Geodreiecks. */
export function mitte(h: HilfeLage, flaechenBreite: number): { x: number; y: number } {
  const { laenge, tiefe } = masse(h.art, flaechenBreite);
  return h.art === 'lineal' ? ortAus(h, laenge / 2, tiefe / 2) : ortAus(h, 0, tiefe / 3);
}

/** Die Hilfe um ihren Drehpunkt auf `winkel` gedreht. */
export function gedreht(h: HilfeLage, flaechenBreite: number, winkel: number, rastet: boolean): HilfeLage {
  const m = mitte(h, flaechenBreite);
  const { laenge, tiefe } = masse(h.art, flaechenBreite);
  const bezug = h.art === 'lineal' ? { u: laenge / 2, v: tiefe / 2 } : { u: 0, v: tiefe / 3 };
  const { dx, dy } = richtung(winkel);
  return { ...h, winkel, rastet, x: m.x - bezug.u * dx + bezug.v * dy, y: m.y - bezug.u * dy - bezug.v * dx };
}

/** Anfangslage: waagrecht, mittig, etwas über der Mitte der Fläche. */
export function anfangsLage(art: HilfeArt, breite: number, hoehe: number): HilfeLage {
  const { laenge, tiefe } = masse(art, breite);
  if (art === 'lineal') return { art, x: Math.round((breite - laenge) / 2), y: Math.round(hoehe * 0.45 - tiefe / 2), winkel: 0, rastet: true };
  return { art, x: Math.round(breite / 2), y: Math.round(hoehe * 0.45 - tiefe / 2), winkel: 0, rastet: true };
}

/**
 * Die Kante, an der ein Strich entlangläuft: Er beginnt höchstens `fangenPixel` neben einer Kante (innerhalb ihrer
 * Länge). `seite` sagt, auf welcher Seite der Kante er liegt; `versatz` ist der halbe Strich, damit er an der Kante
 * anliegt statt darunter.
 */
export interface Anlage {
  kante: Kante;
  seite: 1 | -1;
  versatz: number;
  /** Schritt der Länge auf der Kante in CSS-Pixeln (ein Millimeter oder ein Zentimeter im Zoom); fehlt bei "frei". */
  schritt?: number;
  /** Lagen auf der Kante, an denen vorhandene Linien sie kreuzen (aufsteigend); dort ankern Anfang und Ende zuerst. */
  anker?: readonly number[];
}

/**
 * Wo kreuzen Linienzüge die Kante (als Gerade gedacht)? Liefert die Lagen `t` aufsteigend, ohne Doppel. So ankert ein
 * Strich am Lineal genau an einer schon gezeichneten Linie oder an der Kante einer Form.
 */
export function schnittLagen(k: Kante, zuege: readonly (readonly { x: number; y: number }[])[]): number[] {
  const lagen: number[] = [];
  const quer = (p: { x: number; y: number }) => (p.x - k.x) * -k.dy + (p.y - k.y) * k.dx;
  for (const zug of zuege) {
    for (let i = 1; i < zug.length; i++) {
      const p = zug[i - 1];
      const q = zug[i];
      const dp = quer(p);
      const dq = quer(q);
      if ((dp > 0 && dq > 0) || (dp < 0 && dq < 0) || dp === dq) continue;
      const f = dp / (dp - dq);
      lagen.push(lageAuf(k, { x: p.x + f * (q.x - p.x), y: p.y + f * (q.y - p.y) }));
    }
  }
  lagen.sort((a, b) => a - b);
  return lagen.filter((t, i) => i === 0 || t - lagen[i - 1] > 0.5);
}

export function anlageFuer(
  h: HilfeLage,
  flaechenBreite: number,
  p: { x: number; y: number },
  halbeBreite: number,
  laenge: { raster: LaengenRaster; mmPx: number } = { raster: 'frei', mmPx: 1 },
): Anlage | null {
  let beste: { kante: Kante; abstand: number } | null = null;
  for (const k of kanten(h, flaechenBreite)) {
    const rx = p.x - k.x;
    const ry = p.y - k.y;
    const t = rx * k.dx + ry * k.dy;
    if (t < -H.fangenPixel || t > k.laenge + H.fangenPixel) continue;
    const abstand = -rx * k.dy + ry * k.dx;
    if (Math.abs(abstand) <= H.fangenPixel && (!beste || Math.abs(abstand) < Math.abs(beste.abstand))) beste = { kante: k, abstand };
  }
  if (!beste) return null;
  const schritt = laenge.raster === 'mm' ? laenge.mmPx : laenge.raster === 'cm' ? laenge.mmPx * 10 : 0;
  // Die Linie liegt immer außen an der Kante, auch wenn der Stift knapp auf der Hilfe aufsetzt: sonst läge sie darunter.
  const m = mitte(h, flaechenBreite);
  const innen = -(m.x - beste.kante.x) * beste.kante.dy + (m.y - beste.kante.y) * beste.kante.dx;
  return { kante: beste.kante, seite: innen > 0 ? -1 : 1, versatz: halbeBreite + 1, ...(schritt > 0 ? { schritt } : {}) };
}

/**
 * Lage `t` auf der Kante gerastet: zuerst an einem nahen Schnittpunkt mit vorhandenen Linien (`anker`), sonst auf der
 * nächsten Marke der Skala; ohne beides unverändert.
 */
export function aufMarke(a: Anlage, t: number, fang: number = H.ankerPixel): number {
  let naechster: number | null = null;
  for (const s of a.anker ?? []) if (Math.abs(s - t) <= fang && (naechster === null || Math.abs(s - t) < Math.abs(naechster - t))) naechster = s;
  if (naechster !== null) return naechster;
  if (!a.schritt) return t;
  return a.kante.null + Math.round((t - a.kante.null) / a.schritt) * a.schritt;
}

/** Lage eines Orts auf der Kante: Abstand vom Anfang der Kante, längs gemessen. */
export const lageAuf = (k: Kante, p: { x: number; y: number }): number => (p.x - k.x) * k.dx + (p.y - k.y) * k.dy;

/** Ort an der Stelle `t` der Kante, um den halben Strich daneben. */
export function punktAuf(a: Anlage, t: number): { x: number; y: number } {
  const k = a.kante;
  const quer = a.versatz * a.seite;
  return { x: k.x + t * k.dx - quer * k.dy, y: k.y + t * k.dy + quer * k.dx };
}

/**
 * Wo enden vorhandene Linienzüge genau auf der Bahn eines Strichs an dieser Kante (die Linie um den halben Strich
 * daneben)? Liefert ihre Lagen `t`. So setzt eine neue Linie am Lineal genau am Ende einer gezogenen an.
 */
export function endLagen(a: Anlage, zuege: readonly (readonly { x: number; y: number }[])[], toleranz: number = H.endPixel): number[] {
  const bahn = punktAuf(a, 0);
  const quer = (p: { x: number; y: number }) => (p.x - bahn.x) * -a.kante.dy + (p.y - bahn.y) * a.kante.dx;
  const lagen: number[] = [];
  for (const zug of zuege) {
    const enden = zug.length > 1 ? [zug[0], zug[zug.length - 1]] : zug.slice(0, 1);
    for (const p of enden) if (Math.abs(quer(p)) <= toleranz) lagen.push(lageAuf(a.kante, p));
  }
  return lagen;
}

/** Eine gerade Strecke von `a` nach `b`. */
export interface Strecke {
  a: { x: number; y: number };
  b: { x: number; y: number };
}

/**
 * Wächst die neue Strecke mit einer vorhandenen zusammen? Ja, wenn beide auf derselben Geraden liegen (beide Enden der
 * neuen höchstens `toleranz` neben der alten) und sich berühren oder überlappen. Dann die vereinte Strecke in der
 * Richtung der alten, sonst null.
 */
export function streckenVereint(alt: Strecke, neu: Strecke, toleranz: number): Strecke | null {
  const dx = alt.b.x - alt.a.x;
  const dy = alt.b.y - alt.a.y;
  const laenge = Math.hypot(dx, dy);
  if (laenge < 1e-9) return null;
  const ux = dx / laenge;
  const uy = dy / laenge;
  const laengs = (p: { x: number; y: number }) => (p.x - alt.a.x) * ux + (p.y - alt.a.y) * uy;
  const quer = (p: { x: number; y: number }) => (p.x - alt.a.x) * -uy + (p.y - alt.a.y) * ux;
  if (Math.abs(quer(neu.a)) > toleranz || Math.abs(quer(neu.b)) > toleranz) return null;
  const s1 = Math.min(laengs(neu.a), laengs(neu.b));
  const s2 = Math.max(laengs(neu.a), laengs(neu.b));
  if (s2 < -toleranz || s1 > laenge + toleranz) return null;
  const von = Math.min(0, s1);
  const bis = Math.max(laenge, s2);
  return { a: { x: alt.a.x + von * ux, y: alt.a.y + von * uy }, b: { x: alt.a.x + bis * ux, y: alt.a.y + bis * uy } };
}

interface Finger {
  x: number;
  y: number;
}

/**
 * Fingersteuerung einer Hilfe. `runter` sagt, ob sie den Finger nimmt: einen ersten, der auf ihr landet, und einen
 * zweiten, solange schon einer auf ihr liegt (der darf überall aufsetzen). Mit einem Finger verschiebt sie sich, am
 * Griff dreht sie sich, mit zweien dreht und verschiebt sie sich wie die Finger.
 */
export class HilfeBedienung {
  private readonly finger = new Map<number, Finger>();
  private start: { lage: HilfeLage; griff: boolean; paar: { winkel: number; mitte: Finger } | null; erster: Finger } | null = null;

  constructor(
    private readonly zugriff: {
      lage(): HilfeLage | null;
      setzen(lage: HilfeLage): void;
      rasten(): Rasten;
      breite(): number;
    },
  ) {}

  get greift(): boolean {
    return this.finger.size > 0;
  }

  runter(id: number, p: Finger): boolean {
    const h = this.zugriff.lage();
    if (!h) return false;
    if (this.finger.size === 0) {
      const breite = this.zugriff.breite();
      const g = griffOrt(h, breite);
      const amGriff = Math.hypot(p.x - g.x, p.y - g.y) <= H.griffRadius + 6;
      if (!amGriff && !trifft(h, breite, p)) return false;
      this.finger.set(id, { ...p });
      this.neuAnsetzen(amGriff);
      return true;
    }
    if (this.finger.size === 1) {
      this.finger.set(id, { ...p });
      this.neuAnsetzen(false);
      return true;
    }
    return false;
  }

  bewegt(id: number, p: Finger): void {
    if (!this.finger.has(id) || !this.start) return;
    this.finger.set(id, { ...p });
    const s = this.start;
    const breite = this.zugriff.breite();
    const rasten = this.zugriff.rasten();
    if (this.finger.size >= 2 && s.paar) {
      const [a, b] = [...this.finger.values()];
      const w = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
      const g = gerastet(s.lage.winkel + w - s.paar.winkel, rasten);
      const gedrehte = gedreht(s.lage, breite, g.winkel, g.rastet);
      const dx = (a.x + b.x) / 2 - s.paar.mitte.x;
      const dy = (a.y + b.y) / 2 - s.paar.mitte.y;
      this.zugriff.setzen({ ...gedrehte, x: gedrehte.x + dx, y: gedrehte.y + dy });
      return;
    }
    if (s.griff) {
      const m = mitte(s.lage, breite);
      const vorher = (Math.atan2(s.erster.y - m.y, s.erster.x - m.x) * 180) / Math.PI;
      const jetzt = (Math.atan2(p.y - m.y, p.x - m.x) * 180) / Math.PI;
      const g = gerastet(s.lage.winkel + jetzt - vorher, rasten);
      this.zugriff.setzen(gedreht(s.lage, breite, g.winkel, g.rastet));
      return;
    }
    this.zugriff.setzen({ ...s.lage, x: s.lage.x + p.x - s.erster.x, y: s.lage.y + p.y - s.erster.y });
  }

  hoch(id: number): void {
    if (!this.finger.delete(id)) return;
    if (this.finger.size) this.neuAnsetzen(false);
    else this.start = null;
  }

  /** Ein Finger mehr oder weniger: von der jetzigen Lage aus weiterrechnen, damit nichts springt. */
  private neuAnsetzen(griff: boolean): void {
    const lage = this.zugriff.lage();
    const [a, b] = [...this.finger.values()];
    if (!lage || !a) {
      this.start = null;
      return;
    }
    this.start = {
      lage,
      griff,
      erster: { ...a },
      paar: b ? { winkel: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI, mitte: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } } : null,
    };
  }
}
