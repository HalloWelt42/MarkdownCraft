/** Kurven der Konstruktion: Knoten mit Griffen, gelesen und geschrieben als SVG-Pfad. Alles rein. */
import type { Knoten, Ort, Teilpfad } from './modell';

/** Verschiebung, Drehung, Streckung und Scherung wie in SVG: x' = a x + c y + e, y' = b x + d y + f. */
export type Matrix = readonly [number, number, number, number, number, number];
export const EINHEIT: Matrix = [1, 0, 0, 1, 0, 0];
/** Erst `n`, dann `m`. */
export const mal = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
export const mit = (m: Matrix, p: Ort): Ort => ({ x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] });
export const determinante = (m: Matrix): number => m[0] * m[3] - m[1] * m[2];
/** Mittlere Vergrößerung, für Linienstärken. */
export const faktor = (m: Matrix): number => Math.sqrt(Math.abs(determinante(m)));

// ---------- SVG-Pfad lesen ----------

const ZAHL = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y;
const TRENNER = /[\s,]*/y;
/** Zahlen je Befehl. */
const WERTE: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };

/** Bogen als kubische Stücke, nach der Umrechnung im Anhang der SVG-Beschreibung. */
function bogenStuecke(a: Ort, rx: number, ry: number, drehung: number, gross: boolean, vorwaerts: boolean, b: Ort): [Ort, Ort, Ort][] {
  [rx, ry] = [Math.abs(rx), Math.abs(ry)];
  if (a.x === b.x && a.y === b.y) return [];
  if (!rx || !ry) return [[a, b, b]];
  const [c, s] = [Math.cos((drehung * Math.PI) / 180), Math.sin((drehung * Math.PI) / 180)];
  const [dx, dy] = [(a.x - b.x) / 2, (a.y - b.y) / 2];
  const [x, y] = [c * dx + s * dy, -s * dx + c * dy];
  const zuKlein = (x * x) / (rx * rx) + (y * y) / (ry * ry);
  if (zuKlein > 1) [rx, ry] = [rx * Math.sqrt(zuKlein), ry * Math.sqrt(zuKlein)];
  const unten = rx * rx * y * y + ry * ry * x * x;
  const k = (gross === vorwaerts ? -1 : 1) * Math.sqrt(Math.max(0, (rx * rx * ry * ry - unten) / unten));
  const [mx, my] = [(k * rx * y) / ry, (-k * ry * x) / rx];
  const m: Matrix = [c * rx, s * rx, -s * ry, c * ry, c * mx - s * my + (a.x + b.x) / 2, s * mx + c * my + (a.y + b.y) / 2];
  const von = Math.atan2((y - my) / ry, (x - mx) / rx);
  let weite = Math.atan2((-y - my) / ry, (-x - mx) / rx) - von;
  if (vorwaerts && weite < 0) weite += 2 * Math.PI;
  if (!vorwaerts && weite > 0) weite -= 2 * Math.PI;
  const n = Math.max(1, Math.ceil(Math.abs(weite) / (Math.PI / 2) - 1e-9));
  const h = (4 / 3) * Math.tan(weite / n / 4);
  return Array.from({ length: n }, (_, i): [Ort, Ort, Ort] => {
    const [u, v] = [von + (weite * i) / n, von + (weite * (i + 1)) / n];
    return [
      mit(m, { x: Math.cos(u) - h * Math.sin(u), y: Math.sin(u) + h * Math.cos(u) }),
      mit(m, { x: Math.cos(v) + h * Math.sin(v), y: Math.sin(v) - h * Math.cos(v) }),
      i === n - 1 ? b : mit(m, { x: Math.cos(v), y: Math.sin(v) }),
    ];
  });
}

const gleicherOrt = (a: Ort, b: Ort): boolean => Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6;

/** Liest einen SVG-Pfad. Wie im Browser gilt alles bis zum ersten Fehler. */
export function pfadLesen(d: string): Teilpfad[] {
  const teile: Teilpfad[] = [];
  let hier: Ort = { x: 0, y: 0 };
  let anfang = hier;
  let teil: Teilpfad | null = null;
  /** Letzter Griff einer kubischen oder quadratischen Kurve, für S und T. */
  let griff: { art: 'C' | 'Q'; p: Ort } | null = null;
  let stelle = 0;
  const trennen = (): void => {
    TRENNER.lastIndex = stelle;
    TRENNER.exec(d);
    stelle = TRENNER.lastIndex;
  };
  const zahl = (): number | null => {
    trennen();
    ZAHL.lastIndex = stelle;
    const t = ZAHL.exec(d);
    if (!t) return null;
    stelle = ZAHL.lastIndex;
    return Number(t[0]);
  };
  /** Die beiden Schalter eines Bogens dürfen ohne Abstand stehen. */
  const schalter = (): number | null => {
    trennen();
    const z = d[stelle];
    if (z !== '0' && z !== '1') return null;
    stelle++;
    return Number(z);
  };
  const offen = (): Teilpfad => {
    if (!teil) teile.push((teil = { knoten: [{ ...hier }], zu: false }));
    return teil;
  };
  const gerade = (p: Ort): void => {
    offen().knoten.push({ ...p });
    [hier, griff] = [p, null];
  };
  const kurve = (g1: Ort, g2: Ort, p: Ort): void => {
    const t = offen();
    const letzter = t.knoten[t.knoten.length - 1];
    if (!gleicherOrt(g1, letzter)) letzter.aus = g1;
    t.knoten.push({ ...p, ...(gleicherOrt(g2, p) ? {} : { ein: g2 }) });
    hier = p;
  };
  const schliessen = (): void => {
    if (teil) {
      const k = teil.knoten;
      const letzter = k[k.length - 1];
      if (k.length > 1 && gleicherOrt(letzter, k[0])) {
        if (letzter.ein) k[0].ein = letzter.ein;
        k.pop();
      }
      teil.zu = true;
    }
    [teil, hier, griff] = [null, anfang, null];
  };
  let befehl = '';
  while (stelle < d.length) {
    trennen();
    if (stelle >= d.length) break;
    if (/[a-zA-Z]/.test(d[stelle])) befehl = d[stelle++];
    else if (!befehl || befehl.toUpperCase() === 'Z') break;
    const art = befehl.toUpperCase();
    if (!(art in WERTE) || (!teile.length && !teil && art !== 'M')) break;
    if (art === 'Z') {
      schliessen();
      continue;
    }
    const w: number[] = [];
    while (w.length < WERTE[art]) {
      const n = art === 'A' && (w.length === 3 || w.length === 4) ? schalter() : zahl();
      if (n === null) break;
      w.push(n);
    }
    if (w.length < WERTE[art]) break;
    const relativ = befehl !== art;
    const ort = (i: number): Ort => (relativ ? { x: hier.x + w[i], y: hier.y + w[i + 1] } : { x: w[i], y: w[i + 1] });
    const spiegel = (a: 'C' | 'Q'): Ort => (griff?.art === a ? { x: 2 * hier.x - griff.p.x, y: 2 * hier.y - griff.p.y } : hier);
    const quadratisch = (g: Ort, p: Ort): void => {
      const drittel = (q: Ort): Ort => ({ x: q.x + (2 / 3) * (g.x - q.x), y: q.y + (2 / 3) * (g.y - q.y) });
      kurve(drittel(hier), drittel(p), p);
      griff = { art: 'Q', p: g };
    };
    switch (art) {
      case 'M':
        [hier, teil, griff] = [ort(0), null, null];
        anfang = hier;
        offen();
        // Weitere Paare nach M sind Linien.
        befehl = relativ ? 'l' : 'L';
        break;
      case 'L': gerade(ort(0)); break;
      case 'H': gerade({ x: relativ ? hier.x + w[0] : w[0], y: hier.y }); break;
      case 'V': gerade({ x: hier.x, y: relativ ? hier.y + w[0] : w[0] }); break;
      case 'C': {
        const [a, b, p] = [ort(0), ort(2), ort(4)];
        kurve(a, b, p);
        griff = { art: 'C', p: b };
        break;
      }
      case 'S': {
        const [a, b, p] = [spiegel('C'), ort(0), ort(2)];
        kurve(a, b, p);
        griff = { art: 'C', p: b };
        break;
      }
      case 'Q': quadratisch(ort(0), ort(2)); break;
      case 'T': quadratisch(spiegel('Q'), ort(0)); break;
      case 'A':
        for (const [a, b, p] of bogenStuecke(hier, w[0], w[1], w[2], !!w[3], !!w[4], ort(5))) kurve(a, b, p);
        griff = null;
    }
  }
  return teile.filter((t) => t.knoten.length > 1);
}

/** Als SVG-Pfad; ohne Kurven bleiben Linien Linien. */
export function pfadSchreiben(teile: readonly Teilpfad[], stellen = 3): string {
  const z = (w: number): string => String(Number(w.toFixed(stellen)) + 0);
  const o = (p: Ort): string => `${z(p.x)} ${z(p.y)}`;
  return teile.map(({ knoten, zu }) => {
    let d = `M${o(knoten[0])}`;
    const n = knoten.length;
    for (let i = 1; i < (zu ? n + 1 : n); i++) {
      const [a, b] = [knoten[i - 1], knoten[i % n]];
      const rund = a.aus || b.ein;
      if (i < n || rund) d += rund ? `C${o(a.aus ?? a)} ${o(b.ein ?? b)} ${o(b)}` : `L${o(b)}`;
    }
    return d + (zu ? 'Z' : '');
  }).join('');
}

// ---------- Rechnen ----------

const mitte = (a: Ort, b: Ort, t = 0.5): Ort => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/** Linienzug, der höchstens `genau` von der Kurve abweicht. */
export function flach({ knoten, zu }: Teilpfad, genau = 0.05): Ort[] {
  const aus: Ort[] = [{ x: knoten[0].x, y: knoten[0].y }];
  const n = knoten.length;
  for (let i = 1; i < (zu ? n + 1 : n); i++) {
    const [a, b] = [knoten[i - 1], knoten[i % n]];
    if (a.aus || b.ein) {
      const [p, q] = [a.aus ?? a, b.ein ?? b];
      const krumm = Math.max(Math.hypot(a.x - 2 * p.x + q.x, a.y - 2 * p.y + q.y), Math.hypot(p.x - 2 * q.x + b.x, p.y - 2 * q.y + b.y));
      const schritte = Math.min(400, Math.ceil(Math.sqrt((0.75 * krumm) / genau)));
      for (let s = 1; s < schritte; s++) {
        const t = s / schritte;
        const u = 1 - t;
        const [ka, kp, kq, kb] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
        aus.push({ x: ka * a.x + kp * p.x + kq * q.x + kb * b.x, y: ka * a.y + kp * p.y + kq * q.y + kb * b.y });
      }
    }
    if (i < n) aus.push({ x: b.x, y: b.y });
  }
  return aus;
}

export const teilAbbilden = (t: Teilpfad, f: (p: Ort) => Ort): Teilpfad => ({
  zu: t.zu, knoten: t.knoten.map((k) => ({ ...f(k), ...(k.ein ? { ein: f(k.ein) } : {}), ...(k.aus ? { aus: f(k.aus) } : {}) })),
});

/** Glatte Kurve durch alle Punkte. */
export function glattDurch(punkte: readonly Ort[], zu: boolean): Teilpfad {
  const n = punkte.length;
  return { zu, knoten: punkte.map((_, i) => glatt(punkte, i, zu && n > 2)) };
}
/** Der Knoten `i` mit Griffen entlang seiner Nachbarn; so läuft die Kurve ohne Knick hindurch. */
function glatt(punkte: readonly Ort[], i: number, zu: boolean): Knoten {
  const n = punkte.length;
  const p = { x: punkte[i].x, y: punkte[i].y };
  const [a, b] = [zu ? punkte[(i + n - 1) % n] : punkte[i - 1], zu ? punkte[(i + 1) % n] : punkte[i + 1]];
  if (!a || !b) return p;
  const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const [ux, uy] = [(b.x - a.x) / l, (b.y - a.y) / l];
  const [la, lb] = [Math.hypot(p.x - a.x, p.y - a.y) / 3, Math.hypot(b.x - p.x, b.y - p.y) / 3];
  return { ...p, ein: { x: p.x - ux * la, y: p.y - uy * la }, aus: { x: p.x + ux * lb, y: p.y + uy * lb } };
}

/** Knoten zählen über alle Teile durch. */
export function knotenOrt(teile: readonly Teilpfad[], nr: number): { teil: number; i: number } | null {
  for (let teil = 0; teil < teile.length; teil++) {
    if (nr < teile[teil].knoten.length) return { teil, i: nr };
    nr -= teile[teil].knoten.length;
  }
  return null;
}
const ersetzt = (teile: readonly Teilpfad[], teil: number, neu: Teilpfad | null): Teilpfad[] => teile.flatMap((t, i) => (i === teil ? (neu ? [neu] : []) : [t]));
export function knotenAendern(teile: readonly Teilpfad[], nr: number, tun: (k: Knoten, teil: Teilpfad, i: number) => Knoten): Teilpfad[] {
  const o = knotenOrt(teile, nr);
  if (!o) return teile as Teilpfad[];
  const t = teile[o.teil];
  return ersetzt(teile, o.teil, { ...t, knoten: t.knoten.map((k, i) => (i === o.i ? tun(k, t, i) : k)) });
}
/** Teilt das Stück hinter dem Knoten `nr`, ohne die Form zu ändern. */
export function knotenDazu(teile: readonly Teilpfad[], nr: number, t = 0.5): Teilpfad[] {
  const o = knotenOrt(teile, nr);
  if (!o) return teile as Teilpfad[];
  const teil = teile[o.teil];
  const n = teil.knoten.length;
  if (!teil.zu && o.i === n - 1) return teile as Teilpfad[];
  const [a, b] = [teil.knoten[o.i], teil.knoten[(o.i + 1) % n]];
  let neu: [Knoten, Knoten, Knoten];
  if (a.aus || b.ein) {
    const [p, q] = [a.aus ?? a, b.ein ?? b];
    const [ap, pq, qb] = [mitte(a, p, t), mitte(p, q, t), mitte(q, b, t)];
    const [ein, aus] = [mitte(ap, pq, t), mitte(pq, qb, t)];
    neu = [{ ...a, aus: ap }, { ...mitte(ein, aus, t), ein, aus }, { ...b, ein: qb }];
  } else neu = [a, mitte(a, b, t), b];
  const knoten = teil.knoten.map((k, i) => (i === o.i ? neu[0] : i === (o.i + 1) % n ? neu[2] : k));
  knoten.splice(o.i + 1, 0, neu[1]);
  return ersetzt(teile, o.teil, { ...teil, knoten });
}
export function knotenWeg(teile: readonly Teilpfad[], nr: number): Teilpfad[] {
  const o = knotenOrt(teile, nr);
  if (!o) return teile as Teilpfad[];
  const t = teile[o.teil];
  const knoten = t.knoten.filter((_, i) => i !== o.i);
  return ersetzt(teile, o.teil, knoten.length > 1 ? { zu: t.zu && knoten.length > 2, knoten } : null);
}
/** Ecke oder glatt; glatt richtet beide Griffe an den Nachbarn aus. */
export const knotenGlatt = (teile: readonly Teilpfad[], nr: number, an: boolean): Teilpfad[] =>
  knotenAendern(teile, nr, (k, t, i) => (an ? glatt(t.knoten, i, t.zu) : { x: k.x, y: k.y }));
export const istGlatt = (k: Knoten): boolean => {
  if (!k.ein || !k.aus) return false;
  const [ax, ay, bx, by] = [k.x - k.ein.x, k.y - k.ein.y, k.aus.x - k.x, k.aus.y - k.y];
  return Math.abs(ax * by - ay * bx) <= 0.02 * Math.hypot(ax, ay) * Math.hypot(bx, by) && ax * bx + ay * by > 0;
};

/** Ellipse als vier Bögen; `m` bildet den Einheitskreis ab. */
export function ellipsenTeil(m: Matrix): Teilpfad {
  const h = (4 / 3) * (Math.SQRT2 - 1);
  const k = ([[1, 0], [0, 1], [-1, 0], [0, -1]] as const).map(([x, y]): Knoten => ({ x, y, ein: { x: x + y * h, y: y - x * h }, aus: { x: x - y * h, y: y + x * h } }));
  return teilAbbilden({ knoten: k, zu: true }, (p) => mit(m, p));
}
/** Kreisbogen als Knoten; `von` und `weite` in Grad. */
export function kreisbogen(m: Ort, r: number, von: number, weite: number): Knoten[] {
  const n = Math.max(1, Math.ceil(Math.abs(weite) / 90 - 1e-9));
  const schritt = ((weite / n) * Math.PI) / 180;
  const h = (4 / 3) * Math.tan(schritt / 4) * r;
  return Array.from({ length: n + 1 }, (_, i): Knoten => {
    const w = (von * Math.PI) / 180 + schritt * i;
    const [c, s] = [Math.cos(w), Math.sin(w)];
    const p = { x: m.x + r * c, y: m.y + r * s };
    return { ...p, ...(i ? { ein: { x: p.x + h * s, y: p.y - h * c } } : {}), ...(i < n ? { aus: { x: p.x - h * s, y: p.y + h * c } } : {}) };
  });
}
/** Rechteck mit runden Ecken. */
export function rechteckTeil(x: number, y: number, b: number, h: number, rx: number, ry: number): Teilpfad {
  if (!rx || !ry) return { zu: true, knoten: [{ x, y }, { x: x + b, y }, { x: x + b, y: y + h }, { x, y: y + h }] };
  const [gx, gy] = [rx * (1 - (4 / 3) * (Math.SQRT2 - 1)), ry * (1 - (4 / 3) * (Math.SQRT2 - 1))];
  return {
    zu: true, knoten: [
      { x: x + rx, y, ein: { x: x + gx, y } }, { x: x + b - rx, y, aus: { x: x + b - gx, y } },
      { x: x + b, y: y + ry, ein: { x: x + b, y: y + gy } }, { x: x + b, y: y + h - ry, aus: { x: x + b, y: y + h - gy } },
      { x: x + b - rx, y: y + h, ein: { x: x + b - gx, y: y + h } }, { x: x + rx, y: y + h, aus: { x: x + gx, y: y + h } },
      { x, y: y + h - ry, ein: { x, y: y + h - gy } }, { x, y: y + ry, aus: { x, y: y + gy } },
    ],
  };
}
