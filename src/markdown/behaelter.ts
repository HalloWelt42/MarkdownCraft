/**
 * Behälter aus `:::`-Zäunen (docs/FORMAT.md, "Behälter"): Aufklapper `:::details Titel` und Spalten
 * `::::spalten gleich` mit `:::spalte`. Ein Behälter beginnt mit einer Zaunzeile aus mindestens drei Doppelpunkten und
 * einem Namen und endet mit einer Zeile nur aus Doppelpunkten; dazwischen steht Markdown wie außerhalb.
 *
 * Lesen: Jeder Endzaun schließt den innersten offenen Behälter (auch fremde wie `:::warning`, die nur mitzählen),
 * Zaunzeilen in Codeblöcken zählen nicht. Schreiben: Zaun, Inhalt und Endzaun durch Leerzeilen getrennt, damit andere
 * Programme die Zäune als eigene Absätze zeigen; ein Behälter mit Behältern darin bekommt einen Doppelpunkt mehr als der
 * längste Zaun darin, damit ihn auch Programme richtig lesen, die Zäune nach ihrer Länge paaren.
 */

/** Namen der Behälter, die MarkdownCraft liest. */
export const BEHAELTER_NAMEN = { aufklapper: 'details', spalten: 'spalten', spalte: 'spalte' } as const;

/** Kürzester Zaun. */
const MINDESTLAENGE = 3;

export interface Zaunzeile {
  /** Anzahl der Doppelpunkte. */
  laenge: number;
  /** Name hinter dem Zaun, klein; leer beim Endzaun. */
  name: string;
  /** Rest der Zeile hinter dem Namen, ohne Leerraum am Rand. */
  angabe: string;
}

const ZAUN = /^ {0,3}(:{3,})[ \t]*(.*?)[ \t]*$/;
const CODE_ZAUN = /^ {0,3}(`{3,}|~{3,})/;

/**
 * Liest eine Zeile als Zaun: Anfang mit Namen (`:::details Titel`, auch `::: details`), Endzaun nur aus Doppelpunkten,
 * sonst null. Ein Anfang mit anderem als einem Namen (`:::{.x}`) gilt als fremder Anfang mit leerem Namen und Angabe.
 */
export function findeZaunzeile(zeile: string): Zaunzeile | null {
  const treffer = ZAUN.exec(zeile);
  if (!treffer) return null;
  const rest = treffer[2];
  if (rest === '') return { laenge: treffer[1].length, name: '', angabe: '' };
  if (rest.startsWith(':')) return null;
  const name = /^([A-Za-z][\w-]*)(?:[ \t]+([\s\S]*))?$/.exec(rest);
  if (!name) return { laenge: treffer[1].length, name: '', angabe: rest };
  return { laenge: treffer[1].length, name: name[1].toLowerCase(), angabe: (name[2] ?? '').trim() };
}

const istEndzaun = (zaun: Zaunzeile) => zaun.name === '' && zaun.angabe === '';

export interface BehaelterTreffer {
  /** Ganzer Behälter samt Endzaun und dessen Zeilenumbruch. */
  raw: string;
  name: string;
  angabe: string;
  /** Markdown zwischen den Zäunen, ohne Leerzeilen am Rand. */
  inhalt: string;
}

/** Behälter am Anfang von `src`, dessen Name in `namen` steht; ohne Endzaun null. */
export function findeBehaelter(src: string, namen: readonly string[]): BehaelterTreffer | null {
  const zeilenEnde = src.indexOf('\n');
  const erste = zeilenEnde < 0 ? src : src.slice(0, zeilenEnde);
  const kopf = findeZaunzeile(erste);
  if (!kopf || !namen.includes(kopf.name)) return null;
  if (zeilenEnde < 0) return null;
  let stelle = zeilenEnde + 1;
  const innenStart = stelle;
  let tiefe = 1;
  let code: string | null = null;
  while (stelle <= src.length) {
    const ende = src.indexOf('\n', stelle);
    const zeile = ende < 0 ? src.slice(stelle) : src.slice(stelle, ende);
    const naechste = ende < 0 ? src.length : ende + 1;
    const codeZaun = CODE_ZAUN.exec(zeile);
    if (code) {
      if (codeZaun && codeZaun[1][0] === code[0] && codeZaun[1].length >= code.length && zeile.trim() === codeZaun[1].trim()) code = null;
    } else if (codeZaun) {
      code = codeZaun[1];
    } else {
      const zaun = findeZaunzeile(zeile);
      if (zaun) tiefe += istEndzaun(zaun) ? -1 : 1;
      if (tiefe === 0) {
        return {
          raw: src.slice(0, naechste),
          name: kopf.name,
          angabe: kopf.angabe,
          inhalt: ohneRandLeerzeilen(src.slice(innenStart, stelle)),
        };
      }
    }
    if (ende < 0) break;
    stelle = naechste;
  }
  return null;
}

/** Stelle der ersten Zeile, die einen Behälter mit einem der `namen` beginnt (nie Stelle 0); sonst -1. */
export function behaelterAnfangVon(src: string, namen: readonly string[]): number {
  const muster = new RegExp(`\\n(?= {0,3}:{3,}[ \\t]*(?:${namen.join('|')})(?:[ \\t]|\\n|$))`, 'gi');
  const treffer = muster.exec(src);
  return treffer ? treffer.index + 1 : -1;
}

function ohneRandLeerzeilen(text: string): string {
  return text.replace(/^(?:[ \t]*\n)+/, '').replace(/(?:\n[ \t]*)+$/, '').replace(/\n$/, '');
}

/** Länge des Zauns um `inhalt`: einen Doppelpunkt mehr als der längste Zaun darin, mindestens drei. */
export function zaunLaenge(inhalt: string): number {
  let laengste = 0;
  for (const treffer of inhalt.matchAll(/^[ \t>]*(:{3,})/gm)) laengste = Math.max(laengste, treffer[1].length);
  return Math.max(MINDESTLAENGE, laengste + 1);
}

/** Behälter in Dateiform: Zaun mit Name und Angabe, Leerzeile, Inhalt, Leerzeile, Endzaun. */
export function behaelterSchreiben(name: string, angabe: string, inhalt: string): string {
  const zaun = ':'.repeat(zaunLaenge(inhalt));
  const kopf = angabe ? `${zaun}${name} ${angabe}` : `${zaun}${name}`;
  const rumpf = inhalt.replace(/^(?:[ \t]*\n)+/, '').replace(/\s+$/, '');
  return rumpf ? `${kopf}\n\n${rumpf}\n\n${zaun}` : `${kopf}\n\n${zaun}`;
}
