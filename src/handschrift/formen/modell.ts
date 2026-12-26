/**
 * Formen als Objekte: Linie, Pfeil, Rechteck, Kreis bzw. Ellipse und Dreieck neben den Strichen eines Blatts.
 * Reine Daten und kleine reine Operationen; Geometrie in `geometrie.ts`, Erkennen in `erkennen.ts`, Griffe und Züge in
 * `bearbeiten.ts`, Datei in `format/formen.ts` (docs/FORMAT.md, Abschnitt Handschrift, "Formen").
 *
 * Wie Strich-Objekte ändern sich Form-Objekte nie: Eine Änderung (verschoben, gedreht, umgefärbt) ist ein neues
 * Objekt mit derselben Kennung und demselben Beginn, den neuen Stand gibt ihm der Befehl (`verlauf.ts`, `stand.ts`).
 * So führt `zusammenfuehren.ts` Formen über ihre Kennungen zusammen wie Striche.
 * Werte stehen auf den Stufen der Datei (`formGestuft`), damit Lesen und Schreiben dieselbe Form ergibt.
 */
import { neueKennung } from '../modell';
import { ohneStand } from '../stand';

export interface Ort {
  x: number;
  y: number;
}

export const FORMARTEN = ['linie', 'pfeil', 'rechteck', 'ellipse', 'dreieck'] as const;
export type FormArt = (typeof FORMARTEN)[number];
export type OffeneArt = 'linie' | 'pfeil';
export type GeschlosseneArt = 'rechteck' | 'ellipse' | 'dreieck';

/** Rahmen einer geschlossenen Form: Mitte, Breite, Höhe (Blattpixel) und Drehung im Uhrzeigersinn in Grad (0 bis unter 360). */
export interface Kasten {
  cx: number;
  cy: number;
  breite: number;
  hoehe: number;
  drehung: number;
}

interface Gemeinsam {
  /** `f-<uuid>`, nie ein Zähler. */
  id: string;
  /** Name der Palette wie bei Strichen (`text`, `farbe-blau` ...). */
  farbe: string;
  /** Breite der Linie in Blattpixeln. */
  staerke: number;
  /** Entstehung in ms seit 1970 (ganzzahlig); eine geänderte Form behält ihn. */
  beginn: number;
  /** Kennung der Kachel, auf deren Zettel die Form steht (`buchseite.ts`); fehlt auf der Seite selbst. */
  zettel?: string;
  /** Stand der letzten Änderung (`stand.ts`); fehlt, solange die Form nicht geändert wurde. */
  stand?: number;
}

/** Linie und Pfeil: vom Anfang `a` zum Ende `b` (beim Pfeil die Spitze). */
export interface OffeneForm extends Gemeinsam {
  art: OffeneArt;
  a: Ort;
  b: Ort;
  /** Nur bei der Linie: ihre Länge steht dünn daneben (am Lineal im Profil Mathematik und Geometrie gezeichnet). */
  mass?: true;
  /**
   * Lage der Längenangabe zur Linie, wenn sie nicht an ihrem Grundort steht: entlang der Linie ab ihrer Mitte
   * und quer dazu, in Blattpixeln (`formen/mass.ts`). `hand`: von Hand gesetzt, dann weicht sie nicht mehr selbst aus.
   */
  massVersatz?: MassVersatz;
  /** Enden, die am Ende einer anderen Linie hängen (`formen/verbindung.ts`); gilt in beide Richtungen. */
  enden?: Partial<Record<Ende, Verbindung>>;
}

/** Anfang oder Ende einer Linie. */
export type Ende = 'a' | 'b';

/** Das Ende `ende` der Form mit der Kennung `id`. */
export interface Verbindung {
  id: string;
  ende: Ende;
}

/** Ort der Längenangabe zur Linie: `entlang` in Leserichtung, `quer` nach oben der Leserichtung. */
export interface MassVersatz {
  entlang: number;
  quer: number;
  hand?: true;
}

/** Rechteck, Ellipse (ein Kreis hat gleiche Achsen) und Dreieck im gedrehten Rahmen. */
export interface GeschlosseneForm extends Gemeinsam {
  art: GeschlosseneArt;
  kasten: Kasten;
  fuellung: boolean;
  /** Nur beim Dreieck: die drei Ecken im Einheitsrahmen (-0,5 bis 0,5), damit Größe und Drehung wie beim Rechteck gehen. */
  ecken?: readonly Ort[];
}

export type Form = OffeneForm | GeschlosseneForm;

/** Eine Form ohne Kennung, Farbe, Stärke und Beginn (erkannt oder aufgezogen). */
export type FormUmriss = Omit<OffeneForm, keyof Gemeinsam> | Omit<GeschlosseneForm, keyof Gemeinsam>;

export function istFormArt(wert: unknown): wert is FormArt {
  return typeof wert === 'string' && (FORMARTEN as readonly string[]).includes(wert);
}

/** Linie oder Pfeil (sonst eine geschlossene Form mit Rahmen); grenzt Formen und Umrisse gleichermaßen ein. */
export function istOffen<T extends { art: FormArt }>(f: T): f is Extract<T, { art: OffeneArt }> {
  return f.art === 'linie' || f.art === 'pfeil';
}

/** Dreieck im Einheitsrahmen, wie es aufgezogen wird: Spitze oben in der Mitte. */
export const DREIECK_VORGABE: readonly Ort[] = [{ x: 0, y: -0.5 }, { x: 0.5, y: 0.5 }, { x: -0.5, y: 0.5 }];

/** Stufen der Datei: Orte und Maße auf 1/100 px, Drehung auf 1/100 Grad, Ecken des Dreiecks auf 1/10 000. */
export const FORM_STUFEN = { ort: 0.01, drehung: 0.01, ecke: 0.0001 } as const;

function gestuft(wert: number, stufe: number): number {
  if (!Number.isFinite(wert)) return 0;
  const stellen = Math.round(-Math.log10(stufe));
  const r = Number((Math.round(wert / stufe) * stufe).toFixed(stellen));
  return Object.is(r, -0) ? 0 : r;
}

/** Drehung auf 0 bis unter 360 Grad. */
export function drehungNormal(grad: number): number {
  const g = ((gestuft(grad, FORM_STUFEN.drehung) % 360) + 360) % 360;
  return gestuft(g >= 360 - FORM_STUFEN.drehung / 2 ? 0 : g, FORM_STUFEN.drehung);
}

const ortGestuft = (p: Ort): Ort => ({ x: gestuft(p.x, FORM_STUFEN.ort), y: gestuft(p.y, FORM_STUFEN.ort) });

/** Form mit Werten auf den Stufen der Datei und ganzzahligem Beginn, wie sie in der Datei steht. */
export function formGestuft<F extends Form>(form: F): F {
  const f: Form = form;
  if (istOffen(f)) {
    const v = f.massVersatz;
    const versatz = v ? { massVersatz: { entlang: gestuft(v.entlang, FORM_STUFEN.ort), quer: gestuft(v.quer, FORM_STUFEN.ort), ...(v.hand ? { hand: true as const } : {}) } } : {};
    return { ...f, a: ortGestuft(f.a), b: ortGestuft(f.b), beginn: Math.round(f.beginn), ...versatz } as F;
  }
  const k = f.kasten;
  const kasten: Kasten = {
    cx: gestuft(k.cx, FORM_STUFEN.ort),
    cy: gestuft(k.cy, FORM_STUFEN.ort),
    breite: Math.max(FORM_STUFEN.ort, gestuft(Math.abs(k.breite), FORM_STUFEN.ort)),
    hoehe: Math.max(FORM_STUFEN.ort, gestuft(Math.abs(k.hoehe), FORM_STUFEN.ort)),
    drehung: drehungNormal(k.drehung),
  };
  const g: GeschlosseneForm = { ...f, kasten, beginn: Math.round(f.beginn) };
  if (f.art === 'dreieck') g.ecken = (f.ecken ?? DREIECK_VORGABE).map((e) => ({ x: gestuft(e.x, FORM_STUFEN.ecke), y: gestuft(e.y, FORM_STUFEN.ecke) }));
  else delete g.ecken;
  return g as F;
}

/** Neue Form aus einem Umriss mit Farbe, Stärke und Beginn; Kennung `f-<uuid>`. */
export function formAus(umriss: FormUmriss, wahl: { farbe: string; staerke: number; fuellung: boolean; beginn: number }): Form {
  const basis = { id: neueKennung('f'), farbe: wahl.farbe, staerke: wahl.staerke, beginn: wahl.beginn };
  if (istOffen(umriss)) {
    const mass = umriss.art === 'linie' && umriss.mass ? { mass: true as const } : {};
    return formGestuft({ ...basis, art: umriss.art, a: { ...umriss.a }, b: { ...umriss.b }, ...mass });
  }
  return formGestuft({ ...basis, ...umriss, kasten: { ...umriss.kasten }, fuellung: wahl.fuellung });
}

/**
 * Dieselbe Form als neue Form (aufgezogen): neue Kennung, gleicher Beginn, ohne Stand. Eine Kopie bekommt dazu den
 * Stand ihrer Entstehung (`formKopien` in `auswahl.ts`).
 */
export function formNeu<F extends Form>(f: F, aenderung: Partial<Omit<F, 'id' | 'art'>> = {}): F {
  // Eine neue Form (auch eine Kopie) hängt an nichts.
  const { enden: _weg, ...ohne } = { ...f, ...aenderung } as F & { enden?: unknown };
  return ohneStand(formGestuft({ ...ohne, id: neueKennung('f') } as F));
}

/**
 * Dieselbe Form geändert (Griff, Menü, Lasso): gleiche Kennung, gleicher Beginn. Den neuen Stand gibt ihr der Befehl,
 * der sie ins Blatt setzt (`verlauf.ts`).
 */
export function formGeaendert<F extends Form>(f: F, aenderung: Partial<Omit<F, 'id' | 'art' | 'stand'>> = {}): F {
  return formGestuft({ ...f, ...aenderung, id: f.id } as F);
}

/** Tiefe Kopie (für Vergleiche und Rückgängig ohne geteilte Bezüge). */
export function formKopie<F extends Form>(f: F): F {
  if (istOffen(f)) {
    return {
      ...f, a: { ...f.a }, b: { ...f.b },
      ...(f.massVersatz ? { massVersatz: { ...f.massVersatz } } : {}),
      ...(f.enden ? { enden: Object.fromEntries(Object.entries(f.enden).map(([e, v]) => [e, { ...v }])) } : {}),
    };
  }
  const g = f as GeschlosseneForm;
  return { ...g, kasten: { ...g.kasten }, ...(g.ecken ? { ecken: g.ecken.map((e) => ({ ...e })) } : {}) } as F;
}

/** Haben zwei Formen dieselbe Gestalt und dieselben Angaben (ohne Kennung und Stand)? */
export function formGleich(a: Form, b: Form): boolean {
  return JSON.stringify({ ...a, id: '', stand: undefined }) === JSON.stringify({ ...b, id: '', stand: undefined });
}
