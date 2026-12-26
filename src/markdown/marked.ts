/**
 * Eigene marked-Instanz je Editor (nicht die globale, sonst sammeln sich Tokenizer aller Editoren an)
 * mit dem Dialekt von MarkdownCraft: GFM ohne `breaks`, eine einzelne Tilde ist nie Durchstreichen, ein Tabulator im Text
 * eines Listenpunkts bleibt (src/markdown/liste.ts), Code im Linktext und zwischen den Begrenzern von Betonung
 * und Durchstreichen nach CommonMark (linktext.ts, codebereich.ts).
 */
import type { MarkdownLexerConfiguration, MarkdownToken } from '@tiptap/core';
import { Lexer, Marked, Tokenizer, type MarkedExtension, type MarkedOptions, type Token, type Tokens, type TokensList } from 'marked';
import { backticksAb, codeBereiche } from './codebereich';
import { linkMitCodeImText } from './linktext';
import { listeMitTabulatoren } from './liste';
import { imLauf, imLaufGemerkt, istVorwaerts, startImLauf } from './startsuche';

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
  // Jede `start`-Funktion im Text und jede gekennzeichnete der Blockebene sucht je Leselauf vorwärts (startsuche.ts),
  // auch die von Erweiterungen, die sich später anmelden.
  const anmelden = instanz.use.bind(instanz);
  instanz.use = (...erweiterungen) => anmelden(...erweiterungen.map(startsImLauf));
  instanz.use({ tokenizer: { del: nurDoppelteTilde, emStrong: betonungUmCode, link: linkMitCodeImText, list: listeMitTabulatoren } });
  /** Der Tokenizer aller Lexer dieser Instanz (`instanz.use` mit `tokenizer` legt ihn an), mit den Regeln des Lexers, der gerade liest. */
  let tokenizer: Tokenizer | null = null;
  // Der Haken bekommt nur den Text; welche Regeln gelten, steht am gemeinsamen Tokenizer.
  instanz.use({ hooks: { emStrongMask: (text) => (tokenizer ? verdeckenNachholen(tokenizer.rules.inline, text) : text) } });

  let vorgabe: Verweise | null = null;
  class VerweisLexer<P = string, R = string> extends Lexer<P, R> {
    /** Die Regeln von marked, nur mit eigenem Verdecken (`verdeckenNachholen`). */
    private readonly regeln: Tokenizer['rules'];
    constructor(optionen?: MarkedOptions<P, R>) {
      super(optionen);
      if (vorgabe) Object.assign(this.tokens.links, vorgabe);
      tokenizer = tokenizerVon(this);
      this.regeln = mitEigenemVerdecken(tokenizer.rules);
      tokenizer.rules = this.regeln;
    }
    override blockTokens(src: string, tokens?: Token[], letzterAbsatzGekuerzt?: boolean): Token[];
    override blockTokens(src: string, tokens?: TokensList, letzterAbsatzGekuerzt?: boolean): TokensList;
    override blockTokens(src: string, tokens?: Token[], letzterAbsatzGekuerzt?: boolean): Token[] {
      return imLauf(this, src, () => super.blockTokens(src, tokens, letzterAbsatzGekuerzt));
    }
    override inlineTokens(src: string, tokens?: Token[]): Token[] {
      // Der Tokenizer ist allen Lexern gemeinsam, jeder neue setzt ihm seine Regeln (wie marked `tokenizer.lexer`).
      tokenizerVon(this).rules = this.regeln;
      return imLauf(this, src, () => super.inlineTokens(src, tokens));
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

/** Der Tokenizer eines Lexers (in den Typen von marked privat). */
const tokenizerVon = (lexer: object) => (lexer as { tokenizer: Tokenizer }).tokenizer;

/**
 * Eine Regel, die marked in seiner Schleife zum Verdecken nie trifft; `replace` ersetzt weiter mit der ursprünglichen
 * (marked nimmt so maskierte Zeichen aus Linkziel und Titel).
 */
class NurErsetzen extends RegExp {
  constructor(readonly ursprung: RegExp) {
    super(ursprung.source, ursprung.flags);
  }
  override exec(): RegExpExecArray | null {
    return null;
  }
  override [Symbol.replace](text: string, ersatz: string | ((treffer: string, ...gruppen: unknown[]) => string)): string {
    return typeof ersatz === 'string' ? text.replace(this.ursprung, ersatz) : text.replace(this.ursprung, ersatz);
  }
}

/** Regeln, bei denen marked maskierte Zeichen sowie Links, Code und HTML nicht selbst verdeckt (`verdeckenNachholen`). */
function mitEigenemVerdecken(regeln: Tokenizer['rules']): Tokenizer['rules'] {
  const { anyPunctuation, blockSkip } = regeln.inline;
  if (anyPunctuation instanceof NurErsetzen) return regeln;
  return { ...regeln, inline: { ...regeln.inline, anyPunctuation: new NurErsetzen(anyPunctuation), blockSkip: new NurErsetzen(blockSkip) } };
}

/**
 * Verdeckt im Suchtext von Betonung und Durchstreichen, was marked vor diesem Haken selbst verdeckt: jedes maskierte
 * Zeichen mit `++`, dann Links, Code und HTML, mit demselben Ergebnis. marked baut den Text dafür je maskiertem Zeichen
 * neu, ein Absatz mit vielen (`\$` an `\$`) kostete quadratisch. Ein Ersatz ist gleich lang und die Suche geht dahinter
 * weiter: In einem Zug ergibt sich dasselbe. Links, Code und HTML verdeckt es wie marked, denn deren Suche sieht das
 * Zeichen davor (`(?<!`)`). Gesucht wird im unveränderten Text und das Ergebnis in Teilen gebaut: Hinter
 * einem Treffer steht nie ein Backtick, die Suche dort sieht also dasselbe Zeichen davor.
 */
function verdeckenNachholen(regeln: Tokenizer['rules']['inline'], text: string): string {
  // Regeln eines Lexers von marked selbst (etwa `marked.lexer`): Er hat schon verdeckt.
  if (!(regeln.anyPunctuation instanceof NurErsetzen) || !(regeln.blockSkip instanceof NurErsetzen)) return text;
  const verdeckt = text.replace(regeln.anyPunctuation.ursprung, '++');
  const suche = new RegExp(regeln.blockSkip.ursprung.source, regeln.blockSkip.ursprung.flags);
  const teile: string[] = [];
  let bis = 0;
  for (let treffer = suche.exec(verdeckt); treffer; treffer = suche.exec(verdeckt)) {
    const davor = treffer[2] ? treffer[2].length : 0;
    teile.push(verdeckt.slice(bis, treffer.index + davor), '[' + 'a'.repeat(treffer[0].length - davor - 2) + ']');
    bis = suche.lastIndex;
  }
  teile.push(verdeckt.slice(bis));
  return teile.join('');
}

/** Erweiterung, deren `start`-Funktionen je Leselauf vorwärts suchen (`startImLauf`): im Text alle, bei Blöcken die gekennzeichneten. */
function startsImLauf<P, R>(erweiterung: MarkedExtension<P, R>): MarkedExtension<P, R> {
  if (!erweiterung.extensions) return erweiterung;
  return {
    ...erweiterung,
    extensions: erweiterung.extensions.map((e) => ('level' in e && e.start && (e.level === 'inline' || istVorwaerts(e.start)) ? { ...e, start: startImLauf(e.start) } : e)),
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
 *
 * marked fragt bei jedem Begrenzer mit dem ganzen Rest der Zeile. Neu verdeckt für jeden kostete ein langer Absatz
 * quadratisch (2 MB in einer Zeile: Minuten). Darum wird einmal je Leselauf die ganze Zeile verdeckt, und
 * jede Frage bekommt deren Ende ab `src`. Das ist dasselbe, denn jede Regel liest von ihrer Fundstelle an vorwärts und
 * `src` beginnt mit dem Begrenzer, wo keine beginnt. Liegt er im ganzen Text in verdecktem Bereich (so liest marked
 * nicht, aber sicher ist sicher), wird für `src` allein verdeckt.
 */
function begrenzerSuchtext(this: Tokenizer, src: string, maskiert: string): string {
  const verweise = Object.keys(this.lexer.tokens.links ?? {});
  const regeln = this.rules.inline;
  const ganz = imLaufGemerkt(this.lexer, src, GANZE_ZEILE, (zeile) => ({
    text: zeile.includes('`') ? suchtextVerdeckt(regeln, verweise, zeile) : null,
    letzterBacktick: zeile.lastIndexOf('`'),
  }));
  if (ganz) {
    if (!ganz.wert.text || ganz.wert.letzterBacktick < ganz.ab) return maskiert;
    if (ganz.wert.text[ganz.ab] === src[0]) return ganz.wert.text.slice(ganz.ab);
  }
  return src.includes('`') ? suchtextVerdeckt(regeln, verweise, src) : maskiert;
}

const GANZE_ZEILE = Symbol('begrenzerSuchtext');

/** Verdeckt `text` für die Suche nach Begrenzern (`begrenzerSuchtext`); in einem Durchgang je Regel, gleich lang. */
export function suchtextVerdeckt(regeln: Tokenizer['rules']['inline'], verweise: readonly string[], text: string): string {
  const bekannt = new Set(verweise);
  if (bekannt.size) text = verdecken(text, regeln.reflinkSearch, (t) => (bekannt.has(t[0].slice(t[0].lastIndexOf('[') + 1, -1)) ? klammerMaske(t[0]) : t[0]));
  // Der Inhalt jedes Codes verdeckt; die Zäune bleiben, für die Begrenzer daneben Satzzeichen wie bei marked die Klammern.
  const teile: string[] = [];
  let bis = 0;
  for (const code of codeBereiche(text)) {
    teile.push(text.slice(bis, code.inhaltAnfang), 'a'.repeat(code.inhaltEnde - code.inhaltAnfang));
    bis = code.inhaltEnde;
  }
  teile.push(text.slice(bis));
  text = verdecken(teile.join(''), regeln.anyPunctuation, () => '++');
  return linksUndHtmlVerdecken(text, regeln.blockSkip);
}

/**
 * Verdeckt Links und HTML wie marked (`blockSkip`), Code nicht mehr: Er ist schon verdeckt, und jeder Backtick außerhalb
 * ist Text. marked fände dort sonst Code, wo keiner ist: Steht ein maskierter Backtick vor weiteren, wird er zu `++`,
 * die übrigen ergeben einen kürzeren Zaun. Ein Treffer, der mit einem Backtick beginnt, ist Code; nach dessen Zaun geht
 * die Suche weiter. Gesucht wird im unveränderten Text: Ein Ersatz endet nie mit einem Backtick, auf den allein die
 * Regel davor schaut.
 */
function linksUndHtmlVerdecken(text: string, regel: RegExp): string {
  const suche = new RegExp(regel.source, regel.flags);
  const teile: string[] = [];
  let bis = 0;
  for (let treffer = suche.exec(text); treffer; treffer = suche.exec(text)) {
    if (treffer[0].startsWith('`')) {
      suche.lastIndex = treffer.index + backticksAb(text, treffer.index);
    } else {
      teile.push(text.slice(bis, treffer.index), klammerMaske(treffer[0]));
      bis = suche.lastIndex;
    }
  }
  teile.push(text.slice(bis));
  return teile.join('');
}

/**
 * Ersetzt jeden Treffer von `regel` in `text` gleich lang. marked sucht im schon ersetzten Text weiter; das ergibt
 * dasselbe, denn diese Regeln lesen nur ab der Fundstelle vorwärts.
 */
function verdecken(text: string, regel: RegExp, ersatz: (treffer: RegExpExecArray) => string): string {
  const suche = new RegExp(regel.source, regel.flags);
  const teile: string[] = [];
  let bis = 0;
  for (let treffer = suche.exec(text); treffer; treffer = suche.exec(text)) {
    if (!treffer[0]) {
      suche.lastIndex++;
      continue;
    }
    teile.push(text.slice(bis, treffer.index), ersatz(treffer));
    bis = suche.lastIndex;
  }
  teile.push(text.slice(bis));
  return teile.join('');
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
