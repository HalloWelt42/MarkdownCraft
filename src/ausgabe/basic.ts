/** MarkdownCraft Basic: alles im Browser, ohne Sync-Dienst und ohne Konfiguration der Auslieferung (`schnittstelle.ts`). */
import { BESCHREIBUNG, type Ausgabe } from './schnittstelle';

export const AUSGABE: Ausgabe = {
  art: 'basic',
  name: 'MarkdownCraft',
  beschreibung: BESCHREIBUNG,
  faehigkeiten: { syncDienst: false, anbindungen: false, zugaengeFuerProgramme: false, pruefstand: false, desktop: false },
};
