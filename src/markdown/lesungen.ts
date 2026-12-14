/**
 * Gemerkte Lesungen: Was der Leser liest, hängt nur an seiner Quelle; gemerkt je Manager, auch über
 * Speichervorgänge hinweg, in begrenztem Speicher. Genutzt von der Schachtelung (src/markdown/schachtelung.ts) und der
 * Sicherung am Textblock (src/markdown/umfeld.ts, `textgleich`).
 */

/** Wie viele Bytes gemerkte Lesungen je Manager zusammen höchstens belegen (`Lesungen`); die ältesten fallen heraus. */
const GEMERKT_BYTES = 4_000_000;

/**
 * Geschätzte Bytes (in V8 gemessen): ein Zeichen eines Schlüssels höchstens zwei, ein Eintrag der Liste samt Verwaltung
 * um 100 mit kurzem Schlüssel. Die Bytes des Werts schätzt, wer ihn merkt.
 */
const BYTES_JE_SCHLUESSELZEICHEN = 2;
const BYTES_JE_EINTRAG = 80;

/**
 * Gemerkte Lesungen je Manager, auch über Speichervorgänge hinweg; was der Leser liest, hängt nur an seiner Quelle.
 * Gemerkt sind höchstens `hoechstens` Bytes (Schlüssel, Eintrag und `bytes` des Werts), die zuerst gemerkten fallen
 * zuerst heraus. Ein Eintrag über einem Zehntel davon wird nicht gemerkt: Er verdrängte viele andere, und ein so großer
 * Abschnitt kommt selten zweimal.
 */
export class Lesungen<Wert> {
  private readonly werte = new Map<string, { wert: Wert; bytes: number }>();
  private bytes = 0;

  constructor(
    private readonly bytesVon: (wert: Wert) => number,
    private readonly hoechstens = GEMERKT_BYTES,
  ) {}

  get(schluessel: string): Wert | undefined {
    return this.werte.get(schluessel)?.wert;
  }

  set(schluessel: string, wert: Wert): void {
    if (this.werte.has(schluessel)) return;
    const bytes = schluessel.length * BYTES_JE_SCHLUESSELZEICHEN + BYTES_JE_EINTRAG + this.bytesVon(wert);
    if (bytes > this.hoechstens / 10) return;
    this.werte.set(schluessel, { wert, bytes });
    this.bytes += bytes;
    for (const [alt, { bytes: weg }] of this.werte) {
      if (this.bytes <= this.hoechstens) break;
      this.werte.delete(alt);
      this.bytes -= weg;
    }
  }
}
