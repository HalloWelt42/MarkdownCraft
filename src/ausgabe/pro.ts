/**
 * MarkdownCraft Pro: Web-App des Sync-Dienstes und App für den Mac (`schnittstelle.ts`). Ob ein Sync-Dienst da ist,
 * sagt weiter die Konfiguration der Auslieferung bzw. die Einstellung der App.
 */
import { BESCHREIBUNG, type Ausgabe } from './schnittstelle';

export const AUSGABE: Ausgabe = {
  art: 'pro',
  name: 'MarkdownCraft',
  beschreibung: BESCHREIBUNG,
  faehigkeiten: { syncDienst: true, anbindungen: true, zugaengeFuerProgramme: true, pruefstand: true, desktop: true },
};
