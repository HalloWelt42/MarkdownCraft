/**
 * Anker aus Überschriften nach der GitHub-Regel: klein geschrieben, Satzzeichen und Symbole entfallen,
 * Buchstaben aller Schriften (auch Umlaute), Ziffern, `_` und `-` bleiben, jedes Leerzeichen wird `-`.
 * Doppelte bekommen `-1`, `-2` usw.
 */

const NICHT_ERLAUBT = /[^\p{L}\p{M}\p{N}\p{Pc} -]/gu;

/** Anker für einen einzelnen Überschriftentext, ohne Rücksicht auf Doppelte. */
export function ankerAusText(text: string): string {
  return text.trim().toLowerCase().replace(NICHT_ERLAUBT, '').replace(/ /g, '-');
}

/** Vergibt Anker in Dokumentreihenfolge und macht Doppelte eindeutig. */
export class AnkerVergabe {
  private readonly vergeben = new Map<string, number>();

  anker(text: string): string {
    const grund = ankerAusText(text);
    let ergebnis = grund;
    while (this.vergeben.has(ergebnis)) {
      const zaehler = (this.vergeben.get(grund) ?? 0) + 1;
      this.vergeben.set(grund, zaehler);
      ergebnis = `${grund}-${zaehler}`;
    }
    this.vergeben.set(ergebnis, 0);
    return ergebnis;
  }
}

/** Anker für eine Folge von Überschriftentexten. */
export function ankerFuerTexte(texte: string[]): string[] {
  const vergabe = new AnkerVergabe();
  return texte.map((text) => vergabe.anker(text));
}
