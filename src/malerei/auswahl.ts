/** Auswahl als Maske in Graustufen: verknüpfen, umkehren, weiche Kante, Umfang. Ohne DOM. */

export const AUSWAHL_ARTEN = ['lasso', 'rechteck', 'ellipse', 'zauberstab'] as const;
export type AuswahlArt = (typeof AUSWAHL_ARTEN)[number];
/** Ersetzen, Vereinigung, Differenz, Schnittmenge und symmetrische Differenz. */
export const AUSWAHL_WEISEN = ['neu', 'dazu', 'weg', 'schnitt', 'entweder'] as const;
export type AuswahlWeise = (typeof AUSWAHL_WEISEN)[number];

const RECHNEN: Record<Exclude<AuswahlWeise, 'neu'>, (a: number, b: number) => number> = {
  dazu: (a, b) => Math.max(a, b),
  weg: (a, b) => Math.min(a, 255 - b),
  schnitt: (a, b) => Math.min(a, b),
  entweder: (a, b) => Math.abs(a - b),
};
/** Ohne Auswahl gilt überall: Abziehen und Schneiden gehen vom Ganzen aus, Dazunehmen vom Leeren. */
export function verknuepfen(alt: Uint8Array | null, neu: Uint8Array, weise: AuswahlWeise): Uint8Array {
  if (weise === 'neu' || (!alt && weise !== 'weg')) return neu;
  const rechne = RECHNEN[weise];
  const aus = alt ? alt.slice() : new Uint8Array(neu.length).fill(255);
  for (let i = 0; i < aus.length; i++) aus[i] = rechne(aus[i], neu[i]);
  return aus;
}

export const umgekehrt = (m: Uint8Array): Uint8Array => m.map((w) => 255 - w);
export const istLeer = (m: Uint8Array): boolean => m.every((w) => w === 0);

/** Kante über `pixel` weich auslaufen lassen: dreimal gleitendes Mittel in beiden Richtungen, das kommt einer Glocke nahe. */
export function weicheKante(maske: Uint8Array, breite: number, hoehe: number, pixel: number): Uint8Array {
  const r = Math.round(pixel / 3);
  if (r < 1) return maske;
  let a = maske.slice();
  let b = new Uint8Array(maske.length);
  const zug = (von: Uint8Array, nach: Uint8Array, ab: number, schritt: number, n: number) => {
    let summe = 0;
    const an = (i: number) => (i < 0 || i >= n ? 0 : von[ab + i * schritt]);
    for (let i = -r; i <= r; i++) summe += an(i);
    for (let i = 0; i < n; i++) {
      nach[ab + i * schritt] = summe / (2 * r + 1);
      summe += an(i + r + 1) - an(i - r);
    }
  };
  for (let mal = 0; mal < 3; mal++) {
    for (let y = 0; y < hoehe; y++) zug(a, b, y * breite, 1, breite);
    [a, b] = [b, a];
    for (let x = 0; x < breite; x++) zug(a, b, x, breite, hoehe);
    [a, b] = [b, a];
  }
  return a;
}

/** Quadrat des Abstands zum nächsten Pixel mit `drin`, je Zeile und Spalte über die untere Hülle der Parabeln. */
function abstaende(maske: Uint8Array, breite: number, hoehe: number, drin: boolean): Float32Array {
  const d = new Float32Array(maske.length);
  for (let i = 0; i < d.length; i++) d[i] = maske[i] > 127 === drin ? 0 : 1e12;
  const n = Math.max(breite, hoehe);
  const [f, v, z] = [new Float64Array(n), new Int32Array(n), new Float64Array(n + 1)];
  const zug = (ab: number, schritt: number, laenge: number): void => {
    for (let i = 0; i < laenge; i++) f[i] = d[ab + i * schritt];
    let k = 0;
    v[0] = 0;
    z[0] = -Infinity;
    z[1] = Infinity;
    for (let q = 1; q < laenge; q++) {
      const schnitt = (): number => (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      let s = schnitt();
      while (s <= z[k]) {
        k--;
        s = schnitt();
      }
      v[++k] = q;
      z[k] = s;
      z[k + 1] = Infinity;
    }
    for (let q = 0, j = 0; q < laenge; q++) {
      while (z[j + 1] < q) j++;
      d[ab + q * schritt] = (q - v[j]) ** 2 + f[v[j]];
    }
  };
  for (let x = 0; x < breite; x++) zug(x, breite, hoehe);
  for (let y = 0; y < hoehe; y++) zug(y * breite, 1, breite);
  return d;
}

/** Rand um `pixel` nach außen gerückt, negativ nach innen; Ecken werden rund, der Rand ist geglättet. */
export function versetzt(maske: Uint8Array, breite: number, hoehe: number, pixel: number): Uint8Array {
  const aussen = pixel > 0;
  const d = abstaende(maske, breite, hoehe, aussen);
  const r = Math.abs(pixel);
  const aus = new Uint8Array(maske.length);
  for (let i = 0; i < aus.length; i++) {
    const deckung = Math.max(0, Math.min(1, r + 1 - Math.sqrt(d[i])));
    aus[i] = Math.round(255 * (aussen ? deckung : 1 - deckung));
  }
  return aus;
}

export interface Umfang {
  x: number;
  y: number;
  b: number;
  h: number;
}

/** Kleinstes Rechteck um alles, was die Ebene (Deckung im vierten Kanal) in der Auswahl zeigt; null, wenn dort nichts ist. */
export function umfang(pixel: Uint8Array, breite: number, hoehe: number, maske: Uint8Array | null): Umfang | null {
  let [x0, y0, x1, y1] = [breite, hoehe, -1, -1];
  for (let y = 0, i = 0; y < hoehe; y++) {
    for (let x = 0; x < breite; x++, i++) {
      if (!pixel[i * 4 + 3] || (maske && !maske[i])) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      y1 = y;
    }
  }
  return x1 < 0 ? null : { x: x0, y: y0, b: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** Kleinstes Rechteck um alles, was die Maske auswählt. */
export function maskenUmfang(maske: Uint8Array, breite: number, hoehe: number, ab = 128): Umfang | null {
  let [x0, y0, x1, y1] = [breite, hoehe, -1, -1];
  for (let i = 0; i < maske.length; i++) {
    if (maske[i] < ab) continue;
    const [x, y] = [i % breite, Math.floor(i / breite)];
    [x0, x1, y0, y1] = [Math.min(x0, x), Math.max(x1, x), Math.min(y0, y), y];
  }
  return x1 < 0 ? null : { x: x0, y: y0, b: x1 - x0 + 1, h: y1 - y0 + 1 };
}
