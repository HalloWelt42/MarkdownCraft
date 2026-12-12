/**
 * Kachelwerk (Stufe 5): hält Striche und Formen eines Blatts mit räumlichem Index und zeichnet auf
 * Wunsch eine Kachel.
 * Läuft im Worker (`kachel-worker.ts`) und, wo es keinen gibt, im Hauptfaden (`oberflaeche/schreibseite/kacheln.ts`).
 *
 * Eine Kachel ist `groesse` Gerätepixel im Quadrat; in Zoom `stufe` deckt sie `kachelBlatt(...)` Blattpixel ab der
 * Stelle (ix, iy) mal dieser Kantenlänge. Gehobene Striche (das Lasso zieht sie gerade) fehlen in den Kacheln, die
 * Fläche zeichnet sie im Vordergrund.
 */
import type { ZeichenDaten } from './daten';
import type { Malfarben } from './farben';
import { Gitter } from './gitter';
import { Maler, type Leinwandfabrik, type Ziel2D } from './maler';

/** Kantenlänge einer Kachel in Blattpixeln. */
export function kachelBlatt(groesse: number, stufe: number, faktor: number): number {
  return groesse / (stufe * faktor);
}

export class Kachelwerk {
  private readonly striche = new Map<string, { daten: ZeichenDaten; reihe: number }>();
  private readonly gitter = new Gitter();
  private readonly maler: Maler;
  private reihe = 0;
  private blass = new Set<string>();
  private gehoben = new Set<string>();

  constructor(fabrik: Leinwandfabrik, private readonly groesse: number, private readonly faktor: number) {
    this.maler = new Maler(fabrik);
  }

  aendern(hinzu: readonly ZeichenDaten[], weg: readonly string[], alle = false): void {
    if (alle) {
      for (const id of this.striche.keys()) this.maler.vergessen(id);
      this.striche.clear();
      this.gitter.leeren();
    }
    for (const id of weg) {
      this.striche.delete(id);
      this.gitter.weg(id);
      this.maler.vergessen(id);
    }
    for (const d of hinzu) {
      this.striche.set(d.id, { daten: d, reihe: this.reihe++ });
      this.gitter.hinzu(d.id, d.rahmen);
    }
  }

  farben(m: Malfarben): void {
    this.maler.farbenSetzen(m);
  }

  blassSetzen(ids: readonly string[]): void {
    this.blass = new Set(ids);
  }

  hebenSetzen(ids: readonly string[]): void {
    this.gehoben = new Set(ids);
  }

  get anzahl(): number {
    return this.striche.size;
  }

  /** Zeichnet die Kachel (stufe, ix, iy) auf `ctx`, dessen Leinwand `groesse` Gerätepixel misst. */
  malen(ctx: Ziel2D, stufe: number, ix: number, iy: number): void {
    const b = kachelBlatt(this.groesse, stufe, this.faktor);
    const m = stufe * this.faktor;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.groesse, this.groesse);
    // Ein Gerätepixel Saum: Die geglättete Kante eines Strichs knapp neben der Kachel reicht noch in sie hinein.
    const saum = 1 / m;
    const rahmen = { x0: ix * b - saum, y0: iy * b - saum, x1: (ix + 1) * b + saum, y1: (iy + 1) * b + saum };
    const kandidaten = [...this.gitter.im(rahmen)]
      .filter((id) => !this.gehoben.has(id))
      .map((id) => this.striche.get(id))
      .filter((e): e is { daten: ZeichenDaten; reihe: number } => !!e)
      .filter((e) => e.daten.rahmen.x1 >= rahmen.x0 && e.daten.rahmen.x0 <= rahmen.x1 && e.daten.rahmen.y1 >= rahmen.y0 && e.daten.rahmen.y0 <= rahmen.y1)
      .sort((a, c) => a.reihe - c.reihe)
      .map((e) => e.daten);
    if (!kandidaten.length) return;
    ctx.setTransform(m, 0, 0, m, -ix * this.groesse, -iy * this.groesse);
    this.maler.malen(ctx, kandidaten, m, this.blass);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
}
