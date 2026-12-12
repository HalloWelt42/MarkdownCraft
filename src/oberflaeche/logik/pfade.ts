/**
 * Pfadlogik der Hülle für Einträge, die nur einen Knoten kennen (Verlauf, Aufklappzustand): Eine Seite `A.md` bildet
 * mit ihrem Unterseiten-Ordner `A/` eine Einheit. Was dabei mitzieht, regelt `kern/seitenpfade.ts` (auch die Seite
 * ohne Text `Ordner.md`).
 */
import type { RelPfad } from '../../ablage/schnittstelle';
import type { Umzug } from '../../kern/ereignisse';
import { pfadNachUmzug, vonPfadBetroffen } from '../../kern/seitenpfade';

/** Ordner der Unterseiten einer Seite (`A.md` -> `A`); ein Ordnerpfad bleibt, wie er ist. */
function unterseitenOrdner(pfad: RelPfad): RelPfad {
  return pfad.endsWith('.md') ? pfad.slice(0, -3) : pfad;
}

/**
 * Neuer Pfad eines Eintrags, nachdem `alt` nach `neu` gewandert ist; unbetroffene bleiben unverändert. Mit
 * `seiteMitDatei` (ein Ordner, dessen gleichnamige Seite eine eigene Datei hat) bleibt diese Seite.
 */
export function pfadNachVerschiebung(pfad: RelPfad, alt: RelPfad, neu: RelPfad, seiteMitDatei = false): RelPfad {
  if (pfad === alt) return neu;
  return pfadNachUmzug(pfad, { alt: unterseitenOrdner(alt), neu: unterseitenOrdner(neu), seiteMitDatei }) ?? pfad;
}

/** Liegt `pfad` auf `basis` oder darunter (Seite samt Unterseiten-Ordner, beim Ordner auch seine Seite ohne Text)? */
export function betrifft(pfad: RelPfad, basis: RelPfad): boolean {
  return pfad === basis || vonPfadBetroffen(pfad, unterseitenOrdner(basis));
}

/** Pfad nach allen Umzügen seit seiner Entstehung (alte Adressen im Verlauf des Browsers). */
export function pfadNachUmzuegen(pfad: RelPfad, umzuege: readonly Umzug[]): RelPfad {
  return umzuege.reduce((p, u) => pfadNachVerschiebung(p, u.alt, u.neu, u.seiteMitDatei), pfad);
}
