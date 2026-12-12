/**
 * Bleistift (Stufe 5): Breite und Deckung je Punkt aus Druck und Höhenwinkel der Rohdaten, ohne Zusatzdaten in
 * der Datei. Senkrecht und fest gedrückt schreibt er schmal und dunkel, flach gehalten breit und blass wie beim
 * Schattieren mit der Seite der Mine. Reine Funktionen ohne DOM.
 *
 * Gezeichnet wird körnig: Ein Muster aus Körnern (fest am Blatt, nicht am Strich) deckt je Stufe der Deckung einen
 * größeren Teil (`zeichnen/maler.ts`). Darum zerfällt ein Strich in Abschnitte gleicher Stufe; wo sich Abschnitte an
 * den Enden überlappen, liegen die Körner der kleineren Stufe in denen der größeren, nichts wird doppelt dunkel.
 */
import type { Punkt } from './modell';
import type { StrichPunkt } from './strichform';
import { VORGABEN } from './vorgaben';

const B = VORGABEN.bleistift;
const SENKRECHT = Math.PI / 2;

/** 0 senkrecht gehalten bis 1 ganz flach. */
function flachheit(p: Punkt, ohneDruck: boolean): number {
  if (ohneDruck) return 0;
  const h = Number.isFinite(p.hoehe) ? p.hoehe : SENKRECHT;
  return Math.min(1, Math.max(0, 1 - h / SENKRECHT));
}

function druckVon(p: Punkt, ohneDruck: boolean): number {
  const d = ohneDruck ? VORGABEN.stift.druckOhneMessung : p.druck;
  return Math.min(1, Math.max(0, Number.isFinite(d) ? d : VORGABEN.stift.druckOhneMessung));
}

/** Breite an diesem Punkt als Anteil der Stärke. */
export function breiteAnteil(p: Punkt, ohneDruck: boolean): number {
  const d = druckVon(p, ohneDruck);
  const n = flachheit(p, ohneDruck);
  const grund = B.breiteDruck.min + (B.breiteDruck.max - B.breiteDruck.min) * d;
  return grund * (1 + (B.breiteFlach - 1) * n * n);
}

/** Deckung an diesem Punkt von 0 bis 1. */
export function deckung(p: Punkt, ohneDruck: boolean): number {
  const d = druckVon(p, ohneDruck);
  const n = flachheit(p, ohneDruck);
  const grund = B.deckungDruck.min + (B.deckungDruck.max - B.deckungDruck.min) * Math.sqrt(d);
  return Math.min(1, Math.max(0.05, grund * (1 - (1 - B.deckungFlach) * n)));
}

/** Größter Anteil der Breite (ganz flach, voller Druck): Bezug für die Weitergabe an die Strichform. */
export const BREITE_HOECHSTENS = B.breiteDruck.max * B.breiteFlach;

/** Punkte für die Strichform: Der Druck trägt die Breite (Radius = Größe mal Druck, `strichform.BLEISTIFT`). */
export function bleistiftPunkte(punkte: readonly Punkt[], ohneDruck: boolean): StrichPunkt[] {
  return punkte.map((p) => [p.x, p.y, breiteAnteil(p, ohneDruck) / BREITE_HOECHSTENS] as const);
}

/** Größe für die Strichform: so, dass der Durchmesser Stärke mal Breitenanteil ist. */
export function bleistiftGroesse(staerke: number): number {
  return (staerke * BREITE_HOECHSTENS) / 2;
}

/** Stufe der Deckung (1 bis `stufen`). */
export function deckungsStufe(wert: number): number {
  return Math.min(B.stufen, Math.max(1, Math.round(wert * B.stufen)));
}

/** Mittlere Deckung eines Strichs (für Ansichten ohne Körnung: Datei, Vorschau). */
export function mittlereDeckung(punkte: readonly Punkt[], ohneDruck: boolean): number {
  if (!punkte.length) return 1;
  let summe = 0;
  for (const p of punkte) summe += deckung(p, ohneDruck);
  return summe / punkte.length;
}

export interface Abschnitt {
  /** Indizes in den Punkten des Strichs, beide eingeschlossen (benachbarte Abschnitte teilen ihren Randpunkt). */
  von: number;
  bis: number;
  stufe: number;
}

/**
 * Abschnitte gleicher Stufe der Deckung. Abschnitte kürzer als `abschnittMin` mal die Stärke gehen im längeren Nachbarn
 * auf (mit dessen Stufe), damit die Strichform keine Krümel bildet; gleiche Nachbarn werden danach eins.
 */
export function abschnitte(punkte: readonly Punkt[], staerke: number, ohneDruck: boolean): Abschnitt[] {
  if (!punkte.length) return [];
  const stufen = punkte.map((p) => deckungsStufe(deckung(p, ohneDruck)));
  let liste: Abschnitt[] = [];
  let von = 0;
  for (let i = 1; i <= punkte.length; i++) {
    if (i === punkte.length || stufen[i] !== stufen[von]) {
      liste.push({ von, bis: Math.min(i, punkte.length - 1), stufe: stufen[von] });
      von = i;
    }
  }
  const laenge = (a: Abschnitt) => {
    let l = 0;
    for (let i = a.von + 1; i <= a.bis; i++) l += Math.hypot(punkte[i].x - punkte[i - 1].x, punkte[i].y - punkte[i - 1].y);
    return l;
  };
  const min = B.abschnittMin * staerke;
  for (;;) {
    let kuerzester = -1;
    for (const [i, a] of liste.entries()) if (laenge(a) < min && (kuerzester < 0 || laenge(a) < laenge(liste[kuerzester]))) kuerzester = i;
    if (kuerzester < 0 || liste.length < 2) break;
    const a = liste[kuerzester];
    const vor = liste[kuerzester - 1];
    const nach = liste[kuerzester + 1];
    if (vor && (!nach || laenge(vor) >= laenge(nach))) vor.bis = a.bis;
    else nach.von = a.von;
    liste.splice(kuerzester, 1);
    liste = vereinen(liste);
  }
  return liste;
}

/** Benachbarte Abschnitte gleicher Stufe werden einer. */
function vereinen(liste: Abschnitt[]): Abschnitt[] {
  const neu: Abschnitt[] = [];
  for (const a of liste) {
    const l = neu.at(-1);
    if (l && l.stufe === a.stufe) l.bis = a.bis;
    else neu.push({ ...a });
  }
  return neu;
}
