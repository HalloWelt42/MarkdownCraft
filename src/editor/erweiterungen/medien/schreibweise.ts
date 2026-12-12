/**
 * Bausteine der Markdown-Schreibweise für Medien: Linktext, Ziel, Titel, HTML-Attribute.
 * Alles hier ist rein (ohne DOM) und für Lesen und Schreiben symmetrisch.
 */

/** Linktext oder Alt-Text: Klammern und Rückstrich maskieren, Zeilenumbrüche zu Leerzeichen. */
export function linkTextSchreiben(text: string): string {
  return text.replace(/[\r\n]+/g, ' ').replace(/([\\[\]])/g, '\\$1');
}

/** Linkziel: mit spitzen Klammern, sobald Leerzeichen oder Klammern vorkommen. */
export function zielSchreiben(ziel: string): string {
  if (ziel === '' || /[\s()<>]/.test(ziel)) return `<${ziel.replace(/([<>\\])/g, '\\$1')}>`;
  return ziel;
}

/** Stehen die runden Klammern paarweise, so dass der Leser ein Ziel ohne spitze Klammern ganz nimmt? */
function klammernPaarig(ziel: string): boolean {
  let tiefe = 0;
  for (const zeichen of ziel) {
    if (zeichen === '(') tiefe++;
    else if (zeichen === ')' && --tiefe < 0) return false;
  }
  return tiefe === 0;
}

/**
 * Ziel eines Links im Text: wie es ist, wo der Leser es so wieder liest; mit Leerraum, spitzer Klammer, Rückstrich oder
 * unpaarigen runden Klammern in spitzen Klammern wie bei `zielSchreiben` (`[a](<u v>)`; `(u v)` läse sich als Text).
 */
export function linkZielSchreiben(ziel: string): string {
  return /[\s<>\\]/.test(ziel) || !klammernPaarig(ziel) ? zielSchreiben(ziel) : ziel;
}

/** Titel in Anführungszeichen; leerer Titel entfällt. */
export function titelTeil(titel: string): string {
  if (!titel) return '';
  return ` "${titel.replace(/([\\"])/g, '\\$1')}"`;
}

export function bildSchreiben(alt: string, ziel: string, titel: string): string {
  return `![${linkTextSchreiben(alt)}](${zielSchreiben(ziel)}${titelTeil(titel)})`;
}

export function linkSchreiben(text: string, ziel: string, titel: string): string {
  return `[${linkTextSchreiben(text)}](${zielSchreiben(ziel)}${titelTeil(titel)})`;
}

const ENTITAETEN: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

export function htmlEntschluesseln(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (ganz, kern: string) => {
    if (kern[0] === '#') {
      const zahl = kern[1] === 'x' || kern[1] === 'X' ? parseInt(kern.slice(2), 16) : parseInt(kern.slice(1), 10);
      return Number.isFinite(zahl) && zahl > 0 && zahl <= 0x10ffff ? String.fromCodePoint(zahl) : ganz;
    }
    return ENTITAETEN[kern.toLowerCase()] ?? ganz;
  });
}

export function htmlText(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function htmlAttribut(text: string): string {
  return htmlText(text).replace(/"/g, '&quot;');
}

/** Attribute eines einzelnen HTML-Tags lesen (`<img src="a" width=60 alt='b'>`), Namen klein. */
export function tagAttributeLesen(tag: string): Record<string, string> {
  const attribute: Record<string, string> = {};
  const innen = tag.replace(/^<\s*[\w-]+/, '').replace(/\/?\s*>$/, '');
  const muster = /([^\s"'=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let treffer: RegExpExecArray | null;
  while ((treffer = muster.exec(innen)) !== null) {
    const wert = treffer[2] ?? treffer[3] ?? treffer[4] ?? '';
    attribute[treffer[1].toLowerCase()] = htmlEntschluesseln(wert);
  }
  return attribute;
}
