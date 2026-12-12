/**
 * Drei-Wege-Zusammenführung geordneter Namenslisten (Stufe 7): die Seiten eines Hefts (`heft.json`) und die
 * eigene Reihenfolge je Ordner (`.klartext/reihenfolge.json`), wenn zwei Geräte sie gleichzeitig ändern. Namen gelten
 * ohne Rücksicht auf Groß- und Kleinschreibung als gleich, wie Dateinamen auf den meisten Geräten.
 */

const schluessel = (n: string) => n.toLowerCase();

/**
 * Was eine Seite seit `basis` entfernt hat, bleibt weg. Hat `eigen` (dieses Gerät) gemeinsame Namen umgestellt, gilt
 * seine Reihenfolge, sonst die von `fremd` (beim Speicher); neue Namen der anderen Seite kommen hinter ihren Vorgänger
 * von dort (ohne Vorgänger an den Anfang). Kein Name geht verloren, keiner steht doppelt.
 */
export function reiheZusammenfuehren(basis: readonly string[], eigen: readonly string[], fremd: readonly string[]): string[] {
  const inBasis = new Set(basis.map(schluessel));
  const inEigen = new Set(eigen.map(schluessel));
  const inFremd = new Set(fremd.map(schluessel));
  const bleibt = (n: string) => !(inBasis.has(schluessel(n)) && (!inEigen.has(schluessel(n)) || !inFremd.has(schluessel(n))));
  const gemeinsam = (liste: readonly string[]) =>
    liste.map(schluessel).filter((n) => inBasis.has(n) && inEigen.has(n) && inFremd.has(n));
  const umgestellt = gemeinsam(eigen).join('\n') !== gemeinsam(basis).join('\n');
  const [leit, andere] = umgestellt ? [eigen, fremd] : [fremd, eigen];
  const aus: string[] = [];
  const stelleVon = (n: string) => aus.findIndex((x) => schluessel(x) === schluessel(n));
  for (const n of leit) if (bleibt(n) && stelleVon(n) < 0) aus.push(n);
  andere.forEach((n, i) => {
    if (!bleibt(n) || stelleVon(n) >= 0) return;
    let stelle = 0;
    for (let j = i - 1; j >= 0; j--) {
      const vorher = stelleVon(andere[j]);
      if (vorher >= 0) {
        stelle = vorher + 1;
        break;
      }
    }
    aus.splice(stelle, 0, n);
  });
  return aus;
}

/** Inhalt als JSON-Objekt; null, wenn der Text keines ist. */
export function jsonObjekt(text: string): Record<string, unknown> | null {
  try {
    const roh: unknown = JSON.parse(text);
    return roh && typeof roh === 'object' && !Array.isArray(roh) ? (roh as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Die Zeichenketten einer Liste; alles andere (auch keine Liste) zählt als leer. */
export const namenAus = (wert: unknown): string[] => (Array.isArray(wert) ? wert.filter((n): n is string => typeof n === 'string') : []);
