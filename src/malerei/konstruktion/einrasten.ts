/**
 * Einrasten beim Konstruieren: Punkte und Schnittpunkte, Hilfslinien, Raster, Linien und feste Winkel, in
 * dieser Reihenfolge.
 */
import { schnittpunkte } from './anordnung';
import { blaetter, fusspunkt, GRAD, geradenSchnitt, lot, naechsteStelle, polar, quellZuege, richtung, schluesselpunkte, weit, winkelVon, type Gerade, type PunktArt } from './geometrie';
import { fluchtGeraden } from '../flucht';
import type { Bezug, Objekt, Ort } from './modell';

export interface FangWahl {
  an: boolean;
  punkte: boolean;
  linien: boolean;
  raster: boolean;
  winkel: boolean;
  hilfslinien: boolean;
  /** Winkelschritt in Grad. */
  schritt: number;
  /** Längenschritt in Einheiten des Maßstabs; 0 lässt Längen frei. */
  laenge: number;
}
export const LAENGEN_SCHRITTE = [0, 0.1, 0.5, 1, 5, 10] as const;
export const WINKEL_SCHRITTE = [1, 5, 10, 15, 30, 45, 90] as const;

export type FangArt = PunktArt | 'schnitt' | 'raster' | 'linie' | 'winkel' | 'hilfslinie' | 'flucht';
export interface Fang {
  p: Ort;
  art: FangArt | null;
  /** Woran ein Maß hängen kann. */
  bezug?: Bezug;
  /** Winkel zum Ausgangspunkt, wenn er eingerastet ist. */
  winkel?: number;
}
export type RasterNetz = { art: 'quadrat' | 'iso'; abstand: number; breite: number } | null;

export interface Netzpunkte {
  objekte: readonly Objekt[];
  punkte: (Ort & { art: PunktArt; bezug?: Bezug })[];
  schnitte: Ort[];
}
const gemerkt = new WeakMap<readonly Objekt[], Netzpunkte>();
/** Fangpunkte einer Liste von Objekten; bleibt gemerkt, solange die Liste dieselbe ist. */
export function netzVon(objekte: readonly Objekt[]): Netzpunkte {
  let n = gemerkt.get(objekte);
  if (!n) {
    const punkte = blaetter(objekte).flatMap((o) => schluesselpunkte(o).map((p, nr) => ({ ...p, bezug: { id: o.id, nr } })));
    gemerkt.set(objekte, (n = { objekte, punkte, schnitte: schnittpunkte(quellZuege(objekte)) }));
  }
  return n;
}

export function rasterPunkt(p: Ort, r: NonNullable<RasterNetz>): Ort {
  const a = r.abstand;
  if (r.art === 'quadrat') return { x: Math.round(p.x / a) * a, y: Math.round(p.y / a) * a };
  // Dieselben Linien wie in der Ansicht: Spalten im Abstand a * cos 30, jede zweite um einen halben Abstand versetzt.
  const spalte = Math.round(p.x / (a * Math.cos(30 * GRAD)));
  const versatz = -r.breite * Math.tan(30 * GRAD) + (Math.abs(spalte) % 2 ? a / 2 : 0);
  return { x: spalte * a * Math.cos(30 * GRAD), y: Math.round((p.y - versatz) / a) * a + versatz };
}

/** Die Linien der Drittelteilung. */
export const drittelLinien = (breite: number, hoehe: number): Gerade[] => [1, 2].flatMap((n) => [{ x: (breite * n) / 3, y: 0, w: 90 }, { x: 0, y: (hoehe * n) / 3, w: 0 }]);

/** Schnitt des Strahls von `von` im Winkel `w` mit der Geraden durch a und b. */
function strahlSchnitt(von: Ort, w: number, a: Ort, b: Ort): Ort | null {
  const { x: dx, y: dy } = richtung(w);
  const [ex, ey] = [b.x - a.x, b.y - a.y];
  const nenner = dx * ey - dy * ex;
  if (Math.abs(nenner) < 1e-6 * Math.hypot(ex, ey)) return null;
  const t = ((a.x - von.x) * ey - (a.y - von.y) * ex) / nenner;
  return t > 0 ? { x: von.x + dx * t, y: von.y + dy * t } : null;
}

/** Hilfslinie, die am nächsten an p vorbeiläuft. */
function aufHilfslinie(p: Ort, hilfen: readonly Gerade[], weite: number): { g: Gerade; p: Ort } | null {
  let beste: { g: Gerade; p: Ort } | null = null;
  let d = weite * 0.8;
  for (const g of hilfen) {
    const q = fusspunkt(p, g);
    if (weit(p, q) < d) [d, beste] = [weit(p, q), { g, p: q }];
  }
  return beste;
}
/** Wo sich Hilfslinien in der Nähe untereinander und mit der nächsten gezeichneten Linie kreuzen. */
function hilfsSchnitte(p: Ort, hilfen: readonly Gerade[], objekte: readonly Objekt[], weite: number): Ort[] {
  const nah = hilfen.filter((g) => weit(p, fusspunkt(p, g)) < weite);
  if (!nah.length) return [];
  const aus = nah.flatMap((g, i) => nah.slice(i + 1).map((h) => geradenSchnitt(g, h))).filter((q): q is Ort => !!q);
  const linie = naechsteStelle(p, quellZuege(objekte));
  if (linie && linie.weit < weite) {
    for (const g of nah) {
      const q = geradenSchnitt(g, { ...linie.a, w: winkelVon(linie.a, linie.b) });
      if (q && weit(q, lot(q, linie.a, linie.b)) < 1e-3) aus.push(q);
    }
  }
  return aus;
}

export interface FangLage {
  netz: Netzpunkte;
  raster: RasterNetz;
  hilfslinien?: readonly Gerade[];
  /** Linien eines Rasters, das keine Punkte hat; sie wirken wie Hilfslinien. */
  rasterlinien?: readonly Gerade[];
  /** Fluchtpunkte: Eine Strecke rastet zu ihnen hin ein. */
  flucht?: readonly Ort[];
  wahl: FangWahl;
  /** Fangweite in Blattpixeln. */
  weite: number;
  /** Ausgangspunkt der entstehenden Strecke, für feste Winkel. */
  von?: Ort;
  /** Umschalt: immer auf einen festen Winkel. */
  nurWinkel?: boolean;
  /** Gar nicht einrasten; ein erzwungener Winkel gilt trotzdem. */
  frei?: boolean;
}

export function fangen(p: Ort, l: FangLage): Fang {
  const { wahl, weite, von } = l;
  const winkelZu = (q: Ort): { w: number; p: Ort } | null => {
    if (!von || weit(von, q) < 1e-6) return null;
    const w = Math.round(winkelVon(von, q) / wahl.schritt) * wahl.schritt;
    const d = richtung(w);
    const r = (q.x - von.x) * d.x + (q.y - von.y) * d.y;
    return { w: w % 360, p: polar(von, r, w) };
  };
  if (l.nurWinkel) {
    const f = winkelZu(p);
    if (f) return { p: f.p, art: 'winkel', winkel: f.w };
  }
  if (l.frei) return { p, art: null };
  const winkel = wahl.winkel ? winkelZu(p) : null;
  const imWinkel = winkel && weit(p, winkel.p) < weite * 0.6 ? winkel : null;
  const flucht = (wahl.raster && l.flucht) || [];
  const fluchtlinien = von ? fluchtGeraden(von, flucht) : [];
  const hilfen = [...((wahl.hilfslinien && l.hilfslinien) || []), ...((wahl.raster && l.rasterlinien) || []), ...fluchtlinien];
  if (wahl.punkte || hilfen.length || flucht.length) {
    let bester: Fang | null = null;
    let d = weite;
    // Enden und Schnittpunkte liegen oft neben einer Mitte: Sie dürfen etwas weiter weg sein.
    const pruefen = (q: Ort, art: FangArt, bezug?: Bezug): void => {
      const e = weit(p, q) * (art === 'ende' || art === 'schnitt' ? 0.8 : 1);
      if (e < d) [d, bester] = [e, { p: { x: q.x, y: q.y }, art, bezug }];
    };
    if (wahl.punkte) {
      for (const q of l.netz.punkte) pruefen(q, q.art, q.bezug);
      for (const q of l.netz.schnitte) pruefen(q, 'schnitt');
    }
    for (const q of flucht) pruefen(q, 'flucht');
    // Am Ausgangspunkt treffen sich alle Fluchtlinien; das ist kein Ziel.
    for (const q of hilfsSchnitte(p, hilfen, wahl.linien ? l.netz.objekte : [], weite)) if (!fluchtlinien.length || !von || weit(q, von) > 1e-3) pruefen(q, 'schnitt');
    if (bester) return bester;
  }
  const hilfe = aufHilfslinie(p, hilfen, weite);
  if (hilfe && fluchtlinien.includes(hilfe.g)) return { p: hilfe.p, art: 'flucht' };
  if (hilfe) {
    const kreuzt = imWinkel && von && geradenSchnitt({ ...von, w: imWinkel.w }, hilfe.g);
    if (kreuzt && weit(kreuzt, p) < weite * 1.5) return { p: kreuzt, art: 'hilfslinie', winkel: imWinkel.w };
    // Entlang der Hilfslinie zählt weiter das Raster.
    const r = wahl.raster && l.raster?.art === 'quadrat' && hilfe.g.w % 90 === 0 ? rasterPunkt(hilfe.p, l.raster) : null;
    const q = r && (hilfe.g.w === 0 ? { x: r.x, y: hilfe.p.y } : { x: hilfe.p.x, y: r.y });
    return { p: q && weit(q, hilfe.p) < weite * 0.6 ? q : hilfe.p, art: 'hilfslinie' };
  }
  if (wahl.raster && l.raster) {
    const q = rasterPunkt(p, l.raster);
    if (weit(p, q) < Math.min(weite, l.raster.abstand * 0.45)) return { p: q, art: 'raster' };
  }
  const linie = wahl.linien ? naechsteStelle(p, quellZuege(l.netz.objekte)) : null;
  if (linie && linie.weit < weite * 0.8) {
    const s = imWinkel && von && strahlSchnitt(von, imWinkel.w, linie.a, linie.b);
    if (s && weit(s, p) < weite * 1.5 && weit(s, lot(s, linie.a, linie.b)) < 1e-3) return { p: s, art: 'linie', winkel: imWinkel.w };
    return { p: linie.p, art: 'linie' };
  }
  return imWinkel ? { p: imWinkel.p, art: 'winkel', winkel: imWinkel.w } : { p, art: null };
}
