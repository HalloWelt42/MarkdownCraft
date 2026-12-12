/**
 * Bereich "Hilfe": welche Hilfe-Seite offen ist und die Einstiege dorthin. Die Hilfe liegt über
 * Startseite und Arbeitsfläche, ohne sie zu schließen; der Router schreibt `/~hilfe/<datei>#<anker>`. Öffnet sie sich
 * aus einem Dialog (etwa F1 oder "Hilfe" in den Einstellungen), legt sie sich auch über ihn: Er bleibt
 * verdeckt offen und ist nach dem Schließen der Hilfe unverändert wieder da.
 *
 * Einstieg für andere Stellen (Menüs, "Hilfe zu dieser Funktion"): `hilfeOeffnen(datei, anker)`.
 */
import { HILFE_START, hilfeQuellen } from '../../inhalte/hilfe/index';
import { T } from '../../texte/huelle';
import { dialoge, type Dialog } from '../zustand/dialoge.svelte';
import { melden } from '../zustand/meldungen.svelte';
import { AUSGABE } from '$ausgabe';
import { ankerFinden, hilfeFuerAusgabe, hilfeKapitel, hilfeSeitenBauen, type HilfeKapitel, type HilfeSeite, type HilfeZiel } from './logik';

/** Die Seiten werden einmal gelesen: sie sind Teil der ausgelieferten App und ändern sich nicht. */
let seitenSpeicher: HilfeSeite[] | null = null;

export function hilfeSeiten(): HilfeSeite[] {
  seitenSpeicher ??= hilfeSeitenBauen(hilfeFuerAusgabe(hilfeQuellen(), AUSGABE.faehigkeiten.syncDienst));
  return seitenSpeicher;
}

let kapitelSpeicher: HilfeKapitel[] | null = null;

/** Gliederung der Hilfe: Seiten oben, je mit den Seiten ihres Kapitels. */
export function hilfeGliederung(): HilfeKapitel[] {
  kapitelSpeicher ??= hilfeKapitel(hilfeSeiten());
  return kapitelSpeicher;
}

export function hilfeSeite(datei: string): HilfeSeite | undefined {
  return hilfeSeiten().find((s) => s.datei === datei);
}

class HilfeZustand {
  /** Offene Hilfe-Seite mit Sprungziel; null, solange die Hilfe zu ist. */
  offen = $state.raw<HilfeZiel | null>(null);
  /** Steigt bei jedem Öffnen, auch zum selben Ziel, damit die Anzeige erneut hinspringt. */
  sprung = $state(0);
  /** Dialog, der beim Öffnen offen war; die Hilfe liegt über ihm, solange er der offene bleibt. */
  ueber = $state.raw<Dialog | null>(null);
}

export const hilfe = new HilfeZustand();

/**
 * Liegt die Hilfe gerade über dem offenen Dialog? Dann ist er verdeckt und die Adresse ist die der Hilfe. Öffnet sich
 * danach ein anderer Dialog, liegt der über der Hilfe.
 */
export function hilfeUeberDialog(): boolean {
  return !!hilfe.offen && !!hilfe.ueber && hilfe.ueber === dialoge.offen;
}

/**
 * Öffnet die Hilfe auf einer Seite (Dateiname ohne `.md`), optional an einem Abschnitt. Eine unbekannte Seite
 * öffnet die Startseite der Hilfe mit einer Meldung. Ein offener Dialog bleibt verdeckt darunter (F1 wirkt auch dort).
 */
export function hilfeOeffnen(datei: string = HILFE_START, anker?: string): void {
  if (!hilfeSeite(datei)) {
    melden(T.hilfe.seiteFehlt(datei), 'fehler');
    hilfeZeigen(HILFE_START);
    return;
  }
  // Verweise aus dem Code nennen feste Anker (`<!-- anker: name -->`), die in jeder Sprache gelten.
  const seite = hilfeSeite(datei);
  hilfeZeigen(datei, anker && seite ? ankerFinden(seite, anker) : anker);
}

/** Setzt das Ziel ohne Prüfung (der Router hat die Adresse schon gelesen). */
export function hilfeZeigen(datei: string, anker?: string): void {
  hilfe.ueber = dialoge.offen;
  hilfe.offen = { datei: hilfeSeite(datei) ? datei : HILFE_START, ...(anker ? { anker } : {}) };
  hilfe.sprung++;
}

export function hilfeSchliessen(): void {
  hilfe.offen = null;
  hilfe.ueber = null;
}
