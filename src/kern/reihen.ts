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

/**
 * Drei-Wege-Zusammenführung einer Angabendatei mit einer Seitenliste (`heft.json`, `mappe.json`): `basis` zuletzt
 * gemeinsam, `eigen` dieses Gerät, `fremd` jetzt beim Speicher. Jede Angabe für sich: Was dieses Gerät geändert hat,
 * gilt, sonst die Datei; unbekannte Angaben bleiben mit ihrem Wert. `seiten` führt `reiheZusammenfuehren` zusammen, so
 * gehen Einfügen, Umstellen und Papierkorb beider Geräte nicht verloren. Angaben in `jeSeite` (Objekt je Seitenname)
 * kommen Name für Name zusammen, nach derselben Regel. Null, wenn ein Stand kein JSON-Objekt ist.
 */
export function angabenZusammenfuehren(basis: string, eigen: string, fremd: string, jeSeite: readonly string[] = []): string | null {
  const b = jsonObjekt(basis);
  const e = jsonObjekt(eigen);
  const f = jsonObjekt(fremd);
  if (!b || !e || !f) return null;
  const geaendert = (x: Record<string, unknown>, y: Record<string, unknown>, s: string) =>
    Object.hasOwn(x, s) !== Object.hasOwn(y, s) || JSON.stringify(x[s]) !== JSON.stringify(y[s]);
  // Reihenfolge der Angaben wie in der Datei; was nur dieses Gerät hat, vor die Angabe, die bei ihm folgt.
  const reihe = Object.keys(f);
  const eigeneReihe = Object.keys(e);
  eigeneReihe.forEach((s, i) => {
    if (reihe.includes(s)) return;
    const danach = eigeneReihe.slice(i + 1).find((x) => reihe.includes(x));
    reihe.splice(danach === undefined ? reihe.length : reihe.indexOf(danach), 0, s);
  });
  const objekt = (w: unknown) => (w && typeof w === 'object' && !Array.isArray(w) ? (w as Record<string, unknown>) : {});
  const aus: Record<string, unknown> = {};
  for (const s of reihe) {
    if (s === 'seiten') {
      aus.seiten = reiheZusammenfuehren(namenAus(b.seiten), namenAus(e.seiten), namenAus(f.seiten));
      continue;
    }
    if (jeSeite.includes(s)) {
      const [bo, eo, fo] = [objekt(b[s]), objekt(e[s]), objekt(f[s])];
      const zusammen: Record<string, unknown> = {};
      for (const n of new Set([...Object.keys(fo), ...Object.keys(eo)])) {
        const quelle = geaendert(eo, bo, n) ? eo : fo;
        if (Object.hasOwn(quelle, n)) zusammen[n] = quelle[n];
      }
      aus[s] = zusammen;
      continue;
    }
    const quelle = geaendert(e, b, s) ? e : f;
    if (Object.hasOwn(quelle, s)) aus[s] = quelle[s];
  }
  return `${JSON.stringify(aus, null, 2)}\n`;
}
