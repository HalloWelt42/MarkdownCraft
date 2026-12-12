/**
 * Neue Schlüssel, deren Wert die Karte "Zugang für andere Programme" zeigt. Der Dienst nennt den Wert nur in
 * der Antwort auf das Anlegen; hier bleibt er im Arbeitsspeicher der App, gespeichert wird er nie.
 *
 * Ein Wert bleibt stehen, bis er mit "Fertig" weggeht oder kopiert ist: Ein noch nicht kopierter übersteht Hilfe,
 * Rückfragen, den Wechsel in einen anderen Tab, das Schließen der Einstellungen und weitere neue Schlüssel; ein
 * kopierter geht, sobald die Karte zugeht. Solange ein Wert nicht kopiert ist, lädt die App nicht von selbst neu
 * (neue Version, Anmeldung), sonst wäre er weg.
 */
import { ruhe } from '../../../kern/ruhe';

export interface NeuerSchluessel {
  /** Kennung des Schlüssels beim Dienst. */
  id: string;
  name: string;
  wert: string;
  kopiert: boolean;
}

export class NeueSchluessel {
  /** Neuester zuerst. */
  liste: NeuerSchluessel[] = $state.raw([]);

  constructor(r: Pick<typeof ruhe, 'bedingung'> = ruhe) {
    r.bedingung(() => !this.ungesichert, { nurVonSelbst: true });
  }

  /** Gibt es einen Wert, der noch nicht kopiert ist? */
  get ungesichert(): boolean {
    return this.liste.some((n) => !n.kopiert);
  }

  zeigen(id: string, name: string, wert: string): void {
    this.liste = [{ id, name, wert, kopiert: false }, ...this.liste.filter((n) => n.id !== id)];
  }

  kopiert(id: string): void {
    this.liste = this.liste.map((n) => (n.id === id ? { ...n, kopiert: true } : n));
  }

  /** "Fertig", oder der Schlüssel ist widerrufen: Der Wert geht weg. */
  fertig(id: string): void {
    this.liste = this.liste.filter((n) => n.id !== id);
  }

  /** Die Karte geht zu (anderer Tab, Einstellungen zu): Kopierte Werte gehen mit, die übrigen bleiben. */
  karteZu(): void {
    if (this.liste.some((n) => n.kopiert)) this.liste = this.liste.filter((n) => !n.kopiert);
  }
}

/** Die neuen Schlüssel der App. */
export const neueSchluessel = new NeueSchluessel();
