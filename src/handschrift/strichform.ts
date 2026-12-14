/**
 * Schnittstelle Strichform: Punkte und Werkzeug rein, Umriss raus.
 * Die Bibliothek perfect-freehand steckt nur hinter dieser Datei; ein späterer Tausch bleibt eine Datei.
 */
import { getStroke } from 'perfect-freehand';

/** Ein Mittelpunkt des Strichs in Blattpixeln, Druck von 0 bis 1. */
export type StrichPunkt = readonly [x: number, y: number, druck: number];

/** Umriss als geschlossenes Polygon in Blattpixeln. */
export type Umriss = ReadonlyArray<readonly [number, number]>;

/** Form eines Werkzeugs, unabhängig von der Bibliothek. */
export interface StrichEinstellung {
  /** Grunddurchmesser in Blattpixeln. */
  staerke: number;
  /** Einfluss des Drucks auf die Breite (0 = gleichmäßig). */
  verduennung: number;
  /** Weichheit der Kanten. */
  glaettung: number;
  /** Nachziehen des Pfads; niedrig halten, sonst hängt die Linie der Spitze hinterher. */
  nachziehen: number;
  /** Druck aus dem Tempo schätzen (nur ohne echten Druck, also nie für den Stift). */
  druckSchaetzen: boolean;
  /** Anfang und Ende laufen über so viele Blattpixel spitz aus (Pinsel, Spitzfeder); fehlt: runde Enden. */
  anfang?: number;
  ende?: number;
}

export interface Strichform {
  /** `abgeschlossen` false für den entstehenden Strich, true nach dem Abheben. */
  umriss(punkte: readonly StrichPunkt[], einstellung: StrichEinstellung, abgeschlossen: boolean): Umriss;
}

/** Füller: druckabhängig, wenig Nachlauf. */
export const FUELLER: Omit<StrichEinstellung, 'staerke'> = {
  verduennung: 0.6,
  glaettung: 0.5,
  nachziehen: 0.35,
  druckSchaetzen: false,
};

/**
 * Marker: gleichmäßig breit, ohne Druck (Recherche 10, Abschnitt 3.3), weich und etwas nachziehend wie ein breiter
 * Filzstift.
 */
export const MARKER: Omit<StrichEinstellung, 'staerke'> = {
  verduennung: 0,
  glaettung: 0.6,
  nachziehen: 0.5,
  druckSchaetzen: false,
};

/**
 * Bleistift: Die Breite je Punkt rechnet `bleistift.ts` aus Druck und Neigung aus und gibt sie als Druck weiter; mit
 * voller Verdünnung folgt die Breite diesem Wert genau (Radius = Stärke mal Druck).
 */
export const BLEISTIFT: Omit<StrichEinstellung, 'staerke'> = {
  verduennung: 1,
  glaettung: 0.5,
  nachziehen: 0.3,
  druckSchaetzen: false,
};

export const strichformFreihand: Strichform = {
  umriss(punkte, einstellung, abgeschlossen) {
    return getStroke(punkte as unknown as number[][], {
      size: einstellung.staerke,
      thinning: einstellung.verduennung,
      smoothing: einstellung.glaettung,
      streamline: einstellung.nachziehen,
      simulatePressure: einstellung.druckSchaetzen,
      last: abgeschlossen,
      ...(einstellung.anfang ? { start: { taper: einstellung.anfang } } : {}),
      ...(einstellung.ende && abgeschlossen ? { end: { taper: einstellung.ende } } : {}),
    });
  },
};

const rund = (wert: number): string => (Math.round(wert * 100) / 100).toString();

/**
 * Umriss als SVG-Pfad (für `Path2D` und die Datei), geglättet über quadratische Kurven
 * durch die Mittelpunkte benachbarter Umrisspunkte.
 */
export function umrissAlsPfad(umriss: Umriss): string {
  const anzahl = umriss.length;
  if (anzahl < 2) return '';
  const teile: string[] = [`M${rund(umriss[0][0])} ${rund(umriss[0][1])}Q`];
  for (let i = 0; i < anzahl; i++) {
    const [x0, y0] = umriss[i];
    const [x1, y1] = umriss[(i + 1) % anzahl];
    teile.push(`${rund(x0)} ${rund(y0)} ${rund((x0 + x1) / 2)} ${rund((y0 + y1) / 2)}`);
  }
  teile.push('Z');
  return teile.join(' ');
}
