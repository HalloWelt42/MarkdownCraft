/**
 * Alle Zahlen des Schreibfelds an einem Ort: Maße der Schreibzeilen, Zeiten, Erkenner und Gesten.
 * Die Wahl der Pause und des Erkenners stellt man im Feld ein (Einstellungen `stiftPauseMs`, `stiftErkenner`).
 * Dazu die Zahlen der Schreibfläche für Eingabefelder der Formel-Werkstatt (`ZEICHENFELD`).
 */
import type { Zeichenvorrat } from './zeichen';

export type Erkennerwahl = 'beide' | 'system' | 'bildmodell';

export const SCHREIBFELD = {
  /**
   * Schreibzeilen in CSS-Pixeln, wie die Probenseite (iPad mini: 744 CSS-Pixel sind 116 mm, rund 6,4 Pixel
   * je Millimeter). Mit dem Stift auf Glas schreibt man deutlich größer als auf Papier.
   * - `ueberGrundlinie` (160, 25 mm): Großbuchstaben, Oberlängen.
   * - `unterGrundlinie` (104, 16 mm): Unterlängen; zusammen 264 (41 mm), so stoßen Zeilen nicht aneinander.
   * - `polster` (12): Luft über der ersten und unter der letzten Zeile.
   */
  zeile: { ueberGrundlinie: 160, unterGrundlinie: 104, polster: 12 },
  /**
   * So viele Zeilen höchstens, und das Feld nimmt höchstens diesen Anteil der sichtbaren Höhe ein (der Text der Seite
   * bleibt darüber lesbar). iPad mini hoch: zwei Zeilen; quer und mit großer Schrift: eine Zeile.
   */
  zeilenHoechstens: 2,
  hoechstensAnteil: 0.55,
  /**
   * Rücksprung ohne Pause (`zeilen.ts`): Setzt ein Strich in der Zeile, in der zuletzt geschrieben wurde, mehr als
   * `abstand` links vom Ende des Geschriebenen an (eine Zeilenhöhe, 41 mm), beginnt er neuen Text. Striche unter
   * `zeichenAb` Höhe (6 mm: i-Punkt, t-Strich, Umlaut, Komma) gehören zum Wort davor, auch weit links.
   */
  ruecksprung: { abstand: 264, zeichenAb: 40 },
  /**
   * Schreibpause, nach der umgesetzt wird (ms). Vorgabe 1500: Zwischen den Buchstaben und Wörtern eines Satzes hebt der
   * Stift meist unter einer Sekunde ab (i-Punkte, Striche, Wortabstände); länger dauert es erst beim Nachdenken. So
   * bleibt ein Wort beisammen, und der Text folgt dem Schreiben trotzdem bald.
   */
  pauseMs: 1500,
  pausen: [800, 1500, 2500, 4000] as const,
  /**
   * Erkenner: `beide` liest mit der Strich-Erkennung des Systems und dem Bildmodell; die Lesart des Systems gilt
   * (gemessen an iPad-Proben,: 10 % Zeichenfehler gegen 21 %), das Bildmodell liefert Kandidaten und die
   * Zuverlässigkeit. `system` allein antwortet in Zehntelsekunden, aber ohne Kandidaten.
   */
  erkenner: 'beide' as Erkennerwahl,
  sprachen: ['de', 'en'] as const,
  /** Wörter unter dieser Zuverlässigkeit sind hervorgehoben (Schnittstelle des Dienstes: "unter etwa 0,8"). */
  unsicherUnter: 0.8,
  /** Ohne Netz oder Dienst: so oft wird erneut versucht (ms). */
  wiederholenMs: 10_000,
  /**
   * So lange wartet das Gerät höchstens auf eine Antwort (ms), dann gilt der Auftrag als ohne Verbindung und geht nach
   * `wiederholenMs` erneut raus. Über den Fristen des Sync-Dienstes (zusammen höchstens 55 s, dienst/README.md), damit
   * eine lange Erkennung nicht abgebrochen wird; ohne Frist hielte eine hängende Verbindung das Feld für immer an.
   */
  antwortFristMs: 75_000,
  /** Status des Sync-Dienstes, nach denen dieselben Striche nicht erneut gesendet werden (Auftrag passt nicht). */
  endgueltigBei: [400, 413, 422] as readonly number[],
  /** So viele Schritte nimmt Rückgängig im Feld zurück. */
  schritteHoechstens: 50,
  /** So lange steht eine Meldung im Feld (ms). */
  meldungMs: 6000,
  /** Strich der Tinte (Grunddurchmesser in CSS-Pixeln). */
  staerke: 4,
  /**
   * Schrift der Vorschau im Verhältnis zur Höhe des Wortrahmens, in Grenzen (CSS-Pixel); passt der Text so nicht in die
   * Breite der Striche, wird er kleiner (mittlere Zeichenbreite als Anteil der Schriftgröße), höchstens bis `kleinste`.
   * So steht jedes Wort genau über seinen Strichen, und Gesten treffen, was man sieht.
   */
  vorschauSchrift: { anteil: 0.55, min: 18, max: 44, zeichenbreite: 0.55, kleinste: 12 },
} as const;

/** Höhe einer Schreibzeile in CSS-Pixeln. */
export const ZEILENHOEHE = SCHREIBFELD.zeile.ueberGrundlinie + SCHREIBFELD.zeile.unterGrundlinie;

/** Wie viele Zeilen passen, wenn das Feld höchstens den Anteil der sichtbaren Höhe nehmen darf (mindestens eine). */
export function zeilenFuer(sichtbareHoehe: number, werkzeugHoehe: number): number {
  const platz = sichtbareHoehe * SCHREIBFELD.hoechstensAnteil - werkzeugHoehe - 2 * SCHREIBFELD.zeile.polster;
  return Math.max(1, Math.min(SCHREIBFELD.zeilenHoechstens, Math.floor(platz / ZEILENHOEHE)));
}

/**
 * Schreibfläche für ein Feld der Formel-Werkstatt: Was darauf steht, geht als ein Eingabefeld (Art `zeichen`)
 * an den Dienst und landet an der gewählten Stelle der Formel.
 */
export const ZEICHENFELD = {
  /**
   * Schreibpause, nach der umgewandelt wird (ms). Kürzer als im Schreibfeld (1500): Ein Feld hält ein bis wenige
   * Zeichen, und zwischen den Strichen eines Zeichens (4, 7 mit Querstrich, x) hebt der Stift kaum länger als eine
   * halbe Sekunde ab. Verlässt der Stift die Fläche oder wählt man eine andere Stelle, geht es sofort los.
   */
  pauseMs: 1000,
  /** Darunter bietet die Fläche die anderen Kandidaten zum Tauschen an (Schnittstelle des Dienstes: "unter etwa 0,8"). */
  unsicherUnter: 0.8,
  /** Höchstens so viele Zeichen je Feld; längere Lesarten verwirft der Dienst. */
  hoechstens: 8,
  /** Zeichenvorrat, solange keiner gewählt ist (gewählt wird er je Gerät gemerkt). */
  vorrat: 'ziffern' as Zeichenvorrat,
  /** Erkenner: beide lesen jedes Feld nebenher; erst so gibt es Kandidaten und Zuverlässigkeit. */
  erkenner: 'beide' as Erkennerwahl,
  /**
   * Höhe der Schreibfläche in CSS-Pixeln (iPad mini: 176 sind 27 mm). Die Hilfslinien teilen sie so, dass ein Zeichen
   * zwischen Ober- und Grundlinie rund 60 % der Höhe einnimmt: Mit diesem Anteil misst der Dienst die Schriftgröße
   * (`zeichen_feldanteil`), und Punkt, Komma und Minus bleiben klein.
   */
  flaeche: { hoehe: 176, oberlinie: 0.14, grundlinie: 0.74 },
  /** Strich der Tinte (Grunddurchmesser in CSS-Pixeln), wie im Schreibfeld. */
  staerke: SCHREIBFELD.staerke,
  /** So lange wartet das Gerät höchstens auf eine Antwort (ms), wie im Schreibfeld. */
  antwortFristMs: SCHREIBFELD.antwortFristMs,
} as const;
