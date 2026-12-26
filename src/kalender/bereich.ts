/**
 * Ein Kalender für alle Bereiche: Die Kalender liegen in einem eigenen Bereich "Kalender" je Speicher, jede
 * Übersicht zeigt sie. Hier steht, welche Jahre dort als Buch stehen und wie ein fehlendes Jahr entsteht. Reine Logik.
 */
import { fortsetzenAb, folgejahr, kalenderNeu, kalenderVorgabe, type KalenderAngaben } from './angaben';
import { heute } from './datum';

/** Datei in der Wurzel des Kalender-Bereichs, an der MarkdownCraft ihn wiedererkennt (auch nach dem Umbenennen). */
export const KALENDER_MARKE = 'kalender-bereich.json';

/**
 * Name, unter dem MarkdownCraft den Kalender-Bereich anlegt und sucht. Er hängt nicht an der Sprache der Oberfläche, sonst
 * fände ein Gerät in anderer Sprache den Bereich nicht und legte einen zweiten an; zu sehen ist er nur im Speicher.
 */
export const KALENDER_BEREICH_NAME = 'Kalender';

/** Inhalt der Marke; die Fassung erlaubt spätere Angaben. */
export const KALENDER_MARKE_TEXT = `${JSON.stringify({ fassung: 1, zweck: 'kalender' }, null, 2)}\n`;

/**
 * Jahre, deren Kalender die Übersicht zeigt, ältere zuerst: alle vorhandenen, das laufende immer und das nächste ab dem
 * Tag, an dem es von selbst entsteht (drei Monate vor dem Ende des laufenden). Fehlende Jahre stehen als Buch da und
 * entstehen beim ersten Öffnen.
 */
export function jahreDerUebersicht(vorhanden: readonly Pick<KalenderAngaben, 'jahr' | 'beginn'>[], jetzt: Date): number[] {
  const jahre = new Set(vorhanden.map((k) => k.jahr));
  const laufend = jetzt.getFullYear();
  jahre.add(laufend);
  const beginn = vorhanden.find((k) => k.jahr === laufend)?.beginn ?? vorhanden.at(-1)?.beginn ?? 'januar';
  if (heute(jetzt) >= fortsetzenAb({ jahr: laufend, beginn })) jahre.add(laufend + 1);
  return [...jahre].sort((a, b) => a - b);
}

/**
 * Angaben für einen Kalender, den es noch nicht gibt: Folgt er auf einen vorhandenen, übernimmt er dessen Einstellungen
 * und die jährlichen Einträge (Geburtstage); sonst gelten die Einstellungen des jüngsten Kalenders, ohne einen die
 * Vorgaben.
 */
export function angabenFuerJahr(jahr: number, vorhanden: readonly KalenderAngaben[], jetzt: number): KalenderAngaben {
  const vorjahr = vorhanden.find((k) => k.jahr === jahr - 1);
  if (vorjahr) return folgejahr(vorjahr, jetzt);
  const vorbild = [...vorhanden].sort((a, b) => a.jahr - b.jahr).at(-1);
  if (!vorbild) return kalenderNeu(kalenderVorgabe(jahr));
  const { fassung: _f, eintraege: _e, fremd: _r, ...wahl } = vorbild;
  return kalenderNeu({ ...wahl, jahr, schulferien: false });
}
