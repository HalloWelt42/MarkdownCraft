/**
 * Marken, die Markdown mit Begrenzern nach CommonMark schreibt (`**`, `*`, `~~`), und wo ein Begrenzer neben einem
 * Satzzeichen auf seiner anderen Seite (etwa einem anderen Begrenzer oder der Klammer eines Links) noch wirkt. Die
 * Zeichenklassen sind die von marked (gfm), dem Leser von MarkdownCraft:
 * - Satzzeichen sind die Unicode-Klassen P und S, ohne die Tilde: Neben `*` und `~~` zählt marked sie nicht dazu.
 * - Ein schließender Begrenzer hinter einem Satzzeichen wirkt nur vor Leerraum, einem Satzzeichen oder dem Rand; alles
 *   andere sperrt (Buchstabe, Ziffer, weiches Trennzeichen, Zeichen ohne Breite, Tilde, ...: `a**[b](u)**c`).
 * - Ein öffnender Begrenzer vor einem Satzzeichen wirkt nur hinter Leerraum oder einem Satzzeichen, auch einer Tilde.
 *   marked sieht dort nur die letzte UTF-16-Einheit: Ein Emoji oder ein mathematischer Buchstabe außerhalb der
 *   Grundebene sperrt also auch. Unterstriche am Ende eines Texts übergeht marked, es zählt das Zeichen davor
 *   (`a_**(b)**` ist Text); hinter einer Maskierung oder einem anderen Knoten sieht marked nichts, dort wirkt er.
 * - Zwei Tilden an `~~` ergeben eine andere Folge (`~~~`), dahinter schließt `~~` nie. Davor liest marked die Tilden
 *   einzeln als Text, bis `~~` übrig bleibt (`a~~~(b)~~` ist `a~` und durchgestrichen `(b)`).
 * Eine Wahrheit für `inlinemarken.ts` (Auszeichnung um Einheiten) und `schachtelung.ts` (Reihenfolge der Begrenzer).
 * Wo eine Regel nicht reicht, entscheidet beim Schreiben der Leser selbst (`schachtelung.ts`).
 */

/** Begrenzer einer Marke nach CommonMark und die Zeichen, die ihn anders machen (siehe oben). */
export interface Begrenzer {
  /** Zeichen des Begrenzers (`**`: 2). */
  laenge: number;
  /** Zeichen, das mit dem Begrenzer zu einer Folge verschmilzt; es zählt dann das Zeichen dahinter. */
  verschmilzt: string | null;
  /** Zeichen, vor dem der Begrenzer nie schließt und hinter dem er nie wirkt. */
  stoert: RegExp | null;
}

/** Satzzeichen neben `*` und `~~` nach marked (gfm), ein Codepunkt. */
const SATZZEICHEN = /^(?!~)[\p{P}\p{S}]/u;
const LEERRAUM = /^\s/u;
/**
 * Vor einer Öffnung, auf die ein Satzzeichen folgt: Leerraum oder ein Satzzeichen (eine UTF-16-Einheit). marked nimmt
 * `*` und `_` aus: Sternchen verschmelzen hier (siehe `verschmilzt`), Unterstriche übergeht `wirktNeben`.
 */
const VOR_OEFFNUNG = /^[\s\p{P}\p{S}]$/u;

/** Steht vor Stelle `i` eine ungerade Zahl Rückstriche, ist das Zeichen dort maskiert. */
const maskiert = (text: string, i: number) => {
  let rueck = 0;
  while (i - rueck - 1 >= 0 && text[i - rueck - 1] === '\\') rueck++;
  return rueck % 2 === 1;
};

/** Je Marke ihr Begrenzer; Marken ohne Eintrag haben keine Begrenzer nach CommonMark. */
export const BEGRENZER: Readonly<Record<string, Begrenzer>> = {
  bold: { laenge: 2, verschmilzt: '*', stoert: null },
  italic: { laenge: 1, verschmilzt: '*', stoert: null },
  strike: { laenge: 2, verschmilzt: null, stoert: /^~/ },
};

/** Codepunkt am Anfang von `text`; leer am Rand. */
const ersterCodepunkt = (text: string, ab = 0) => {
  const punkt = text.codePointAt(ab);
  return punkt === undefined ? '' : String.fromCodePoint(punkt);
};

/** Wirkt der Begrenzer, wenn dieses Zeichen hinter ihm steht und vor ihm ein Satzzeichen? */
const wirktVorZeichen = (b: Begrenzer, zeichen: string) =>
  !zeichen || (!b.stoert?.test(zeichen) && (LEERRAUM.test(zeichen) || SATZZEICHEN.test(zeichen)));

/**
 * Wirkt der Begrenzer `b` neben einem Nachbarn mit diesem Markdown, wenn auf seiner anderen Seite ein Satzzeichen steht?
 * `seite` ist die Seite des Nachbarn, an der der Begrenzer steht: `anfang` hinter einem schließenden, `ende` vor einem
 * öffnenden Begrenzer. Beginnt oder endet der Nachbar mit Sternchen, verschmelzen sie mit dem Begrenzer, es zählt das
 * Zeichen dahinter (`*`a`***`b`**` wirkt, `**`a`***b*` nicht).
 */
export function wirktNeben(b: Begrenzer, markdown: string, seite: 'anfang' | 'ende'): boolean {
  if (seite === 'anfang') {
    let folge = 0;
    while (b.verschmilzt && markdown[folge] === b.verschmilzt) folge++;
    if (folge && folge === markdown.length) return false;
    return wirktVorZeichen(b, ersterCodepunkt(markdown, folge));
  }
  let ende = markdown.length;
  while (b.verschmilzt && ende > 0 && markdown[ende - 1] === b.verschmilzt) ende--;
  if (ende < markdown.length && ende === 0) return false;
  while (ende > 0 && markdown[ende - 1] === '_' && !maskiert(markdown, ende - 1)) ende--;
  const einheit = markdown.slice(ende - 1, ende);
  return !einheit || VOR_OEFFNUNG.test(einheit);
}

/**
 * Wirkt der Begrenzer `b` an diesem Rand eines Markdowns (`seite`: wo er steht, `anfang` öffnend davor, `ende`
 * schließend dahinter), gleich was auf seiner anderen Seite steht? So ist es vor und hinter einem Buchstaben oder einer
 * Ziffer, auch hinter Sternchen, die mit ihm verschmelzen (`*` vor `**S**` ergibt `***S**`), solange der verschmolzene
 * Lauf nach der Regel der Drei paaren kann (`dreierRegelSperrt`). Sonst hängt es am Nachbarn (`wirktNeben`). Ein
 * Zeichen außerhalb der Grundebene zählt nicht: marked sieht dort einzelne UTF-16-Einheiten. Was die Regeln hier
 * nicht fassen, entscheidet beim Schreiben der Leser (`schachtelung.ts`).
 */
export function wirktAmRand(b: Begrenzer, markdown: string, seite: 'anfang' | 'ende'): boolean {
  let [von, bis] = [0, markdown.length];
  if (seite === 'anfang') while (b.verschmilzt && markdown[von] === b.verschmilzt) von++;
  else while (b.verschmilzt && bis > 0 && markdown[bis - 1] === b.verschmilzt) bis--;
  const zeichen = seite === 'anfang' ? markdown.charAt(von) : bis > 0 ? markdown.charAt(bis - 1) : '';
  return BUCHSTABE_ODER_ZIFFER.test(zeichen) && !dreierRegelSperrt(b, markdown, seite, seite === 'anfang' ? von : markdown.length - bis);
}

/**
 * Regel der Drei aus CommonMark: Ein Lauf, der zugleich öffnen und schließen kann, paart nicht mit einem anderen, wenn
 * ihre Längen zusammen ein Vielfaches von drei sind, außer beide sind es. Verschmilzt der Begrenzer mit `eigene`
 * Zeichen am Rand der Einheit, kann dieser Lauf beides, sobald auf seiner anderen Seite ein Buchstabe steht (genau dort,
 * wo `wirktAmRand` zählt). Gepaart wird er mit dem nächsten Lauf in der Einheit (im Status `**S**` dem Schluss hinter
 * `S`) und mit dem Gegenstück des Begrenzers: Fett vor einem Status ergäbe `a****S**...**.`, 4 und 2 paaren nicht, und
 * Text ginge verloren; Kursiv (`a***S**...*`, 3 und 2, 3 und 1) paart.
 */
function dreierRegelSperrt(b: Begrenzer, markdown: string, seite: 'anfang' | 'ende', eigene: number): boolean {
  if (!b.verschmilzt || !eigene) return false;
  const lauf = b.laenge + eigene;
  const innen = seite === 'anfang' ? ersterLauf(markdown, b.verschmilzt, eigene) : letzterLauf(markdown, b.verschmilzt, markdown.length - eigene);
  return [innen, b.laenge].some((andere) => andere > 0 && (lauf + andere) % 3 === 0 && !(lauf % 3 === 0 && andere % 3 === 0));
}

/**
 * Länge des ersten unmaskierten Laufs aus `zeichen` ab `ab`; 0 ohne. Dass maskierte nicht zählen, ändert heute nichts:
 * Am Rand beginnt nur der Status mit `**` (`eigene` 2), und dort entscheidet die Länge des Begrenzers allein. Fett
 * ergibt einen Lauf von 4, der mit dem Gegenstück (2) nie paart, gleich wie lang der Lauf innen ist. Kursiv ergibt 3,
 * und 3 paart mit jedem Lauf: Eine Summe, die durch drei teilbar ist, hat einen Partner, der es auch ist. Gebraucht
 * wird es erst für Einheiten, deren Rand anders beginnt.
 */
function ersterLauf(markdown: string, zeichen: string, ab: number): number {
  for (let i = ab; i < markdown.length; i++) {
    if (markdown[i] !== zeichen || maskiert(markdown, i)) continue;
    let j = i;
    while (markdown[j] === zeichen) j++;
    return j - i;
  }
  return 0;
}

/** Länge des letzten unmaskierten Laufs aus `zeichen` vor `bis`; 0 ohne. */
function letzterLauf(markdown: string, zeichen: string, bis: number): number {
  for (let i = bis - 1; i >= 0; i--) {
    if (markdown[i] !== zeichen) continue;
    let j = i;
    while (j > 0 && markdown[j - 1] === zeichen) j--;
    if (maskiert(markdown, j)) continue;
    return i - j + 1;
  }
  return 0;
}

const BUCHSTABE_ODER_ZIFFER = /^[\p{L}\p{N}]$/u;

/**
 * Schließt ein Begrenzer nach CommonMark zwischen diesen Zeichen (leer: Rand)? Nicht hinter Leerraum und nicht neben
 * einem Zeichen, das ihn stört; hinter einem Satzzeichen nur, wo danach Leerraum, ein Satzzeichen oder der Rand folgt.
 */
export function schliesstZwischen(b: Begrenzer, davor: string, danach = ''): boolean {
  if (!davor || LEERRAUM.test(davor) || b.stoert?.test(davor)) return false;
  return !SATZZEICHEN.test(davor) || wirktVorZeichen(b, danach);
}
