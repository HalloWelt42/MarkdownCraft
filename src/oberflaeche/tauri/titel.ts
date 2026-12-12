/**
 * Fenstertitel der App: beim Einzeldokument der Dateiname, im Ordner "Seite - Bereich", ohne Bereich der Name der App.
 */
import type { Arbeitsbereich } from '../../ablage/schnittstelle';

type TitelBereich = Pick<Arbeitsbereich, 'name' | 'einzeldatei'> & { faehigkeiten: Pick<Arbeitsbereich['faehigkeiten'], 'ordner'> };

export function fensterTitel(app: string, bereich: TitelBereich | null, seite: string | undefined): string {
  if (!bereich) return app;
  // Dateiname mit Endung, wie im Finder; ein neues Dokument ohne Ort heißt wie sein Titel.
  if (bereich.einzeldatei !== undefined) return bereich.name;
  if (!bereich.faehigkeiten.ordner) return seite ?? bereich.name;
  return seite && seite !== bereich.name ? `${seite} - ${bereich.name}` : bereich.name;
}
