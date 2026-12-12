/**
 * Format der Lizenzlisten (Typ `Lizenzliste` in src/lizenzen/bausteine.ts): Kopf (Bezeichnung, Plattform,
 * Herkunft), die Bausteine mit Name, Fassung, Lizenz und den Nummern ihrer Texte, und die Texte selbst, jeder
 * gleiche Text einmal. Bausteine in fester Reihenfolge, damit zwei Läufe byte-gleiche Listen schreiben.
 */

/**
 * @typedef {object} Eintrag
 * @property {string} name
 * @property {string} fassung
 * @property {string} lizenz
 * @property {{ kopf: string, inhalt: string }[]} texte
 * @property {string | null} fehlt Grund, wenn die Texte die Lizenz nicht decken
 * @property {string} [quelltext] wo der Quelltext genau dieser Fassung liegt (bei Lizenzen, die das verlangen)
 * @property {string} [enthaltenIn] Teil eines anderen Bausteins (etwa einer Schrift in einem Paket)
 * @property {boolean} [ausToolchain] kommt mit der Rust-Toolchain
 */

/**
 * @param {Eintrag[]} eintraege
 * @param {{ bezeichnung: string, plattform: string, herkunft: string }} kopf
 * @param {string[]} fehler sammelt Bausteine ohne deckenden Text
 */
export function listeBauen(eintraege, kopf, fehler) {
  const texte = [];
  const nummer = new Map();
  const aufnehmen = ({ kopf: k, inhalt }) => {
    const text = `${k}\n\n${inhalt.replace(/\r\n?/g, '\n').trim()}`;
    if (!nummer.has(text)) nummer.set(text, texte.push(text) - 1);
    return nummer.get(text);
  };
  const bausteine = eintraege.map(({ name, fassung, lizenz, texte: gefunden, fehlt, quelltext, enthaltenIn, ausToolchain }) => {
    if (fehlt) fehler.push(`${kopf.bezeichnung}: ${name} ${fassung}: ${fehlt}`);
    return {
      name,
      fassung,
      lizenz,
      texte: gefunden.map(aufnehmen),
      ...(quelltext && { quelltext }),
      ...(enthaltenIn && { enthaltenIn }),
      ...(ausToolchain && { ausToolchain }),
    };
  });
  return { ...kopf, bausteine, texte };
}

/** Sortierung nach Name, dann Fassung (ohne Rücksicht auf die Sprache des Rechners). */
export const nachName = (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.fassung < b.fassung ? -1 : a.fassung > b.fassung ? 1 : 0);

/**
 * Fasst Einträge desselben Bausteins (Name, Fassung, Lizenz) zusammen, die mehrere Teile mitbringen (etwa ein Crate in
 * zwei Python-Rädern): ein Eintrag, `enthaltenIn` nennt alle; steht der Baustein auch für sich, entfällt es.
 * @param {Eintrag[]} eintraege
 * @returns {Eintrag[]}
 */
export function zusammenfassen(eintraege) {
  const je = new Map();
  for (const e of eintraege) {
    const kennung = `${e.name}\u0000${e.fassung}\u0000${e.lizenz}`;
    const da = je.get(kennung);
    if (!da) {
      je.set(kennung, { ...e, teile: e.enthaltenIn ? [e.enthaltenIn] : null });
      continue;
    }
    da.teile = da.teile && e.enthaltenIn ? [...new Set([...da.teile, e.enthaltenIn])] : null;
    const bekannt = new Set(da.texte.map((t) => t.inhalt));
    da.texte = [...da.texte, ...e.texte.filter((t) => !bekannt.has(t.inhalt))];
    da.fehlt = da.fehlt && e.fehlt;
  }
  return [...je.values()].map(({ teile, ...e }) => {
    const { enthaltenIn: _, ...ohne } = e;
    return teile ? { ...ohne, enthaltenIn: teile.sort().join(', ') } : ohne;
  });
}
