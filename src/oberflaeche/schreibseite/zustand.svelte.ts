/**
 * Geteilter Zustand der offenen Schreibseite zwischen Fläche, Kopfleiste, Papier und Menü. Nur für die Sitzung.
 */
import type { Schreibflaeche } from './flaeche';

class SchreibZustand {
  flaeche = $state.raw<Schreibflaeche | null>(null);
  /** Steigt bei jeder Änderung von Blatt, Verlauf oder Wahl (für abgeleitete Anzeigen). */
  stand = $state(0);
  /** Die Datei ließ sich nicht als Handschrift lesen. */
  unlesbar = $state(false);

  geaendert(): void {
    this.stand++;
  }
}

export const schreibzustand = new SchreibZustand();
