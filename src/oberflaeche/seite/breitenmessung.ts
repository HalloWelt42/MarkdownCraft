/**
 * Messung für die angepasste Breite einer Seite: Platz im Fenster, aktuelle Breite der Spalte und die
 * mittlere Zeichenbreite der Textschrift. Nur lesend; die Rechnung steht in kern/seitenbreite.ts.
 */
import type { BreitenMessung } from '../../kern/seitenbreite';
import { T } from '../../texte/huelle';

export interface SpaltenMessung extends BreitenMessung {
  /** Polster links und rechts der Spalte zusammen (die Breite in Zeichen meint nur den Text). */
  polsterPx: number;
  /** Aktuelle Breite des Textes. */
  spaltePx: number;
  /** Mitte des Textes, vom linken Rand des Rollbereichs gezählt (dort sitzt der Regler). */
  mitteX: number;
}

const zeichenCache = new Map<string, number>();
let zeichenflaeche: CanvasRenderingContext2D | null | undefined;

/**
 * Mittlere Breite eines Zeichens der Textschrift (Familie, Grundgröße und Stärke des Textes) in CSS-Pixeln, gemessen
 * an einem deutschen Satz samt Leerzeichen. Unabhängig von der Ansicht: Im Quelltext gilt dieselbe Breite wie im Text.
 */
export function zeichenBreite(wurzel: HTMLElement = document.documentElement): number {
  const stil = getComputedStyle(wurzel);
  const familie = stil.getPropertyValue('--kt-schrift-text').trim() || stil.fontFamily;
  const schrift = `400 ${stil.fontSize} ${familie}`;
  const bekannt = zeichenCache.get(schrift);
  if (bekannt) return bekannt;
  if (zeichenflaeche === undefined) zeichenflaeche = document.createElement('canvas').getContext('2d');
  const groesse = Number.parseFloat(stil.fontSize) || 16;
  let breite = groesse * 0.5;
  if (zeichenflaeche) {
    zeichenflaeche.font = schrift;
    const probe = T.seitenbreite.messprobe;
    breite = zeichenflaeche.measureText(probe).width / probe.length;
  }
  // Erst mit geladener Schrift merken; vorher misst die Ersatzschrift.
  if (document.fonts?.check?.(schrift, T.seitenbreite.messprobe)) zeichenCache.set(schrift, breite);
  return breite;
}

function polster(el: HTMLElement): { links: number; rechts: number } {
  const s = getComputedStyle(el);
  return { links: Number.parseFloat(s.paddingLeft) || 0, rechts: Number.parseFloat(s.paddingRight) || 0 };
}

/** Misst Rollbereich und Spalte; der Rollbereich ist schon ohne offene Seitenleiste und Gliederung. */
export function spalteMessen(rollbereich: HTMLElement, spalte: HTMLElement): SpaltenMessung {
  const p = polster(spalte);
  const polsterPx = p.links + p.rechts;
  const spaltePx = Math.max(0, spalte.clientWidth - polsterPx);
  const verfuegbarPx = Math.max(0, rollbereich.clientWidth - polsterPx);
  const rahmen = rollbereich.getBoundingClientRect();
  const s = spalte.getBoundingClientRect();
  const mitteX = s.left - rahmen.left + p.links + spaltePx / 2;
  return { verfuegbarPx, zeichenPx: zeichenBreite(), polsterPx, spaltePx, mitteX };
}
