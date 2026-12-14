/**
 * Löschschutz des Notizkalenders: Wo ein Kalender mitgeht (die Seite selbst, ein Ordner darüber, ein ganzer
 * Bereich), verlangt die Bestätigung das Kennwort aus den Einstellungen. Ohne festgelegtes Kennwort geht ein Kalender
 * gar nicht in den Papierkorb. Einzige Stelle dafür; die Löschwege fragen nur `geschuetzt`.
 */
import { kennwortPasst } from '../../kalender/kennwort';
import { einstellungen } from '../../kern/einstellungen.svelte';
import { dateiName, KALENDER_DATEI } from '../../kern/pfade';
import { T } from '../../texte/huelle';
import { dialogOeffnen, type BestaetigungsAnfrage } from '../zustand/dialoge.svelte';
import { melden } from '../zustand/meldungen.svelte';

/** Liegt unter diesen Pfaden ein Kalender? */
export function enthaeltKalender(pfade: readonly string[]): boolean {
  return pfade.some((p) => dateiName(p).toLowerCase() === KALENDER_DATEI);
}

/**
 * Die Bestätigung mit Kennwort, wenn ein Kalender betroffen ist; `name` nennt, was gelöscht wird, `selbst` sagt, ob es
 * der Kalender selbst ist oder etwas, das ihn enthält. Ist kein Kennwort festgelegt: null, mit Meldung und dem Weg
 * zu den Einstellungen. Ohne Kalender unverändert.
 */
export function geschuetzt(anfrage: BestaetigungsAnfrage, betroffen: boolean, name: string, selbst: boolean): BestaetigungsAnfrage | null {
  if (!betroffen) return anfrage;
  const K = T.kalender.kennwort;
  const abdruck = einstellungen.kalender.kennwort;
  if (!abdruck) {
    melden(K.fehlt, 'fehler', { titel: K.setzen, ausfuehren: () => dialogOeffnen({ art: 'einstellungen', tab: 'kalender' }) });
    return null;
  }
  const hinweis = selbst ? K.geschuetzt(name) : K.enthaeltKalender(name);
  return {
    ...anfrage,
    hinweis: anfrage.hinweis ? `${anfrage.hinweis} ${hinweis}` : hinweis,
    kennwort: { feld: K.eingeben, falsch: K.falsch, pruefen: (eingabe) => kennwortPasst(eingabe, abdruck) },
  };
}
