/**
 * Vorwärtssuche der `start`-Funktionen im Text: marked fragt an jeder Stelle, an der kein Tokenizer greift,
 * jede `start`-Funktion nach der nächsten Stelle im ganzen Rest (`startInline`). Eine Suche ohne Fund läuft so bei
 * jedem Schritt bis ans Ende, und ein Absatz mit vielen Schritten (`\$` an `\$`) kostet quadratisch. Hier merkt sich
 * jede `start`-Funktion je Leselauf, wo sie zuletzt fand: Solange marked davor steht, gilt derselbe Fund, und gesucht
 * wird erst wieder dahinter.
 *
 * Das gilt für `start`-Funktionen, deren Fund nur am Text ab der Fundstelle hängt (eine Suche nach Zeichen wie
 * `src.indexOf('<u>')`). Hängt er auch am Text davor, kennzeichnet `startMitUmfeld` sie, und sie wird jedes Mal
 * gefragt.
 *
 * Tokenizer, die je Schritt etwas über den ganzen Rest rechnen, merken es sich mit `imLaufGemerkt` einmal für den
 * ganzen Text des Laufs.
 */

/**
 * Blöcke: marked fragt vor jedem Absatz jede `start`-Funktion der Blockebene nach der nächsten Stelle im Rest
 * der Datei; ohne Merker las jeder Absatz die Datei bis ans Ende, 2 MB brauchten 8 Sekunden. Dort gilt der Merker nur
 * für Funktionen, die `startVorwaerts` kennzeichnet: Die fremden (Tiptap) prüfen teils nur den Anfang des Rests.
 */

/** Ein Leselauf von `inlineTokens` oder `blockTokens`: sein Text und je `start`-Funktion der letzte Fund. */
interface Lauf {
  readonly src: string;
  readonly funde: Map<StartFunktion, { ab: number; fund: number }>;
  /** Je Schlüssel ein Wert, der für den ganzen Text des Laufs berechnet ist (`imLaufGemerkt`). */
  readonly gemerkt: Map<symbol, unknown>;
}

/** Wie marked sie ruft: mit `this.lexer` (die Art von `this` legt jede Erweiterung selbst fest). */
type StartFunktion = (this: never, src: string) => number | void;

const MIT_UMFELD = Symbol('startMitUmfeld');

/** Kennzeichnet eine `start`-Funktion, deren Fund auch am Text vor dem Rest hängt: Sie wird nie gemerkt. */
export function startMitUmfeld<F extends StartFunktion>(start: F): F {
  return Object.assign(start, { [MIT_UMFELD]: true });
}

const VORWAERTS = Symbol('startVorwaerts');

/**
 * Kennzeichnet eine `start`-Funktion der Blockebene, die den nächsten Zeilenanfang hinter der ersten Zeile sucht (nie
 * Stelle 0) und deren Fund nur am Text ab dort hängt: Er wird je Leselauf gemerkt.
 */
export function startVorwaerts<F extends StartFunktion>(start: F): F {
  return Object.assign(start, { [VORWAERTS]: true });
}

/** Ist `start` mit `startVorwaerts` gekennzeichnet? */
export const istVorwaerts = (start: StartFunktion): boolean => !!(start as { [VORWAERTS]?: boolean })[VORWAERTS];

/** Läufe je Lexer, innen zuletzt (ein Tokenizer liest seinen Inhalt mit `inlineTokens` im Lauf außen). */
const laeufe = new WeakMap<object, Lauf[]>();

/** Führt `lesen` als Leselauf über `src` aus (der Lexer ruft es in `inlineTokens` und `blockTokens`). */
export function imLauf<T>(lexer: object, src: string, lesen: () => T): T {
  const stapel = laeufe.get(lexer) ?? [];
  laeufe.set(lexer, stapel);
  stapel.push({ src, funde: new Map(), gemerkt: new Map() });
  try {
    return lesen();
  } finally {
    stapel.pop();
  }
}

/** Ist `rest` das Ende des Texts im Lauf? marked fragt nur so; was anders fragt, sucht ohne Merker. */
function stelleImLauf(lauf: Lauf, rest: string): number | null {
  const ab = lauf.src.length - rest.length;
  if (ab < 0) return null;
  if (rest.length && (lauf.src[ab] !== rest[0] || lauf.src[lauf.src.length - 1] !== rest[rest.length - 1])) return null;
  return ab;
}

/** `start` mit Vorwärtssuche je Leselauf (siehe oben); eine mit `startMitUmfeld` gekennzeichnete bleibt, wie sie ist. */
export function startImLauf<F extends StartFunktion>(start: F): F {
  if ((start as { [MIT_UMFELD]?: boolean })[MIT_UMFELD]) return start;
  const gemerkt = function (this: { lexer?: object } | undefined, rest: string) {
    const lauf = this?.lexer ? laeufe.get(this.lexer)?.at(-1) : undefined;
    const ab = lauf ? stelleImLauf(lauf, rest) : null;
    if (!lauf || ab === null) return start.call(this as never, rest);
    const alt = lauf.funde.get(start);
    // Ein Zeilenanfang (Blockebene) gilt nur, solange er vor uns liegt: An Stelle 0 fände die Suche den nächsten.
    if (alt && alt.ab <= ab && (alt.fund < 0 || ab < alt.fund || (ab === alt.fund && !istVorwaerts(start)))) return alt.fund < 0 ? -1 : alt.fund - ab;
    const fund = start.call(this as never, rest);
    lauf.funde.set(start, { ab, fund: typeof fund === 'number' && fund >= 0 ? ab + fund : -1 });
    return fund;
  };
  return gemerkt as unknown as F;
}

/**
 * Ein Wert für den ganzen Text des Leselaufs, in dem `rest` das Ende ist: einmal je Lauf berechnet (`berechnen` mit dem
 * ganzen Text), dazu die Stelle von `rest` darin. null außerhalb eines Laufs oder wenn `rest` nicht dessen Ende ist.
 */
export function imLaufGemerkt<T>(lexer: object | undefined, rest: string, schluessel: symbol, berechnen: (src: string) => T): { wert: T; ab: number } | null {
  const lauf = lexer ? laeufe.get(lexer)?.at(-1) : undefined;
  const ab = lauf ? stelleImLauf(lauf, rest) : null;
  if (!lauf || ab === null) return null;
  if (!lauf.gemerkt.has(schluessel)) lauf.gemerkt.set(schluessel, berechnen(lauf.src));
  return { wert: lauf.gemerkt.get(schluessel) as T, ab };
}
