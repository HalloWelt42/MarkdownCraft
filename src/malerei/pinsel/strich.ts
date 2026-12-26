/**
 * Vom Zeiger zu den Stempeln. Ein Strich ist die Folge der Zeigerpunkte und ein Startwert für den Zufall;
 * daraus entstehen immer dieselben Stempel. `StrichRechner` rechnet mit, während gemalt wird; `strichRechnen` rechnet
 * den fertigen Strich in einem Zug, dann ist seine Länge bekannt und der Auslauf am Ende möglich.
 *
 * Werte je Stempel (`MALEREI.stempel.werte`): x, y, Radius, Winkel (Bogenmaß), Rundheit, Deckung, Rot, Grün, Blau,
 * Zufall 0 bis 1, Weg seit dem vorigen Stempel in x und y.
 */
import { MALEREI } from '../vorgaben';
import { zufallAus, type Zufall } from '../zufall';
import { begrenzt, farbton, hsvZuRgb, rgbVon, rgbZuHsv, type Rgb } from '../farbe/umrechnen';
import { pigmentMischen } from '../farbe/pigment';
import type { Pinsel } from './modell';

export interface MalPunkt {
  x: number;
  y: number;
  /** Druck 0 bis 1. */
  druck: number;
  /** Neigung 0 (senkrecht) bis 1 (flach). */
  neigung: number;
  /** Richtung des Stifts in Bogenmaß. */
  azimut: number;
  /** Zeit in ms. */
  t: number;
}

export interface StrichWahl {
  pinsel: Pinsel;
  /** Durchmesser in Pixeln der Leinwand. */
  groesse: number;
  farbe: string;
  zweitfarbe: string;
  start: number;
}

const WERTE = MALEREI.stempel.werte;
/** Tempo in Pixeln je ms, bei dem die Dynamik voll wirkt. */
const TEMPO_VOLL = 4;
/** Kleinster Schritt zwischen Stempeln in Pixeln. */
const SCHRITT_MIN = 0.5;
/** Bis zu diesem Weg gilt ein Strich als Tupfer: ein Teil der Größe, höchstens so viele Pixel. */
const TUPFER = { anteil: 0.5, pixel: 10 } as const;

const mischen = (a: number, b: number, t: number) => a + (b - a) * t;
function winkelMischen(a: number, b: number, t: number): number {
  const d = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + d * t;
}
const zwischen = (a: MalPunkt, b: MalPunkt, t: number): MalPunkt => ({
  x: mischen(a.x, b.x, t), y: mischen(a.y, b.y, t), druck: mischen(a.druck, b.druck, t),
  neigung: mischen(a.neigung, b.neigung, t), azimut: winkelMischen(a.azimut, b.azimut, t), t: mischen(a.t, b.t, t),
});

/** Glatte Kurve durch b und c mit den Nachbarn a und d (Catmull-Rom). */
function kurve(a: MalPunkt, b: MalPunkt, c: MalPunkt, d: MalPunkt, t: number): MalPunkt {
  const t2 = t * t;
  const t3 = t2 * t;
  const f = (p0: number, p1: number, p2: number, p3: number) =>
    0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (3 * p1 - p0 - 3 * p2 + p3) * t3);
  return { ...zwischen(b, c, t), x: f(a.x, b.x, c.x, d.x), y: f(a.y, b.y, c.y, d.y) };
}

export class StrichRechner {
  private zufall: Zufall;
  private glatt: MalPunkt | null = null;
  private stuetzen: MalPunkt[] = [];
  private letzter: MalPunkt | null = null;
  private stempelOrt: { x: number; y: number } | null = null;
  private rest = 0;
  private weg = 0;
  private tempo = 0;
  private richtung = 0;
  private anzahl = 0;
  /** Fester Punkt des Strichs, er bestimmt die Größe eines Tupfers. */
  private fest: MalPunkt | null = null;
  private aus: number[] = [];
  private basis: Rgb;
  private zweite: Rgb;

  constructor(private readonly wahl: StrichWahl, private readonly laenge: number | null = null) {
    this.zufall = zufallAus(wahl.start);
    this.basis = rgbVon(wahl.farbe);
    this.zweite = rgbVon(wahl.zweitfarbe);
    if (wahl.pinsel.farbeJeStrich) this.basis = this.streuen(this.basis);
  }

  /** Zurückgelegter Weg in Pixeln. */
  get gemessen(): number {
    return this.weg;
  }

  /** Nimmt Zeigerpunkte an und liefert die neuen Stempel. */
  punkte(neu: readonly MalPunkt[]): Float32Array {
    for (const p of neu) {
      if (!this.fest || p.druck > this.fest.druck) this.fest = p;
      this.stuetze(this.beruhigt(p));
    }
    return this.abholen();
  }

  /** Zieht den Strich bis zum letzten Zeigerpunkt nach und schließt ihn ab. */
  ende(letzter?: MalPunkt): Float32Array {
    if (letzter && this.glatt && Math.hypot(letzter.x - this.glatt.x, letzter.y - this.glatt.y) > 0.5) this.stuetze(letzter);
    const n = this.stuetzen.length;
    if (n >= 2) this.abschnitt(this.stuetzen[Math.max(0, n - 3)], this.stuetzen[n - 2], this.stuetzen[n - 1], this.stuetzen[n - 1]);
    this.tupfen();
    return this.abholen();
  }

  /** Ein Tupfer ist zu kurz, um anzulaufen oder sich aufzubauen. Er bekommt am Ende einen vollen Stempel, sonst bliebe kein i-Punkt stehen. */
  private tupfen(): void {
    const { pinsel, groesse } = this.wahl;
    const kurz = this.weg <= Math.min(groesse * TUPFER.anteil, TUPFER.pixel);
    if (this.fest && kurz && (pinsel.aufbau || pinsel.auslaufAnfang > 0 || pinsel.auslaufEnde > 0)) this.stempeln(this.fest, 0, true);
  }

  private abholen(): Float32Array {
    const f = new Float32Array(this.aus);
    this.aus = [];
    return f;
  }

  /** Glättung: Der Pinsel zieht dem Zeiger nach, je stärker, desto träger. */
  private beruhigt(p: MalPunkt): MalPunkt {
    const g = this.wahl.pinsel.glaettung;
    if (!this.glatt || g <= 0) return (this.glatt = { ...p });
    const folgen = 1 - 0.94 * g ** 0.7;
    const q = zwischen(this.glatt, p, folgen);
    // Druck und Neigung folgen schneller, sonst fehlt dem Strich das Gefühl.
    q.druck = mischen(this.glatt.druck, p.druck, Math.max(folgen, 0.5));
    return (this.glatt = { ...q, t: p.t });
  }

  private stuetze(p: MalPunkt): void {
    const s = this.stuetzen;
    const vor = s.at(-1);
    if (vor && Math.hypot(p.x - vor.x, p.y - vor.y) < 0.35) {
      // Druck beim Liegen nachführen: Ein Punkt wird mit festerem Druck größer.
      if (s.length === 1 && p.druck > vor.druck * 1.15) {
        s[0] = { ...vor, druck: p.druck };
        this.stempeln(s[0], 0);
      }
      return;
    }
    s.push(p);
    if (s.length === 1) {
      this.letzter = p;
      this.stempeln(p, 0);
      return;
    }
    // Ein Abschnitt entsteht, sobald sein Nachfolger bekannt ist.
    if (s.length >= 3) {
      const n = s.length;
      this.abschnitt(s[Math.max(0, n - 4)], s[n - 3], s[n - 2], s[n - 1]);
      if (n > 4) s.shift();
    }
  }

  private abschnitt(a: MalPunkt, b: MalPunkt, c: MalPunkt, d: MalPunkt): void {
    const strecke = Math.hypot(c.x - b.x, c.y - b.y);
    const teile = Math.max(1, Math.min(64, Math.ceil(strecke / 4)));
    for (let i = 1; i <= teile; i++) this.gerade(kurve(a, b, c, d, i / teile));
  }

  private gerade(p: MalPunkt): void {
    const von = this.letzter ?? p;
    const strecke = Math.hypot(p.x - von.x, p.y - von.y);
    if (strecke <= 0) return;
    const dt = Math.max(1, p.t - von.t);
    this.tempo += (Math.min(1, strecke / dt / TEMPO_VOLL) - this.tempo) * 0.25;
    this.richtung = Math.atan2(p.y - von.y, p.x - von.x);
    let ab = 0;
    for (;;) {
      const q = zwischen(von, p, ab / strecke);
      const schritt = Math.max(SCHRITT_MIN, this.durchmesser(q) * this.wahl.pinsel.abstand);
      const noetig = Math.max(0, schritt - this.rest);
      if (ab + noetig > strecke) break;
      ab += noetig;
      this.rest = 0;
      this.stempeln(zwischen(von, p, ab / strecke), this.weg + ab);
      if (this.anzahl >= MALEREI.stempel.jeStrich) break;
    }
    this.rest += strecke - ab;
    this.weg += strecke;
    this.letzter = p;
  }

  private druck(p: MalPunkt): number {
    return begrenzt(p.druck) ** this.wahl.pinsel.druckKurve;
  }

  private durchmesser(p: MalPunkt): number {
    const b = this.wahl.pinsel;
    const druck = 1 - b.druckGroesse * (1 - this.druck(p));
    const neigung = 1 + b.neigungGroesse * p.neigung ** 1.5;
    const tempo = 1 + b.tempoGroesse * this.tempo * 0.8;
    return Math.max(0.3, this.wahl.groesse * druck * neigung * tempo);
  }

  /** Auslauf: Anteil von 0 bis 1 am Anfang und, bei bekannter Länge, am Ende. */
  private auslauf(ort: number): number {
    const { auslaufAnfang: a, auslaufEnde: e } = this.wahl.pinsel;
    const d = this.wahl.groesse;
    let f = 1;
    if (a > 0) f = Math.min(f, 0.08 + 0.92 * begrenzt(ort / (a * d)));
    if (e > 0 && this.laenge !== null) f = Math.min(f, 0.08 + 0.92 * begrenzt((this.laenge - ort) / (Math.min(e * d, this.laenge * 0.6) || 1)));
    return Math.sin((f * Math.PI) / 2);
  }

  private streuen(farbe: Rgb): Rgb {
    const { farbTon, farbSaettigung, farbHelligkeit } = this.wahl.pinsel;
    if (!farbTon && !farbSaettigung && !farbHelligkeit) return farbe;
    const z = () => this.zufall() * 2 - 1;
    const h = rgbZuHsv(farbe);
    return hsvZuRgb({ h: farbton(h.h + z() * farbTon * 180), s: begrenzt(h.s + z() * farbSaettigung), v: begrenzt(h.v + z() * farbHelligkeit * 0.6) });
  }

  private winkel(p: MalPunkt): number {
    const b = this.wahl.pinsel;
    const fest = (b.winkel * Math.PI) / 180;
    const streuung = (this.zufall() * 2 - 1) * b.zufallWinkel * Math.PI;
    switch (b.drehung) {
      case 'strich': return fest + this.richtung + streuung;
      case 'stift': return fest + p.azimut + streuung;
      case 'zufall': return this.zufall() * Math.PI * 2;
      default: return fest + streuung;
    }
  }

  private stempeln(p: MalPunkt, ort: number, voll = false): void {
    const b = this.wahl.pinsel;
    const auslauf = voll ? 1 : this.auslauf(ort);
    const druck = this.druck(p);
    const grund = this.durchmesser(p) * auslauf;
    // Was ein Zug decken soll, verteilt sich auf die Stempel, die übereinanderliegen.
    const decken = b.aufbau && !voll ? 1 - (1 - Math.min(b.fluss, 0.998)) ** Math.min(1, b.abstand * 1.6) : b.fluss;
    const jeDruck = (1 - b.druckDeckung * (1 - druck)) * (1 - b.neigungDeckung * p.neigung);
    for (let i = 0; i < b.anzahl; i++) {
      const groesse = Math.max(0.3, grund * (1 - b.zufallGroesse * (1 - this.zufall() ** 1.6)));
      const quer = b.streuung ? (this.zufall() * 2 - 1) * b.streuung * grund : 0;
      const laengs = b.streuung ? (this.zufall() * 2 - 1) * b.streuung * grund * 0.5 : 0;
      const c = Math.cos(this.richtung);
      const s = Math.sin(this.richtung);
      const x = p.x + laengs * c - quer * s;
      const y = p.y + laengs * s + quer * c;
      let farbe = b.zweitfarbe ? pigmentMischen(this.basis, this.zweite, b.zweitfarbe * druck) : this.basis;
      if (!b.farbeJeStrich) farbe = this.streuen(farbe);
      const vor = this.stempelOrt ?? { x, y };
      // Dünner als ein Pixel: gleiche Fläche, weniger Deckung, sonst flimmert die Linie.
      const duenn = Math.min(1, groesse);
      const deckung = begrenzt(decken * jeDruck * (1 - b.zufallDeckung * this.zufall())) * duenn * (0.35 + 0.65 * auslauf);
      this.aus.push(x, y, Math.max(groesse, 1) / 2, this.winkel(p), b.rundheit, deckung, farbe.r, farbe.g, farbe.b, this.zufall(), x - vor.x, y - vor.y);
      this.stempelOrt = { x, y };
      this.anzahl++;
    }
  }
}

/** Weglänge eines fertigen Strichs nach Glättung. */
export function strichLaenge(punkte: readonly MalPunkt[], wahl: StrichWahl): number {
  const r = new StrichRechner(wahl);
  r.punkte(punkte);
  r.ende(punkte.at(-1));
  return r.gemessen;
}

/** Alle Stempel eines fertigen Strichs, mit Auslauf am Ende. */
export function strichRechnen(punkte: readonly MalPunkt[], wahl: StrichWahl): Float32Array {
  if (!punkte.length) return new Float32Array(0);
  const laenge = wahl.pinsel.auslaufEnde > 0 ? strichLaenge(punkte, wahl) : null;
  const r = new StrichRechner(wahl, laenge);
  const vorn = r.punkte(punkte);
  const hinten = r.ende(punkte.at(-1));
  const alle = new Float32Array(vorn.length + hinten.length);
  alle.set(vorn);
  alle.set(hinten, vorn.length);
  return alle;
}

/** Umfang der Stempel in Pixeln der Leinwand, für das Schmutzrechteck. */
export function stempelRahmen(stempel: Float32Array, i: number): [number, number, number, number] {
  const o = i * WERTE;
  const r = stempel[o + 2] * 1.5 + 2;
  return [stempel[o] - r, stempel[o + 1] - r, stempel[o] + r, stempel[o + 1] + r];
}
