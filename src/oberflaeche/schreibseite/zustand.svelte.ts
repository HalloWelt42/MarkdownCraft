/**
 * Geteilter Zustand der offenen Schreibseite zwischen Fläche, Kopfleiste, Papier und Menü. Nur für die Sitzung.
 */
import type { StrichStil } from '../../handschrift/geometrie';
import type { Punkt } from '../../handschrift/modell';
import type { Schreibflaeche } from './flaeche';

/** Ein Strich auf dem Schmierzettel des Stiftmenüs: mit dem Stift, mit dem er gezogen wurde. */
export interface ZettelStrich {
  punkte: Punkt[];
  stil: StrichStil;
  farbe: string;
}

class SchreibZustand {
  flaeche = $state.raw<Schreibflaeche | null>(null);
  /** Steigt bei jeder Änderung von Blatt, Verlauf oder Wahl (für abgeleitete Anzeigen). */
  stand = $state(0);
  /** Die Datei ließ sich nicht als Handschrift lesen. */
  unlesbar = $state(false);
  /** Schmierzettel des Stiftmenüs: bleibt für die Sitzung, bis er geleert wird; nie im Blatt. */
  schmierzettel = $state<ZettelStrich[]>([]);

  geaendert(): void {
    this.stand++;
  }
}

export const schreibzustand = new SchreibZustand();
