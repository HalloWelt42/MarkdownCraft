/**
 * Köpfe, mit denen der Service Worker Antworten kennzeichnet. Eigene Datei ohne Abhängigkeiten: Die Ablage
 * "zentral" liest den Spiegel-Kopf, ohne die Regeln des Vorrats zu kennen.
 */
export const KOPF = {
  /** Prüfsumme einer Datei im Vorrat. */
  pruefsumme: 'X-Klartext-Sha256',
  /** Antwort kommt aus dem Spiegel statt vom Dienst; Wert ist der Grund (`SpiegelGrund`). */
  spiegel: 'X-Klartext-Spiegel',
} as const;

/** Warum der Worker aus dem Spiegel antwortet: kein Netz, Anmeldung abgelaufen, Dienst gerade nicht da. */
export type SpiegelGrund = 'netz' | 'anmeldung' | 'dienst';
