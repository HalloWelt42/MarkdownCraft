/**
 * Datenmodell der Handschrift: Blatt, Papier, Strich und Punkt als reine Daten, dazu kleine reine
 * Operationen. Format der Datei in `format/svg.ts`, Beschreibung in docs/FORMAT.md, Abschnitt Handschrift.
 *
 * Jeder Strich behält alle Rohpunkte des Stifts ungedünnt, mit den Kanälen von InkML: X, Y (Blattpixel), T (ms ab
 * Beginn des Strichs), F (Druck 0 bis 1), OA (Azimut) und OE (Höhenwinkel) in Radiant. Werte werden beim Abschließen
 * eines Strichs auf die Stufen des Formats gerundet (`KANAL_STUFEN`), damit Lesen und Schreiben dieselben Striche ergibt.
 */
import type { Buchangabe } from './buchseite';
import type { Form } from './formen/modell';
import { PAPIER_VORGABE, type Papier } from './papier/papier';
import { VORGABEN } from './vorgaben';

export type { Papier } from './papier/papier';

export interface Punkt {
  x: number;
  y: number;
  /** ms ab Beginn des Strichs (das Aufsetzen ist 0). */
  t: number;
  druck: number;
  azimut: number;
  hoehe: number;
}

/**
 * Art eines Strichs (`kt:w` in der Datei): Füller (druckabhängig), Bleistift (körnig, Breite und Deckung aus Druck und
 * Neigung) und Marker (breit, gleichmäßig, unter der Tinte), dazu Fineliner, Kugelschreiber und die
 * Kalligrafie (Breitfeder, Spitzfeder, Pinselstift, Kalligrafie-Marker). Die Art bestimmt nur, wie aus den Rohpunkten
 * gezeichnet wird; gespeichert werden immer dieselben Kanäle. Wie jede Art zeichnet, steht in `stifte.ts`.
 */
export const STRICHARTEN = ['fueller', 'bleistift', 'marker', 'fineliner', 'kugelschreiber', 'breitfeder', 'spitzfeder', 'pinsel', 'kalligrafiemarker'] as const;
export type StrichArt = (typeof STRICHARTEN)[number];
/**
 * Druckgefühl: wie stark der Druck die Breite ändert, bei Stiften, deren Breite dem Druck folgt. Gespeichert
 * nur abweichend von "mittel" (`kt:gefuehl`).
 */
export const GEFUEHLE = ['weich', 'mittel', 'hart'] as const;
export type Gefuehl = (typeof GEFUEHLE)[number];

export function gefuehlAus(roh: string | null | undefined): Gefuehl | undefined {
  return roh === 'weich' || roh === 'hart' ? roh : undefined;
}

/** Federwinkel in Grad aus der Datei (`kt:winkel`): ganze Zehntel von 0 bis unter 180, sonst keiner. */
export function winkelAus(roh: string | null | undefined): number | undefined {
  if (roh === null || roh === undefined || roh === '') return undefined;
  const w = Number(roh);
  if (!Number.isFinite(w)) return undefined;
  return Math.round((((w % 180) + 180) % 180) * 10) / 10;
}

/** Älterer Name aus Stufe 2. */
export type Werkzeug = StrichArt;

/** Namen von Arten in der Datei: klein, Buchstaben, Ziffern und Bindestrich. */
const ARTNAME = /^[a-z][a-z0-9-]{0,39}$/;

/**
 * Art aus der Datei. Eine unbekannte, aber gültige Art (eine neuere Fassung) wird wie der Füller gezeichnet und bleibt
 * als `unbekannteArt` erhalten, damit sie beim Schreiben wieder in der Datei steht; anderes gilt als Füller.
 */
export function strichArtAus(roh: string | null | undefined): { werkzeug: StrichArt; unbekannteArt?: string } {
  if (roh && (STRICHARTEN as readonly string[]).includes(roh)) return { werkzeug: roh as StrichArt };
  if (roh && ARTNAME.test(roh)) return { werkzeug: 'fueller', unbekannteArt: roh };
  return { werkzeug: 'fueller' };
}

export interface Strich {
  /** `s-<uuid>`, nie ein Zähler (zwei Geräte vergeben nie dieselbe Kennung). */
  id: string;
  werkzeug: StrichArt;
  /** Art einer neueren Fassung, die diese nicht kennt: gezeichnet wie der Füller, geschrieben unverändert. */
  unbekannteArt?: string;
  /** Name der Palette (`text`, `farbe-blau`, beim Marker `mark-gelb` ...). */
  farbe: string;
  /** Grunddurchmesser in Blattpixeln; bei Breitfeder und Kalligrafie-Marker die Breite der Spitze. */
  staerke: number;
  /**
   * Federwinkel in Grad (`kt:winkel`): Lage der breiten Kante gegen die Waagrechte, gegen den Uhrzeigersinn,
   * 0 bis unter 180. Nur bei Breitfeder und Kalligrafie-Marker; fehlt er dort, gilt die Vorgabe der Art.
   */
  winkel?: number;
  /** Druckgefühl (`kt:gefuehl`); fehlt bei "mittel". */
  gefuehl?: Gefuehl;
  /** Beginn des Strichs in ms seit 1970 (ganzzahlig). */
  beginn: number;
  /** Druck geschätzt statt gemessen (mit der Maus gezeichnet). */
  ohneDruck: boolean;
  punkte: Punkt[];
  /** Kennung der Kachel, auf deren Zettel der Strich steht (`buchseite.ts`); fehlt auf der Seite selbst. */
  zettel?: string;
  /** Stand der letzten Änderung (`stand.ts`); fehlt, solange der Strich nicht geändert wurde. */
  stand?: number;
}

export interface Blatt {
  fassung: 1;
  breite: number;
  hoehe: number;
  /**
   * Feste Seite eines Hefts (Stufe 4): Breite und Höhe bleiben, wie sie sind, das Blatt ist genau eine Seite. Ohne die
   * Angabe ist es in Seiten der Höhe `VORGABEN.blatt.seitenhoehe` geteilt (`seiten.ts`).
   */
  fest: boolean;
  papier: Papier;
  striche: Strich[];
  /** Formen in Zeichenreihenfolge; sie liegen über dem Marker und unter der Tinte. */
  formen: Form[];
  /** Elemente der Tintengruppe ohne Rohdaten (von außen hinzugefügt): wörtlich erhalten, nicht bearbeitbar. */
  fremd: string[];
  /**
   * Elemente der Formengruppe, die diese Version nicht als Form liest (eine Art einer neueren Version, von außen
   * ergänzt): wörtlich erhalten, in der Gruppe vor den Formen, nicht angezeigt und nicht bearbeitbar.
   */
  formenFremd: string[];
  /**
   * Elemente außerhalb der Tintengruppe, die MarkdownCraft nicht selbst schreibt (von einem anderen Programm ergänzt): wörtlich
   * erhalten, vor oder nach der Tinte, nicht angezeigt und nicht bearbeitbar.
   */
  aussen: { vor: string[]; nach: string[] };
  /** Symbol vor dem Titel, etwa ein Emoji; ohne Symbol fehlt die Angabe. */
  symbol?: string;
  /** Seite eines Buchs, die unter der Tinte liegt (`buchseite.ts`); das Papier ist dann ihr Bild. */
  buch?: Buchangabe;
}

export interface Rahmen {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Stufen der Kanäle in der Datei: Koordinaten auf 1/100 px, Zeit auf 1/10 ms, Druck und Winkel auf 1/1000. */
export const KANAL_STUFEN = { X: 0.01, Y: 0.01, T: 0.1, F: 0.001, OA: 0.001, OE: 0.001 } as const;
export type KanalName = keyof typeof KANAL_STUFEN;
export const KANAL_REIHE: readonly KanalName[] = ['X', 'Y', 'T', 'F', 'OA', 'OE'];

export function neuesBlatt(papier: Papier = PAPIER_VORGABE): Blatt {
  return {
    fassung: 1,
    breite: VORGABEN.blatt.breite,
    hoehe: VORGABEN.blatt.seitenhoehe,
    fest: false,
    papier: { ...papier, werte: { ...papier.werte } },
    striche: [],
    formen: [],
    fremd: [],
    formenFremd: [],
    aussen: { vor: [], nach: [] },
  };
}

/** Wert auf die Grenzen einer Angabe des Blatts gebracht (`VORGABEN.blatt.grenzen`). */
export function begrenzt(wert: number, grenze: { min: number; max: number }): number {
  return Math.min(grenze.max, Math.max(grenze.min, wert));
}

/** Längstes Symbol in Zeichen: ein Emoji mit Zusätzen, kein Text. */
const SYMBOL_LAENGE = 16;

/** Symbol aus einer gelesenen Angabe (Kopf eines Blatts, `heft.json`): schlichter Text ohne Umbruch, sonst keins. */
export function symbolAus(wert: unknown): string | undefined {
  if (typeof wert !== 'string') return undefined;
  const s = wert.trim();
  return s && [...s].length <= SYMBOL_LAENGE && !/[\r\n]/.test(s) ? s : undefined;
}

/** Namen der Palette: klein, Buchstaben, Ziffern und Bindestrich (`text`, `farbe-blau`). */
const FARBNAME = /^[a-z][a-z0-9-]{0,39}$/;

/**
 * Farbe eines Strichs als Name der Palette. Der Name aus einer Datei landet in CSS (`var(--kt-<name>)`); alles, was
 * kein schlichter Name ist, wird darum zur Vorgabe, damit eine fremde Datei kein CSS einschleust (etwa `url(...)`).
 * Unbekannte, aber gültige Namen bleiben (neuere Fassungen), gezeichnet wird dann in der Textfarbe.
 */
export function farbName(roh: string | null | undefined): string {
  return roh && FARBNAME.test(roh) ? roh : VORGABEN.stift.farbe;
}

/** Wert auf eine Stufe gerundet, als ganzzahliges Vielfaches (für die Datei). */
export function stufenZahl(wert: number, stufe: number): number {
  if (!Number.isFinite(wert)) return 0;
  const n = Math.round(wert / stufe);
  return Object.is(n, -0) ? 0 : n;
}

function gestuft(wert: number, stufe: number): number {
  return stufenZahl(wert, stufe) * stufe;
}

/** Punkt auf die Stufen des Formats gerundet; Druck auf 0 bis 1 begrenzt. */
export function punktGestuft(p: Punkt): Punkt {
  const s = KANAL_STUFEN;
  return {
    x: genau(gestuft(p.x, s.X), 2),
    y: genau(gestuft(p.y, s.Y), 2),
    t: genau(gestuft(Math.max(0, p.t), s.T), 1),
    druck: genau(gestuft(Math.min(1, Math.max(0, p.druck)), s.F), 3),
    azimut: genau(gestuft(p.azimut, s.OA), 3),
    hoehe: genau(gestuft(p.hoehe, s.OE), 3),
  };
}

/** Rundet Gleitkommareste weg (0.1 * 3 = 0.30000000000000004). */
function genau(wert: number, stellen: number): number {
  const r = Number(wert.toFixed(stellen));
  return Object.is(r, -0) ? 0 : r;
}

/** Zeit je Punkt nie fallend (Browser melden zusammengefasste Ereignisse nicht überall streng geordnet). */
export function zeitenOrdnen(punkte: Punkt[]): Punkt[] {
  let vorher = 0;
  return punkte.map((p) => {
    const t = Number.isFinite(p.t) ? Math.max(vorher, p.t) : vorher;
    vorher = t;
    return t === p.t ? p : { ...p, t };
  });
}

/**
 * Strich mit gestuften Punkten, ganzzahligem Beginn und der Stärke auf zwei Nachkommastellen (wie `kt:s`, `zahl` in
 * `format/werte.ts`), wie er in der Datei steht. Der Verlauf erkennt einen Strich so nach dem Neulesen wieder,
 * auch einen eingelesenen mit krummer Pinselbreite.
 */
export function strichGestuft(s: Strich): Strich {
  return { ...s, staerke: genau(s.staerke, 2), beginn: Math.round(s.beginn), punkte: zeitenOrdnen(s.punkte).map(punktGestuft) };
}

/** Strich-Objekte ändern sich nie (Befehle ersetzen sie), ihr Rahmen wird darum je Objekt einmal berechnet. */
const rahmen = new WeakMap<Strich, Rahmen>();

/**
 * Begrenzungsrahmen der Mittellinie, um die halbe Breite erweitert (der Bleistift wird flach gehalten breiter, darum
 * dort um die größte mögliche Breite).
 */
export function rahmenVon(s: Strich): Rahmen {
  let r = rahmen.get(s);
  if (!r) {
    r = rahmenBerechnen(s);
    rahmen.set(s, r);
  }
  return r;
}

function rahmenBerechnen(s: Strich): Rahmen {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of s.punkte) {
    if (p.x < x0) x0 = p.x;
    if (p.x > x1) x1 = p.x;
    if (p.y < y0) y0 = p.y;
    if (p.y > y1) y1 = p.y;
  }
  const h = halbeStrichbreite(s);
  return { x0: x0 - h, y0: y0 - h, x1: x1 + h, y1: y1 + h };
}

/** Wie weit die Tinte eines Strichs höchstens neben seinen Punkten liegt (halbe größte Breite). */
export function halbeStrichbreite(s: Pick<Strich, 'werkzeug' | 'staerke'>): number {
  const b = VORGABEN.bleistift;
  return (s.werkzeug === 'bleistift' ? s.staerke * b.breiteDruck.max * b.breiteFlach : s.staerke) / 2;
}

let ersatzZaehler = 0;

/** Kennung `s-<uuid>`; ohne `crypto.randomUUID` (http im Heimnetz) eine zufällige Ersatzkennung gleicher Gestalt. */
/** Neue Kennung `<vorsilbe>-<uuid>`; Striche tragen `s`, andere Dinge eine eigene Vorsilbe (Schreibfeld: `a`, `w`). */
export function neueKennung(vorsilbe = 's'): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return `${vorsilbe}-${c.randomUUID()}`;
  ersatzZaehler += 1;
  const zufall = () => Math.random().toString(16).slice(2, 10).padEnd(8, '0');
  return `${vorsilbe}-${zufall()}-${zufall().slice(0, 4)}-${zufall().slice(0, 4)}-${Date.now().toString(16).slice(-4)}-${zufall()}${ersatzZaehler.toString(16).padStart(4, '0')}`;
}

/** Rahmen, der beide umfasst. */
export function rahmenVereint(a: Rahmen | null, b: Rahmen): Rahmen {
  if (!a) return { ...b };
  return { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) };
}

/** Überschneiden sich die Rahmen? */
export function rahmenTreffen(a: Rahmen, b: Rahmen): boolean {
  return a.x0 <= b.x1 && b.x0 <= a.x1 && a.y0 <= b.y1 && b.y0 <= a.y1;
}

/** Tiefe Kopie eines Blatts (für Vergleiche und Rückgängig ohne geteilte Bezüge). */
export function blattKopie(b: Blatt): Blatt {
  return {
    ...b,
    papier: { ...b.papier, werte: { ...b.papier.werte } },
    striche: b.striche.map((s) => ({ ...s, punkte: s.punkte.map((p) => ({ ...p })) })),
    formen: b.formen.map((f) => structuredClone(f)),
    fremd: [...b.fremd],
    formenFremd: [...b.formenFremd],
    aussen: { vor: [...b.aussen.vor], nach: [...b.aussen.nach] },
  };
}
