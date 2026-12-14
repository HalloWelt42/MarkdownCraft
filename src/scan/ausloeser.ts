/**
 * Automatisches Auslösen der Kamera (Stufe B): Eine Seite wird aufgenommen, sobald sie erkannt ist und eine
 * Weile still liegt. Danach wartet die Kamera, bis sich das Bild deutlich ändert (umgeblättert, Seite weg) und die
 * neue Seite wieder still liegt; so entsteht jede Seite genau einmal. Ohne DOM; die Zeit kommt von außen.
 */
import { bildUnterschied, eckenBewegung, type Fund, type GrauBild } from './erkennen';

export const AUSLOESEN = {
  /** So lange muss die Seite still liegen, in ms. */
  stillMs: 900,
  /** Höchste Bewegung einer Ecke zwischen zwei Bildern, bezogen auf die Diagonale. */
  stillBewegung: 0.012,
  /** Ab diesem mittleren Grauwertunterschied zur letzten Aufnahme gilt das Bild als neu (umgeblättert). */
  wechsel: 14,
} as const;

export type Lage = 'suchen' | 'halten' | 'umblaettern' | 'ausloesen';

export class Ausloeser {
  private letzterFund: Fund | null = null;
  private stillSeit: number | null = null;
  /** Graubild der letzten Aufnahme; solange gesetzt, wartet die Kamera auf eine neue Seite. */
  private aufgenommen: GrauBild | null = null;

  /**
   * Neues Bild der Kamera. Liefert die Lage; bei `ausloesen` soll die Oberfläche jetzt aufnehmen und danach
   * `ausgeloest` rufen. `automatisch` aus: nie `ausloesen`, die übrigen Lagen gelten für die Anzeige.
   */
  bild(fund: Fund | null, grau: GrauBild, jetzt: number, automatisch: boolean): Lage {
    const vorher = this.letzterFund;
    this.letzterFund = fund;
    if (this.aufgenommen) {
      if (!fund || bildUnterschied(this.aufgenommen, grau) >= AUSLOESEN.wechsel) this.aufgenommen = null;
      else return 'umblaettern';
    }
    if (!fund) {
      this.stillSeit = null;
      return 'suchen';
    }
    const still = !!vorher && eckenBewegung(vorher.ecken, fund.ecken, grau.breite, grau.hoehe) <= AUSLOESEN.stillBewegung;
    if (!still) {
      this.stillSeit = jetzt;
      return 'halten';
    }
    this.stillSeit ??= jetzt;
    return automatisch && jetzt - this.stillSeit >= AUSLOESEN.stillMs ? 'ausloesen' : 'halten';
  }

  /** Nach einer Aufnahme (von Hand oder automatisch): Bis zum nächsten Umblättern löst die Kamera nicht aus. */
  ausgeloest(grau: GrauBild): void {
    this.aufgenommen = grau;
    this.stillSeit = null;
  }
}
