/**
 * Flächen aus Linien: zerlegt Linienzüge an allen Schnittpunkten in ein ebenes Netz und liest daraus die
 * Flächen ab. Dieselbe Zerlegung trägt das Füllen zwischen Linien und das Vereinen, Abziehen und Schneiden von Formen.
 */
import type { Ort } from './modell';

export interface Zug {
  punkte: readonly Ort[];
  zu: boolean;
}
export interface QuellZug extends Zug {
  quelle: string;
}
export interface Masche {
  /** Äußerer Rand. */
  ring: Ort[];
  loecher: Ort[][];
  quellen: Set<string>;
  inhalt: number;
}

/** Punkte, die näher beieinander liegen, sind derselbe. */
const NAH = 1 / 32;

interface Kante {
  /** Halbkante 2i läuft von a nach b, 2i + 1 zurück. */
  a: number;
  b: number;
  quellen: Set<string>;
}
interface Netz {
  orte: Ort[];
  kanten: Kante[];
}

type Strecke = { a: Ort; b: Ort; quelle: string };

function strecken(zuege: readonly QuellZug[]): Strecke[] {
  const aus: Strecke[] = [];
  for (const z of zuege) {
    const n = z.punkte.length;
    for (let i = 0; i < (z.zu ? n : n - 1); i++) {
      const [a, b] = [z.punkte[i], z.punkte[(i + 1) % n]];
      if (Math.hypot(b.x - a.x, b.y - a.y) > NAH / 4) aus.push({ a, b, quelle: z.quelle });
    }
  }
  return aus;
}

/** Paare von Strecken, deren Rahmen sich berühren, über ein Gitter gefunden. */
function* paare(s: readonly Strecke[]): Generator<[number, number]> {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { a, b } of s) {
    x0 = Math.min(x0, a.x, b.x); x1 = Math.max(x1, a.x, b.x);
    y0 = Math.min(y0, a.y, b.y); y1 = Math.max(y1, a.y, b.y);
  }
  const seite = Math.max(1, Math.max(x1 - x0, y1 - y0) / Math.max(1, Math.min(128, Math.ceil(Math.sqrt(s.length)))));
  const zellen = new Map<number, number[]>();
  const gesehen = new Set<number>();
  for (let i = 0; i < s.length; i++) {
    const { a, b } = s[i];
    const von = (p: number, q: number, o: number) => Math.floor((Math.min(p, q) - NAH - o) / seite);
    const bis = (p: number, q: number, o: number) => Math.floor((Math.max(p, q) + NAH - o) / seite);
    for (let cx = von(a.x, b.x, x0); cx <= bis(a.x, b.x, x0); cx++) {
      for (let cy = von(a.y, b.y, y0); cy <= bis(a.y, b.y, y0); cy++) {
        const k = (cx + 2) * 1024 + cy + 2;
        const z = zellen.get(k);
        if (!z) {
          zellen.set(k, [i]);
          continue;
        }
        for (const j of z) {
          const paar = j * s.length + i;
          if (gesehen.has(paar)) continue;
          gesehen.add(paar);
          yield [j, i];
        }
        z.push(i);
      }
    }
  }
}

/** Lage von p entlang a-b (0 bis 1), wenn p auf der Strecke liegt, sonst null. */
function aufStrecke(p: Ort, a: Ort, b: Ort): number | null {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const l2 = dx * dx + dy * dy;
  const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2;
  if (t < 0 || t > 1) return null;
  return Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y) <= NAH ? t : null;
}

/** Teilstellen beider Strecken: Enden, die auf der anderen liegen, sonst der Schnittpunkt. */
function schneiden(p: Strecke, q: Strecke): { tp: number[]; tq: number[] } {
  const tp = [aufStrecke(q.a, p.a, p.b), aufStrecke(q.b, p.a, p.b)].filter((t): t is number => t !== null);
  const tq = [aufStrecke(p.a, q.a, q.b), aufStrecke(p.b, q.a, q.b)].filter((t): t is number => t !== null);
  if (tp.length || tq.length) return { tp, tq };
  const [ax, ay, bx, by] = [p.b.x - p.a.x, p.b.y - p.a.y, q.b.x - q.a.x, q.b.y - q.a.y];
  const nenner = ax * by - ay * bx;
  if (Math.abs(nenner) < 1e-12) return { tp, tq };
  const [cx, cy] = [q.a.x - p.a.x, q.a.y - p.a.y];
  const [t, u] = [(cx * by - cy * bx) / nenner, (cx * ay - cy * ax) / nenner];
  return t > 0 && t < 1 && u > 0 && u < 1 ? { tp: [t], tq: [u] } : { tp, tq };
}

const auf = (s: Strecke, t: number): Ort => ({ x: s.a.x + (s.b.x - s.a.x) * t, y: s.a.y + (s.b.y - s.a.y) * t });

/** Alle Stellen, an denen sich Züge verschiedener Quellen kreuzen oder berühren. */
export function schnittpunkte(zuege: readonly QuellZug[], hoechstens = 2000): Ort[] {
  const s = strecken(zuege);
  const aus: Ort[] = [];
  for (const [i, j] of paare(s)) {
    if (s[i].quelle === s[j].quelle) continue;
    const { tp, tq } = schneiden(s[i], s[j]);
    if (tp.length) aus.push(...tp.map((t) => auf(s[i], t)));
    else aus.push(...tq.map((t) => auf(s[j], t)));
    if (aus.length >= hoechstens) break;
  }
  return aus;
}

function netzBauen(zuege: readonly QuellZug[]): Netz {
  const s = strecken(zuege);
  const teilung: number[][] = s.map(() => [0, 1]);
  for (const [i, j] of paare(s)) {
    const { tp, tq } = schneiden(s[i], s[j]);
    teilung[i].push(...tp);
    teilung[j].push(...tq);
  }
  const orte: Ort[] = [];
  const gitter = new Map<string, number[]>();
  const nummer = (p: Ort): number => {
    const [cx, cy] = [Math.floor(p.x / NAH / 2), Math.floor(p.y / NAH / 2)];
    for (let x = cx - 1; x <= cx + 1; x++) {
      for (let y = cy - 1; y <= cy + 1; y++) for (const n of gitter.get(`${x},${y}`) ?? []) if (Math.hypot(orte[n].x - p.x, orte[n].y - p.y) <= NAH) return n;
    }
    const n = orte.push(p) - 1;
    const k = `${cx},${cy}`;
    const z = gitter.get(k);
    if (z) z.push(n);
    else gitter.set(k, [n]);
    return n;
  };
  const kanten = new Map<string, Kante>();
  s.forEach((strecke, i) => {
    const reihe = teilung[i].sort((a, b) => a - b).map((t) => nummer(t === 0 ? strecke.a : t === 1 ? strecke.b : auf(strecke, t)));
    for (let k = 1; k < reihe.length; k++) {
      const [a, b] = [reihe[k - 1], reihe[k]];
      if (a === b) continue;
      const schluessel = a < b ? `${a},${b}` : `${b},${a}`;
      const da = kanten.get(schluessel);
      if (da) da.quellen.add(strecke.quelle);
      else kanten.set(schluessel, { a, b, quellen: new Set([strecke.quelle]) });
    }
  });
  return { orte, kanten: ohneLoseEnden([...kanten.values()], orte.length) };
}

/** Was ins Leere läuft, begrenzt keine Fläche. */
function ohneLoseEnden(kanten: Kante[], orte: number): Kante[] {
  const an: number[][] = Array.from({ length: orte }, () => []);
  kanten.forEach((k, i) => {
    an[k.a].push(i);
    an[k.b].push(i);
  });
  const grad = an.map((l) => l.length);
  const weg = new Set<number>();
  const lose = grad.flatMap((g, i) => (g === 1 ? [i] : []));
  while (lose.length) {
    const p = lose.pop() as number;
    const i = an[p].find((k) => !weg.has(k));
    if (i === undefined) continue;
    weg.add(i);
    const q = kanten[i].a === p ? kanten[i].b : kanten[i].a;
    if (--grad[q] === 1) lose.push(q);
  }
  return kanten.filter((_, i) => !weg.has(i));
}

export function inhaltVon(ring: readonly Ort[]): number {
  let s = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) s += ring[j].x * ring[i].y - ring[i].x * ring[j].y;
  return s / 2;
}

/** Gerade-ungerade über alle Ringe. */
export function innerhalb(p: Ort, ringe: readonly (readonly Ort[])[]): boolean {
  let innen = false;
  for (const r of ringe) {
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [a, b] = [r[i], r[j]];
      if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) innen = !innen;
    }
  }
  return innen;
}

/** Wie `innerhalb`, aber nach Umlaufsinn: Mehrfach überdeckte Stellen bleiben innen. */
export function umlaufen(p: Ort, ringe: readonly (readonly Ort[])[]): boolean {
  let n = 0;
  for (const r of ringe) {
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [a, b] = [r[j], r[i]];
      const seite = (b.x - a.x) * (p.y - a.y) - (p.x - a.x) * (b.y - a.y);
      if (a.y <= p.y ? b.y > p.y && seite > 0 : b.y <= p.y && seite < 0) n += a.y <= p.y ? 1 : -1;
    }
  }
  return n !== 0;
}

/** Ein Punkt möglichst weit im Inneren: Mitte des breitesten Stücks auf einigen waagrechten Schnitten. */
export function innenpunkt(ringe: readonly (readonly Ort[])[]): Ort {
  const ys = [...new Set(ringe.flatMap((r) => r.map((p) => p.y)))].sort((a, b) => a - b);
  const [oben, unten] = [ys[0], ys[ys.length - 1]];
  const hoehen = [0.5, 0.25, 0.75, 0.125, 0.375, 0.625, 0.875].map((t) => oben + (unten - oben) * t + 1e-4);
  // Bei sehr schmalen Flächen liegt vielleicht nur zwischen zwei Ecken etwas.
  let groesste = 0;
  let mitte = hoehen[0];
  for (let i = 1; i < ys.length; i++) if (ys[i] - ys[i - 1] > groesste) [groesste, mitte] = [ys[i] - ys[i - 1], (ys[i] + ys[i - 1]) / 2];
  let bester = { breite: -1, p: ringe[0][0] };
  for (const y of [...hoehen, mitte]) {
    const xs: number[] = [];
    for (const r of ringe) {
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const [a, b] = [r[i], r[j]];
        if (a.y > y !== b.y > y) xs.push(((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x);
      }
    }
    xs.sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i += 2) if (xs[i] - xs[i - 1] > bester.breite) bester = { breite: xs[i] - xs[i - 1], p: { x: (xs[i] + xs[i - 1]) / 2, y } };
  }
  return bester.p;
}

interface Karte {
  maschen: Masche[];
  /** Masche je Halbkante, -1 ist außen. */
  seite: Int32Array;
  weiter: Int32Array;
  netz: Netz;
}

function karteBauen(zuege: readonly QuellZug[]): Karte {
  const netz = netzBauen(zuege);
  const { orte, kanten } = netz;
  const n = kanten.length * 2;
  const start = (h: number) => (h & 1 ? kanten[h >> 1].b : kanten[h >> 1].a);
  const winkel = (h: number) => {
    const [p, q] = [orte[start(h)], orte[start(h ^ 1)]];
    return Math.atan2(q.y - p.y, q.x - p.x);
  };
  const ab: number[][] = Array.from({ length: orte.length }, () => []);
  for (let h = 0; h < n; h++) ab[start(h)].push(h);
  const weiter = new Int32Array(n);
  for (const l of ab) {
    if (!l.length) continue;
    const w = new Map(l.map((h) => [h, winkel(h)]));
    l.sort((a, b) => (w.get(a) as number) - (w.get(b) as number));
    // Ankommend auf h geht es mit der nächsten Kante im Drehsinn weiter; so liegt die Fläche stets auf derselben Seite.
    l.forEach((h, i) => (weiter[h ^ 1] = l[(i + l.length - 1) % l.length]));
  }
  // Zusammenhängende Teile, damit ein Ring nicht als Loch seiner selbst gilt.
  const teil = orte.map((_, i) => i);
  const wurzel = (i: number): number => {
    while (teil[i] !== i) i = teil[i] = teil[teil[i]];
    return i;
  };
  for (const k of kanten) teil[wurzel(k.a)] = wurzel(k.b);

  const umlauf = new Int32Array(n).fill(-1);
  const ringe: { orte: Ort[]; kanten: number[]; inhalt: number; teil: number }[] = [];
  for (let h0 = 0; h0 < n; h0++) {
    if (umlauf[h0] >= 0) continue;
    const hs: number[] = [];
    for (let h = h0; umlauf[h] < 0; h = weiter[h]) {
      umlauf[h] = ringe.length;
      hs.push(h);
    }
    const punkte = hs.map((h) => orte[start(h)]);
    ringe.push({ orte: punkte, kanten: hs, inhalt: inhaltVon(punkte), teil: wurzel(start(h0)) });
  }
  const maschen: Masche[] = [];
  const zuMasche = new Int32Array(ringe.length).fill(-1);
  const quellen = (hs: number[], in_: Set<string>) => hs.forEach((h) => kanten[h >> 1].quellen.forEach((q) => in_.add(q)));
  ringe.forEach((r, i) => {
    if (r.inhalt <= 0) return;
    const q = new Set<string>();
    quellen(r.kanten, q);
    zuMasche[i] = maschen.push({ ring: r.orte, loecher: [], quellen: q, inhalt: r.inhalt }) - 1;
  });
  ringe.forEach((r, i) => {
    if (r.inhalt > 0) return;
    let bester = -1;
    ringe.forEach((aussen, j) => {
      if (aussen.inhalt <= 0 || aussen.teil === r.teil || (bester >= 0 && ringe[bester].inhalt <= aussen.inhalt)) return;
      if (innerhalb(r.orte[0], [aussen.orte])) bester = j;
    });
    if (bester < 0) return;
    zuMasche[i] = zuMasche[bester];
    const m = maschen[zuMasche[bester]];
    if (Math.abs(r.inhalt) > 1e-9) m.loecher.push(r.orte);
    m.inhalt += r.inhalt;
    quellen(r.kanten, m.quellen);
  });
  const seite = umlauf.map((u) => zuMasche[u]);
  return { maschen, seite, weiter, netz };
}

/** Alle Flächen, die die Züge zusammen einschließen. */
export const maschenFinden = (zuege: readonly QuellZug[]): Masche[] => karteBauen(zuege).maschen;

/** Umrisse aller Flächen, für die `gilt` ja sagt; gemeinsame Ränder fallen weg. */
export function umrisseWaehlen(zuege: readonly QuellZug[], gilt: (p: Ort) => boolean): Ort[][] {
  const { maschen, seite, weiter, netz } = karteBauen(zuege);
  const an = maschen.map((m) => gilt(innenpunkt([m.ring, ...m.loecher])));
  const innen = (h: number) => seite[h] >= 0 && an[seite[h]];
  const rand = (h: number) => innen(h) && !innen(h ^ 1);
  const fertig = new Set<number>();
  const aus: Ort[][] = [];
  for (let h0 = 0; h0 < weiter.length; h0++) {
    if (fertig.has(h0) || !rand(h0)) continue;
    const ring: Ort[] = [];
    let h = h0;
    do {
      fertig.add(h);
      const k = netz.kanten[h >> 1];
      ring.push(netz.orte[h & 1 ? k.b : k.a]);
      h = weiter[h];
      while (!rand(h)) h = weiter[h ^ 1];
    } while (h !== h0);
    aus.push(ring);
  }
  return aus;
}
