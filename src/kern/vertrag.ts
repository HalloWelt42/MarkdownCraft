/**
 * Vertrag des Datenkerns: Arbeitsbereich (Seitenbaum, Anlegen, Verschieben, Suche) und offenes Dokument
 * (Laden, automatisches Speichern, Konflikte). Umgesetzt in `kern/arbeitsbereich.svelte.ts` und
 * `kern/dokument.svelte.ts`, genutzt von der Hülle. Zustände sind Svelte-`$state`-Objekte.
 */
import type { Arbeitsbereich, Ergebnis, Fassung, RelPfad } from '../ablage/schnittstelle';

/** Knoten im Seitenbaum. Eine Seite mit Unterseiten ist `Seite.md` plus Ordner `Seite/`. */
export interface Knoten {
  /** Schlüssel im Baum: Pfad der Datei, bei einem Ordner ohne eigene Datei der Ordnerpfad. */
  id: string;
  art: 'seite' | 'ordner' | 'datei';
  titel: string;
  /** Pfad der Markdown-Datei (bei Seiten), sonst undefined. */
  datei?: RelPfad;
  /** Pfad des Unterseiten-Ordners, falls vorhanden. */
  ordner?: RelPfad;
  /** Symbol aus dem Vorspann (`icon:`), etwa ein Emoji. */
  symbol?: string;
  /**
   * Ordner mit `heft.json` (Heft der Handschrift): öffnet als Heft, seine Seiten stehen nicht als Unterseiten
   * im Baum (FORMAT.md, Abschnitt Handschrift).
   */
  heft?: true;
  /** Ordner mit `mappe.json` (Scanmappe): öffnet als Mappe mit ihren Bildseiten (FORMAT.md, Abschnitt Scanmappe). */
  mappe?: true;
  /**
   * Ordner mit `kalender.json` (Notizkalender): öffnet als Kalender; seine Doppelseiten stehen nicht als
   * Unterseiten im Baum (FORMAT.md, Abschnitt Notizkalender).
   */
  kalender?: true;
  /**
   * Steht so erst im Gerät: angelegt, verschoben, umbenannt oder kopiert ohne Netz und noch nicht beim
   * Speicher. Der Baum zeigt es ruhig an.
   */
  vorgemerkt?: true;
  kinder: Knoten[];
}

export interface SuchTreffer {
  pfad: RelPfad;
  titel: string;
  ort: string;
  /** Textausschnitt mit dem Treffer; Fundstellen als [start, ende] im Ausschnitt. */
  ausschnitt?: string;
  fundstellen?: [number, number][];
  /** Anker der Überschrift, unter der der Treffer steht. */
  anker?: string;
}

export interface Folgen {
  /** Dateien und Ordner, die mitwandern oder in den Papierkorb gehen. */
  dateien: RelPfad[];
  /** Seiten, deren Links angepasst werden (Umbenennen, Verschieben) bzw. ins Leere zeigen (Papierkorb). */
  verweise: { pfad: RelPfad; anzahl: number }[];
}

export interface ArbeitsbereichZustand {
  bereich: Arbeitsbereich | null;
  baum: Knoten[];
  /**
   * Steht der Baum auf einer gelesenen Liste dieses Bereichs? Nach dem Öffnen erst, wenn die Liste gelesen ist; ließ
   * sie sich nie lesen (ohne Netz), bleibt es false. Erst dann taugt der Baum als Maßstab, was es gibt.
   */
  baumGelesen: boolean;
  laedt: boolean;
  /** Pfade der Favoriten (je Bereich gespeichert). */
  favoriten: RelPfad[];
  /** Zuletzt geöffnete Seiten dieses Bereichs, neueste zuerst. */
  zuletzt: RelPfad[];
}

export interface ArbeitsbereichDienst {
  readonly zustand: ArbeitsbereichZustand;
  oeffnen(bereich: Arbeitsbereich): Promise<void>;
  schliessen(): void;
  neuLaden(): Promise<void>;
  knoten(pfad: RelPfad): Knoten | undefined;
  /** Elternkette für Breadcrumbs, ohne den Knoten selbst. */
  eltern(pfad: RelPfad): Knoten[];
  /** Neue Seite unter `eltern` (Knoten-id) oder in der Wurzel; Titel wird zum Dateinamen. */
  seiteAnlegen(eltern: string | null, titel?: string, inhalt?: string): Promise<Ergebnis<RelPfad>>;
  /** `art` nennt, was der Ordner ist (Stapel und Heft der Handschrift); so steht ein vorgemerkter Umbau richtig da. */
  ordnerAnlegen(eltern: string | null, name: string, art?: 'ordner' | 'stapel' | 'heft'): Promise<Ergebnis<RelPfad>>;
  folgenUmbenennen(id: string, neuerTitel: string): Folgen;
  umbenennen(id: string, neuerTitel: string): Promise<Ergebnis<RelPfad>>;
  folgenVerschieben(id: string, zielEltern: string | null): Folgen;
  /** In anderen Ordner oder an andere Stelle (`index` in der Geschwisterreihe). */
  verschieben(id: string, zielEltern: string | null, index?: number): Promise<Ergebnis<RelPfad>>;
  duplizieren(id: string): Promise<Ergebnis<RelPfad>>;
  folgenPapierkorb(id: string): Folgen;
  inPapierkorb(id: string): Promise<Ergebnis<void>>;
  favorit(pfad: RelPfad, an: boolean): void;
  /** Volltextsuche über Titel, Überschriften und Text des Bereichs. */
  suchen(anfrage: string, grenze?: number): SuchTreffer[];
  /** Seiten nach Titel (schnell, für Links und Schnellöffnen). */
  seitenNachTitel(anfrage: string, grenze?: number): SuchTreffer[];
  /** Seiten, die auf `pfad` verlinken. */
  rueckverweise(pfad: RelPfad): SuchTreffer[];
  /** Schlagwörter aller Seiten (aus `tags` im Vorspann) mit Anzahl. */
  schlagwoerter(): { name: string; anzahl: number }[];
}

export type SpeicherZustand = 'gespeichert' | 'ungespeichert' | 'speichert' | 'fehler' | 'konflikt';

/**
 * Warum der Text des offenen Dokuments neu kommt (`beiNeuGeladen`): `verworfen`, wenn "Nicht speichern" die eigenen
 * ungespeicherten Änderungen verworfen hat und wieder der gespeicherte Stand gilt; `aussen` für jeden anderen
 * Stand (Datei von außen geändert, zusammengeführt, beim Speichern eingearbeitet, Konflikt mit der Datei gelöst).
 */
export type NeuGeladenAnlass = 'verworfen' | 'aussen';

export interface OffenesDokument {
  /** undefined für ein neues Dokument, das noch keinen Ort hat. */
  pfad: RelPfad | undefined;
  titel: string;
  /** Text beim Laden (oder nach dem letzten Speichern). */
  text: string;
  fassung?: Fassung;
  zustand: SpeicherZustand;
  /** Verständliche Meldung bei `fehler`. */
  meldung?: string;
  /** Bei `konflikt`: der Text, der jetzt in der Datei steht. */
  fremdText?: string;
  /** Datei ist zu groß für die Bearbeitungsansicht und öffnet im Quelltext. */
  nurQuelltext: boolean;
}

export interface DokumentDienst {
  readonly zustand: { aktuell: OffenesDokument | null };
  oeffnen(pfad: RelPfad): Promise<Ergebnis<OffenesDokument>>;
  schliessen(): Promise<void>;
  /** Der Editor meldet eine Änderung; gespeichert wird nach `einstellungen.speichernNach`. */
  geaendert(holeText: () => string): void;
  jetztSpeichern(): Promise<void>;
  /** Neues Dokument erst bei "Speichern unter" mit Ort versehen. */
  speichernUnter(zielOrdner: string | null, titel: string): Promise<Ergebnis<RelPfad>>;
  /** Konflikt lösen: eigene Fassung schreiben oder die Datei übernehmen. */
  konfliktLoesen(wahl: 'meine' | 'datei'): Promise<void>;
  /**
   * Rückruf, wenn der Text neu kommt und im Editor gelten soll: Die Datei wurde von außen geändert und ohne eigene
   * Änderungen neu geladen, zusammengeführt, oder "Nicht speichern" bringt den gespeicherten Stand zurück (`anlass`).
   */
  beiNeuGeladen(rueckruf: (text: string, anlass: NeuGeladenAnlass) => void): () => void;
}

/** Ein Begriff aus `.klartext/begriffe.md` (FORMAT.md). */
export interface Begriff {
  name: string;
  /** Pfad einer Seite ohne Endung (optional mit #Anker), externe Adresse oder `-> Begriff`. */
  ziel: string;
  varianten: string[];
  beschreibung: string;
}

/** Ergebnis der Auflösung eines Wiki-Ziels `[[...]]`. */
export type LinkZiel =
  | { art: 'seite'; pfad: RelPfad; anker?: string; ueber?: string }
  | { art: 'handschrift'; pfad: RelPfad; seite?: number; ueber?: string }
  | { art: 'extern'; adresse: string; ueber?: string }
  | { art: 'fehlt'; ziel: string };

export interface Fundstelle {
  pfad: RelPfad;
  titel: string;
  /** Satz um die Stelle. */
  ausschnitt: string;
  anzahl: number;
}

export interface BegriffeDienst {
  liste(): Begriff[];
  /** Wiki-Ziel auflösen: Begriffe samt Varianten (Groß/Klein egal), dann Seitentitel, dann Pfad; Ketten und Kreise. */
  aufloesen(ziel: string): LinkZiel;
  anlegen(begriff: Begriff): Promise<Ergebnis<void>>;
  /** Vorschau: welche Seiten wie oft betroffen sind. */
  folgenUmbenennen(alt: string, neu: string): Fundstelle[];
  umbenennen(alt: string, neu: string): Promise<Ergebnis<void>>;
  umlenken(name: string, ziel: string): Promise<Ergebnis<void>>;
  zusammenlegen(von: string, nach: string): Promise<Ergebnis<void>>;
  folgenEntfernen(name: string): Fundstelle[];
  entfernen(name: string): Promise<Ergebnis<void>>;
  verwendungen(name: string): Fundstelle[];
  /** Bekannte Begriffe und Seitentitel im Text finden (für Vorschläge beim Schreiben und Erwähnungen ohne Link). */
  erkennen(text: string): { start: number; ende: number; ziel: string }[];
  /** Erwähnungen des Titels einer Seite ohne Link in anderen Seiten. */
  erwaehnungenOhneLink(pfad: RelPfad): Fundstelle[];
  beiAenderung(rueckruf: () => void): () => void;
}
