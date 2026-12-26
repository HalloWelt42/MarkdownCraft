/**
 * Konstruktion (docs/FORMAT.md, Abschnitt Malerei): Linien, Formen, Maße und Flächen einer Ebene als Objekte.
 *
 * Objekte ändern sich nie, eine Änderung ist ein neues Objekt mit derselben Kennung. Darauf bauen die Zwischenspeicher
 * der Geometrie, Rückgängig und das Zusammenführen zweier Geräte. Längen stehen in Pixeln des Blatts, Winkel in Grad im
 * Uhrzeigersinn, wie auf dem Schirm.
 */
import { neueKennung } from '../../handschrift/modell';
import { reiheZusammenfuehren } from '../../kern/reihen';
import { hexNormal } from '../farbe/umrechnen';
import { pfadLesen, pfadSchreiben, type Matrix } from './kurve';

export interface Ort {
  x: number;
  y: number;
}

export const STRICHARTEN = ['voll', 'gestrichelt', 'punktiert', 'strichpunkt'] as const;
export type Strichart = (typeof STRICHARTEN)[number];
export const PFEILE = ['keiner', 'ende', 'beide'] as const;
export type Pfeil = (typeof PFEILE)[number];
export const KOMBI_WEISEN = ['vereinen', 'abziehen', 'schneiden', 'ausschliessen'] as const;
export type KombiWeise = (typeof KOMBI_WEISEN)[number];

export const KAPPEN = ['rund', 'flach', 'eckig'] as const;
export type Kappe = (typeof KAPPEN)[number];
export const ECKEN = ['spitz', 'rund', 'schraeg'] as const;
export type Eckart = (typeof ECKEN)[number];

export interface Stufe {
  /** 0 bis 1 entlang des Verlaufs. */
  t: number;
  farbe: string;
  deckung: number;
}
/** Farbverlauf. `m` bildet seinen eigenen Raum aufs Blatt ab: linear von (0,0) nach (1,0), radial den Einheitskreis. */
export interface Verlauf {
  art: 'linear' | 'radial';
  m: Matrix;
  stufen: Stufe[];
  /** Brennpunkt eines radialen Verlaufs im eigenen Raum. */
  fokus?: Ort;
}

export interface Aussehen {
  /** Farbe der Linie; null heißt ohne Linie. */
  farbe: string | null;
  staerke: number;
  strich: Strichart;
  /** Null heißt nicht gefüllt. */
  fuellung: string | null;
  /** Gilt vor `fuellung`, die als Ersatzfarbe bleibt. */
  verlauf?: Verlauf;
  linienVerlauf?: Verlauf;
  /** 0 bis 1; fehlt sie, deckt das Objekt voll. */
  deckung?: number;
  fuellDeckung?: number;
  linienDeckung?: number;
  kappe?: Kappe;
  ecke?: Eckart;
  /** Eigenes Muster aus Strich und Lücke in Pixeln; gilt vor `strich`. */
  takt?: number[];
  /** Die Linie wird beim Vergrößern mit dicker. */
  waechst?: boolean;
}
interface Grund extends Aussehen {
  id: string;
}

/** Linie, Linienzug oder Vieleck aus freien Punkten. */
export interface Pfad extends Grund { art: 'pfad'; punkte: Ort[]; zu: boolean; rundung: number; pfeil: Pfeil }
/** `x`, `y` ist bei Rechteck, Ellipse, Bogen und Vieleck die Mitte. */
export interface Rechteck extends Grund { art: 'rechteck'; x: number; y: number; b: number; h: number; w: number; rundung: number }
export interface Ellipse extends Grund { art: 'ellipse'; x: number; y: number; rx: number; ry: number; w: number }
export interface Bogen extends Grund { art: 'bogen'; x: number; y: number; r: number; von: number; weite: number }
export interface Vieleck extends Grund { art: 'vieleck'; x: number; y: number; r: number; ecken: number; w: number; rundung: number }
/** Ein Punkt, an dem ein Maß hängt: der `nr`-te Schlüsselpunkt eines Objekts (`geometrie.ts`). */
export interface Bezug { id: string; nr: number }
/** Bemaßung zwischen `a` und `b`; die Maßlinie steht um `abstand` daneben. */
export interface Mass extends Grund { art: 'mass'; a: Ort; b: Ort; abstand: number; schrift: number; durchmesser: boolean; bezug: [Bezug | null, Bezug | null] }
/** Gefüllte Fläche, die andere Objekte zusammen einschließen. Sie rechnet sich neu, wenn sich diese ändern. */
export interface Flaeche extends Grund { art: 'flaeche'; ort: Ort; ringe: Ort[][]; quellen: string[] }
/** Ein Knoten mit den Griffen davor und dahinter; ohne Griff geht es dort gerade weiter. Orte stehen im Blatt. */
export interface Knoten extends Ort { ein?: Ort; aus?: Ort }
export interface Teilpfad { knoten: Knoten[]; zu: boolean }
/** Freie Kurve, auch aus mehreren Teilen. `voll` füllt nach Umlaufsinn, sonst bleiben überdeckte Stellen offen. */
export interface Kurve extends Grund { art: 'kurve'; teile: Teilpfad[]; voll: boolean }
export const BUENDIG = ['links', 'mitte', 'rechts'] as const;
export type Buendig = (typeof BUENDIG)[number];
/** Text um die Mitte `x`, `y`. `schrift` ist eine Schrift der App oder die Kennung einer Schrift im Bild (`mittel.ts`). */
export interface Schrifttext extends Grund { art: 'text'; x: number; y: number; b: number; h: number; w: number; inhalt: string; schrift: string; groesse: number; fett: boolean; kursiv: boolean; buendig: Buendig; zeile: number }
/** Eingesetztes Bild; `datei` liegt im Ordner. */
export interface Bildobjekt extends Grund { art: 'bild'; x: number; y: number; b: number; h: number; w: number; spiegel: boolean; datei: string }
/** Von einer Gruppe mit `ausschnitt` ist nur zu sehen, was in dessen Formen liegt. */
export interface Gruppe extends Grund { art: 'gruppe'; kinder: Objekt[]; ausschnitt?: Objekt[] }
/** Mehrere Formen als eine Fläche; die Teile bleiben änderbar. */
export interface Kombi extends Grund { art: 'kombi'; weise: KombiWeise; kinder: Objekt[] }

export type Objekt = Pfad | Rechteck | Ellipse | Bogen | Vieleck | Mass | Flaeche | Kurve | Schrifttext | Bildobjekt | Gruppe | Kombi;
export type Behaelter = Gruppe | Kombi;
export type ObjektArt = Objekt['art'];
export const istBehaelter = (o: Objekt): o is Behaelter => o.art === 'gruppe' || o.art === 'kombi';

export const GRENZEN = { staerke: { min: 0.01, max: 5000 }, ecken: { min: 3, max: 24 }, schrift: { min: 1, max: 4000 }, zeichen: 10_000, stufen: 64, wert: 1e5, tiefe: 8, punkte: 20_000 } as const;

export const kennungNeu = (): string => neueKennung('o');
/** Kopie mit neuen Kennungen, auch in Gruppen; Maße und Flächen zeigen auf die kopierten Teile, soweit sie dabei sind. */
export function kopien(objekte: readonly Objekt[]): Objekt[] {
  const neu = new Map<string, string>();
  const sammeln = (o: Objekt): void => {
    neu.set(o.id, kennungNeu());
    if (istBehaelter(o)) o.kinder.forEach(sammeln);
  };
  objekte.forEach(sammeln);
  const kopie = (o: Objekt): Objekt => {
    const id = neu.get(o.id) as string;
    if (istBehaelter(o)) return { ...o, id, kinder: o.kinder.map(kopie), ...('ausschnitt' in o && o.ausschnitt ? { ausschnitt: kopien(o.ausschnitt) } : {}) };
    if (o.art === 'mass') return { ...o, id, bezug: o.bezug.map((b) => (b && neu.has(b.id) ? { ...b, id: neu.get(b.id) as string } : null)) as Mass['bezug'] };
    if (o.art === 'flaeche') return { ...o, id, quellen: o.quellen.map((q) => neu.get(q)).filter((q): q is string => !!q) };
    return { ...o, id };
  };
  return objekte.map(kopie);
}

/** Ändert das Aussehen. Eine neue Farbe löst den Verlauf ab, eine neue Strichart das eigene Muster; `undefined` entfernt. */
export function gestaltet<T extends Aussehen>(o: T, teil: Partial<Aussehen>): T {
  const aus: T = { ...o, ...teil };
  if (teil.fuellung !== undefined && !teil.verlauf) for (const n of ['verlauf', 'fuellDeckung'] as const) delete aus[n];
  if (teil.farbe !== undefined && !teil.linienVerlauf) for (const n of ['linienVerlauf', 'linienDeckung'] as const) delete aus[n];
  if (teil.strich && !teil.takt) delete aus.takt;
  for (const n of Object.keys(teil) as (keyof Aussehen)[]) if (aus[n] === undefined) delete aus[n];
  return aus;
}

// ---------- Baum aus Gruppen ----------

export function objektFinden(objekte: readonly Objekt[], id: string): Objekt | undefined {
  for (const o of objekte) {
    if (o.id === id) return o;
    const innen = istBehaelter(o) ? objektFinden(o.kinder, id) : undefined;
    if (innen) return innen;
  }
  return undefined;
}
/** Wendet `tun` auf jedes Objekt mit einer der Kennungen an; `null` entfernt es. Leere Gruppen verschwinden. */
export function objekteWandeln(objekte: readonly Objekt[], ids: ReadonlySet<string>, tun: (o: Objekt) => Objekt | null): Objekt[] {
  return objekte.flatMap((o): Objekt[] => {
    if (ids.has(o.id)) {
      const neu = tun(o);
      return neu ? [neu] : [];
    }
    if (!istBehaelter(o)) return [o];
    const kinder = objekteWandeln(o.kinder, ids, tun);
    if (kinder.length === o.kinder.length && kinder.every((k, i) => k === o.kinder[i])) return [o];
    return kinder.length ? [{ ...o, kinder }] : [];
  });
}
/** Die Liste, in der gerade gearbeitet wird: die Ebene selbst oder die Teile der zuletzt geöffneten Gruppe. */
export function listeIn(objekte: readonly Objekt[], offen: readonly string[]): readonly Objekt[] {
  let liste = objekte;
  for (const id of offen) {
    const o = liste.find((x) => x.id === id);
    if (!o || !istBehaelter(o)) return liste;
    liste = o.kinder;
  }
  return liste;
}
export function listeErsetzen(objekte: readonly Objekt[], offen: readonly string[], neu: (alt: readonly Objekt[]) => Objekt[]): Objekt[] {
  const [id, ...rest] = offen;
  if (!id) return neu(objekte);
  return objekte.flatMap((o): Objekt[] => {
    if (o.id !== id || !istBehaelter(o)) return [o];
    const kinder = listeErsetzen(o.kinder, rest, neu);
    return kinder.length ? [{ ...o, kinder }] : [];
  });
}

// ---------- Lesen und Schreiben ----------

const zahl = (w: unknown, vorgabe = 0): number => (typeof w === 'number' && Number.isFinite(w) ? Math.min(GRENZEN.wert, Math.max(-GRENZEN.wert, w)) : vorgabe);
const zwischen = (w: unknown, vorgabe: number, g: { min: number; max: number }): number => Math.min(g.max, Math.max(g.min, zahl(w, vorgabe)));
const eins = <T extends string>(w: unknown, werte: readonly T[], vorgabe: T): T => ((werte as readonly unknown[]).includes(w) ? (w as T) : vorgabe);
const ort = (w: unknown): Ort | null => {
  const o = w as Ort | null;
  return o && typeof o === 'object' && typeof o.x === 'number' && typeof o.y === 'number' ? { x: zahl(o.x), y: zahl(o.y) } : null;
};
const orte = (w: unknown): Ort[] => (Array.isArray(w) ? w.slice(0, GRENZEN.punkte).map(ort).filter((p): p is Ort => !!p) : []);

const anteil = (w: unknown): number | undefined => (typeof w === 'number' && w >= 0 && w < 1 ? w : undefined);
function verlaufLesen(w: unknown): Verlauf | undefined {
  const v = w as (Omit<Verlauf, 'm'> & { m: unknown }) | null;
  const m = v && typeof v === 'object' && typeof v.m === 'string' ? v.m.split(' ').map(Number) : [];
  if (!v || m.length !== 6 || !m.every(Number.isFinite) || !Array.isArray(v.stufen)) return undefined;
  const stufen = v.stufen.slice(0, GRENZEN.stufen).map((s) => ({ t: zwischen(s?.t, 0, { min: 0, max: 1 }), farbe: hexNormal(s?.farbe) ?? '#000000', deckung: anteil(s?.deckung) ?? 1 }));
  const fokus = ort(v.fokus);
  return stufen.length ? { art: v.art === 'radial' ? 'radial' : 'linear', m: m as unknown as Matrix, stufen, ...(fokus ? { fokus } : {}) } : undefined;
}
/** Nur was angegeben und gültig ist, damit schlichte Objekte in der Datei schlicht bleiben. */
function feinheiten(o: Record<string, unknown>): Partial<Aussehen> {
  const takt = Array.isArray(o.takt) ? o.takt.slice(0, 32).map((x) => Math.max(0, zahl(x))) : [];
  const alle: Partial<Aussehen> = {
    verlauf: verlaufLesen(o.verlauf), linienVerlauf: verlaufLesen(o.linienVerlauf), deckung: anteil(o.deckung), fuellDeckung: anteil(o.fuellDeckung), linienDeckung: anteil(o.linienDeckung),
    kappe: (KAPPEN as readonly unknown[]).includes(o.kappe) ? (o.kappe as Kappe) : undefined, ecke: (ECKEN as readonly unknown[]).includes(o.ecke) ? (o.ecke as Eckart) : undefined,
    takt: takt.some((x) => x > 0) ? takt : undefined, waechst: o.waechst === true || undefined,
  };
  return Object.fromEntries(Object.entries(alle).filter(([, w]) => w !== undefined));
}
/** Nur schlichte Dateinamen, nie Pfade: Der Inhalt kann von außen stammen. */
export const istBeilage = (w: unknown): w is string => typeof w === 'string' && /^(element|schrift)-[\w-]+\.[a-z0-9]{2,5}$/i.test(w);

function objektLesen(roh: unknown, gesehen: Set<string>, tiefe: number): Objekt | null {
  if (!roh || typeof roh !== 'object' || Array.isArray(roh) || tiefe > GRENZEN.tiefe) return null;
  const o = roh as Record<string, unknown>;
  if (typeof o.id !== 'string' || !o.id || gesehen.has(o.id)) return null;
  const grund: Grund = {
    id: o.id, farbe: o.farbe === null ? null : (hexNormal(o.farbe) ?? '#000000'), staerke: zwischen(o.staerke, 4, GRENZEN.staerke),
    strich: eins(o.strich, STRICHARTEN, 'voll'), fuellung: hexNormal(o.fuellung) ?? null, ...feinheiten(o),
  };
  const rund = Math.max(0, zahl(o.rundung));
  const mitte = { x: zahl(o.x), y: zahl(o.y) };
  const fertig = (n: Objekt): Objekt => {
    gesehen.add(n.id);
    return n;
  };
  switch (o.art) {
    case 'pfad': {
      const punkte = orte(o.punkte);
      return punkte.length > 1 ? fertig({ ...grund, art: 'pfad', punkte, zu: o.zu === true && punkte.length > 2, rundung: rund, pfeil: eins(o.pfeil, PFEILE, 'keiner') }) : null;
    }
    case 'rechteck': return fertig({ ...grund, ...mitte, art: 'rechteck', b: Math.abs(zahl(o.b, 1)), h: Math.abs(zahl(o.h, 1)), w: zahl(o.w), rundung: rund });
    case 'ellipse': return fertig({ ...grund, ...mitte, art: 'ellipse', rx: Math.abs(zahl(o.rx, 1)), ry: Math.abs(zahl(o.ry, 1)), w: zahl(o.w) });
    case 'bogen': return fertig({ ...grund, ...mitte, art: 'bogen', r: Math.abs(zahl(o.r, 1)), von: zahl(o.von), weite: zwischen(o.weite, 90, { min: 0.1, max: 360 }) });
    case 'vieleck': return fertig({ ...grund, ...mitte, art: 'vieleck', r: Math.abs(zahl(o.r, 1)), ecken: Math.round(zwischen(o.ecken, 6, GRENZEN.ecken)), w: zahl(o.w), rundung: rund });
    case 'mass': {
      const [a, b] = [ort(o.a), ort(o.b)];
      const bezug = (w: unknown): Bezug | null => {
        const x = w as Bezug | null;
        return x && typeof x === 'object' && typeof x.id === 'string' && Number.isInteger(x.nr) && x.nr >= 0 ? { id: x.id, nr: x.nr } : null;
      };
      const paar = Array.isArray(o.bezug) ? o.bezug : [];
      return a && b ? fertig({ ...grund, art: 'mass', a, b, abstand: zahl(o.abstand), schrift: zwischen(o.schrift, 30, GRENZEN.schrift), durchmesser: o.durchmesser === true, bezug: [bezug(paar[0]), bezug(paar[1])] }) : null;
    }
    case 'flaeche': {
      const [p, ringe] = [ort(o.ort), (Array.isArray(o.ringe) ? o.ringe : []).map(orte).filter((r) => r.length > 2)];
      const quellen = (Array.isArray(o.quellen) ? o.quellen : []).filter((q): q is string => typeof q === 'string');
      return p && ringe.length ? fertig({ ...grund, art: 'flaeche', ort: p, ringe, quellen }) : null;
    }
    case 'kurve': {
      const teile = typeof o.d === 'string' ? pfadLesen(o.d) : [];
      return teile.length ? fertig({ ...grund, art: 'kurve', teile, voll: o.voll === true }) : null;
    }
    case 'text': {
      const inhalt = typeof o.inhalt === 'string' ? o.inhalt.slice(0, GRENZEN.zeichen) : '';
      return inhalt.trim() ? fertig({ ...grund, ...mitte, art: 'text', b: Math.abs(zahl(o.b, 1)), h: Math.abs(zahl(o.h, 1)), w: zahl(o.w), inhalt, schrift: typeof o.schrift === 'string' ? o.schrift.slice(0, 80) : 'barlow',
        groesse: zwischen(o.groesse, 48, GRENZEN.schrift), fett: o.fett === true, kursiv: o.kursiv === true, buendig: eins(o.buendig, BUENDIG, 'links'), zeile: zwischen(o.zeile, 1.2, { min: 0.5, max: 4 }) }) : null;
    }
    case 'bild': return istBeilage(o.datei) ? fertig({ ...grund, ...mitte, art: 'bild', b: Math.abs(zahl(o.b, 1)), h: Math.abs(zahl(o.h, 1)), w: zahl(o.w), spiegel: o.spiegel === true, datei: o.datei }) : null;
    case 'gruppe': case 'kombi': {
      gesehen.add(o.id);
      const kinder = objekteLesen(o.kinder, gesehen, tiefe + 1);
      if (!kinder.length) return null;
      const ausschnitt = o.art === 'gruppe' ? objekteLesen(o.ausschnitt, gesehen, tiefe + 1) : [];
      return o.art === 'gruppe' ? { ...grund, art: 'gruppe', kinder, ...(ausschnitt.length ? { ausschnitt } : {}) } : { ...grund, art: 'kombi', weise: eins(o.weise, KOMBI_WEISEN, 'vereinen'), kinder };
    }
    default: return null;
  }
}
/** Liest die Objekte einer Ebene; Unlesbares und doppelte Kennungen fallen weg. */
export function objekteLesen(roh: unknown, gesehen = new Set<string>(), tiefe = 0): Objekt[] {
  return (Array.isArray(roh) ? roh : []).map((o) => objektLesen(o, gesehen, tiefe)).filter((o): o is Objekt => !!o);
}
/** Zahlen auf Tausendstel Pixel: genau genug und klein in der Datei. Kurven stehen dort als SVG-Pfad `d`. */
export const objekteSchreiben = (objekte: readonly Objekt[]): unknown =>
  JSON.parse(JSON.stringify(objekte, (k, w: unknown) => {
    if (typeof w === 'number') return Number(w.toFixed(3));
    // Bei Verläufen entscheidet ein Tausendstel über die Farbe am Rand.
    if (k === 'm' && Array.isArray(w)) return w.map((x: number) => Number(x.toPrecision(9))).join(' ');
    if (!w || typeof w !== 'object' || (w as Objekt).art !== 'kurve') return w;
    const { teile, ...rest } = w as Kurve;
    return { ...rest, d: pfadSchreiben(teile) };
  }));

// ---------- Zwei Geräte, Rückgängig ----------

const gleich = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);

/**
 * Drei-Wege-Zusammenführung je Objekt: Was dieses Gerät geändert hat, gilt, sonst die Datei. Hat eine Seite ein Objekt
 * entfernt, das die andere geändert hat, bleibt es.
 */
export function objekteZusammenfuehren<T extends { id: string }>(basis: readonly T[], eigen: readonly T[], fremd: readonly T[]): T[] {
  const nach = (l: readonly T[]) => new Map(l.map((o) => [o.id, o]));
  const ids = (l: readonly T[]) => l.map((o) => o.id);
  const [b, e, f] = [nach(basis), nach(eigen), nach(fremd)];
  const reihe = reiheZusammenfuehren(ids(basis), ids(eigen), ids(fremd));
  for (const [id, alt] of b) {
    const da = e.get(id) ?? f.get(id);
    if (!reihe.includes(id) && da && !gleich(da, alt)) reihe.push(id);
  }
  return reihe.map((id) => {
    const [x, y] = [e.get(id), f.get(id)];
    if (!x || !y) return (x ?? y) as T;
    return gleich(x, b.get(id)) ? y : x;
  });
}

/** Überträgt nur den Unterschied von `von` nach `nach` auf `jetzt`, damit Rückgängig Fremdes stehen lässt. */
export function objekteWenden<T extends { id: string }>(jetzt: readonly T[], von: readonly T[], nach: readonly T[]): T[] {
  if (jetzt === von) return nach as T[];
  return objekteZusammenfuehren(von, nach, jetzt);
}
