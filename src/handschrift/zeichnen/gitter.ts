/**
 * Räumlicher Index der Striche (Recherche 10, Abschnitt 3.4): Gitter mit Zellen fester Größe in Blattpixeln, je Zelle
 * die Kennungen der Striche, deren Rahmen sie berührt. Eine Kachel fragt nur die Striche ihrer Zellen ab, statt alle
 * 5000 eines großen Blatts zu prüfen.
 */
import type { Rahmen } from '../modell';

export class Gitter {
  private readonly zellen = new Map<number, Set<string>>();
  private readonly orte = new Map<string, number[]>();

  constructor(private readonly zelle = 256) {}

  /** Zellen eines Rahmens als Zahl (Spalte und Zeile in 16 Bit; das Blatt ist höchstens 4000 breit). */
  private schluessel(r: Rahmen): number[] {
    const z = this.zelle;
    const liste: number[] = [];
    const x0 = Math.max(0, Math.floor(r.x0 / z));
    const x1 = Math.max(0, Math.floor(r.x1 / z));
    const y0 = Math.max(0, Math.floor(r.y0 / z));
    const y1 = Math.max(0, Math.floor(r.y1 / z));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) liste.push(y * 65536 + x);
    return liste;
  }

  hinzu(id: string, r: Rahmen): void {
    this.weg(id);
    const orte = this.schluessel(r);
    this.orte.set(id, orte);
    for (const k of orte) {
      let menge = this.zellen.get(k);
      if (!menge) this.zellen.set(k, (menge = new Set()));
      menge.add(id);
    }
  }

  weg(id: string): void {
    const orte = this.orte.get(id);
    if (!orte) return;
    for (const k of orte) {
      const menge = this.zellen.get(k);
      menge?.delete(id);
      if (menge && !menge.size) this.zellen.delete(k);
    }
    this.orte.delete(id);
  }

  leeren(): void {
    this.zellen.clear();
    this.orte.clear();
  }

  /** Kennungen aller Striche, deren Zellen den Rahmen berühren (Kandidaten, ohne genaue Prüfung). */
  im(r: Rahmen): Set<string> {
    const ergebnis = new Set<string>();
    for (const k of this.schluessel(r)) for (const id of this.zellen.get(k) ?? []) ergebnis.add(id);
    return ergebnis;
  }
}
