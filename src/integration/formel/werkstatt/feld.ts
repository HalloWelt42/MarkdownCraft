/**
 * Schnittstelle des Strukturfeldes der Formel-Werkstatt. Die Werkstatt kennt nur diese Schnittstelle; die
 * Umsetzung mit MathLive liegt in `mathlive.ts` und lässt sich austauschen.
 *
 * Verlustfreiheit: Das Feld liefert LaTeX nur auf Nachfrage (`wert`), nach einer Eingabe der Nutzerin oder des
 * Nutzers. `setzen` meldet keine Eingabe. Die LaTeX-Ansicht der Werkstatt bleibt maßgeblich (`kopplung.ts`).
 */
import type { TastaturEbene } from './tastatur';

export interface FormelFeldOptionen {
  /** Anfangswert. */
  latex: string;
  /** Abgesetzte Formel (Block oder `$$` im Text) statt Formel in der Zeile. */
  abgesetzt: boolean;
  /** Eigene Tippkürzel, Kürzel zu LaTeX mit Platzhaltern. */
  kuerzel: Record<string, string>;
  /** Bildschirmtastatur (Berührung): Ebenen, Ort und Rückmeldung der belegten Höhe. Ohne Angabe keine Tastatur. */
  tastatur?: {
    bereich: HTMLElement;
    ebenen: readonly TastaturEbene[];
    beiHoehe(px: number): void;
  };
}

/**
 * Eine Stelle im Feld: Bereich der Auswahl (`von` gleich `bis` ist die Schreibmarke, ein gewählter Platzhalter
 * belegt einen Schritt) und der Stand der Formel, für den der Bereich gilt. Ändert sich die Formel, gilt er nicht mehr.
 */
export interface FeldStelle {
  von: number;
  bis: number;
  stand: string;
}

export interface FormelFeld {
  /** LaTeX, wie das Feld die Formel schreibt (ohne leere Platzhalter, für KaTeX tauglich). */
  wert(): string;
  /** LaTeX, wie das Feld die Formel ganz neu schreiben würde (ohne die wörtliche Eingabe unveränderter Teile). */
  schreibweise(): string;
  /** Lädt LaTeX in das Feld, ohne eine Eingabe zu melden. */
  setzen(latex: string): void;
  /** Befehle und Umgebungen, die das Feld nicht versteht; leer = alles verstanden. */
  unverstanden(): string[];
  /**
   * Setzt einen Baustein an der Schreibmarke ein (Platzhalter `#?`, Auswahl `#@`/`#0`), immer als Formel, auch wenn
   * die Schreibmarke zuletzt in einem Textteil stand.
   */
  einfuegen(baustein: string): void;
  fokus(): void;
  /** Sperrt das Feld für Eingaben (Modus "nur LaTeX"), die Formel bleibt sichtbar. */
  sperren(an: boolean): void;
  /** Rückruf bei jeder Eingabe der Nutzerin oder des Nutzers im Feld. */
  beiEingabe(rueckruf: () => void): void;
  /** Rückruf, wenn das Feld den Fokus bekommt. */
  beiFokus(rueckruf: () => void): void;
  /** Braucht das Feld diese Taste gerade selbst (etwa Escape während einer Befehlseingabe)? */
  brauchtTaste(ereignis: KeyboardEvent): boolean;
  /** Die gewählte Stelle (Platzhalter, Auswahl oder Schreibmarke). */
  stelle(): FeldStelle;
  /** Gilt die Stelle noch (Formel seitdem unverändert)? */
  stelleGilt(stelle: FeldStelle): boolean;
  /**
   * Ersetzt den Bereich einer gültigen Stelle durch LaTeX (als Formel wie `einfuegen`), ohne eine Eingabe zu melden,
   * und liefert die Stelle des Eingesetzten. Die Auswahl bleibt, wo sie war, um das Eingesetzte verschoben; war die
   * Stelle selbst gewählt, steht die Schreibmarke danach dahinter.
   */
  ersetzen(stelle: FeldStelle, latex: string): FeldStelle;
  /** Rückruf, wenn sich die Auswahl ändert (auch durch Antippen einer anderen Stelle). */
  beiAuswahl(rueckruf: () => void): void;
  /** Bildschirmtastatur zulassen (Vorgabe) oder sperren und schließen, etwa solange der Stift schreibt. */
  tastaturZulassen(an: boolean): void;
  zerstoeren(): void;
}

/** Baut ein Feld in `wirt`; lädt die nötigen Module erst beim Aufruf. */
export type FormelFeldFabrik = (wirt: HTMLElement, optionen: FormelFeldOptionen) => Promise<FormelFeld>;
