/**
 * Nachrichten zwischen der Schreibfläche und dem Kachel-Worker (Stufe 5). Die Fläche schickt Änderungen der
 * Striche und Formen, Farben und Hervorhebungen in der Reihenfolge, in der sie geschehen, und je Bild die ganze Liste der
 * gewünschten Kacheln; die neue Liste ersetzt die alte, damit der Worker nie Kacheln zeichnet, die keiner mehr sieht.
 * `stand` zählt jede Änderung; eine Kachel meldet den Stand, zu dem sie gezeichnet wurde.
 */
import type { ZeichenDaten } from './daten';
import type { Malfarben } from './farben';

export interface KachelAuftrag {
  schluessel: string;
  /** Zoom, in dem gezeichnet wird. */
  stufe: number;
  ix: number;
  iy: number;
  /** Stand beim Auftrag: Die Kachel zeigt alle Änderungen bis hier. */
  stand: number;
  /** Mindestens so neu muss die Kachel sein; ist sie es schon (gezeichnet, Antwort unterwegs), entfällt der Auftrag. */
  noetig: number;
}

export type AnWorker =
  | { art: 'start'; groesse: number; faktor: number }
  | { art: 'striche'; hinzu: ZeichenDaten[]; weg: string[]; alle?: boolean }
  | { art: 'farben'; farben: Malfarben }
  | { art: 'blass'; ids: string[] }
  | { art: 'heben'; ids: string[] }
  | { art: 'malen'; auftraege: KachelAuftrag[] };

export type VonWorker =
  | { art: 'bereit' }
  | { art: 'unfaehig'; grund: string }
  | { art: 'kachel'; schluessel: string; stand: number; bild: ImageBitmap };
