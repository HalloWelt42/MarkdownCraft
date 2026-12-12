/**
 * Zwischenablage der Handschrift (Stufe 5): Kopieren, Ausschneiden und Einfügen von Strichen und Formen
 *, auch zwischen Blättern, Heftseiten und Stapeln. Das Format ist das der Datei (`format/svg.ts`): eine kleine
 * `.handschrift.svg` mit genau den kopierten Strichen samt aller Rohdaten, Art, Farbe und Stärke und den Formen. So gilt eine Wahrheit für Lesen und
 * Schreiben, und eine neuere Fassung liest, was eine ältere kopiert hat.
 *
 * Die Ablage gilt in MarkdownCraft, solange der Tab offen ist: im Speicher der Seite und, damit sie ein Neuladen übersteht,
 * im Sitzungsspeicher des Browsers (ein zu großer Ausschnitt bleibt nur im Speicher der Seite). Die Ablage des Systems
 * bekommt nichts: Text oder Markup aus Strichen wäre beim Einfügen in eine Textseite nur Zeichensalat.
 */
import { blattLesen, blattSchreiben } from './format/svg';
import type { Form } from './formen/modell';
import { neuesBlatt, type Strich } from './modell';

export interface Ablage {
  /** Datei des Blatts, aus dem kopiert wurde (Einfügen ins selbe Blatt setzt versetzt ein). */
  quelle: string;
  /** Striche und Formen als `.handschrift.svg`. */
  text: string;
}

/** Inhalt der Ablage. */
export interface AblageInhalt {
  striche: Strich[];
  formen: Form[];
}

const SCHLUESSEL = 'klartext.handschrift.ablage';

/** Striche und Formen als Text der Ablage. */
export function ablageText(striche: readonly Strich[], formen: readonly Form[] = []): string {
  const b = neuesBlatt();
  b.striche = [...striche];
  b.formen = [...formen];
  return blattSchreiben(b);
}

/** Striche und Formen aus dem Text der Ablage (Kennungen wie kopiert; wer einfügt, vergibt neue). */
export function ablageInhalt(text: string): AblageInhalt {
  const r = blattLesen(text);
  return r.ok ? { striche: r.blatt.striche, formen: r.blatt.formen } : { striche: [], formen: [] };
}

let imSpeicher: Ablage | null = null;

function sitzungsspeicher(): Storage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
}

export const zwischenablage = {
  setzen(quelle: string, striche: readonly Strich[], formen: readonly Form[] = []): void {
    imSpeicher = { quelle, text: ablageText(striche, formen) };
    const s = sitzungsspeicher();
    try {
      s?.setItem(SCHLUESSEL, JSON.stringify(imSpeicher));
    } catch {
      // Zu groß oder gesperrt: dann gilt nur der Speicher der Seite.
      try {
        s?.removeItem(SCHLUESSEL);
      } catch {
        // gesperrt
      }
    }
  },
  holen(): Ablage | null {
    if (imSpeicher) return imSpeicher;
    try {
      const roh = sitzungsspeicher()?.getItem(SCHLUESSEL);
      const wert = roh ? (JSON.parse(roh) as Partial<Ablage>) : null;
      if (wert && typeof wert.quelle === 'string' && typeof wert.text === 'string') imSpeicher = { quelle: wert.quelle, text: wert.text };
    } catch {
      // unlesbar oder gesperrt: leer
    }
    return imSpeicher;
  },
  get leer(): boolean {
    return !this.holen();
  },
};
