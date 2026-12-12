/**
 * Zustand je Seite in der Hülle, für Klappzustand, Breite und jede weitere Art aus `kern/seitenzustand.ts`:
 * - Umbenennen und Verschieben im Bereich, auch ganzer Ordner und nicht offener Seiten, nehmen den Zustand an
 *   den neuen Ort mit (`seitenzustandMitziehen`).
 * - Ort der offenen Seite (`seitenOrt`): im Speicher des Browsers bzw. der App, ein Entwurf ohne Ort in einem Speicher
 *   nur für die Sitzung, je Dokument.
 * - Bekommt die offene Seite einen neuen Ort (Speichern unter, erstes Speichern eines Entwurfs), übernimmt der neue Ort
 *   den Zustand, den er noch nicht hat (`offeneSeite.binden`); der alte behält seinen.
 * - Zieht die offene Seite in einen anderen Bereich (Speichern unter als Einzeldatei, Speichern in einen zentralen
 *   Bereich, In Ordner öffnen), öffnet sie dort als neues Dokument; der Zustand geht vorher mit
 *   (`offeneSeite.mitnehmen`).
 */
import type { RelPfad } from '../../ablage/schnittstelle';
import { ereignisse } from '../../kern/ereignisse';
import {
  gleicherOrt, seitenOrtImSpeicher, seitenOrtOhneOrt, seitenzustandNachUmzug, seitenzustandUebernehmen, sitzungsAblage,
  type SeitenAblage, type SeitenOrt,
} from '../../kern/seitenzustand';

/** Meldet das Mitziehen an (einmal in der Wurzel der Hülle); liefert die Abmeldung. */
export function seitenzustandMitziehen(): () => void {
  return ereignisse.an('verschoben', ({ bereich, umzuege }) => seitenzustandNachUmzug(bereich.id, umzuege));
}

/** Speicher der Sitzung je Dokument ohne Ort; er lebt, solange das Dokument lebt. */
const sitzungen = new WeakMap<object, SeitenAblage>();

/** Ort des Zustands eines Dokuments: mit Bereich und Pfad im Speicher, sonst in seinem Speicher der Sitzung. */
export function seitenOrt(dokument: object, bereichId: string | undefined, pfad: RelPfad | undefined): SeitenOrt {
  if (bereichId && pfad) return seitenOrtImSpeicher(bereichId, pfad);
  let sitzung = sitzungen.get(dokument);
  if (!sitzung) sitzungen.set(dokument, (sitzung = sitzungsAblage()));
  return seitenOrtOhneOrt(sitzung);
}

/** Die offene Seite und ihr Ort; merkt, wenn dasselbe Dokument einen neuen Ort bekommt. */
class OffeneSeite {
  private dokument: object | null = null;
  private ort: SeitenOrt | null = null;

  /**
   * Bindet die offene Seite und liefert ihren Ort. Dasselbe Dokument an neuem Ort im selben Bereich (Speichern unter,
   * Umbenennen) oder ein Entwurf, der einen Ort bekommt: Der neue Ort übernimmt jede Art, die er noch nicht hat. Ein
   * anderes Dokument oder ein anderer Bereich übernimmt nichts.
   */
  binden(dokument: object, bereichId: string | undefined, pfad: RelPfad | undefined): SeitenOrt {
    const neu = seitenOrt(dokument, bereichId, pfad);
    const alt = dokument === this.dokument ? this.ort : null;
    if (alt && !gleicherOrt(alt, neu) && (alt.ohneOrt || alt.bereichId === neu.bereichId)) seitenzustandUebernehmen(alt, neu);
    this.dokument = dokument;
    this.ort = neu;
    return neu;
  }

  /**
   * Die offene Seite zieht nach `pfad` im Bereich `bereichId` und öffnet dort gleich als neues Dokument, das `binden`
   * nicht als dieselbe Seite erkennt (Speichern unter, In Ordner öffnen). Der neue Ort übernimmt jede Art, die er noch
   * nicht hat; der alte behält seinen.
   */
  mitnehmen(bereichId: string, pfad: RelPfad): void {
    if (this.ort) seitenzustandUebernehmen(this.ort, seitenOrtImSpeicher(bereichId, pfad));
  }

  /** Die Seite schließt. */
  loesen(dokument: object): void {
    if (dokument !== this.dokument) return;
    this.dokument = null;
    this.ort = null;
  }
}

export const offeneSeite = new OffeneSeite();
