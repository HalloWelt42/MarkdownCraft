/**
 * Zustand der Texterkennung in einer offenen Scanmappe (Stufe E): ob die Textspalte offen ist, welcher
 * Modus gilt und welche Bereiche gesammelt sind. Bereiche gelten nur, solange die Mappe offen ist; sie gehören zu
 * genau einer Mappe und fallen weg, wenn eine andere öffnet. Gespeichert wird hier nichts.
 */
import type { RelPfad } from '../../ablage/schnittstelle';
import type { TextRahmen } from '../../scan/text';

export type LeseModus = 'ganz' | 'bereiche';

export interface Bereich {
  id: number;
  /** Dateiname der Seite. */
  seite: string;
  rahmen: TextRahmen;
  /** Text im Bereich; null, solange die Seite noch gelesen wird. */
  text: string | null;
}

class Lesen {
  offen = $state(false);
  modus = $state<LeseModus>('ganz');
  bereiche = $state<Bereich[]>([]);
  private ordner: RelPfad | null = null;
  private naechste = 1;

  /** Beim Öffnen einer Mappe: Bereiche einer anderen Mappe fallen weg. */
  fuer(ordner: RelPfad): void {
    if (this.ordner === ordner) return;
    this.ordner = ordner;
    this.bereiche = [];
  }

  hinzufuegen(seite: string, rahmen: TextRahmen, text: string | null): Bereich {
    const b: Bereich = { id: this.naechste++, seite, rahmen, text };
    this.bereiche = [...this.bereiche, b];
    return b;
  }

  textSetzen(id: number, text: string): void {
    this.bereiche = this.bereiche.map((b) => (b.id === id ? { ...b, text } : b));
  }

  entfernen(id: number): void {
    this.bereiche = this.bereiche.filter((b) => b.id !== id);
  }

  verschieben(id: number, schritt: -1 | 1): void {
    const i = this.bereiche.findIndex((b) => b.id === id);
    const j = i + schritt;
    if (i < 0 || j < 0 || j >= this.bereiche.length) return;
    const neu = [...this.bereiche];
    [neu[i], neu[j]] = [neu[j], neu[i]];
    this.bereiche = neu;
  }

  alleEntfernen(): void {
    this.bereiche = [];
  }

  /** Nummer eines Bereichs in der Sammlung (ab 1). */
  nummer(id: number): number {
    return this.bereiche.findIndex((b) => b.id === id) + 1;
  }
}

export const lesen = new Lesen();
