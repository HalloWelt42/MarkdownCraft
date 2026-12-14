/**
 * Stiftwahl der Schreibseite: was Leiste, Stiftmenü und Fläche aus `einstellungen.schreibseite`
 * lesen und dorthin schreiben. Ein Ort für die Regeln: welcher Stift gerade zeichnet, was das Werkzeug Formen nimmt,
 * wie die Linkshand den Federwinkel dreht, wann ein Stift als zuletzt benutzt gilt.
 */
import { type Strich, type StrichArt } from '../../handschrift/modell';
import { breiteBegrenzt, hatGefuehl, hatWinkel, paletteVon, winkelFuerHand } from '../../handschrift/stifte';
import { istLiebling, liebling, stiftVorgabe, wahlVon, zuletztBenutzt, type StiftWahl, type StiftWerte } from '../../handschrift/stiftwahl';
import type { Schreibseite } from '../../kern/einstellungen.svelte';
import { istStift, type Wahl } from './flaeche';

/** Der Stift, mit dem die Leiste gerade schreibt: der gewählte, beim Werkzeug Formen und sonst der zuletzt gewählte Stift. */
export function aktiveArt(w: Schreibseite): StrichArt {
  return istStift(w.werkzeug) ? w.werkzeug : w.letzterStift;
}

export function werteVon(w: Schreibseite, art: StrichArt): StiftWerte {
  return w.stifte[art] ?? stiftVorgabe(art);
}

/** Der gewählte Stift samt Einstellungen. */
export function aktiveWahl(w: Schreibseite): StiftWahl {
  const art = aktiveArt(w);
  return wahlVon(art, werteVon(w, art));
}

/**
 * Was die Fläche zum Zeichnen braucht: Farbe und Stärke des Stifts (beim Werkzeug Formen die des Füllers, wie seit
 *), Federwinkel mit eingerechneter Linkshand und Druckgefühl.
 */
export function flaechenStift(w: Schreibseite): Pick<Wahl, 'farbe' | 'staerke' | 'winkel' | 'gefuehl'> {
  const art: StrichArt = w.werkzeug === 'formen' ? 'fueller' : aktiveArt(w);
  const v = werteVon(w, art);
  return {
    farbe: v.farbe,
    staerke: v.staerke,
    ...(hatWinkel(art) && v.winkel !== undefined ? { winkel: winkelFuerHand(v.winkel, w.linkshand) } : {}),
    ...(hatGefuehl(art) ? { gefuehl: v.gefuehl } : {}),
  };
}

/**
 * Werte eines Stifts ändern (nur die genannten Felder). Feldweise, nie ein neues Objekt: Ansichten dürfen die
 * Werte eines Stifts halten.
 */
export function werteAendern(w: Schreibseite, art: StrichArt, aenderung: Partial<StiftWerte>): void {
  const ziel = w.stifte[art];
  if (aenderung.farbe !== undefined) ziel.farbe = aenderung.farbe;
  if (aenderung.staerke !== undefined) ziel.staerke = aenderung.staerke;
  if (aenderung.winkel !== undefined) ziel.winkel = aenderung.winkel;
  if (aenderung.gefuehl !== undefined) ziel.gefuehl = aenderung.gefuehl;
}

/** Einen Stift samt Einstellungen nehmen (Liebling, zuletzt benutzt): er wird das Werkzeug. */
export function stiftNehmen(w: Schreibseite, s: StiftWahl): void {
  const { art, ...werte } = s;
  werteAendern(w, art, werte);
  w.werkzeug = art;
  w.letzterStift = art;
}

/** Stift wählen (Werkzeug), mit seinen gemerkten Einstellungen. */
export function artWaehlen(w: Schreibseite, art: StrichArt): void {
  w.werkzeug = art;
  w.letzterStift = art;
}

/** Liebling an oder ab für den gewählten Stift. */
export function lieblingUmschalten(w: Schreibseite, s: StiftWahl = aktiveWahl(w)): void {
  w.lieblinge = liebling(w.lieblinge, s);
  w.zuletzt = w.zuletzt.filter((z) => !istLiebling(w.lieblinge, z));
}

/** Nach einem fertigen Strich: der Stift kommt vorne in "zuletzt benutzt" (Lieblinge nicht). */
export function benutzt(w: Schreibseite, s: StiftWahl): void {
  w.zuletzt = zuletztBenutzt(w.zuletzt, s, w.lieblinge);
}

/**
 * Farbe vom Blatt: Ein Strich gibt dem gewählten Stift seine Farbe (wenn sie zu dessen Farben gehört) und
 * seine Breite (in den Grenzen des Stifts); ein Strich derselben Art auch seinen Federwinkel. Liefert, ob sich etwas
 * übernehmen ließ.
 */
export function vomBlattNehmen(w: Schreibseite, strich: Strich): boolean {
  const art = aktiveArt(w);
  const farbe = paletteVon(art).some((f) => f.id === strich.farbe) ? strich.farbe : undefined;
  const gleicheArt = strich.werkzeug === art;
  const aenderung: Partial<StiftWerte> = {
    ...(farbe ? { farbe } : {}),
    ...(gleicheArt || farbe ? { staerke: breiteBegrenzt(art, strich.staerke) } : {}),
    ...(gleicheArt && hatWinkel(art) && strich.winkel !== undefined ? { winkel: winkelFuerHand(strich.winkel, w.linkshand) } : {}),
  };
  if (!Object.keys(aenderung).length) return false;
  werteAendern(w, art, aenderung);
  return true;
}
