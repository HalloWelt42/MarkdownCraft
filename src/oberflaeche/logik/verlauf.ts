/**
 * Zurück und Vor laufen über den Verlauf des Browsers (Deeplinks). Diese Klasse merkt nur, an welcher Stelle
 * dieses Verlaufs die App steht, damit Zurück die App nicht verlässt und Vor nur angeboten wird, wenn es
 * etwas gibt. Die Stelle steht im `history.state` jedes Eintrags und übersteht Neuladen.
 */

export interface VerlaufsZustand {
  /** Stelle des Eintrags im Verlauf der App, ab 0. */
  kt: number;
}

export function istVerlaufsZustand(wert: unknown): wert is VerlaufsZustand {
  return typeof wert === 'object' && wert !== null && typeof (wert as { kt?: unknown }).kt === 'number';
}

export class Verlauf {
  private stelleIntern = 0;
  private hoechste = 0;

  get stelle(): number {
    return this.stelleIntern;
  }

  /** Beim Start: Stelle aus dem aktuellen Eintrag (nach Neuladen) oder 0. Was davor weiter vorn lag, ist unbekannt. */
  beginnen(zustand: unknown): VerlaufsZustand {
    this.stelleIntern = istVerlaufsZustand(zustand) ? Math.max(0, zustand.kt) : 0;
    this.hoechste = this.stelleIntern;
    return { kt: this.stelleIntern };
  }

  /** Neuer Eintrag: Der Vor-Teil verfällt wie im Browser. */
  geschoben(): VerlaufsZustand {
    this.stelleIntern += 1;
    this.hoechste = this.stelleIntern;
    return { kt: this.stelleIntern };
  }

  /** Zurück oder Vor des Browsers (auch mehrere Schritte auf einmal). */
  gesprungen(zustand: unknown): void {
    if (!istVerlaufsZustand(zustand)) return;
    this.stelleIntern = Math.max(0, zustand.kt);
    this.hoechste = Math.max(this.hoechste, this.stelleIntern);
  }

  get kannZurueck(): boolean {
    return this.stelleIntern > 0;
  }

  get kannVor(): boolean {
    return this.stelleIntern < this.hoechste;
  }
}
