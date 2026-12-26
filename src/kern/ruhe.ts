/**
 * Ruhe der Seite: Darf jetzt eine neue Fassung geladen oder für die Anmeldung neu geladen werden?
 * Nur wenn nichts dagegen spricht:
 * - keine Sperre gemeldet (offener Dialog, Skizze oder Zeichnung im Vollbild, PDF-Export ...),
 * - alle Bedingungen erfüllt (etwa: das offene Dokument ist gespeichert),
 * - keine Eingabe in den letzten Sekunden und keine Bedingung nur für das Laden von selbst verletzt (etwa: ein neues
 *   Dokument liegt noch nirgends); beides entfällt, wenn die Person selbst die Taste drückt.
 * Ein wartender Ausgang hält nicht auf: er liegt im Gerät und geht nach dem Neuladen hinaus.
 */
import { VORRAT_VORGABEN } from '../vorrat/regeln';

export interface RuheFrage {
  /** Die Person drückt selbst: Eingaben eben erst zählen nicht. */
  eingabeEgal?: boolean;
  /** Dieser Grund zählt nicht, etwa die Einstellungen, in denen die Person gerade wählt. */
  trotz?: string;
}

export class Ruhe {
  private readonly sperren = new Map<symbol, string>();
  private readonly bedingungen = new Set<() => boolean>();
  private readonly vonSelbst = new Set<() => boolean>();
  private letzteEingabe = Number.NEGATIVE_INFINITY;

  constructor(
    private readonly uhr: () => number = () => Date.now(),
    private readonly eingabeRuheMs: number = VORRAT_VORGABEN.eingabeRuheMs,
  ) {}

  /** Hält die Seite unruhig, bis die zurückgegebene Funktion aufgerufen wird. */
  halten(grund: string): () => void {
    const marke = Symbol(grund);
    this.sperren.set(marke, grund);
    return () => void this.sperren.delete(marke);
  }

  /** Eine Bedingung, die für Ruhe erfüllt sein muss; die zurückgegebene Funktion nimmt sie wieder weg. */
  bedingung(pruefen: () => boolean, o: { nurVonSelbst?: boolean } = {}): () => void {
    const menge = o.nurVonSelbst ? this.vonSelbst : this.bedingungen;
    menge.add(pruefen);
    return () => void menge.delete(pruefen);
  }

  eingabe(): void {
    this.letzteEingabe = this.uhr();
  }

  /** Gründe, die gerade gegen Ruhe sprechen (leer: ruhig). */
  gruende(o: RuheFrage = {}): string[] {
    const gruende = [...this.sperren.values()].filter((g) => g !== o.trotz);
    for (const b of this.bedingungen) if (!b()) gruende.push('bedingung');
    if (o.eingabeEgal) return gruende;
    for (const b of this.vonSelbst) if (!b()) gruende.push('bedingung');
    if (this.uhr() - this.letzteEingabe < this.eingabeRuheMs) gruende.push('eingabe');
    return gruende;
  }

  ruhig(o: RuheFrage = {}): boolean {
    return this.gruende(o).length === 0;
  }
}

export const ruhe = new Ruhe();

export const ruheHalten = (grund: string): (() => void) => ruhe.halten(grund);
export const ruhig = (o?: RuheFrage): boolean => ruhe.ruhig(o);
export const eingabeGemeldet = (): void => ruhe.eingabe();
