/**
 * Gemeinsamer Stand einer Aufbereitung: Umgebung (was nur die App weiß), Bericht, Anhänge, Anker und Fußnoten.
 * Jeder Aufbereiter bekommt ihn mit; er ist nur während einer Aufbereitung gültig.
 */
import type { JSONContent } from '@tiptap/core';
import type { Exportbericht } from '../bericht';
import type { SatzBild } from '../../handschrift/satzbild';

/** Ziel eines Verweises: Sprung (`#anker`), Adresse (bleibt Link) oder null (nur Text). */
export type VerweisZiel = string | null;

/** Abgelegte Karte aus einem eigenen Dienst, wie der Satz sie braucht. */
export interface DienstkarteImSatz {
  titel: string;
  /** Name des Dienstes, etwa "Videoarchiv". */
  dienst: string;
  /** Bytes des abgelegten Vorschaubilds; null, wenn die Karte keins hat. */
  bild: Uint8Array | null;
}

/** Was die Aufbereitung von der App braucht; im Test durch eine Attrappe ersetzbar. */
export interface AufbereitungsUmgebung {
  /** Bytes einer Datei, auf die die Seite relativ verweist (Bild, Zeichnung); null, wenn es sie nicht gibt. */
  anhangLesen(verweis: string): Promise<Uint8Array | null>;
  /** Ziel eines Links im PDF; `wiki` sagt, ob er als `[[...]]` in der Datei stand. Nie eine Adresse des Editors. */
  verweis(href: string, wiki: boolean): VerweisZiel;
  /**
   * Zeichnet ein Diagramm aus Text im hellen Schema für den Satz; SVG-Text oder null bei Fehler. `breitePx`: die
   * Satzbreite in Pixeln des Zeichners, für Diagramme, die sich nach ihrem Platz richten.
   */
  diagramm(code: string, breitePx: number): Promise<string | null>;
  /**
   * Wandelt ein Rasterbild in PNG oder JPEG und verkleinert es auf höchstens `maxPixel` Breite (Canvas). Fehlt
   * die Fähigkeit (Test), bleiben Bilder, wie sie sind, und unlesbare Formate werden Platzhalter.
   */
  bildWandeln?(daten: Uint8Array, maxPixel: number): Promise<{ daten: Uint8Array; breite: number } | null>;
  /** Liest ein Stück Markdown (Text einer Fußnote, Beschreibung eines Begriffs) als Inhalt eines Absatzes. */
  inline(markdown: string): JSONContent[];
  /**
   * Der Begriff, über den ein Wiki-Link führt (`[[Begriff]]` oder eine seiner Varianten); null, wenn der Link direkt
   * auf eine Seite zeigt. Begriffe kommen ins Glossar des PDF. Fehlt die Fähigkeit, gibt es kein Glossar.
   */
  begriff?(href: string): { name: string; beschreibung: string } | null;
  /**
   * Deutscher Sprachtext einer Formel (LaTeX) als Alternativtext; null, wenn es keinen gibt. Fehlt die Fähigkeit
   * oder kommt null, dient der LaTeX-Quelltext als Ersatz (mit Eintrag im Bericht).
   */
  formelSprache?(latex: string): Promise<string | null>;
  /**
   * Wandelt eine Schrift aus einer Grafik (WOFF2) in TTF, damit der Satz sie lesen kann; null, wenn es nicht geht.
   * Fehlt die Fähigkeit, ersetzt der Satz solche Schriften (mit Eintrag im Bericht).
   */
  schriftWandeln?(woff2: Uint8Array): Promise<Uint8Array | null>;
  /** Titel der Unterseiten der Seite (für die Unterseiten-Liste). */
  unterseiten(): string[];
  /**
   * Bild einer Handschrift-Notiz (`.handschrift.svg`) für den Satz: SVG-Text mit `titel` als Titel, `leer` für
   * eine Notiz ohne Striche (sie entfällt im Satz), oder null, wenn die Datei keine lesbare Notiz ist. Fehlt die
   * Fähigkeit oder ist die Notiz unlesbar, kommt die Datei selbst als SVG in den Satz.
   */
  handschrift?(text: string, titel: string): SatzBild | null;
  /**
   * Die abgelegte Karte aus einem eigenen Dienst zu einer Adresse; null, wenn es keine gibt. Fehlt die
   * Fähigkeit oder die Karte, bleibt der Absatz ein Link.
   */
  dienstkarte?(adresse: string): Promise<DienstkarteImSatz | null>;
}

export interface Arbeit {
  readonly umgebung: AufbereitungsUmgebung;
  readonly bericht: Exportbericht;
  /** Dateien im Satz-Dateisystem (Pfad -> Bytes). */
  readonly anhaenge: Map<string, Uint8Array>;
  /** Anker aller Überschriften des Dokuments (Ziele für Sprünge). */
  readonly anker: ReadonlySet<string>;
  /** Anker der Überschriften in Dokumentreihenfolge; jede Überschrift nimmt den nächsten. */
  readonly ankerFolge: (string | null)[];
  /** Fußnoten aus der Datei (Kennung -> Markdown). */
  readonly fussnoten: ReadonlyMap<string, string>;
  /** Fußnoten, deren erste Marke schon gesetzt ist. */
  readonly fussnotenGesetzt: Set<string>;
  /** Breite des Satzspiegels in Punkt und Grundschrift in Punkt (für Diagrammgrößen). */
  readonly satzbreitePt: number;
  /** Höhe des Satzspiegels in Punkt (Grafiken bleiben deutlich kleiner als eine Seite). */
  readonly satzhoehePt: number;
  readonly schriftPt: number;
  /** Legt eine Datei im Satz-Dateisystem ab und liefert ihren Pfad. */
  ablegen(ordner: 'bilder' | 'formeln', endung: string, daten: Uint8Array): string;
  /** Nimmt eine Schrift aus einer Grafik in den Satz auf (TTF/OTF; gleiche Dateien einmal). */
  schriftAufnehmen(daten: Uint8Array): void;
  /** Kennung des Glossareintrags eines Begriffs; legt ihn beim ersten Vorkommen an. */
  begriffKennung(name: string, beschreibung: string): string;
}

/** Reiner Text eines Knotens (Text der Kinder, ohne Auszeichnung). */
export function textVon(knoten: JSONContent | undefined): string {
  if (!knoten) return '';
  if (knoten.type === 'text') return knoten.text ?? '';
  return (knoten.content ?? []).map(textVon).join('');
}

export function attr<T>(knoten: JSONContent, name: string, ersatz: T): T {
  const wert = knoten.attrs?.[name] as T | undefined | null;
  return wert === undefined || wert === null ? ersatz : wert;
}
