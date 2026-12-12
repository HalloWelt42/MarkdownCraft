/**
 * Eigene marked-Instanz je Editor (nicht die globale, sonst sammeln sich Tokenizer aller Editoren an)
 * mit dem Dialekt von MarkdownCraft: GFM ohne `breaks`, eine einzelne Tilde ist nie Durchstreichen, ein Tabulator im Text
 * eines Listenpunkts bleibt (src/markdown/liste.ts), Code im Linktext und zwischen den Begrenzern von Betonung
 * und Durchstreichen nach CommonMark (linktext.ts, codebereich.ts).
 */
import type { MarkdownLexerConfiguration, MarkdownToken } from '@tiptap/core';
import { Lexer, Marked, Tokenizer, type MarkedOptions, type Tokens, type TokensList } from 'marked';
import { backticksAb, codeBereiche } from './codebereich';
import { linkMitCodeImText } from './linktext';
import { listeMitTabulatoren } from './liste';

export type Verweise = TokensList['links'];

export interface MarkedKern {
  readonly instanz: Marked;
  /** Zerlegt Markdown in Blöcke der obersten Ebene (mit allen registrierten Tokenizern). */
  bloecke(text: string): TokensList;
  /** Führt `arbeit` so aus, dass jeder neue Lexer die Linkdefinitionen `verweise` schon kennt. */
  mitVerweisen<T>(verweise: Verweise, arbeit: () => T): T;
}

export function erstelleMarkedKern(): MarkedKern {
  const instanz = new Marked({ gfm: true, breaks: false });
  instanz.use({ tokenizer: { del: nurDoppelteTilde, emStrong: betonungUmCode, link: linkMitCodeImText, list: listeMitTabulatoren } });

  let vorgabe: Verweise | null = null;
  class VerweisLexer<P = string, R = string> extends Lexer<P, R> {
    constructor(optionen?: MarkedOptions<P, R>) {
      super(optionen);
      if (vorgabe) Object.assign(this.tokens.links, vorgabe);
    }
  }
  instanz.Lexer = VerweisLexer;

  return {
    instanz,
    bloecke: (text) => new instanz.Lexer(instanz.defaults).lex(text),
    mitVerweisen(verweise, arbeit) {
      const vorher = vorgabe;
      vorgabe = verweise;
      try {
        return arbeit();
      } finally {
        vorgabe = vorher;
      }
    },
  };
}

/**
 * Der Text, in dem marked den schließenden Begrenzer von Betonung und Durchstreichen sucht (`maskiert`, gleich lang wie
 * die ganze Zeile; marked nimmt davon nur das Ende ab `src`), hier für `src` neu verdeckt: wie bei marked Verweise,
 * maskierte Zeichen, Links und HTML, Code aber nach CommonMark als Ganzes. marked verdeckt dort nur Code ohne Backtick
 * im Inhalt und sucht ihn erst, nachdem es die maskierten Zeichen verdeckt hat. Ein `*`, `_` oder `~~` in anderem Code
 * schloss so die Auszeichnung (`*`` *` ``*`), und vom Ende eines Codes mit Backtick (`` ``a`b`` ``) oder mit
 * Rückstrich am Ende (`` `C:\` ``) bis zum nächsten Backtick galt alles als Code. Ohne Backtick in `src` bleibt es bei
 * marked.
 */
function begrenzerSuchtext(this: Tokenizer, src: string, maskiert: string): string {
  if (!src.includes('`')) return maskiert;
  const regeln = this.rules.inline;
  const verweise = Object.keys(this.lexer.tokens.links ?? {});
  let text = src;
  const verweisMaske = (t: RegExpExecArray) => (verweise.includes(t[0].slice(t[0].lastIndexOf('[') + 1, -1)) ? klammerMaske(t[0]) : t[0]);
  if (verweise.length) text = verdecken(text, regeln.reflinkSearch, verweisMaske);
  // Der Inhalt jedes Codes verdeckt; die Zäune bleiben, für die Begrenzer daneben Satzzeichen wie bei marked die Klammern.
  for (const { inhaltAnfang: von, inhaltEnde: bis } of codeBereiche(text)) text = text.slice(0, von) + 'a'.repeat(bis - von) + text.slice(bis);
  text = verdecken(text, regeln.anyPunctuation, () => '++');
  return linksUndHtmlVerdecken(text, regeln.blockSkip);
}

/**
 * Verdeckt Links und HTML wie marked (`blockSkip`), Code nicht mehr: Er ist schon verdeckt, und jeder Backtick außerhalb
 * ist Text. marked fände dort sonst Code, wo keiner ist: Steht ein maskierter Backtick vor weiteren, wird er zu `++`,
 * die übrigen ergeben einen kürzeren Zaun. Ein Treffer, der mit einem Backtick beginnt, ist Code; nach dessen Zaun geht
 * die Suche weiter.
 */
function linksUndHtmlVerdecken(text: string, regel: RegExp): string {
  const suche = new RegExp(regel.source, regel.flags);
  for (let treffer = suche.exec(text); treffer; treffer = suche.exec(text)) {
    if (treffer[0].startsWith('`')) suche.lastIndex = treffer.index + backticksAb(text, treffer.index);
    else text = text.slice(0, treffer.index) + klammerMaske(treffer[0]) + text.slice(suche.lastIndex);
  }
  return text;
}

/** Ersetzt jeden Treffer von `regel` in `text`, von vorn im schon ersetzten Text wie bei marked; gleich lang. */
function verdecken(text: string, regel: RegExp, ersatz: (treffer: RegExpExecArray) => string): string {
  const suche = new RegExp(regel.source, regel.flags);
  for (let treffer = suche.exec(text); treffer; treffer = suche.exec(text)) text = text.slice(0, treffer.index) + ersatz(treffer) + text.slice(suche.lastIndex);
  return text;
}

const klammerMaske = (treffer: string) => `[${'a'.repeat(treffer.length - 2)}]`;

/** Betonung (`*`, `_`) mit Code als Ganzem zwischen den Begrenzern (`begrenzerSuchtext`). */
function betonungUmCode(this: Tokenizer, src: string, maskiert: string, davor?: string): Tokens.Em | Tokens.Strong | false | undefined {
  if (src[0] !== '*' && src[0] !== '_') return false;
  return Tokenizer.prototype.emStrong.call(this, src, begrenzerSuchtext.call(this, src, maskiert), davor);
}

/**
 * Durchstreichen nur mit `~~x~~`, mit Code als Ganzem zwischen den Begrenzern (`begrenzerSuchtext`). `undefined` heißt
 * "kein Treffer", damit `~x~` der Tiefstellung bleibt.
 */
function nurDoppelteTilde(this: Tokenizer, src: string, maskiert: string, davor?: string): Tokens.Del | undefined {
  if (!/^~~(?!~)/.test(src)) return undefined;
  return Tokenizer.prototype.del.call(this, src, begrenzerSuchtext.call(this, src, maskiert), davor);
}

/**
 * Blöcke im Inneren eines Behälters (Aufklapper, Spalte, Zelle, Hinweisbox), gelesen mit dem Lexer des Tokenizers.
 * Steht der Behälter in einem Listenpunkt, lext marked dort ohne die Regeln der obersten Ebene:
 * - Absätze kämen als `text` und ergäben Text ohne Absatz; der ganze Block fiele auf den Rohblock zurück. Wie in einem
 *   lockeren Listenpunkt, wo marked dasselbe tut, werden sie hier zu Absätzen.
 * - Tokenizer, die den ersten Block eines Listenpunkts meiden (Medienzeile: ein Bild bleibt dort im Text), griffen
 *   auch am Anfang des Behälters nicht. Eine Leerzeile vorweg zeigt ihnen, dass hier kein Listenpunkt beginnt.
 */
export function innereBloecke(lexer: MarkdownLexerConfiguration, text: string): MarkdownToken[] {
  const bloecke = lexer.blockTokens(`\n\n${text}`);
  if (bloecke[0]?.type === 'space') bloecke.shift();
  for (const token of bloecke) if (token.type === 'text') token.type = 'paragraph';
  return bloecke;
}
