/** Nachrichten zwischen App und Satz-Worker (typst-wasm). Nur Daten, damit beide Seiten dieselben Typen sehen. */
import type { Abdeckung, Rollentexte } from '../abdeckung';
import type { Norm } from '../erzeuger';
import type { Satzmeldung } from '../satz';

/** Adressen der Schriften nach Rolle; die erste je Rolle ist der normale Schnitt (für die Zeichentabelle). */
export interface SchriftAdressen {
  text: string[];
  code: string[];
  ersatz: string[];
}

export type AnWorker =
  | { art: 'abdeckung'; nummer: number; schriften: SchriftAdressen; texte: Rollentexte }
  | {
      art: 'setzen';
      nummer: number;
      schriften: SchriftAdressen;
      /** Schriften, die Grafiken mitbringen (TTF/OTF), zusätzlich zu den eigenen. */
      zusatz: Uint8Array[];
      dateien: [string, string | Uint8Array][];
      normen: Norm[];
    };

export type VomWorker =
  | { art: 'schritt'; nummer: number; schritt: 'laden' | 'setzen' }
  | { art: 'abdeckung'; nummer: number; abdeckung: Abdeckung }
  | { art: 'gesetzt'; nummer: number; pdf: Uint8Array | null; fehler: Satzmeldung[] }
  | { art: 'ladefehler'; nummer: number; meldung: string };
