/**
 * Kopplung von LaTeX-Ansicht und Strukturfeld. Die LaTeX-Ansicht ist maßgeblich: ihr Text wird gespeichert.
 *
 * Regeln für Verlustfreiheit (Recherche 11, Abschnitt 4.5):
 * 1. Beim Öffnen steht der Originaltext in der Ansicht und wird in das Feld geladen.
 * 2. Solange der Inhalt des Feldes sich nicht ändert, übernimmt die Ansicht nie etwas aus dem Feld, auch wenn
 *    das Feld denselben Inhalt anders schreiben würde. Unveränderte Formeln bleiben byte-gleich.
 * 3. Text aus der Ansicht gilt wörtlich und lädt das Feld neu.
 * 4. Eine echte Eingabe im Feld übernimmt dessen Schreibweise. Schreibt das Feld den geladenen Text anders und
 *    ändert sich der Text dabei an mehr als einer Stelle, meldet die Kopplung "angepasst" und kann zum Stand
 *    davor zurück.
 * 5. Versteht das Feld die Formel nicht vollständig, gilt "nur LaTeX", bis der Text wieder verständlich ist.
 */
import type { FormelFeld } from './feld';

export class FormelKopplung {
  private text: string;
  private feld: FormelFeld | null = null;
  /** Was das Feld nach dem letzten Laden lieferte; nur eine Abweichung davon ist eine Eingabe. */
  private feldStand: string | null = null;
  /** Würde das Feld den Text neu geschrieben anders schreiben? */
  private schreibtAnders = false;
  private unverstandenListe: string[] = [];
  private vorAnpassung: string | null = null;

  constructor(
    /** Text der Formel im Dokument. */
    readonly original: string,
    start: string = original,
  ) {
    this.text = start;
  }

  /** Maßgeblicher Text (LaTeX-Ansicht). */
  get latex(): string {
    return this.text;
  }

  get verbunden(): boolean {
    return this.feld !== null;
  }

  /** Ohne Feld oder bei unverstandenen Befehlen wird nur im LaTeX bearbeitet. */
  get nurLatex(): boolean {
    return this.feld === null || this.unverstandenListe.length > 0;
  }

  get unverstanden(): readonly string[] {
    return this.unverstandenListe;
  }

  /** Hat die letzte Eingabe im Feld die Schreibweise außerhalb der Stelle geändert? */
  get angepasst(): boolean {
    return this.vorAnpassung !== null;
  }

  geaendert(): boolean {
    return this.text !== this.original;
  }

  verbinden(feld: FormelFeld): void {
    this.feld = feld;
    this.laden();
  }

  /** Neuer Text aus der LaTeX-Ansicht. */
  ausLatex(text: string): void {
    if (text === this.text) return;
    this.text = text;
    this.vorAnpassung = null;
    this.laden();
  }

  /** Eingabe im Feld; liefert den maßgeblichen Text danach. */
  ausFeld(): string {
    if (!this.feld || this.nurLatex) return this.text;
    const neu = this.feld.wert();
    if (neu === this.feldStand) return this.text;
    if (neu === this.text) {
      // Das Feld liefert wieder genau den maßgeblichen Text: nichts zu übernehmen, aber der Feldstand zählt.
      this.feldStand = neu;
      this.schreibtAnders = this.feld.schreibweise() !== neu;
      return this.text;
    }
    if (this.schreibtAnders && this.vorAnpassung === null && !anEinerStelle(this.text, neu)) this.vorAnpassung = this.text;
    this.text = neu;
    this.feldStand = neu;
    this.schreibtAnders = this.feld.schreibweise() !== neu;
    return this.text;
  }

  /** Zurück zum Stand vor der angepassten Schreibweise. */
  rueckgaengig(): void {
    if (this.vorAnpassung === null) return;
    this.text = this.vorAnpassung;
    this.vorAnpassung = null;
    this.laden();
  }

  private laden(): void {
    if (!this.feld) return;
    this.feld.setzen(this.text);
    this.unverstandenListe = this.feld.unverstanden();
    this.feldStand = this.feld.wert();
    this.schreibtAnders = this.feld.schreibweise() !== this.text;
  }
}

/** Unterscheiden sich die Texte nur durch Einfügen oder Löschen an einer Stelle? */
export function anEinerStelle(alt: string, neu: string): boolean {
  const kuerzer = Math.min(alt.length, neu.length);
  let vorn = 0;
  while (vorn < kuerzer && alt[vorn] === neu[vorn]) vorn++;
  let hinten = 0;
  while (hinten < kuerzer - vorn && alt[alt.length - 1 - hinten] === neu[neu.length - 1 - hinten]) hinten++;
  return alt.length - vorn - hinten === 0 || neu.length - vorn - hinten === 0;
}
