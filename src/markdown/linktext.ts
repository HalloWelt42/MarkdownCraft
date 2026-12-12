/**
 * Linktext mit Code nach CommonMark: Code im Linktext bindet stärker als dessen Klammern, und in ihm ist alles
 * wörtlich. marked fasst Code im Linktext mit einer eigenen Regel, die Code mit Backtick im Inhalt nur in manchen
 * Stellungen kennt: `[``a`b`` c](u)` und `[`a``b`](u)` sind für marked Text mit Code, `[*a ``b`c``*](u) und [`x`](u)`
 * ein einziger Link bis zur letzten Klammer. Außerdem nimmt marked im ganzen Linktext den Rückstrich vor `[` und `]`
 * weg, auch im Code (`[`a\]b`](u)` ergäbe den Code `a]b`). Hier wird der Linktext nach CommonMark abgegrenzt; die
 * Backticks im Inhalt seines Codes verdeckt, liest marked den Link mit seinem eigenen Tokenizer (Adresse, Titel), der
 * Text des Links kommt danach unverdeckt hinein. Ohne Code mit Backtick und ohne `\[` oder `\]` in einem Code im
 * Linktext liest marked selbst.
 */
import { Tokenizer, type Tokens } from 'marked';
import { backticksAb, codeAb } from './codebereich';

/** Steht im verdeckten Linktext an der Stelle eines Backticks im Inhalt eines Codes; für marked gewöhnlicher Text. */
const VERDECKT = 'x';

/** Linktext am Anfang von `src`, abgegrenzt nach CommonMark. */
export interface Linktext {
  /** Stelle der schließenden Klammer. */
  ende: number;
  /** `src` mit den Backticks im Inhalt jedes Codes durch `VERDECKT` ersetzt; null, wenn es keine gibt. */
  verdeckt: string | null;
  /** Inhalt jedes Codes im Linktext als Bereich in `src`: Anfang und Ende (ausschließlich). */
  code: [number, number][];
}

/**
 * Grenzt den Linktext am Anfang von `src` (`[`) nach CommonMark ab: Klammern zählen paarweise, ein Backslash schützt
 * das nächste Zeichen, Code (ein Zaun aus Backticks bis zum nächsten gleich langen) zählt als Ganzes.
 */
export function linktextAbgrenzen(src: string): Linktext | null {
  if (!src.startsWith('[')) return null;
  // Nur die Stellen verdeckter Backticks; `src` ist der ganze Rest des Absatzes, eine Kopie je Link wäre quadratisch.
  const verdeckte: number[] = [];
  const code: [number, number][] = [];
  let tiefe = 0;
  for (let i = 0; i < src.length; i++) {
    const z = src[i];
    if (z === '\\') {
      i++;
    } else if (z === '`') {
      const bereich = codeAb(src, i);
      if (!bereich) {
        i += backticksAb(src, i) - 1;
        continue;
      }
      code.push([bereich.inhaltAnfang, bereich.inhaltEnde]);
      for (let j = bereich.inhaltAnfang; j < bereich.inhaltEnde; j++) if (src[j] === '`') verdeckte.push(j);
      i = bereich.ende - 1;
    } else if (z === '[') {
      tiefe++;
    } else if (z === ']' && --tiefe === 0) {
      return { ende: i, verdeckt: verdeckte.length ? verdecken(src, verdeckte) : null, code };
    }
  }
  return null;
}

/** `src` mit `VERDECKT` an diesen Stellen (aufsteigend). */
function verdecken(src: string, stellen: readonly number[]): string {
  let text = '';
  let stelle = 0;
  for (const j of stellen) {
    text += src.slice(stelle, j) + VERDECKT;
    stelle = j + 1;
  }
  return text + src.slice(stelle);
}

/** Rückstrich vor einer Klammer: marked nimmt ihn im Linktext weg (`outputLinkReplace`), im Code bleibt er. */
const KLAMMER_MASKIERT = /\\[[\]]/;

/**
 * Text des Links, wie marked ihn ins Token schreibt (`\[` und `\]` als Klammer), aber mit dem Inhalt jedes Codes
 * wörtlich.
 */
function linktextLesen(this: Tokenizer, src: string, text: Linktext): string {
  let gelesen = '';
  let stelle = 1;
  for (const [von, bis] of [...text.code, [text.ende, text.ende]]) {
    gelesen += src.slice(stelle, von).replace(this.rules.other.outputLinkReplace, '$1') + src.slice(von, bis);
    stelle = bis;
  }
  return gelesen;
}

/**
 * Tokenizer für Links mit Code im Linktext, den marked falsch läse (siehe oben); `false` lässt marked selbst lesen. Der
 * Linktext steht wie bei marked mit aufgelösten `\[` und `\]` im Token, außer im Code; seine Teile liest der Lexer im
 * Zustand "in einem Link".
 */
export function linkMitCodeImText(this: Tokenizer, src: string): Tokens.Link | false {
  const text = linktextAbgrenzen(src);
  if (!text) return false;
  const klammerImCode = text.code.some(([von, bis]) => KLAMMER_MASKIERT.test(src.slice(von, bis)));
  if (!text.verdeckt && !klammerImCode) return false;
  const lesbar = text.verdeckt ?? src;
  const marked = this.rules.inline.link.exec(lesbar);
  if (marked?.[1] !== lesbar.slice(1, text.ende)) return false;
  const token = Tokenizer.prototype.link.call(this, lesbar);
  if (token?.type !== 'link') return false;
  const linktext = linktextLesen.call(this, src, text);
  this.lexer.state.inLink = true;
  const teile = this.lexer.inlineTokens(linktext);
  this.lexer.state.inLink = false;
  return { ...token, raw: src.slice(0, token.raw.length), text: linktext, tokens: teile };
}
