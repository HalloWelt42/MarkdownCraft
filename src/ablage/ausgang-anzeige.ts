/**
 * Was ein Arbeitsbereich mit Ausgang (Ablage "zentral") über die Schnittstelle hinaus zeigt: wartende
 * Schreibvorgänge, Ergebnisse des Sendens im Hintergrund und die Verbindung. Der Datenkern fragt nur diese
 * Fähigkeit ab, nie die Umsetzung; jede Ablage, die beim Schreiben zusammenführt, kann sie anbieten.
 */
import type { AblageFehler, Arbeitsbereich, Ergebnis, Fassung, RelPfad } from './schnittstelle';
import type { Wahl } from './zentral-umbau';
import type { Gewaehlt, WartenderUmbau } from './zentral-umbauten';

/**
 * Verbindung zum Dienst. `anmeldung`: Der Proxy weist ab, weil die Anmeldung abgelaufen ist; für das
 * Arbeiten gilt das wie getrennt (Ausgang wartet, Lesen aus dem Gerät), die Oberfläche bietet "Anmelden".
 */
export type AusgangsVerbindung = 'verbindet' | 'verbunden' | 'getrennt' | 'anmeldung';

/** Ohne nutzbare Verbindung: getrennt oder abgelaufene Anmeldung. */
export function ohneVerbindung(z: AusgangsVerbindung): boolean {
  return z === 'getrennt' || z === 'anmeldung';
}

/** Ergebnis eines Sendeversuchs für eine Datei des Bereichs. */
export type AusgangsMeldung =
  | {
      art: 'gesendet';
      pfad: RelPfad;
      /** Gesendeter Text (nur bei Texten). */
      gesendet?: string;
      /** Text und Fassung, die jetzt gelten (nur bei Texten); weicht `text` ab, wurde zusammengeführt. */
      gilt?: { text: string; fassung: Fassung };
      /**
       * Pfade, deren Stand beim Dienst aus dem angenommenen Text hervorgeht (sein Ort, und durch Umbauten, die noch
       * ausstanden, der neue Ort und Kopien). Ein Dokument an einem davon, das den Text übergeben oder gelesen hat,
       * beruht jetzt auf ihm; der Ausgang rechnet das, nicht das Dokument.
       */
      ziele?: RelPfad[];
    }
  | { art: 'wartet'; pfad: RelPfad }
  | { art: 'fehler'; pfad: RelPfad; fehler: AblageFehler };

export interface AusgangsAnzeige {
  readonly verbindung: AusgangsVerbindung;
  /** Liegt für die Datei ein ungesendeter Schreibvorgang im Gerät, der von selbst hinausgeht? */
  ausstehend(pfad: RelPfad): boolean;
  /**
   * Hat der Speicher den Inhalt der Datei endgültig abgelehnt? Dann liegt er nur im Gerät und geht erst mit
   * neuem Inhalt wieder hinaus; das ist der Grund.
   */
  abgelehnt(pfad: RelPfad): AblageFehler | undefined;
  /** Rückruf nach jedem Sendeversuch im Ausgang dieses Bereichs. */
  beiAusgang(rueckruf: (meldung: AusgangsMeldung) => void): () => void;
}

/** Die Ausgangsanzeige eines Bereichs, falls er eine hat (Bereiche, die beim Schreiben zusammenführen). */
export function ausgangVon(bereich: Arbeitsbereich | null | undefined): AusgangsAnzeige | null {
  const b = bereich as (Arbeitsbereich & Partial<AusgangsAnzeige>) | null | undefined;
  return b && typeof b.ausstehend === 'function' && typeof b.beiAusgang === 'function' ? (b as Arbeitsbereich & AusgangsAnzeige) : null;
}

// ---- Vorgemerkte Umbauten ----

export type { Wahl as UmbauWahl } from './zentral-umbau';
export type { WartenderUmbau, Gewaehlt } from './zentral-umbauten';
export type { Zusammenstoss, ZusammenstossArt } from './zentral-zwischenspeicher';

export type UmbauMeldung =
  /** Die Liste der wartenden Handlungen hat sich geändert (vorgemerkt, gesendet, gewählt). */
  | { art: 'liste' }
  /** Der Speicher nimmt eine Handlung so nicht an; sie wartet auf eine Wahl. */
  | { art: 'zusammenstoss'; umbau: WartenderUmbau }
  /** Nach einer Wahl liegen Seiten anders als vorgemerkt; der Datenkern zieht Links und Listen nach. */
  | { art: 'gewaehlt'; gewaehlt: Gewaehlt };

/** Was ein Bereich zeigt, der Umbauten vormerkt (Ablage "zentral" ohne Netz): wartende Handlungen und ihre Wahl. */
export interface UmbauAnzeige {
  /** Wartende Handlungen, älteste zuerst. */
  umbauten(): WartenderUmbau[];
  beiUmbau(rueckruf: (meldung: UmbauMeldung) => void): () => void;
  /** Führt eine Wahl aus (Zusammenstoß lösen, wiederholen, zurücknehmen). */
  waehlen(vorgangId: string, wahl: Wahl): Promise<Ergebnis<void>>;
  /** Wartet die Datei auf eine Wahl (ein Zusammenstoß vor ihr im Ausgang)? */
  wartetAufWahl(pfad: string): boolean;
}

/** Die Umbau-Anzeige eines Bereichs, falls er Umbauten vormerkt. */
export function umbauVon(bereich: Arbeitsbereich | null | undefined): UmbauAnzeige | null {
  const b = bereich as (Arbeitsbereich & Partial<UmbauAnzeige>) | null | undefined;
  return b && typeof b.umbauten === 'function' && typeof b.waehlen === 'function' ? (b as Arbeitsbereich & UmbauAnzeige) : null;
}
