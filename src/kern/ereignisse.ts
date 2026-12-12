/**
 * Ereignisse zwischen Arbeitsbereich, Dokument und Hülle. Lose Kopplung ohne Kreisimporte:
 * der Arbeitsbereich kennt das Dokument nicht, das Dokument hört auf die Ereignisse des Arbeitsbereichs.
 */
import type { Aenderung, Arbeitsbereich, Fassung, RelPfad } from '../ablage/schnittstelle';

export interface Umzug {
  alt: RelPfad;
  neu: RelPfad;
  /**
   * Nur bei einem Ordner: `<alt>.md` ist eine Seite mit eigener Datei, nicht die Seite ohne Text des Ordners. Sie
   * zieht nicht mit ihm um (hat sie einen eigenen Umzug, steht er daneben). Ohne die Angabe zieht `<alt>.md` mit dem
   * Ordner wie seine Seite ohne Text (`seitenpfade.ts`).
   */
  seiteMitDatei?: boolean;
}

export interface KernEreignisse {
  /** Vor Umbenennen, Verschieben, Papierkorb: offene Änderungen jetzt speichern (wird abgewartet). */
  vorStrukturAenderung: { pfade: RelPfad[] };
  /** Dateien und Ordner des Bereichs haben einen neuen Pfad (der Baum ist bereits neu gebaut). */
  verschoben: { bereich: Arbeitsbereich; umzuege: Umzug[] };
  /** Dateien und Ordner des Bereichs liegen im Papierkorb. */
  entfernt: { bereich: Arbeitsbereich; pfade: RelPfad[] };
  /** Der Kern hat Dateien selbst umgeschrieben (Linkanpassung). */
  dateienGeschrieben: { pfade: RelPfad[] };
  /** Änderungen von außen, nachdem Baum und Suche nachgezogen sind. */
  aussenGeaendert: { bereich: Arbeitsbereich; aenderungen: Aenderung[] };
  /** Das offene Dokument wurde gespeichert. */
  gespeichert: { pfad: RelPfad; text: string; fassung: Fassung };
  /** Eine Seite wurde geöffnet (für "Zuletzt" und `ablage.merkeSeite`). */
  geoeffnet: { bereich: Arbeitsbereich; pfad: RelPfad };
  bereichGeoeffnet: { bereich: Arbeitsbereich };
  bereichGeschlossen: { bereich: Arbeitsbereich };
}

export type EreignisName = keyof KernEreignisse;
type Empfaenger<N extends EreignisName> = (daten: KernEreignisse[N]) => void | Promise<void>;

export class EreignisBus<E extends object> {
  private readonly empfaenger = new Map<keyof E, Set<(daten: never) => void | Promise<void>>>();

  an<N extends keyof E>(name: N, f: (daten: E[N]) => void | Promise<void>): () => void {
    let liste = this.empfaenger.get(name);
    if (!liste) this.empfaenger.set(name, (liste = new Set()));
    liste.add(f as (daten: never) => void);
    return () => liste.delete(f as (daten: never) => void);
  }

  /** Ruft alle Empfänger auf und wartet auf sie; Fehler eines Empfängers halten die anderen nicht auf. */
  async senden<N extends keyof E>(name: N, daten: E[N]): Promise<void> {
    const liste = [...(this.empfaenger.get(name) ?? [])] as ((d: E[N]) => void | Promise<void>)[];
    await Promise.allSettled(liste.map(async (f) => f(daten)));
  }
}

export const ereignisse = new EreignisBus<KernEreignisse>();
export type { Empfaenger };
