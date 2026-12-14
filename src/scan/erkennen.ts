/**
 * Seitenerkennung der Kamera (Stufe B), ohne DOM und ohne fremde Bibliothek: Die Kamera liefert ein kleines
 * Graubild (lange Kante etwa 360 Pixel), daraus entsteht das Viereck der Seite. Dazu die Rechnung fürs Geraderücken
 * (Homographie), der Falz einer Doppelseite und der Stillstand für das automatische Auslösen.
 *
 * Verfahren: weichzeichnen, Schwelle nach Otsu, größte helle zusammenhängende Fläche; ihre Ecken sind die äußersten
 * Punkte in den vier Diagonalrichtungen. Eine Fläche zählt nur als Seite, wenn sie groß genug ist, sich deutlich vom
 * Grund abhebt und ein Viereck sie gut ausfüllt. Seiten, die bis knapp 40 Grad schief liegen, werden so gefunden.
 */
import { otsuSchwelle } from './qualitaet';

export interface Punkt {
  x: number;
  y: number;
}

/** Ecken im Uhrzeigersinn ab oben links: oben links, oben rechts, unten rechts, unten links. */
export type Viereck = [Punkt, Punkt, Punkt, Punkt];

export interface GrauBild {
  daten: Uint8Array;
  breite: number;
  hoehe: number;
}

/** Grenzen der Erkennung; einstellbar an einem Ort. */
export const ERKENNUNG = {
  /** Kleinster Anteil der Seite am Bild. */
  mindestFlaeche: 0.12,
  /** Kleinster Abstand zwischen Seite und Grund in Grauwerten. */
  mindestKontrast: 28,
  /** Wie gut das Viereck die Fläche trifft (Fläche der hellen Pixel geteilt durch Fläche des Vierecks). */
  mindestFuellung: 0.72,
  /** Radius des Weichzeichners in Pixeln des kleinen Bilds. */
  weich: 2,
} as const;

// ---------- Bildvorbereitung ----------

/** Graubild aus RGBA (Rec. 601). */
export function grauAusRgba(rgba: ArrayLike<number>, breite: number, hoehe: number): GrauBild {
  const daten = new Uint8Array(breite * hoehe);
  for (let i = 0, j = 0; i < daten.length; i++, j += 4) daten[i] = (rgba[j] * 299 + rgba[j + 1] * 587 + rgba[j + 2] * 114 + 500) / 1000;
  return { daten, breite, hoehe };
}

/** Kastenweichzeichner mit Radius `r`, waagrecht und senkrecht. */
export function weichzeichnen(b: GrauBild, r: number): GrauBild {
  if (r <= 0) return b;
  const { breite: w, hoehe: h } = b;
  const zwischen = new Uint8Array(w * h);
  const aus = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    let summe = 0;
    for (let x = -r; x <= r; x++) summe += b.daten[y * w + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) {
      zwischen[y * w + x] = summe / (2 * r + 1);
      summe += b.daten[y * w + Math.min(w - 1, x + r + 1)] - b.daten[y * w + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let summe = 0;
    for (let y = -r; y <= r; y++) summe += zwischen[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) {
      aus[y * w + x] = summe / (2 * r + 1);
      summe += zwischen[Math.min(h - 1, y + r + 1) * w + x] - zwischen[Math.max(0, y - r) * w + x];
    }
  }
  return { daten: aus, breite: w, hoehe: h };
}

// ---------- Seite finden ----------

export interface Fund {
  ecken: Viereck;
  /** Anteil der Seite am Bild. */
  anteil: number;
}

function flaeche(v: readonly Punkt[]): number {
  let s = 0;
  for (let i = 0; i < v.length; i++) {
    const a = v[i];
    const b = v[(i + 1) % v.length];
    s += a.x * b.y - b.x * a.y;
  }
  return Math.abs(s) / 2;
}

function konvex(v: Viereck): boolean {
  let vorzeichen = 0;
  for (let i = 0; i < 4; i++) {
    const a = v[i];
    const b = v[(i + 1) % 4];
    const c = v[(i + 2) % 4];
    const k = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(k) < 1e-9) return false;
    const s = Math.sign(k);
    if (vorzeichen && s !== vorzeichen) return false;
    vorzeichen = s;
  }
  return true;
}

/** Viereck der Seite im Graubild oder null, wenn keine Seite klar zu sehen ist. */
export function seiteFinden(roh: GrauBild): Fund | null {
  const b = weichzeichnen(roh, ERKENNUNG.weich);
  const { breite: w, hoehe: h, daten } = b;
  const verteilung = new Array<number>(256).fill(0);
  for (const v of daten) verteilung[v]++;
  const schwelle = otsuSchwelle(verteilung);
  // Kontrast: Mittel über und unter der Schwelle.
  let hell = 0;
  let nHell = 0;
  let dunkel = 0;
  for (let i = 0; i < 256; i++) {
    if (i > schwelle) {
      hell += i * verteilung[i];
      nHell += verteilung[i];
    } else dunkel += i * verteilung[i];
  }
  const nDunkel = daten.length - nHell;
  if (!nHell || !nDunkel || hell / nHell - dunkel / nDunkel < ERKENNUNG.mindestKontrast) return null;

  // Größte helle Fläche (Nachbarn waagrecht und senkrecht).
  const marke = new Int32Array(w * h).fill(-1);
  const stapel = new Int32Array(w * h);
  let besteNummer = -1;
  let besteGroesse = 0;
  let nummer = 0;
  for (let start = 0; start < daten.length; start++) {
    if (daten[start] <= schwelle || marke[start] !== -1) continue;
    let oben = 0;
    stapel[oben++] = start;
    marke[start] = nummer;
    let groesse = 0;
    while (oben) {
      const i = stapel[--oben];
      groesse++;
      const x = i % w;
      const nachbarn = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w];
      for (const n of nachbarn) {
        if (n < 0 || n >= daten.length || marke[n] !== -1 || daten[n] <= schwelle) continue;
        marke[n] = nummer;
        stapel[oben++] = n;
      }
    }
    if (groesse > besteGroesse) {
      besteGroesse = groesse;
      besteNummer = nummer;
    }
    nummer++;
  }
  if (besteNummer < 0 || besteGroesse < ERKENNUNG.mindestFlaeche * w * h) return null;

  // Äußerste Punkte in den vier Diagonalrichtungen.
  let ol = { x: 0, y: 0, s: Infinity };
  let or = { x: 0, y: 0, s: -Infinity };
  let ur = { x: 0, y: 0, s: -Infinity };
  let ul = { x: 0, y: 0, s: -Infinity };
  for (let i = 0; i < marke.length; i++) {
    if (marke[i] !== besteNummer) continue;
    const x = i % w;
    const y = (i - x) / w;
    if (x + y < ol.s) ol = { x, y, s: x + y };
    if (x - y > or.s) or = { x, y, s: x - y };
    if (x + y > ur.s) ur = { x, y, s: x + y };
    if (y - x > ul.s) ul = { x, y, s: y - x };
  }
  // Pixelmitte, rechte und untere Ränder schließen die Pixel mit ein.
  const ecken: Viereck = [
    { x: ol.x, y: ol.y },
    { x: or.x + 1, y: or.y },
    { x: ur.x + 1, y: ur.y + 1 },
    { x: ul.x, y: ul.y + 1 },
  ];
  const f = flaeche(ecken);
  if (!konvex(ecken) || f <= 0 || besteGroesse / f < ERKENNUNG.mindestFuellung) return null;
  return { ecken, anteil: f / (w * h) };
}

// ---------- Geraderücken ----------

function strecke(a: Punkt, b: Punkt): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** Maß der geraden Seite: Mittel der gegenüberliegenden Kanten. */
export function zielMassVon(v: Viereck): { breite: number; hoehe: number } {
  return {
    breite: (strecke(v[0], v[1]) + strecke(v[3], v[2])) / 2,
    hoehe: (strecke(v[0], v[3]) + strecke(v[1], v[2])) / 2,
  };
}

/** Löst A·x = b (n mal n) mit Gauß und Spaltenpivot; null, wenn das System nicht lösbar ist. */
function loesen(a: number[][], b: number[]): number[] | null {
  const n = b.length;
  const m = a.map((z, i) => [...z, b[i]]);
  for (let s = 0; s < n; s++) {
    let p = s;
    for (let z = s + 1; z < n; z++) if (Math.abs(m[z][s]) > Math.abs(m[p][s])) p = z;
    if (Math.abs(m[p][s]) < 1e-12) return null;
    [m[s], m[p]] = [m[p], m[s]];
    for (let z = s + 1; z < n; z++) {
      const f = m[z][s] / m[s][s];
      for (let k = s; k <= n; k++) m[z][k] -= f * m[s][k];
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let z = n - 1; z >= 0; z--) {
    let s = m[z][n];
    for (let k = z + 1; k < n; k++) s -= m[z][k] * x[k];
    x[z] = s / m[z][z];
  }
  return x;
}

/** Homographie, die die vier Punkte `von` auf `nach` abbildet, als 3x3 in einer Reihe (h33 = 1). */
export function homographie(von: readonly Punkt[], nach: readonly Punkt[]): number[] | null {
  const a: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = von[i];
    const { x: u, y: v } = nach[i];
    a.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    a.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }
  const h = loesen(a, b);
  return h ? [...h, 1] : null;
}

export function abbilden(h: readonly number[], p: Punkt): Punkt {
  const n = h[6] * p.x + h[7] * p.y + h[8];
  return { x: (h[0] * p.x + h[1] * p.y + h[2]) / n, y: (h[3] * p.x + h[4] * p.y + h[5]) / n };
}

/**
 * Entzerrt die Seite `v` aus dem RGBA-Bild `quelle` in ein gerades Bild der Größe `breite` mal `hoehe` (zweifach
 * linear abgetastet). Rein rechnerisch; die Oberfläche liefert die Pixel und schreibt das Ergebnis.
 */
export function entzerrenRgba(
  quelle: { daten: Uint8ClampedArray; breite: number; hoehe: number }, v: Viereck, breite: number, hoehe: number,
): Uint8ClampedArray {
  const aus = new Uint8ClampedArray(breite * hoehe * 4);
  const h = homographie([{ x: 0, y: 0 }, { x: breite, y: 0 }, { x: breite, y: hoehe }, { x: 0, y: hoehe }], v);
  if (!h) return aus;
  const { daten: q, breite: qw, hoehe: qh } = quelle;
  for (let y = 0; y < hoehe; y++) {
    for (let x = 0; x < breite; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      const n = h[6] * px + h[7] * py + h[8];
      const sx = Math.min(qw - 1.001, Math.max(0, (h[0] * px + h[1] * py + h[2]) / n - 0.5));
      const sy = Math.min(qh - 1.001, Math.max(0, (h[3] * px + h[4] * py + h[5]) / n - 0.5));
      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const fx = sx - x0;
      const fy = sy - y0;
      const i00 = (y0 * qw + x0) * 4;
      const i10 = i00 + 4;
      const i01 = i00 + qw * 4;
      const i11 = i01 + 4;
      const o = (y * breite + x) * 4;
      for (let k = 0; k < 3; k++) {
        const oben = q[i00 + k] + (q[i10 + k] - q[i00 + k]) * fx;
        const unten = q[i01 + k] + (q[i11 + k] - q[i01 + k]) * fx;
        aus[o + k] = oben + (unten - oben) * fy;
      }
      aus[o + 3] = 255;
    }
  }
  return aus;
}

// ---------- Doppelseite ----------

/**
 * Spalte des Falzes einer Doppelseite aus der mittleren Helligkeit je Spalte: die dunkelste Stelle zwischen 40 und
 * 60 Prozent der Breite, wenn sie sich vom Rest abhebt; sonst die Mitte.
 */
export function falzFinden(spalten: ArrayLike<number>): number {
  const n = spalten.length;
  const mitte = Math.round(n / 2);
  if (n < 10) return mitte;
  const glatt = Array.from({ length: n }, (_, i) => {
    let s = 0;
    let k = 0;
    for (let j = Math.max(0, i - 2); j <= Math.min(n - 1, i + 2); j++, k++) s += spalten[j];
    return s / k;
  });
  const von = Math.floor(n * 0.4);
  const bis = Math.ceil(n * 0.6);
  let beste = mitte;
  for (let i = von; i <= bis; i++) if (glatt[i] < glatt[beste]) beste = i;
  const sortiert = [...glatt].sort((a, b) => a - b);
  const median = sortiert[Math.floor(n / 2)];
  return glatt[beste] < median * 0.92 ? beste : mitte;
}

// ---------- Stillstand und Wechsel ----------

/** Größte Bewegung einer Ecke zwischen zwei Funden, bezogen auf die Diagonale des Bilds. */
export function eckenBewegung(a: Viereck, b: Viereck, breite: number, hoehe: number): number {
  const d = Math.hypot(breite, hoehe);
  return Math.max(...a.map((p, i) => strecke(p, b[i]))) / d;
}

/** Mittlerer Unterschied zweier gleich großer Graubilder (0 gleich, 255 ganz anders). */
export function bildUnterschied(a: GrauBild, b: GrauBild): number {
  if (a.daten.length !== b.daten.length || !a.daten.length) return 255;
  let s = 0;
  for (let i = 0; i < a.daten.length; i++) s += Math.abs(a.daten[i] - b.daten[i]);
  return s / a.daten.length;
}
