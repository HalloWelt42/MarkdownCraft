/**
 * Buchseite unter der Tinte: Ein Blatt mit der Angabe `buch` im Kopf ist eine Seite eines Buchs aus
 * BücherFreunde. Das Papier ist das Bild dieser Seite, das Blatt trägt nur, was der Stift dazuschreibt. Alles steht in
 * Blattpixeln der Seite (800 breit), darum liegt jeder Strich ohne Umrechnen an seiner Stelle im Buch.
 *
 * - **Kacheln** sind Ausschnitte der Seite, meist eine Aufgabe, die zum Schreiben bildschirmfüllend werden.
 * - Ein **Zettel** gehört zu einer Kachel und liegt unter ihr, über dem Gedruckten. Was auf ihm steht, trägt die Kennung
 *   der Kachel (`zettel` am Strich und an der Form): Darunter liegende Einträge der Seite bleiben so unterscheidbar.
 *
 * Reine Logik ohne DOM; gezeichnet wird in `oberflaeche/schreibseite`.
 */
import type { Form } from './formen/modell';
import { formRahmen } from './formen/geometrie';
import { rahmenVon, type Rahmen, type Strich } from './modell';
import { gleicheDaten } from './stand';
import { VORGABEN } from './vorgaben';

/** Rechteck in Blattpixeln, wie es in der Datei steht. */
export interface Bereich {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Kachel extends Bereich {
  id: string;
  name: string;
  /** Zettel für Rechnungen, die nicht auf die Seite passen. */
  zettel?: Bereich;
}

export interface Buchangabe {
  /** Kennung des Buchs in BücherFreunde. */
  buch: number;
  titel: string;
  /** Dateiseite ab 1, wie im Leser. */
  seite: number;
  /** Seitenzahl, wie sie gedruckt ist, wenn das Buch sie nennt. */
  gedruckt?: string;
  /** Kennung des Durchgangs. */
  durchgang: string;
  /** Höhe der Seite; das Blatt ist höher, wenn ein Zettel unten hinausragt. */
  hoehe: number;
  kacheln: readonly Kachel[];
  /** Angaben einer neueren Fassung: unverändert erhalten. */
  weitere?: Record<string, unknown>;
}

/** Was auf einem Blatt liegt und zu einem Zettel gehören kann. */
export type Ding = Strich | Form;

/** Ein Blatt, soweit diese Logik es braucht. */
interface MitDingen {
  buch?: Buchangabe;
  striche: readonly Strich[];
  formen: readonly Form[];
}

const B = VORGABEN.buchseite;

// ---------- Lesen und Schreiben ----------

const EIGENE = new Set(['buch', 'titel', 'seite', 'gedruckt', 'durchgang', 'hoehe', 'kacheln']);

function zahl(roh: unknown): number | null {
  return typeof roh === 'number' && Number.isFinite(roh) ? roh : null;
}

function bereichAus(roh: unknown): Bereich | null {
  if (!roh || typeof roh !== 'object') return null;
  const r = roh as Record<string, unknown>;
  const [x, y, w, h] = [zahl(r.x), zahl(r.y), zahl(r.w), zahl(r.h)];
  return x === null || y === null || w === null || h === null || w <= 0 || h <= 0 ? null : { x, y, w, h };
}

/** Kennung einer Kachel oder eines Zettels: schlicht, denn sie steht als Angabe am Strich. */
export function kachelKennung(roh: unknown): string | undefined {
  return typeof roh === 'string' && /^[\w-]{1,60}$/.test(roh) ? roh : undefined;
}

function kachelnAus(roh: unknown): Kachel[] {
  const kacheln: Kachel[] = [];
  const kennungen = new Set<string>();
  for (const k of Array.isArray(roh) ? (roh as Record<string, unknown>[]) : []) {
    const bereich = bereichAus(k);
    const id = kachelKennung(k?.id);
    if (!bereich || !id || kennungen.has(id)) continue;
    kennungen.add(id);
    const zettel = bereichAus(k.zettel);
    kacheln.push({ id, name: typeof k.name === 'string' ? k.name.slice(0, 40) : '', ...bereich, ...(zettel ? { zettel } : {}) });
  }
  return kacheln;
}

/** Angabe `buch` aus dem Kopf; ohne Buch, Seite, Durchgang oder Höhe ist es keine Buchseite. */
export function buchAus(roh: unknown): Buchangabe | undefined {
  if (!roh || typeof roh !== 'object' || Array.isArray(roh)) return undefined;
  const r = roh as Record<string, unknown>;
  const [buch, seite, hoehe] = [zahl(r.buch), zahl(r.seite), zahl(r.hoehe)];
  if (buch === null || !Number.isInteger(buch) || seite === null || !Number.isInteger(seite) || seite < 1) return undefined;
  if (hoehe === null || hoehe <= 0 || typeof r.durchgang !== 'string' || !r.durchgang) return undefined;
  const weitere = Object.fromEntries(Object.entries(r).filter(([name]) => !EIGENE.has(name)));
  return {
    buch, seite, hoehe, durchgang: r.durchgang,
    titel: typeof r.titel === 'string' ? r.titel : '',
    ...(typeof r.gedruckt === 'string' && r.gedruckt ? { gedruckt: r.gedruckt } : {}),
    kacheln: kachelnAus(r.kacheln),
    ...(Object.keys(weitere).length ? { weitere } : {}),
  };
}

const rund = (w: number) => Math.round(w * 100) / 100;
const bereichRund = (r: Bereich): Bereich => ({ x: rund(r.x), y: rund(r.y), w: rund(r.w), h: rund(r.h) });

/** Die Angabe für den Kopf der Datei, immer in derselben Reihenfolge. */
export function buchFuerDatei(b: Buchangabe): Record<string, unknown> {
  return {
    buch: b.buch, titel: b.titel, seite: b.seite, ...(b.gedruckt ? { gedruckt: b.gedruckt } : {}), durchgang: b.durchgang, hoehe: b.hoehe,
    kacheln: b.kacheln.map((k) => ({ id: k.id, name: k.name, ...bereichRund(k), ...(k.zettel ? { zettel: bereichRund(k.zettel) } : {}) })),
    ...b.weitere,
  };
}

// ---------- Was wo liegt ----------

/** Mitte eines Strichs oder einer Form: Sie entscheidet, zu welcher Fläche es gehört (so zählt auch BücherFreunde). */
export function mitteVon(d: Ding): { x: number; y: number } {
  const r = 'punkte' in d ? rahmenVon(d) : formRahmen(d);
  return { x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 };
}

export function imBereich(r: Bereich, p: { x: number; y: number }): boolean {
  return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}

/** Liegt etwas auf dem Zettel dieser Kachel? */
export function zettelBeschrieben(b: MitDingen, k: Pick<Kachel, 'id'>): boolean {
  return b.striche.some((s) => s.zettel === k.id) || b.formen.some((f) => f.zettel === k.id);
}

/** Ausgefüllt ist eine Kachel, sobald in ihr oder auf ihrem Zettel etwas steht. */
export function kachelAusgefuellt(b: MitDingen, k: Kachel): boolean {
  const hier = (d: Ding) => (d.zettel ? d.zettel === k.id : imBereich(k, mitteVon(d)));
  return b.striche.some(hier) || b.formen.some(hier);
}

/**
 * Ist etwas zu sehen? Auf der ganzen Seite alles, was auf ihr steht, aber kein Zettel. In einer Kachel mit Zettel liegt
 * er über der Seite: Was auf ihm steht, ist da, was unter ihm auf der Seite steht, nicht.
 */
export function zuSehen(d: Ding, offen: Kachel | null): boolean {
  if (d.zettel) return !!offen?.zettel && d.zettel === offen.id;
  return !offen?.zettel || !imBereich(offen.zettel, mitteVon(d));
}

/** Das Ding mit der Zugehörigkeit, die sein Ort in der offenen Kachel ergibt. */
export function zugeordnet<T extends Ding>(d: T, offen: Kachel | null): T {
  const zettel = offen?.zettel && imBereich(offen.zettel, mitteVon(d)) ? offen.id : undefined;
  if (d.zettel === zettel) return d;
  const { zettel: _alt, ...rest } = d;
  return (zettel ? { ...rest, zettel } : rest) as T;
}

// ---------- Kacheln ändern ----------

/** Zettel unter der Kachel, so breit wie sie. */
export function neuerZettel(k: Bereich): Bereich {
  return { x: k.x, y: k.y + k.h + B.zettelAbstand, w: k.w, h: B.zettelHoehe };
}

/** Rahmen, den eine offene Kachel zeigt: sie selbst, mit Zettel bis zu dessen unterem Rand. */
export function sichtRahmen(k: Kachel): Rahmen {
  const u = k.zettel;
  return {
    x0: Math.min(k.x, u?.x ?? k.x), y0: Math.min(k.y, u?.y ?? k.y),
    x1: Math.max(k.x + k.w, u ? u.x + u.w : 0), y1: Math.max(k.y + k.h, u ? u.y + u.h : 0),
  };
}

/** Höhe des Blatts: die Seite, und tiefer, wo ein Zettel über ihren unteren Rand ragt. */
export function blattHoehe(b: Pick<Buchangabe, 'hoehe' | 'kacheln'>): number {
  return Math.max(b.hoehe, ...b.kacheln.map((k) => (k.zettel ? k.zettel.y + k.zettel.h : 0)));
}

/** Rahmen auf der Seite gehalten und nie kleiner als greifbar; null, wenn er dafür zu klein gezogen ist. */
export function rahmenGueltig(r: Bereich, breite: number, hoehe: number): Bereich | null {
  if (r.w < B.kachelMin.w || r.h < B.kachelMin.h) return null;
  const w = Math.min(r.w, breite);
  const h = Math.min(r.h, hoehe);
  return bereichRund({ x: Math.min(breite - w, Math.max(0, r.x)), y: Math.min(hoehe - h, Math.max(0, r.y)), w, h });
}

/** Kachel mit neuem Rahmen; ihr Zettel wandert mit, solange er leer ist (Beschriebenes bleibt, wo es steht). */
export function kachelVersetzt(b: MitDingen, k: Kachel, r: Bereich): Kachel {
  const neu: Kachel = { ...k, x: r.x, y: r.y, w: r.w, h: r.h };
  if (k.zettel && !zettelBeschrieben(b, k)) neu.zettel = neuerZettel(neu);
  return neu;
}

/** Die Stelle, an der es weitergeht: die erste Kachel, in der noch nichts steht, sonst die erste. */
export function ersteOffene(b: MitDingen): Kachel | undefined {
  const kacheln = b.buch?.kacheln ?? [];
  return kacheln.find((k) => !kachelAusgefuellt(b, k)) ?? kacheln[0];
}

/** Name für eine neue Kachel, den es noch nicht gibt. */
export function freierName(kacheln: readonly Kachel[], wort: string): string {
  const da = new Set(kacheln.map((k) => k.name));
  for (let n = 1; ; n++) {
    const name = n === 1 ? wort : `${wort} ${n}`;
    if (!da.has(name)) return name;
  }
}

// ---------- Zusammenführen ----------

/**
 * Kacheln aus drei Ständen über ihre Kennungen: hier Geändertes gilt, sonst der Stand der Datei; Entferntes bleibt weg.
 * Eine Kachel oder ein Zettel, auf dem im Ergebnis etwas steht, bleibt aber da, sonst wäre die Schrift nicht mehr zu sehen.
 */
export function buchZusammengefuehrt(basis: Buchangabe, eigen: Buchangabe, datei: Buchangabe, ergebnis: MitDingen): Buchangabe {
  const je = (b: Buchangabe) => new Map(b.kacheln.map((k) => [k.id, k]));
  const [vorher, hier, dort] = [je(basis), je(eigen), je(datei)];
  const beschrieben = new Set([...ergebnis.striche, ...ergebnis.formen].flatMap((d) => (d.zettel ? [d.zettel] : [])));
  const kacheln: Kachel[] = [];
  for (const id of new Set([...dort.keys(), ...hier.keys(), ...vorher.keys()])) {
    const [b, e, d] = [vorher.get(id), hier.get(id), dort.get(id)];
    const staende = [e, d, b].filter((k): k is Kachel => !!k);
    let k = b ? (e && d ? (gleicheDaten(e, b) ? d : e) : undefined) : (e ?? d);
    if (beschrieben.has(id)) {
      k ??= staende[0];
      if (!k.zettel) k = { ...k, zettel: staende.find((s) => s.zettel)?.zettel ?? neuerZettel(k) };
    }
    if (k) kacheln.push(k);
  }
  return { ...datei, kacheln };
}
