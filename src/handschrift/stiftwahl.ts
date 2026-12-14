/**
 * Wahl der Stifte je Gerät: je Art Farbe, Breite, Federwinkel und Druckgefühl, dazu Lieblinge und
 * die zuletzt benutzten Stifte. Reine Daten und Funktionen; abgelegt in den Einstellungen (`einstellungen.schreibseite`).
 * Beim Lesen gilt jeder Wert nur in seinen Grenzen, Unbekanntes wird Vorgabe.
 */
import { GEFUEHLE, STRICHARTEN, type Gefuehl, type StrichArt } from './modell';
import { breiteBegrenzt, hatGefuehl, hatWinkel, paletteVon, stiftVon, winkelBegrenzt } from './stifte';
import { VORGABEN } from './vorgaben';

/** Einstellungen eines Stifts. `winkel` nur bei breiter Spitze, `gefuehl` wirkt nur bei druckabhängigen Stiften. */
export interface StiftWerte {
  farbe: string;
  /** Breite in Blattpixeln. */
  staerke: number;
  winkel?: number;
  gefuehl: Gefuehl;
}

/** Ein Stift samt Einstellungen: Liebling, zuletzt benutzt, Wahl in der Leiste. */
export interface StiftWahl extends StiftWerte {
  art: StrichArt;
}

/** So viele Lieblinge höchstens (die eingeklappte Leiste zeigt sie alle). */
export const LIEBLINGE_HOECHSTENS = 8;
/** So viele zuletzt benutzte Stifte merkt sich das Gerät. */
export const ZULETZT_HOECHSTENS = 3;

export function stiftVorgabe(art: StrichArt): StiftWerte {
  const s = stiftVon(art);
  const farbe = art === 'marker' ? VORGABEN.marker.farbe : VORGABEN.stift.farbe;
  return { farbe, staerke: s.breite, ...(s.winkel !== undefined ? { winkel: s.winkel } : {}), gefuehl: 'mittel' };
}

export function alleVorgaben(): Record<StrichArt, StiftWerte> {
  return Object.fromEntries(STRICHARTEN.map((a) => [a, stiftVorgabe(a)])) as Record<StrichArt, StiftWerte>;
}

function istArt(wert: unknown): wert is StrichArt {
  return typeof wert === 'string' && (STRICHARTEN as readonly string[]).includes(wert);
}

/** Werte eines Stifts aus der Ablage: jede Angabe in ihren Grenzen, sonst die Vorgabe der Art. */
export function stiftWerteLesen(art: StrichArt, roh: unknown): StiftWerte {
  const v = stiftVorgabe(art);
  if (!roh || typeof roh !== 'object') return v;
  const r = roh as Record<string, unknown>;
  const farbe = typeof r.farbe === 'string' && paletteVon(art).some((f) => f.id === r.farbe) ? r.farbe : v.farbe;
  const staerke = typeof r.staerke === 'number' && Number.isFinite(r.staerke) ? breiteBegrenzt(art, r.staerke) : v.staerke;
  const winkel = hatWinkel(art) ? (typeof r.winkel === 'number' && Number.isFinite(r.winkel) ? winkelBegrenzt(r.winkel) : v.winkel) : undefined;
  const gefuehl = (GEFUEHLE as readonly unknown[]).includes(r.gefuehl) ? (r.gefuehl as Gefuehl) : v.gefuehl;
  return { farbe, staerke, ...(winkel !== undefined ? { winkel } : {}), gefuehl };
}

export function stiftWahlLesen(roh: unknown): StiftWahl | null {
  if (!roh || typeof roh !== 'object') return null;
  const art = (roh as { art?: unknown }).art;
  return istArt(art) ? { art, ...stiftWerteLesen(art, roh) } : null;
}

/**
 * Stifte aus der Ablage. Ältere Fassungen (vor) hatten Farbe und Stärke des Füllers flach in der Schreibseite
 * und je ein Objekt für Bleistift und Marker; sie werden übernommen.
 */
export function stifteLesen(roh: unknown, alt: { farbe?: unknown; staerke?: unknown; bleistift?: unknown; marker?: unknown } = {}): Record<StrichArt, StiftWerte> {
  const gelesen = roh && typeof roh === 'object' ? (roh as Record<string, unknown>) : {};
  const fruehere: Record<string, unknown> = {
    fueller: alt.farbe !== undefined || alt.staerke !== undefined ? { farbe: alt.farbe, staerke: alt.staerke } : undefined,
    bleistift: alt.bleistift,
    marker: alt.marker,
  };
  return Object.fromEntries(STRICHARTEN.map((a) => [a, stiftWerteLesen(a, gelesen[a] ?? fruehere[a])])) as Record<StrichArt, StiftWerte>;
}

/** Liste von Stiften aus der Ablage, ohne Ungültiges und ohne Doppelte, höchstens `hoechstens`. */
export function stiftListeLesen(roh: unknown, hoechstens: number): StiftWahl[] {
  if (!Array.isArray(roh)) return [];
  const liste: StiftWahl[] = [];
  for (const r of roh) {
    const w = stiftWahlLesen(r);
    if (w && !liste.some((x) => gleich(x, w))) liste.push(w);
    if (liste.length >= hoechstens) break;
  }
  return liste;
}

/** Derselbe Stift mit denselben Einstellungen (was das Druckgefühl nicht ändert, zählt dabei nicht)? */
export function gleich(a: StiftWahl, b: StiftWahl): boolean {
  return (
    a.art === b.art &&
    a.farbe === b.farbe &&
    Math.abs(a.staerke - b.staerke) < 0.005 &&
    (!hatWinkel(a.art) || (a.winkel ?? 0) === (b.winkel ?? 0)) &&
    (!hatGefuehl(a.art) || a.gefuehl === b.gefuehl)
  );
}

export function wahlVon(art: StrichArt, werte: StiftWerte): StiftWahl {
  return { art, farbe: werte.farbe, staerke: werte.staerke, ...(werte.winkel !== undefined ? { winkel: werte.winkel } : {}), gefuehl: werte.gefuehl };
}

/** Ist der Stift ein Liebling? */
export function istLiebling(lieblinge: readonly StiftWahl[], w: StiftWahl): boolean {
  return lieblinge.some((l) => gleich(l, w));
}

/** Liebling an oder ab: neue Liste, ein neuer Liebling hinten (über der Grenze fällt keiner weg, er kommt dann nicht dazu). */
export function liebling(lieblinge: readonly StiftWahl[], w: StiftWahl): StiftWahl[] {
  if (istLiebling(lieblinge, w)) return lieblinge.filter((l) => !gleich(l, w));
  return lieblinge.length >= LIEBLINGE_HOECHSTENS ? [...lieblinge] : [...lieblinge, w];
}

/**
 * Zuletzt benutzt: der Stift vorne, ohne Doppel, höchstens `ZULETZT_HOECHSTENS`. Ein Liebling kommt nicht in
 * die Liste, er steht in der eingeklappten Leiste schon davor.
 */
export function zuletztBenutzt(zuletzt: readonly StiftWahl[], w: StiftWahl, lieblinge: readonly StiftWahl[]): StiftWahl[] {
  const rest = zuletzt.filter((z) => !gleich(z, w) && !istLiebling(lieblinge, z));
  if (istLiebling(lieblinge, w)) return rest.slice(0, ZULETZT_HOECHSTENS);
  return [w, ...rest].slice(0, ZULETZT_HOECHSTENS);
}
