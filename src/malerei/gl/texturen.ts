/**
 * Spitzen und Korn der Pinsel, gerechnet statt als Bild mitgeliefert. Beide sind Graustufen mit 8 Bit:
 * Die Spitze sagt, wo sie deckt, das Korn, wie hoch das Papier an der Stelle ist. Korn lässt sich nahtlos kacheln.
 */
import { zufallAus } from '../zufall';
import type { Korn, Spitze } from '../pinsel/modell';

const TAU = Math.PI * 2;
const glatt = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Glattes Rauschen, das sich nach `periode` Zellen wiederholt. */
class Rauschen {
  private readonly werte: Float32Array;
  constructor(start: number) {
    const z = zufallAus(start);
    this.werte = Float32Array.from({ length: 4096 }, () => z());
  }
  private zelle(x: number, y: number): number {
    return this.werte[(Math.imul(x, 73) + Math.imul(y, 1031) + Math.imul(x ^ (y * 7), 19)) & 4095];
  }
  wert(x: number, y: number, px: number, py = px): number {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const u = fx * fx * (3 - 2 * fx);
    const v = fy * fy * (3 - 2 * fy);
    const m = (n: number, p: number) => ((n % p) + p) % p;
    const [a, b, c, d] = [m(x0, px), m(x0 + 1, px), m(y0, py), m(y0 + 1, py)];
    const oben = this.zelle(a, c) * (1 - u) + this.zelle(b, c) * u;
    const unten = this.zelle(a, d) * (1 - u) + this.zelle(b, d) * u;
    return oben * (1 - v) + unten * v;
  }
  /** Mehrere Lagen Rauschen, jede doppelt so fein und halb so stark; x und y in 0 bis 1. */
  lagen(x: number, y: number, grund: number, anzahl: number, halten = 0.5): number {
    let summe = 0;
    let gewicht = 0;
    let g = 1;
    let p = grund;
    for (let i = 0; i < anzahl; i++) {
      summe += g * this.wert(x * p + i * 0.37 * p, y * p, p);
      gewicht += g;
      g *= halten;
      p *= 2;
    }
    return summe / gewicht;
  }
}

type Flaeche = (x: number, y: number) => number;

function malen(n: number, f: Flaeche): Float32Array {
  const aus = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) aus[y * n + x] = f((x + 0.5) / n, (y + 0.5) / n);
  return aus;
}

function alsBytes(w: Float32Array): Uint8Array {
  return Uint8Array.from(w, (x) => Math.round(Math.min(1, Math.max(0, x)) * 255));
}

/** Auf die volle Spanne ziehen: Das Korn soll bei jeder Struktur gleich kräftig wirken. */
function gespreizt(w: Float32Array): Float32Array {
  const sortiert = Float32Array.from(w).sort();
  const unten = sortiert[Math.floor(w.length * 0.01)];
  const oben = sortiert[Math.floor(w.length * 0.99)];
  return w.map((x) => (x - unten) / (oben - unten || 1));
}

// ---------- Korn ----------

const KORN: Record<Exclude<Korn, 'keins'>, (r: Rauschen) => Flaeche> = {
  fein: (r) => (x, y) => r.lagen(x, y, 128, 2, 0.6),
  papier: (r) => (x, y) => r.lagen(x, y, 90, 3, 0.8) * 0.85 + r.lagen(x, y, 24, 2) * 0.15,
  aquarell: (r) => (x, y) => {
    const a = r.lagen(x, y, 44, 4, 0.6);
    const b = 1 - Math.abs(2 * r.lagen(x + 0.31, y + 0.17, 52, 3, 0.5) - 1);
    return a * 0.6 + b * 0.4;
  },
  leinwand: (r) => (x, y) => {
    const faeden = 64;
    const u = x * faeden;
    const v = y * faeden;
    const oben = (Math.floor(u) + Math.floor(v)) % 2 === 0;
    const quer = Math.sin((u % 1) * Math.PI);
    const laengs = Math.sin((v % 1) * Math.PI);
    return (oben ? quer * (0.6 + 0.4 * laengs) : laengs * (0.6 + 0.4 * quer)) * 0.75 + r.lagen(x, y, 64, 3) * 0.35;
  },
  kohle: (r) => (x, y) => {
    const a = r.lagen(x, y, 56, 3, 0.8);
    return a * 0.65 + r.wert(x * 256, y * 16, 256, 16) * 0.35;
  },
  rauschen: (r) => (x, y) => r.wert(x * 256, y * 256, 256),
  holz: (r) => (x, y) => {
    const krumm = r.lagen(x, y, 3, 3, 0.5) * 7;
    const ringe = 0.5 + 0.5 * Math.sin((y * 14 + krumm) * TAU);
    return ringe * 0.7 + r.wert(x * 12, y * 200, 12, 200) * 0.4;
  },
  schraffur: () => (x, y) => 0.5 + 0.5 * Math.cos((x + y) * 32 * TAU),
  raster: () => (x, y) => {
    const k = 32;
    const u = (x + y) * k;
    const v = (x - y) * k;
    return 0.5 + 0.25 * (Math.cos(u * TAU) + Math.cos(v * TAU));
  },
  stein: (r) => (x, y) => {
    const a = r.lagen(x, y, 28, 5, 0.75);
    return a * 0.7 + Math.pow(r.wert(x * 90, y * 90, 90), 2) * 0.4;
  },
};

export function kornRechnen(name: Exclude<Korn, 'keins'>, n: number): Uint8Array {
  return alsBytes(gespreizt(malen(n, KORN[name](new Rauschen(4711)))));
}

// ---------- Spitzen ----------

/** Fläche mit weichen runden Punkten, die sich zum Höchsten addieren. */
function punkte(n: number, liste: readonly { x: number; y: number; r: number; d: number; weich?: number }[]): Float32Array {
  const aus = new Float32Array(n * n);
  for (const p of liste) {
    const r = p.r * n;
    const [cx, cy] = [p.x * n, p.y * n];
    const rand = Math.max(1, r * (p.weich ?? 0.35));
    for (let y = Math.max(0, Math.floor(cy - r - 1)); y <= Math.min(n - 1, cy + r + 1); y++) {
      for (let x = Math.max(0, Math.floor(cx - r - 1)); x <= Math.min(n - 1, cx + r + 1); x++) {
        const w = p.d * (1 - glatt(r - rand, r, Math.hypot(x + 0.5 - cx, y + 0.5 - cy)));
        if (w > aus[y * n + x]) aus[y * n + x] = w;
      }
    }
  }
  return aus;
}

function gestreut(start: number, anzahl: number, r: (z: () => number, abstand: number) => number, d: (z: () => number, abstand: number) => number, dichte = 0.5) {
  const z = zufallAus(start);
  return Array.from({ length: anzahl }, () => {
    const a = z() * TAU;
    const abstand = z() ** dichte;
    return { x: 0.5 + Math.cos(a) * abstand * 0.45, y: 0.5 + Math.sin(a) * abstand * 0.45, r: r(z, abstand), d: d(z, abstand) };
  });
}

/** Linie aus Punkten, vorn dick und hinten dünn. */
function halm(x0: number, y0: number, x1: number, y1: number, biegung: number, dicke: number, d: number) {
  return Array.from({ length: 60 }, (_, i) => {
    const t = i / 59;
    return { x: x0 + (x1 - x0) * t + biegung * t * t, y: y0 + (y1 - y0) * t, r: Math.max(0.003, dicke * (1 - t * 0.85)), d, weich: 0.6 };
  });
}

/** Rund und flach rechnet der Shader selbst, alle anderen Spitzen sind Bilder. */
export type BildSpitze = Exclude<Spitze, 'rund' | 'flach' | 'bild'>;

type SpitzenBau = (n: number, r: Rauschen) => Float32Array;
const rund = (x: number, y: number) => Math.hypot(x - 0.5, y - 0.5) * 2;

const SPITZE: Record<BildSpitze, SpitzenBau> = {
  kreide: (n, r) => malen(n, (x, y) => {
    const rand = 0.82 + 0.2 * (r.lagen(x, y, 5, 3) - 0.5) * 2;
    return (1 - glatt(rand - 0.12, rand, rund(x, y))) * glatt(0.3, 0.62, r.lagen(x + 0.2, y, 14, 4, 0.7));
  }),
  kohle: (n, r) => malen(n, (x, y) => {
    const rand = 0.85 + 0.25 * (r.lagen(x, y, 4, 4) - 0.5) * 2;
    return (1 - glatt(rand - 0.25, rand, rund(x, y))) * (0.35 + 0.65 * glatt(0.35, 0.7, r.lagen(x, y + 0.4, 22, 3, 0.7)));
  }),
  borsten: (n) => {
    // Borsten liegen quer zur Bahn dicht nebeneinander, längs nur kurz: So zieht der Pinsel Spuren.
    const z = zufallAus(77);
    return punkte(n, Array.from({ length: 330 }, () => {
      const y = z() * 2 - 1;
      const x = (z() * 2 - 1) * Math.sqrt(1 - y * y) * 0.7;
      return { x: 0.5 + x * 0.44, y: 0.5 + y * 0.46, r: 0.014 + z() * 0.03, d: 0.45 + 0.55 * z(), weich: 0.7 };
    }));
  },
  trocken: (n) => {
    const z = zufallAus(31);
    return punkte(n, Array.from({ length: 130 }, () => {
      const y = z() * 2 - 1;
      const x = (z() * 2 - 1) * Math.sqrt(1 - y * y) * 0.5;
      return { x: 0.5 + x * 0.44, y: 0.5 + y * 0.46, r: 0.012 + z() ** 2 * 0.04, d: 0.5 + 0.5 * z(), weich: 0.6 };
    }));
  },
  schwamm: (n, r) => malen(n, (x, y) => {
    const rand = 0.86 + 0.3 * (r.lagen(x, y, 5, 3) - 0.5);
    const loch = r.lagen(x, y, 11, 4, 0.7);
    return (1 - glatt(rand - 0.15, rand, rund(x, y))) * glatt(0.44, 0.56, loch);
  }),
  spritzer: (n) => punkte(n, gestreut(19, 260, (z, a) => (0.007 + z() ** 4 * 0.036) * (1.3 - a), (z, a) => (0.4 + 0.6 * z()) * (1 - a * 0.4), 0.75)),
  fleck: (n, r) => malen(n, (x, y) => {
    const w = Math.atan2(y - 0.5, x - 0.5) / TAU + 0.5;
    const rand = 0.78 + 0.2 * (r.lagen(w, 0.3, 4, 4, 0.6) - 0.35);
    return (1 - glatt(rand - 0.22, rand, rund(x, y))) * (0.75 + 0.25 * r.lagen(x, y, 5, 3));
  }),
  wolke: (n, r) => malen(n, (x, y) => {
    const f = r.lagen(x, y, 4, 5, 0.6);
    return (1 - glatt(0.15, 0.95, rund(x, y))) * glatt(0.28, 0.72, f);
  }),
  blatt: (n) => malen(n, (x, y) => {
    const u = (x - 0.5) * 2;
    const v = (y - 0.5) * 2;
    const breite = 0.46 * Math.sin(Math.PI * Math.min(1, Math.max(0, (u + 0.95) / 1.9)) ** 0.8);
    const flaeche = 1 - glatt(breite - 0.03, breite + 0.01, Math.abs(v));
    const ader = 1 - 0.45 * (1 - glatt(0.01, 0.04, Math.abs(v)));
    const seiten = 1 - 0.2 * (1 - glatt(0.02, 0.09, Math.abs((((u * 4 - Math.abs(v) * 3) % 1) + 1) % 1 - 0.5)));
    return Math.abs(u) > 0.95 ? 0 : flaeche * ader * seiten;
  }),
  gras: (n) => {
    const z = zufallAus(5);
    return punkte(n, Array.from({ length: 11 }, () => {
      const x = 0.5 + (z() - 0.5) * 0.5;
      return halm(x, 0.97, x + (z() - 0.5) * 0.18, 0.05 + z() * 0.45, (z() - 0.5) * 0.35, 0.02 + z() * 0.012, 0.55 + 0.45 * z());
    }).flat());
  },
  stern: (n) => malen(n, (x, y) => {
    const u = Math.abs(x - 0.5) * 2;
    const v = Math.abs(y - 0.5) * 2;
    const strahl = Math.max(0, 1 - Math.sqrt(u) * 1 - Math.sqrt(v) * 1) * 3.2;
    const kern = Math.exp(-(u * u + v * v) * 60);
    return strahl + kern + 0.18 * Math.max(0, 1 - Math.hypot(u, v)) ** 3;
  }),
  punkte: (n) => punkte(n, gestreut(3, 26, (z) => 0.018 + z() * 0.03, (z) => 0.6 + 0.4 * z())),
  faeden: (n) => {
    const z = zufallAus(12);
    return punkte(n, Array.from({ length: 26 }, () => ({ x: 0.5 + (z() - 0.5) * 0.25, y: 0.05 + z() * 0.9, r: 0.012 + z() * 0.018, d: 0.7 + 0.6 * z(), weich: 0.7 })));
  },
};

export function spitzeRechnen(name: BildSpitze, n: number): Uint8Array {
  return alsBytes(SPITZE[name](n, new Rauschen(1234)));
}
