/**
 * Wohin der Pfad einer Seite nach einem Umzug zeigt und wann eine Handlung ihn trifft. Das ist die eine
 * Wahrheit für alles, was sich eine Seite über ihren Pfad merkt: offenes Dokument, Tabs, Favoriten, Zuletzt,
 * Seitenzustand, Links, Verlauf und Aufklappzustand.
 *
 * Ein Pfad zieht mit, wenn er selbst umzieht oder darunter liegt. Dazu kommt die Seite ohne Text: Ein Ordner ohne
 * gleichnamige Datei ist die Seite `Ordner.md`, die es als Datei erst nach dem ersten Speichern gibt
 * (`seitenbaum.ts`). Unter diesem künftigen Pfad merken sich Tabs, Favoriten und Links sie, also zieht er mit dem
 * Ordner um und geht mit ihm in den Papierkorb. Hat die Seite eine eigene Datei (`Umzug.seiteMitDatei`), zieht sie nur
 * mit ihrem eigenen Umzug um: Scheitert er oder zieht nur der Ordner um, bleibt sie, wo sie ist.
 */
import type { RelPfad } from '../ablage/schnittstelle';
import type { Umzug } from './ereignisse';
import { istSeitenDatei, liegtIn, praefixTauschen } from './pfade';

/** Künftiger Pfad der Seite ohne Text eines Ordners: `Ordner` -> `Ordner.md`. */
export function kuenftigeSeite(ordner: RelPfad): RelPfad {
  return `${ordner}.md`;
}

/** Ist `pfad` die künftige Seite des Ordners `ordner`? Eine Datei hat keine. */
function istKuenftigeSeiteVon(pfad: RelPfad, ordner: RelPfad): boolean {
  return ordner !== '' && !istSeitenDatei(ordner) && pfad === kuenftigeSeite(ordner);
}

/** Neuer Pfad nach dem Umzug `u`; null, wenn der Umzug `pfad` nicht trifft. */
export function pfadNachUmzug(pfad: RelPfad, u: Umzug): RelPfad | null {
  const darin = praefixTauschen(pfad, u.alt, u.neu);
  if (darin !== null) return darin;
  return !u.seiteMitDatei && istKuenftigeSeiteVon(pfad, u.alt) ? kuenftigeSeite(u.neu) : null;
}

/** Neuer Pfad nach den Umzügen einer Handlung (sie treffen nie denselben Pfad); null, wenn keiner ihn trifft. */
export function pfadNachHandlung(pfad: RelPfad, umzuege: readonly Umzug[]): RelPfad | null {
  for (const u of umzuege) {
    const neu = pfadNachUmzug(pfad, u);
    if (neu !== null) return neu;
  }
  return null;
}

/** Trifft eine Handlung an `basis` (Papierkorb, Löschen von außen) den Pfad `pfad`? */
export function vonPfadBetroffen(pfad: RelPfad, basis: RelPfad): boolean {
  return liegtIn(pfad, basis) || istKuenftigeSeiteVon(pfad, basis);
}
