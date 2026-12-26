/**
 * Einzige Stelle, die über Sichtbarkeit von Seitenleiste, Gliederung und Kommentaren entscheidet.
 * Wo sie fest neben dem Text stehen, gilt die gespeicherte Einstellung; wo sie überlagern (Telefon,
 * Tablet hoch), gilt ein Zustand nur für die Sitzung, damit nach dem Start nichts den Text verdeckt.
 * Im Einzeldatei-Modus gibt es keine Seitenleiste, wörtlicher Text hat keine Gliederung; die Einstellungen
 * bleiben für die übrigen Fälle erhalten. Im Fokus treten alle drei zurück, ohne dass sich eine Einstellung
 * ändert; wer eine davon holt, verlässt den Fokus.
 */
import { dokumente } from '../../kern/dokument.svelte';
import { einstellungen } from '../../kern/einstellungen.svelte';
import { anzeige } from './anzeige.svelte';
import { kommentareMoeglich } from './kommentarseite';
import { einzelModus } from './modus';
import { fokusBeenden, fokusWirkt } from './schreibansicht';
import { sitzung } from './sitzung.svelte';

/** Hat der offene Bereich eine Seitenleiste (Ordner mit Seitenbaum)? Auch die Übersicht klappt sie aus. */
export function leisteMoeglich(): boolean {
  return !einzelModus();
}

/** Gemaltes Bild: Die Malfläche nimmt den ganzen Platz und bringt ihre eigenen Leisten mit. */
export function aufMalflaeche(): boolean {
  return sitzung.sonderansicht?.art === 'malerei';
}

/** Ganzseitige Ansicht ohne Reiter (Übersicht,, und Malfläche); die Seitenleiste klappt dort trotzdem aus. */
export function ganzseitig(): boolean {
  return sitzung.sonderansicht?.art === 'uebersicht' || aufMalflaeche();
}

/** Auf der Schreibseite und der Malfläche ist die feste Seitenleiste zu und öffnet nur für diese Sitzung, ohne die Einstellung. */
function aufSchreibseite(): boolean {
  // In der Übersicht der Handschrift bleibt das Blatt im Hintergrund offen; dort gilt die Leiste wie überall.
  return aufMalflaeche() || (dokumente.zustand.aktuell?.art === 'handschrift' && !sitzung.sonderansicht);
}

export function leisteSichtbar(): boolean {
  if (!leisteMoeglich() || fokusWirkt()) return false;
  if (anzeige.leisteUeberlagert) return sitzung.leisteUeberlagert;
  return aufSchreibseite() ? sitzung.leisteAufSchreibseite : einstellungen.leisteOffen;
}

export function leisteZeigen(an: boolean): void {
  if (!leisteMoeglich()) return;
  if (an && fokusWirkt()) fokusBeenden();
  if (anzeige.leisteUeberlagert) sitzung.leisteUeberlagert = an;
  else if (aufSchreibseite()) sitzung.leisteAufSchreibseite = an;
  else einstellungen.leisteOffen = an;
}

export function leisteUmschalten(): void {
  leisteZeigen(!leisteSichtbar());
}

/** Nach einer Wahl in der überlagernden Leiste (Seite öffnen) den Text wieder freigeben. */
export function ueberlagerteLeisteSchliessen(): void {
  if (anzeige.leisteUeberlagert) sitzung.leisteUeberlagert = false;
}

/** Hat die offene Seite eine Gliederung (Markdown mit Überschriften, nicht wörtlicher Text)? */
export function gliederungMoeglich(): boolean {
  const dok = dokumente.zustand.aktuell;
  return !!dok && dok.art === 'markdown';
}

export function gliederungSichtbar(): boolean {
  if (!gliederungMoeglich() || fokusWirkt()) return false;
  return anzeige.gliederungUeberlagert ? sitzung.gliederungUeberlagert : einstellungen.gliederungOffen;
}

export function gliederungZeigen(an: boolean): void {
  if (!gliederungMoeglich()) return;
  if (an && fokusWirkt()) fokusBeenden();
  if (anzeige.gliederungUeberlagert) {
    sitzung.gliederungUeberlagert = an;
    // Beide überlagern rechts: Es steht immer nur eine über dem Text.
    if (an) sitzung.kommentareUeberlagert = false;
  } else einstellungen.gliederungOffen = an;
}

export function gliederungUmschalten(): void {
  gliederungZeigen(!gliederungSichtbar());
}

/** Nach einem Sprung aus der überlagernden Gliederung den Text wieder freigeben. */
export function ueberlagerteGliederungSchliessen(): void {
  if (anzeige.gliederungUeberlagert) sitzung.gliederungUeberlagert = false;
}

/** Kommentare überlagern den Text (schmales Fenster) oder stehen unten (Telefon): offen nur für die Sitzung. */
function kommentareSchweben(): boolean {
  return anzeige.kommentareUeberlagert || anzeige.kommentareUnten;
}

export { kommentareMoeglich };

export function kommentareSichtbar(): boolean {
  if (!kommentareMoeglich() || fokusWirkt()) return false;
  return kommentareSchweben() ? sitzung.kommentareUeberlagert : einstellungen.kommentareOffen;
}

export function kommentareZeigen(an: boolean): void {
  if (!kommentareMoeglich()) return;
  if (an && fokusWirkt()) fokusBeenden();
  if (kommentareSchweben()) {
    sitzung.kommentareUeberlagert = an;
    if (an) sitzung.gliederungUeberlagert = false;
  } else einstellungen.kommentareOffen = an;
}

export function kommentareUmschalten(): void {
  kommentareZeigen(!kommentareSichtbar());
}

/** Wechselt die Aufteilung (Drehen, Fenstergröße), schließen sich Überlagerungen, damit nichts verdeckt bleibt. */
export function ueberlagerungenSchliessen(): void {
  if (!anzeige.leisteUeberlagert) sitzung.leisteUeberlagert = false;
  if (!anzeige.gliederungUeberlagert) sitzung.gliederungUeberlagert = false;
  if (!anzeige.kommentareUeberlagert && !anzeige.kommentareUnten) sitzung.kommentareUeberlagert = false;
}
