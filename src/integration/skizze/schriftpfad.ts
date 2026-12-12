/**
 * Ort der mitgelieferten Skizzen-Schriften. Das Vite-Plugin (`vite-schriften.ts`) legt sie beim Bau unter
 * `<App>/<SCHRIFT_ORDNER>/fonts/` ab und liefert sie im Dev-Server aus; die Insel setzt denselben Ort als
 * Basis für die Schriften. Einzige Stelle für diesen Pfad.
 */
export const SCHRIFT_ORDNER = 'skizze';

/** Absolute Basisadresse der Schriften relativ zur App (funktioniert auch unter einem Unterpfad). */
export function schriftBasis(basis: string = document.baseURI): string {
  return new URL(`${SCHRIFT_ORDNER}/`, basis).href;
}
