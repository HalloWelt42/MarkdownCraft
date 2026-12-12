/**
 * Rohpunkte des Stifts: jeder gemeldete Abtastpunkt ungedünnt, in CSS-Pixeln der Schreibfläche, mit Zeit, Druck und
 * Stellung des Stifts. Grundlage für das Zeichnen und für die Schriftproben (InkML). Reine Funktionen, ohne DOM.
 */

/** Stellung des Stifts in Radiant: Azimut 0 bis 2 pi (0 zeigt nach rechts), Höhenwinkel 0 (flach) bis pi/2 (senkrecht). */
export interface Stiftwinkel {
  azimut: number;
  hoehe: number;
}

export interface Rohpunkt extends Stiftwinkel {
  /** CSS-Pixel ab der linken oberen Ecke der Schreibfläche. */
  x: number;
  y: number;
  /** Zeitstempel des Ereignisses in ms (`PointerEvent.timeStamp`). */
  zeit: number;
  /** Druck 0 bis 1. */
  druck: number;
}

/** Ein abgeschlossener Strich: vom Aufsetzen (`pointerdown`) bis zum Abheben (`pointerup`). */
export interface Rohstrich {
  /** Zeitstempel des Aufsetzens in ms. */
  beginn: number;
  /** Zeitstempel des Abhebens in ms. */
  ende: number;
  punkte: readonly Rohpunkt[];
}

/** Die Felder eines Zeigerereignisses, die ein Rohpunkt braucht. */
export interface StiftFelder {
  readonly clientX: number;
  readonly clientY: number;
  readonly timeStamp: number;
  readonly pressure: number;
  readonly tiltX: number;
  readonly tiltY: number;
  readonly azimuthAngle?: number;
  readonly altitudeAngle?: number;
}

const GRAD = Math.PI / 180;

/**
 * Azimut und Höhenwinkel aus `tiltX` und `tiltY` (Grad), nach dem Verfahren der Spezifikation Pointer Events
 * (Abschnitt "Converting between tiltX / tiltY and altitudeAngle / azimuthAngle").
 */
export function winkelAusNeigung(tiltX: number, tiltY: number): Stiftwinkel {
  const flach = Math.abs(tiltX) === 90 || Math.abs(tiltY) === 90;
  let azimut = 0;
  if (tiltX === 0) {
    if (tiltY > 0) azimut = Math.PI / 2;
    else if (tiltY < 0) azimut = (3 * Math.PI) / 2;
  } else if (tiltY === 0) {
    if (tiltX < 0) azimut = Math.PI;
  } else if (!flach) {
    azimut = Math.atan2(Math.tan(tiltY * GRAD), Math.tan(tiltX * GRAD));
    if (azimut < 0) azimut += 2 * Math.PI;
  }
  let hoehe: number;
  if (flach) hoehe = 0;
  else if (tiltX === 0) hoehe = Math.PI / 2 - Math.abs(tiltY * GRAD);
  else if (tiltY === 0) hoehe = Math.PI / 2 - Math.abs(tiltX * GRAD);
  else hoehe = Math.atan(1 / Math.hypot(Math.tan(tiltX * GRAD), Math.tan(tiltY * GRAD)));
  return { azimut, hoehe };
}

const endlich = (wert: unknown): wert is number => typeof wert === 'number' && Number.isFinite(wert);

/** Stellung aus `azimuthAngle`/`altitudeAngle`, wo der Browser sie meldet, sonst aus `tiltX`/`tiltY` umgerechnet. */
export function stiftwinkel(e: Pick<StiftFelder, 'tiltX' | 'tiltY' | 'azimuthAngle' | 'altitudeAngle'>): Stiftwinkel {
  if (endlich(e.azimuthAngle) && endlich(e.altitudeAngle)) return { azimut: e.azimuthAngle, hoehe: e.altitudeAngle };
  return winkelAusNeigung(endlich(e.tiltX) ? e.tiltX : 0, endlich(e.tiltY) ? e.tiltY : 0);
}

export function rohpunktAus(e: StiftFelder, ursprung: { x: number; y: number }): Rohpunkt {
  return { x: e.clientX - ursprung.x, y: e.clientY - ursprung.y, zeit: e.timeStamp, druck: e.pressure, ...stiftwinkel(e) };
}
