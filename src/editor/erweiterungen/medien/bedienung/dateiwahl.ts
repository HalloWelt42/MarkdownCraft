/**
 * Dateiauswahl über ein verstecktes Dateifeld und Herunterladen über einen versteckten Link.
 * Beides muss aus einer Nutzergeste (Klick) kommen.
 */
import { anzeigeErlaubt, quelleErlaubt } from '../../../../kern/extern';

export interface DateiwahlAngaben {
  /** Wert für `accept`, etwa "image/*"; leer = alle Dateien. */
  typen: string;
  mehrere: boolean;
}

/** Öffnet die Dateiauswahl; liefert die gewählten Dateien, bei Abbruch eine leere Liste. */
export function dateienWaehlen(angaben: DateiwahlAngaben): Promise<File[]> {
  return new Promise((erfuellen) => {
    const feld = document.createElement('input');
    feld.type = 'file';
    feld.multiple = angaben.mehrere;
    if (angaben.typen) feld.accept = angaben.typen;
    feld.className = 'kt-unsichtbar';
    feld.tabIndex = -1;
    let erledigt = false;
    const ende = (dateien: File[]) => {
      if (erledigt) return;
      erledigt = true;
      feld.remove();
      erfuellen(dateien);
    };
    feld.addEventListener('change', () => ende(Array.from(feld.files ?? [])));
    feld.addEventListener('cancel', () => ende([]));
    document.body.append(feld);
    feld.click();
  });
}

/** Lädt eine Datei über ihre Anzeigeadresse herunter. */
export function herunterladen(adresse: string, dateiname: string): void {
  // Nie `javascript:` oder andere fremde Schemata als Ziel eines Links.
  if (!anzeigeErlaubt(adresse) && !quelleErlaubt(adresse)) return;
  const link = document.createElement('a');
  link.href = adresse;
  link.download = dateiname;
  link.rel = 'noopener';
  link.className = 'kt-unsichtbar';
  document.body.append(link);
  link.click();
  link.remove();
}

/** Öffnet eine Anzeigeadresse in einem neuen Fenster (ohne Zugriff auf diese Seite). */
export function inNeuemFensterOeffnen(adresse: string): void {
  window.open(adresse, '_blank', 'noopener,noreferrer');
}
