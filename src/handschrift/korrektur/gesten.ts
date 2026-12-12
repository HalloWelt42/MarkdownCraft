/**
 * Korrekturgesten mit dem Stift über erkannten Wörtern, ohne Werkzeugwechsel: Durchkritzeln löscht,
 * Einkreisen wählt aus, ein senkrechter Strich trennt ein Wort oder verbindet zwei, Antippen öffnet die Kandidaten,
 * Schreiben über einem Wort schreibt es neu. Alles andere ist Schrift. Entschieden wird nach der Form des Strichs und
 * seiner Lage über den Wörtern (Kästen in denselben Koordinaten wie die Punkte). Der Dienst erkennt Streichungen nicht
 * selbst (ein durchgestrichenes Wort las er als "F"), darum liegt das hier, neben dem Stift-Kern (`eingabe/`):
 * für das Schreibfeld der Textseite und später die Schreibseite. Reine Funktionen, ohne DOM.
 */
import type { Rahmen } from '../modell';
import { VORGABEN } from '../vorgaben';

const GESTEN = VORGABEN.korrektur;

export interface Punkt {
  x: number;
  y: number;
}

/** Kasten eines Worts wie in der Antwort der Erkennung: linke obere Ecke, Breite, Höhe. */
export interface Kasten {
  x: number;
  y: number;
  breite: number;
  hoehe: number;
}

/** Kasten aus dem Rahmen des Modells (x0, y0, x1, y1), etwa um Striche eines Blatts. */
export function kastenAus(r: Rahmen): Kasten {
  return { x: r.x0, y: r.y0, breite: r.x1 - r.x0, hoehe: r.y1 - r.y0 };
}

export type Geste =
  | { art: 'schreiben' }
  | { art: 'tippen'; wort: string }
  | { art: 'loeschen'; woerter: string[] }
  | { art: 'auswaehlen'; woerter: string[] }
  | { art: 'trennen'; wort: string; anteil: number }
  | { art: 'verbinden'; links: string; rechts: string }
  | { art: 'ueberschreiben'; wort: string };

/** Ein Wort, auf das eine Geste wirken kann. Verbunden wird nur innerhalb derselben Gruppe und Zeile. */
export interface ZielWort {
  id: string;
  rahmen: Kasten;
  /** Zusammengehörige Wörter (beim Schreibfeld: ein erkannter Abschnitt). */
  gruppe: string;
  zeile: number;
}

export interface Form {
  rahmen: Kasten;
  weg: number;
  /** Abstand von Anfang und Ende. */
  offen: number;
  /** Wechsel der waagrechten Richtung (Zittern unter `wendeAbPx` zählt nicht). */
  wenden: number;
}

export function formVon(punkte: readonly Punkt[]): Form {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let weg = 0;
  let wenden = 0;
  let richtung = 0;
  let anker = punkte[0]?.x ?? 0;
  punkte.forEach((p, i) => {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
    if (i > 0) weg += Math.hypot(p.x - punkte[i - 1].x, p.y - punkte[i - 1].y);
    const dx = p.x - anker;
    if (Math.abs(dx) >= GESTEN.wendeAbPx) {
      const neu = Math.sign(dx);
      if (richtung !== 0 && neu !== richtung) wenden += 1;
      richtung = neu;
      anker = p.x;
    } else if ((richtung > 0 && p.x > anker) || (richtung < 0 && p.x < anker)) {
      anker = p.x;
    }
  });
  if (!punkte.length) return { rahmen: { x: 0, y: 0, breite: 0, hoehe: 0 }, weg: 0, offen: 0, wenden: 0 };
  const erster = punkte[0];
  const letzter = punkte[punkte.length - 1];
  return {
    rahmen: { x: minX, y: minY, breite: maxX - minX, hoehe: maxY - minY },
    weg,
    offen: Math.hypot(letzter.x - erster.x, letzter.y - erster.y),
    wenden,
  };
}

function ueberdeckung(a: Kasten, b: Kasten): number {
  const breite = Math.min(a.x + a.breite, b.x + b.breite) - Math.max(a.x, b.x);
  const hoehe = Math.min(a.y + a.hoehe, b.y + b.hoehe) - Math.max(a.y, b.y);
  return breite > 0 && hoehe > 0 ? breite * hoehe : 0;
}

function enthaelt(r: Kasten, p: Punkt): boolean {
  return p.x >= r.x && p.x <= r.x + r.breite && p.y >= r.y && p.y <= r.y + r.hoehe;
}

function mitte(r: Kasten): Punkt {
  return { x: r.x + r.breite / 2, y: r.y + r.hoehe / 2 };
}

/** Punkt im Polygon (Strahlverfahren); der Strich gilt als geschlossen. */
export function imUmriss(umriss: readonly Punkt[], p: Punkt): boolean {
  let innen = false;
  for (let i = 0, j = umriss.length - 1; i < umriss.length; j = i++) {
    const a = umriss[i];
    const b = umriss[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) innen = !innen;
  }
  return innen;
}

function senkrecht(f: Form, wort: Kasten): boolean {
  const { breite, hoehe } = f.rahmen;
  return (
    hoehe >= GESTEN.senkrechtHoeheAnteil * wort.hoehe &&
    breite <= GESTEN.senkrechtBreiteAnteil * hoehe &&
    f.weg <= GESTEN.senkrechtGerade * hoehe
  );
}

function senkrechteGeste(f: Form, woerter: readonly ZielWort[]): Geste | null {
  const x = f.rahmen.x + f.rahmen.breite / 2;
  const oben = f.rahmen.y;
  const unten = f.rahmen.y + f.rahmen.hoehe;
  const kreuzt = (r: Kasten) => oben < r.y + r.hoehe && unten > r.y;
  // Durch ein Wort, nicht an seinem Rand: trennen.
  for (const w of woerter) {
    const r = w.rahmen;
    if (!kreuzt(r) || !senkrecht(f, r)) continue;
    const anteil = (x - r.x) / r.breite;
    if (anteil > GESTEN.trennenRand && anteil < 1 - GESTEN.trennenRand) return { art: 'trennen', wort: w.id, anteil };
  }
  // In der Lücke zwischen zwei benachbarten Wörtern derselben Zeile: verbinden.
  for (let i = 0; i + 1 < woerter.length; i++) {
    const a = woerter[i];
    const b = woerter[i + 1];
    if (a.gruppe !== b.gruppe || a.zeile !== b.zeile) continue;
    const links = a.rahmen.x + a.rahmen.breite * (1 - GESTEN.trennenRand);
    const rechts = b.rahmen.x + b.rahmen.breite * GESTEN.trennenRand;
    if (x >= links && x <= rechts && (kreuzt(a.rahmen) || kreuzt(b.rahmen)) && senkrecht(f, a.rahmen.hoehe > b.rahmen.hoehe ? b.rahmen : a.rahmen)) {
      return { art: 'verbinden', links: a.id, rechts: b.id };
    }
  }
  return null;
}

function kreis(f: Form): boolean {
  const { breite, hoehe } = f.rahmen;
  const groesse = Math.max(breite, hoehe);
  const umfang = (Math.PI * (breite + hoehe)) / 2;
  return groesse > 0 && f.offen <= GESTEN.kreisOffen * groesse && f.weg >= GESTEN.kreisUmfang * umfang;
}

function kritzel(f: Form): boolean {
  return f.wenden >= GESTEN.kritzelWenden && f.weg >= GESTEN.kritzelWeg * Math.max(1, f.rahmen.breite);
}

/**
 * Was ein Strich über den erkannten Wörtern bedeutet. `woerter` in Lesereihenfolge (Abschnitt, Zeile, links nach
 * rechts); `dauerMs` vom Aufsetzen bis zum Abheben.
 */
export function gesteErkennen(punkte: readonly Punkt[], dauerMs: number, woerter: readonly ZielWort[]): Geste {
  if (!woerter.length || !punkte.length) return { art: 'schreiben' };
  const f = formVon(punkte);
  const groesse = Math.max(f.rahmen.breite, f.rahmen.hoehe);

  if (groesse < GESTEN.tippenPx && dauerMs < GESTEN.tippenMs) {
    const getroffen = woerter.find((w) => enthaelt(w.rahmen, punkte[0]));
    return getroffen ? { art: 'tippen', wort: getroffen.id } : { art: 'schreiben' };
  }

  const senkrechtGeste = senkrechteGeste(f, woerter);
  if (senkrechtGeste) return senkrechtGeste;

  if (kreis(f)) {
    const innen = woerter.filter((w) => imUmriss(punkte, mitte(w.rahmen)));
    if (innen.length) return { art: 'auswaehlen', woerter: innen.map((w) => w.id) };
  }

  if (kritzel(f)) {
    const getroffen = woerter.filter((w) => ueberdeckung(f.rahmen, w.rahmen) >= GESTEN.kritzelDeckung * w.rahmen.breite * w.rahmen.hoehe);
    if (getroffen.length) return { art: 'loeschen', woerter: getroffen.map((w) => w.id) };
  }

  const flaeche = Math.max(1, f.rahmen.breite) * Math.max(1, f.rahmen.hoehe);
  let bestes: ZielWort | null = null;
  let besteDeckung = 0;
  for (const w of woerter) {
    const deckung = ueberdeckung({ ...f.rahmen, breite: Math.max(1, f.rahmen.breite), hoehe: Math.max(1, f.rahmen.hoehe) }, w.rahmen) / flaeche;
    if (deckung > besteDeckung) {
      besteDeckung = deckung;
      bestes = w;
    }
  }
  if (bestes && besteDeckung >= GESTEN.ueberschreibenDeckung) return { art: 'ueberschreiben', wort: bestes.id };
  return { art: 'schreiben' };
}
