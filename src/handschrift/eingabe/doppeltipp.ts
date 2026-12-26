/**
 * Doppeltippen mit der Stiftspitze, gemeinsam für Schreibseite und Malfläche, ohne DOM. Zwei Tipps zählen nur,
 * wenn beide kurz sind und schnell auf dieselbe Stelle kommen: Die Punkte eines Umlauts liegen weiter auseinander. Vor
 * dem ersten muss der Stift geruht haben, sonst wechselte mitten im Schraffieren das Werkzeug.
 */
import { VORGABEN } from '../vorgaben';

const D = VORGABEN.doppeltipp;

interface Spitze {
  x: number;
  y: number;
  zeit: number;
}

const abstand = (a: Spitze, b: Spitze): number => Math.hypot(a.x - b.x, a.y - b.y);

export class Doppeltipp {
  private start: Spitze | null = null;
  private bewegt = false;
  private zweiter = false;
  private geruht = false;
  private zuletzt = -Infinity;
  private erster: Spitze | null = null;

  runter(z: Spitze): void {
    this.zweiter = !!this.erster && z.zeit - this.erster.zeit <= D.pauseMs && abstand(z, this.erster) <= D.abstandPixel;
    this.geruht = z.zeit - this.zuletzt > D.pauseMs;
    this.start = { x: z.x, y: z.y, zeit: z.zeit };
    this.bewegt = false;
  }

  weiter(z: Spitze): void {
    if (this.start && abstand(z, this.start) > D.wegPixel) this.bewegt = true;
  }

  /** War das der zweite von zwei Tipps? Danach beginnt das Zählen von vorn. */
  hoch(z: Spitze): boolean {
    const s = this.start;
    this.start = null;
    this.zuletzt = z.zeit;
    const tipp = !!s && !this.bewegt && abstand(z, s) <= D.wegPixel && z.zeit - s.zeit <= D.dauerMs;
    const doppelt = tipp && this.zweiter;
    this.erster = tipp && this.geruht && !doppelt ? { x: s.x, y: s.y, zeit: z.zeit } : null;
    return doppelt;
  }

  vergessen(): void {
    this.start = null;
    this.erster = null;
  }
}
