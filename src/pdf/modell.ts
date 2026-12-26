/**
 * Druckdokument (Recherche 13, 5.1): plattformneutrales Modell einer Seite für den PDF-Satz. Es entsteht
 * im Browser aus dem Dokumentmodell (aufbereiten/) und wird als JSON von der einen Vorlage
 * (`vorlage/markdowncraft.typ`) gesetzt, egal wo der Satz läuft. Farben stehen als Namen aus `src/themen`, ihre Werte
 * bringt die Gestaltung mit; Dateien (Bilder, Diagramme, Formeln) stehen als Pfade im Satz-Dateisystem.
 */
import type { Raender } from '../kern/seitenbild';
import type { FarbName } from '../themen/schemata';

export type Auszeichnung = 'fett' | 'kursiv' | 'durch' | 'unter' | 'code' | 'hoch' | 'tief';

export type Ausrichtung = 'left' | 'center' | 'right' | 'justify';

/** Ein Lauf Text mit gleichen Auszeichnungen; Farben als Namen (`farbe-rot`, `mark-gelb`). */
export interface TextLauf {
  art: 'text';
  text: string;
  s?: Auszeichnung[];
  farbe?: FarbName;
  mark?: FarbName;
}

export interface Zeilenumbruch {
  art: 'umbruch';
}

/**
 * Verweis: Sprung zu einer Überschrift im Dokument (`anker`), zu einem Eintrag im Glossar (`begriff`, die Kennung
 * des Eintrags) oder eine Adresse (`adresse`). Ein Verweis über einen Begriff trägt `begriff` immer: Er ist eine
 * Fundstelle, auf die das Glossar zurückverweist, auch wenn er selbst in die Seite springt.
 */
export interface Verweis {
  art: 'link';
  anker?: string;
  adresse?: string;
  begriff?: string;
  inhalt: Inline[];
}

/** Fußnote an der Stelle ihrer Marke; jede weitere Marke derselben Fußnote verweist auf die erste. */
export interface FussnotenMarke {
  art: 'fussnote';
  id: string;
  erste: boolean;
  inhalt: Inline[];
}

export interface StatusMarke {
  art: 'status';
  text: string;
  /** Name der Palette (gruen, rot, ...); Schrift `farbe-<name>`, Fläche `mark-<name>`. */
  farbe: string;
}

/**
 * Formel: übersetzt (die Datei `datei` enthält ihren Satz samt Alternativtext) oder als Quelltext (`ersatz`, wenn
 * die Übersetzung scheitert oder der Satz sie ablehnt).
 */
export interface Formel {
  art: 'formel';
  block: boolean;
  latex: string;
  datei: string;
  alt: string;
  ersatz: boolean;
}

export interface BildImText {
  art: 'bild';
  block: false;
  datei: string;
  alt: string;
}

export type Inline = TextLauf | Zeilenumbruch | Verweis | FussnotenMarke | StatusMarke | Formel | BildImText;

export interface Absatz {
  art: 'absatz';
  ausrichtung: Ausrichtung | null;
  inhalt: Inline[];
}

export interface Ueberschrift {
  art: 'ueberschrift';
  ebene: number;
  /** Sprungziel nach der GitHub-Regel; null, wenn die Überschrift leer ist. */
  anker: string | null;
  inhalt: Inline[];
}

export interface Listenpunkt {
  erledigt: boolean;
  inhalt: Block[];
}

export interface Liste {
  art: 'liste';
  geordnet: boolean;
  aufgaben: boolean;
  start: number;
  punkte: Listenpunkt[];
}

export interface Zitat {
  art: 'zitat';
  inhalt: Block[];
}

export interface Hinweis {
  art: 'hinweis';
  /** Einer der Typen aus `src/themen` (`box-<typ>`); Unbekanntes kommt als `neutral`. */
  typ: string;
  titel: string;
  /** Kurz genug, um nicht über eine Seitengrenze geteilt zu werden. */
  ungeteilt: boolean;
  inhalt: Block[];
}

export interface Aufklapper {
  art: 'aufklapper';
  titel: Inline[];
  /** Titel als Überschrift (Ebene 1 bis 6): steht im Verzeichnis und hat einen Anker wie jede Überschrift. */
  ebene: number | null;
  anker: string | null;
  ungeteilt: boolean;
  inhalt: Block[];
}

export interface Spalten {
  art: 'spalten';
  /** Anteile der Spalten (1, 2, 1 = Mitte doppelt so breit). */
  breiten: number[];
  spalten: Block[][];
}

export interface CodeLauf {
  text: string;
  farbe?: FarbName;
  kursiv?: boolean;
  fett?: boolean;
}

export interface Code {
  art: 'code';
  sprache: string | null;
  laeufe: CodeLauf[];
}

export interface Zelle {
  colspan: number;
  rowspan: number;
  ausrichtung: 'left' | 'center' | 'right' | null;
  kopf: boolean;
  flaeche?: FarbName;
  inhalt: Block[];
}

export interface Tabelle {
  art: 'tabelle';
  /** Spaltenbreiten als Anteile; 0 heißt "nach Inhalt". */
  spalten: number[];
  /** Zahl der Kopfzeilen; sie wiederholen sich auf jeder Folgeseite. */
  kopfzeilen: number;
  /** Schriftgröße relativ zum Text (breite Tabellen etwas kleiner). */
  schrift: number;
  zeilen: Zelle[][];
}

/** Bild, Diagramm oder Grafik als eigener Block. */
export interface Abbildung {
  art: 'abbildung';
  datei: string;
  alt: string;
  /** Breite in Prozent der Satzbreite; null: natürliche Größe, höchstens die Satzbreite. */
  breite: number | null;
  ausrichtung: 'left' | 'center' | 'right';
  unterschrift: string | null;
  /** Adresse, zu der das Bild führt; die Unterschrift nennt sie unter dem Titel (Karte aus einem Dienst). */
  verweis?: string;
}

export interface Verzeichnis {
  art: 'verzeichnis';
}

export interface Trennlinie {
  art: 'trennlinie';
}

export interface Seitenumbruch {
  art: 'seitenumbruch';
}

/**
 * Eine ganze PDF-Seite aus einem Bild, ohne Rand, Kopf und Fuß: eine Seite eines Handschrift-Blatts. Die
 * Seite hat die Maße des Bilds (Millimeter), so steht jede Blattseite in ihrem eigenen Verhältnis da.
 */
export interface Vollseite {
  art: 'vollseite';
  datei: string;
  alt: string;
  breite: number;
  hoehe: number;
}

/** Wörtlicher Quelltext (unbekannte Blöcke, Diagramme mit Fehler). */
export interface Quelltext {
  art: 'quelltext';
  text: string;
}

/** Was das Papier nicht zeigen kann (Video, fehlendes Bild): Beschreibung und, wenn vorhanden, die Adresse. */
export interface Platzhalter {
  art: 'platzhalter';
  text: string;
  adresse?: string;
}

export type Block =
  | Absatz
  | Ueberschrift
  | Liste
  | Zitat
  | Hinweis
  | Aufklapper
  | Spalten
  | Code
  | Tabelle
  | Abbildung
  | Formel
  | Verzeichnis
  | Trennlinie
  | Seitenumbruch
  | Vollseite
  | Quelltext
  | Platzhalter;

export interface Metadaten {
  titel: string;
  autoren: string[];
  schlagwoerter: string[];
  beschreibung: string | null;
  /** Sprache nach BCP 47 ("de"). */
  sprache: string;
}

/** Seitenbild im Satz: Maße in Millimetern bzw. Punkt, Papier mit dem Namen des Satzes. */
export interface SatzSeite {
  papier: string;
  quer: boolean;
  raender: Raender;
  schriftgroesse: number;
  seitenzahlen: boolean;
  blocksatz: boolean;
}

export interface Gestaltung {
  /** Farbwerte des hellen Schemas, nach Namen. */
  farben: Record<FarbName, string>;
  /** Familiennamen der Schriften im Satz. */
  schriften: { text: string; code: string; mathe: string; ersatz: string };
  /** Abstand zwischen zwei Zeilen und zwischen Absätzen, in Geviert. */
  durchschuss: number;
  absatzabstand: number;
}

/** Ein Begriff im Glossar am Ende des PDF: Name, Beschreibung und die Fundstellen (Verweise mit `begriff`). */
export interface GlossarEintrag {
  /** Kennung für Sprungziel und Fundstellen. */
  id: string;
  name: string;
  beschreibung: Inline[];
}

/** Texte im PDF selbst (übersetzbar, aus `src/texte`); `{seite}` und `{gesamt}` setzt die Vorlage ein. */
export interface SatzTexte {
  seitenzahl: string;
  inhalt: string;
  glossar: string;
  /** Vor der Liste der Seiten, auf denen ein Begriff vorkommt. */
  fundstellen: string;
}

export interface Druckdokument {
  fassung: 1;
  meta: Metadaten;
  seite: SatzSeite;
  gestaltung: Gestaltung;
  texte: SatzTexte;
  bloecke: Block[];
  /** Kein Titel vor den Blöcken: Das Dokument besteht nur aus ganzen Seiten (Handschrift). */
  ohneTitel?: boolean;
  /** Begriffe der Seite in der Reihenfolge ihres ersten Vorkommens; leer heißt kein Glossar. */
  glossar: GlossarEintrag[];
}

/**
 * Druckdokument samt den Dateien, auf die es verweist (Bilder, Diagramme, Formeln), und den Schriften, die Grafiken
 * selbst mitbringen (`@font-face` in SVG, als TTF oder OTF); der Satz lädt sie zu seinen eigenen.
 */
export interface Druckauftrag {
  dokument: Druckdokument;
  anhaenge: Map<string, Uint8Array>;
  schriften: Uint8Array[];
}
