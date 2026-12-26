/**
 * Zustand der Hülle für die laufende Sitzung: Ansicht, offene Leisten und Schwebeflächen, aufgeklappte
 * Knoten, Gliederung. Der Editor und die Quelltextansicht melden sich hier an, damit Befehle sie finden.
 */
import { untrack } from 'svelte';
import { SvelteSet } from 'svelte/reactivity';
import type { EditorView } from '@codemirror/view';
import type { MarkdownCraftEditor } from '../../editor/vertrag';
import type { PaletteModus } from '../logik/palette';

export type Ansicht = 'bearbeiten' | 'lesen' | 'quelltext';

/** Ansichten des Bereichs, die keine Seite sind (eigene Adresse hinter dem Bereich). */
export type Sonderansicht =
  | { art: 'begriffe' }
  | { art: 'handschrift'; pfad?: string }
  | { art: 'scan'; pfad: string }
  /** Gemaltes Bild: `pfad` ist sein Ordner, `nr` bleibt beim Umbenennen und Verschieben gleich. */
  | { art: 'malerei'; pfad: string; nr: number }
  /** Sehr große Datei, nur ausschnittweise geladen; ihre Adresse ist die der Seite. */
  | { art: 'grosseDatei'; pfad: string }
  /** Tonnotizen: die Liste, mit `ordner` nur dessen, mit `id` eine Notiz. */
  | { art: 'tonnotizen'; id?: string; ordner?: string }
  /** Übersicht aller Dokumente und Mappen; mit `mappe` deren Inhalt. */
  | { art: 'uebersicht'; mappe?: string };

export interface GliederungsEintrag {
  ebene: number;
  text: string;
  anker: string;
  /** Position im Editor oder Zeile im Quelltext. */
  stelle: number;
}

export interface Rueckkehr {
  /** Textseite mit dem Block. */
  von: string;
  /** Die geöffnete Notiz. */
  zu: string;
  /** Titel der Textseite (Hinweis der Taste "Fertig"). */
  titel: string;
  /** Rollstand der Textseite beim Öffnen. */
  rollen: number;
}

class Sitzung {
  ansicht = $state<Ansicht>('bearbeiten');
  /** Offene Schnellsuche; `ausEditor`: beim Öffnen hatte der Editor den Fokus, er bekommt ihn danach zurück. */
  palette = $state<{ modus: PaletteModus; text: string; ausEditor: boolean } | null>(null);
  suchenOffen = $state(false);
  /** Darstellung als Schwebefläche offen (an der Seitenleiste, im Einzeldatei-Modus am Kopf). */
  darstellungOffen = $state(false);
  /** "Speichern unter" am Kopf eines Einzeldokuments offen (Knopf, Mod+S bei einem Dokument ohne Ort). */
  speichernUnterOffen = $state(false);
  /** Seitenleiste offen, wo sie den Text überlagert (Telefon, Tablet hoch); nur für diese Sitzung. */
  leisteUeberlagert = $state(false);
  /** Die überlagernde Seitenleiste weicht zur Seite, solange eine Seite aus dem Baum in den Text gezogen wird. */
  leisteWeicht = $state(false);
  /** Feste Seitenleiste auf der Schreibseite geöffnet; dort ist sie sonst zu, die Einstellung bleibt. */
  leisteAufSchreibseite = $state(false);
  /** Gliederung offen, wo sie den Text überlagert; nur für diese Sitzung. */
  gliederungUeberlagert = $state(false);
  /** Kommentare offen, wo sie den Text überlagern oder unten stehen; nur für diese Sitzung. */
  kommentareUeberlagert = $state(false);
  aufgeklappt = new SvelteSet<string>();
  /** Knoten, der im Baum gerade umbenannt wird. */
  umbenennenId = $state<string | null>(null);
  /** Titelfeld soll Fokus nehmen und markieren (neue Seite, F2); das Feld setzt es zurück. */
  titelFokus = $state(false);
  /** Anker, zu dem nach dem Laden gesprungen wird. */
  anker = $state<string | undefined>(undefined);
  gliederung = $state.raw<GliederungsEintrag[]>([]);
  aktiverAnker = $state<string | undefined>(undefined);
  /** Steigt bei jeder Inhaltsänderung (für abgeleitete Anzeigen wie Statistik). */
  textStand = $state(0);
  /**
   * Steigt bei jedem Zustandswechsel des Editors (Auswahl, Klappen): Menüpunkte, deren Verfügbarkeit am Editor hängt
   * (Linkvorschau, alle auf- bzw. zuklappen), fragen dann neu, auch im Menü der App. Steigt nur über `editorGeaendert`.
   */
  editorStand = $state(0);
  /** Speicher des offenen Bereichs (Kennung aus dem Register). */
  speicher = $state<string | undefined>(undefined);
  /** Begriffe oder Handschrift statt der Seite; null zeigt die offene Seite. */
  sonderansicht = $state.raw<Sonderansicht | null>(null);
  /** Anker der Adresse (`#anker`), gesetzt beim Öffnen mit Sprungziel und beim Sprung zu einem Abschnitt. */
  adresseAnker = $state<string | undefined>(undefined);
  /** Knoten, der im Baum kurz hervorgehoben wird (neu angelegt). */
  hervorgehoben = $state<string | null>(null);
  /**
   * Rückweg von einer Handschrift-Notiz zur Textseite, aus deren Block sie geöffnet wurde (Stufe 6): "Fertig"
   * im Kopf der Schreibseite führt zurück und rollt an die alte Stelle. Gilt nur, solange genau diese Notiz offen ist.
   */
  rueckkehr = $state.raw<Rueckkehr | null>(null);

  editor = $state.raw<MarkdownCraftEditor | null>(null);
  quelltext = $state.raw<EditorView | null>(null);
  /** Rollbereich des Inhalts (für Gliederung und Sprünge). */
  rollbereich = $state.raw<HTMLElement | null>(null);

  /**
   * Meldet einen Zustandswechsel des Editors (`editorStand`). Ohne untrack läse ein Effekt, der selbst den Zustand des
   * Editors ändert (etwa den Modus setzt), den Zähler mit und liefe endlos (effect_update_depth_exceeded).
   */
  editorGeaendert(): void {
    untrack(() => this.editorStand++);
  }
}

export const sitzung = new Sitzung();
