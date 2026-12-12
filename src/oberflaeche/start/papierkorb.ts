/**
 * Ein Papierkorb je Speicher auf der Startseite: Unter Lokal liegen gelöschte Bereiche und gelöschte
 * Dokumente im Browser in einem Block "Papierkorb (n)", als Gruppen "Bereiche" und "Dokumente"; bei den anderen
 * Speichern ist es eine Gruppe ohne Titel, nur mit Bereichen. Jede Gruppe behält ihre eigene Bedienung
 * (Wiederherstellen, Endgültig leeren mit eigener Folgenvorschau).
 */

export interface PapierkorbZeile {
  id: string;
  name: string;
  /** Kurz hinter dem Namen (Größe, "gelöscht vor 2 Tagen"). */
  angabe?: string;
}

export interface PapierkorbGruppe {
  /** Feste Kennung je Gruppe (`bereiche`, `dokumente`). */
  id: string;
  /** Unterüberschrift; ohne Titel steht die Gruppe allein (Speicher mit nur einer Art). */
  titel?: string;
  zeilen: PapierkorbZeile[];
  /** Tasten gesperrt (beschäftigt, Speicher nicht erreichbar). */
  gesperrt: boolean;
  wiederherstellenText: string;
  onwiederherstellen: (id: string) => void;
  /** Ohne: kein "Endgültig leeren" (Cloud, NAS, Papierkorb des Systems). */
  leerenText?: string;
  onleeren?: () => void;
}

/** Nur Gruppen, die etwas enthalten, in der gegebenen Reihenfolge. */
export function papierkorbGruppen(gruppen: PapierkorbGruppe[]): PapierkorbGruppe[] {
  return gruppen.filter((g) => g.zeilen.length > 0);
}

/** Gesamtzahl für die Überschrift "Papierkorb (n)". */
export function papierkorbAnzahl(gruppen: PapierkorbGruppe[]): number {
  return gruppen.reduce((n, g) => n + g.zeilen.length, 0);
}
