/**
 * Ausgaben der App: MarkdownCraft Basic läuft ohne Server im Browser (GitHub Pages), MarkdownCraft Pro mit
 * Sync-Dienst und als App für den Mac. Was sich unterscheidet, steht nur hier; der Bau wählt die Datei hinter dem
 * Alias `$ausgabe` (`vite --mode web` nimmt `basic.ts`, sonst `pro.ts`). Ablage, Editor und Export kennen keine
 * Ausgabe; die Oberfläche fragt nur `faehigkeiten`. Was eine Ausgabe nicht kann, zeigt sie nicht und nennt sie nicht.
 */
import { EINSTELLUNGS_TABS, type AdressTab } from '../oberflaeche/logik/adresse';

export interface Faehigkeiten {
  /** Sync-Dienst mit zentralen Speichern; ohne ihn fragt die App keine Konfiguration der Auslieferung ab. */
  syncDienst: boolean;
  /** Anbindungen an andere Dienste über den Sync-Dienst (Reiter "Anbindungen" in den Einstellungen). */
  anbindungen: boolean;
  /** Zugänge für andere Programme (Karte in den Einstellungen). */
  zugaengeFuerProgramme: boolean;
  /** Prüfstand der Schrifterkennung (eigene Seite im Bau). */
  pruefstand: boolean;
  /** App für den Rechner (Tauri). */
  desktop: boolean;
}

export interface Ausgabe {
  art: 'basic' | 'pro';
  /** Name der App, überall gleich. */
  name: 'MarkdownCraft';
  /** Seite mit Beschreibung beider Ausgaben (README des Quelltexts). */
  beschreibung: string;
  faehigkeiten: Readonly<Faehigkeiten>;
}

export const BESCHREIBUNG = 'https://github.com/HalloWelt42/MarkdownCraft#readme';

/** Tabs der Einstellungen, die eine Ausgabe zeigt (eine Regel für Dialog und feste Startseiten auf Pages). */
export function einstellungsTabs(f: Readonly<Faehigkeiten>): AdressTab[] {
  // Übersetzen und Vorlesen laufen über Anbindungen: ohne sie gibt es auch ihren Reiter nicht.
  return EINSTELLUNGS_TABS.filter((t) => (t !== 'anbindungen' && t !== 'sprache') || f.anbindungen);
}
