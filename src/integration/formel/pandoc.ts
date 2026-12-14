/**
 * Formeln im Markdown nach der Pandoc-Regel (tex_math_dollars), LaTeX bleibt wörtlich:
 * - im Text `$x$`: nach dem öffnenden `$` kein Leerraum, vor dem schließenden keiner, danach keine Ziffer;
 *   `\$` ist ein Dollar; `$$x$$` im Text ist eine abgesetzte Formel in der Zeile
 * - als Block: `$$` am Zeilenanfang, Formel bis zu einer Zeile, die auf `$$` endet; keine Leerzeile dazwischen
 * - MarkdownCraft: `&#8288;` direkt vor einer Formel im Text gehört zu ihr und ist kein Text (`FORMEL_SCHUTZ`), wo
 *   MarkdownCraft es setzt: direkt hinter einer Formel `$x$` und vor `$$x$$` allein am Anfang eines Absatzes
 *
 * Gesucht wird ohne Teilstrings (`Formelsuche`): Jede Suche nach dem Schluss einer Formel endet an einem `$`, und was
 * hinter einem `$` folgt, ist je Quelle einmal ermittelt. Ein Leser, der einen Text von vorn nach hinten liest, sucht
 * mit einer Suche über den ganzen Text (`FormelLauf`). So bleibt Lesen und Maskieren auch in einem Absatz mit Tausenden
 * `$` oder Formeln linear.
 */
import { ZEILENANFANG_SCHUTZ } from '../../markdown/notiz';

/**
 * Unsichtbares Zeichen (Wortverbinder) direkt vor einer Formel im Text, das der Leser nicht als Text liest, sondern mit
 * der Formel nimmt. Es trennt eine Formel von einer Formel `$x$` direkt davor (`$x$&#8288;$y$`; `$x$$y$` wäre Text) und
 * hält `$$x$$` allein in einem Absatz im Text (dort sonst ein Formelblock). Nur dort nimmt der Leser es mit der Formel
 * (`SchutzLage`); anderswo, etwa in fremden Dateien hinter einem Wort, bleibt es Text. Dasselbe Zeichen wie vor einer
 * Notiz am Zeilenanfang (src/markdown/notiz.ts).
 */
export const FORMEL_SCHUTZ = ZEILENANFANG_SCHUTZ;

/**
 * Wo eine Formel beginnt, für `FORMEL_SCHUTZ` davor: direkt hinter einer Formel `$x$`, am Anfang des gelesenen Texts
 * (dort nur vor `$$x$$`, hinter dem die Zeile endet) oder sonst wo; dort gilt der Schutz nicht.
 */
export type SchutzLage = 'hinterFormel' | 'amAnfang' | 'sonst';

export interface FormelFund {
  /** Gelesener Quelltext samt Begrenzern. */
  raw: string;
  latex: string;
  /** `$$...$$` statt `$...$`. */
  doppelt: boolean;
}

const LEERRAUM = /\s/;
const ZIFFER = /[0-9]/;

/** Steht vor `stelle` eine ungerade Zahl Rückstriche (ab `ab`: Was davor steht, gehört nicht zum Text)? */
function istMaskiert(text: string, stelle: number, ab = 0): boolean {
  let anzahl = 0;
  for (let i = stelle - 1; i >= ab && text[i] === '\\'; i--) anzahl++;
  return anzahl % 2 === 1;
}

/** Formel im Text in einer Quelle: Stelle hinter ihrem Ende, Art und LaTeX als Bereich der Quelle. */
interface FormelStelle {
  ende: number;
  doppelt: boolean;
  latexVon: number;
  latexBis: number;
}

/**
 * Formeln im Text einer Quelle nach der Pandoc-Regel, ohne Teilstrings. `maskiert` nennt `$`, die als maskiert gelten,
 * als stünde ein Rückstrich davor (für Pläne, die Rückstriche erst setzen, src/markdown/umfeld.ts). Die Suche nach
 * dem Schluss ab einem `$` merkt sich ihr Ergebnis je `$`, an dem sie vorbeikommt (auch einem maskierten): Sie beginnt
 * immer direkt hinter einem `$`, ein Rückstrich davor maskiert also überall gleich. `maskiert` darf deshalb nur vor
 * allem wachsen, was schon durchsucht ist (src/markdown/umfeld.ts: von hinten nach vorn).
 */
export class Formelsuche {
  private readonly einfach = new Map<number, number>();
  private readonly doppelt = new Map<number, number>();
  /** Je Leerzeile Anfang und Ende, nach Anfang sortiert; auch ineinander liegende (`\n\n\n`). */
  private leerzeilen: { von: number; bis: number }[] | null = null;

  constructor(
    readonly src: string,
    private readonly maskiert: ReadonlySet<number> = new Set(),
  ) {}

  /** Ist das `$` an `i` maskiert (Rückstrich davor oder in `maskiert`)? Rückstriche zählen ab `ab`. */
  istMaskiert(i: number, ab = 0): boolean {
    return this.maskiert.has(i) || istMaskiert(this.src, i, ab);
  }

  /** Zeichen hinter `i`, wie es dasteht (ein `$` in `maskiert` hat einen Rückstrich vor sich). */
  private nach(i: number): string {
    return this.maskiert.has(i + 1) ? '\\' : (this.src[i + 1] ?? '');
  }

  /** Formel, die mit dem `$` an `i` beginnt, sonst null. */
  an(i: number): FormelStelle | null {
    const { src } = this;
    if (src[i] !== '$') return null;
    if (this.nach(i) === '$') {
      const ende = this.suchen(i + 2, (j) => this.doppelterSchluss(j), this.doppelt);
      if (ende < 0 || !this.hatInhalt(i + 2, ende) || this.hatLeerzeile(i + 2, ende)) return null;
      return { ende: ende + 2, doppelt: true, latexVon: i + 2, latexBis: ende };
    }
    const danach = this.nach(i);
    if (!danach || LEERRAUM.test(danach)) return null;
    const ende = this.suchen(i + 1, (j) => this.einfacherSchluss(j), this.einfach);
    if (ende < 0 || this.hatLeerzeile(i + 1, ende)) return null;
    return { ende: ende + 1, doppelt: false, latexVon: i + 1, latexBis: ende };
  }

  /**
   * Erstes `$` ab `von`, an dem `schluss` entscheidet (Stelle des Schlusses, -1 für Abbruch, null zum Weitersuchen);
   * ein Rückstrich überspringt das Zeichen danach. Ergebnisse je `$` in `gemerkt`.
   */
  private suchen(von: number, schluss: (j: number) => number | null, gemerkt: Map<number, number>): number {
    const besucht: number[] = [];
    let ergebnis = -1;
    for (let j = von; j < this.src.length; j++) {
      const zeichen = this.src[j];
      if (zeichen === '\\') {
        j++;
        continue;
      }
      if (zeichen !== '$') continue;
      const bekannt = gemerkt.get(j);
      if (bekannt !== undefined) {
        ergebnis = bekannt;
        break;
      }
      besucht.push(j);
      if (this.maskiert.has(j)) continue;
      const entschieden = schluss(j);
      if (entschieden !== null) {
        ergebnis = entschieden;
        break;
      }
    }
    for (const j of besucht) gemerkt.set(j, ergebnis);
    return ergebnis;
  }

  /** Schluss einer Formel `$x$` am `$` an `j`: dort, Abbruch vor `$$`, oder weiter (Leerraum davor, Ziffer danach). */
  private einfacherSchluss(j: number): number | null {
    const danach = this.nach(j);
    if (danach === '$') return -1;
    if (LEERRAUM.test(this.src[j - 1] ?? ' ')) return null;
    if (ZIFFER.test(danach)) return null;
    return j;
  }

  /** Schluss einer Formel `$$x$$` am `$` an `j`: dort, wo ein zweites `$` folgt. */
  private doppelterSchluss(j: number): number | null {
    return this.nach(j) === '$' ? j : null;
  }

  /** Steht zwischen `von` und `bis` etwas anderes als Leerraum? */
  private hatInhalt(von: number, bis: number): boolean {
    for (let j = von; j < bis; j++) if (!LEERRAUM.test(this.src[j])) return true;
    return false;
  }

  /** Liegt zwischen `von` und `bis` eine Leerzeile (nach der Pandoc-Regel endet dort jede Formel)? */
  private hatLeerzeile(von: number, bis: number): boolean {
    if (!this.leerzeilen) {
      this.leerzeilen = [];
      for (const treffer of this.src.matchAll(/\n(?=[ \t]*\n)/g)) {
        this.leerzeilen.push({ von: treffer.index, bis: this.src.indexOf('\n', treffer.index + 1) + 1 });
      }
    }
    // Erste Leerzeile ab `von` (binäre Suche); ihr Ende ist das früheste aller späteren: Sie entscheidet.
    let [unten, oben] = [0, this.leerzeilen.length];
    while (unten < oben) {
      const mitte = (unten + oben) >> 1;
      if (this.leerzeilen[mitte].von < von) unten = mitte + 1;
      else oben = mitte;
    }
    return unten < this.leerzeilen.length && this.leerzeilen[unten].bis <= bis;
  }
}

const ZEILENENDE = /[ \t]*(?:\n|$)/y;

/** Endet ab `ende` die Zeile (nur Leerraum bis zum Zeilenwechsel oder zum Ende)? */
function zeileEndet(src: string, ende: number): boolean {
  ZEILENENDE.lastIndex = ende;
  return ZEILENENDE.test(src);
}

/**
 * Formel im Text ab `ab` in der Quelle der Suche (als begänne der Text dort), sonst null. Mit `FORMEL_SCHUTZ` davor nur,
 * wo MarkdownCraft ihn setzt (`SchutzLage`): hinter einer Formel `$x$` vor jeder Formel, am Anfang vor `$$x$$`, hinter dem
 * die Zeile endet; dann steht er in `raw`.
 */
function formelLesenAb(suche: Formelsuche, ab: number, lage: SchutzLage): FormelFund | null {
  const { src } = suche;
  const geschuetzt = src.startsWith(FORMEL_SCHUTZ, ab);
  if (geschuetzt && lage === 'sonst') return null;
  const stelle = suche.an(geschuetzt ? ab + FORMEL_SCHUTZ.length : ab);
  if (!stelle) return null;
  if (geschuetzt && lage === 'amAnfang' && !(stelle.doppelt && zeileEndet(src, stelle.ende))) return null;
  return { raw: src.slice(ab, stelle.ende), latex: src.slice(stelle.latexVon, stelle.latexBis), doppelt: stelle.doppelt };
}

/** Erste Stelle ab `ab` in der Quelle der Suche, an der eine Formel im Text beginnen könnte (samt Schutz davor), sonst -1. */
function formelStartAb(suche: Formelsuche, ab: number): number {
  const { src } = suche;
  for (let i = src.indexOf('$', ab); i >= 0; i = src.indexOf('$', i + 1)) {
    if (suche.istMaskiert(i, ab) || (i > ab && src[i - 1] === '$') || !suche.an(i)) continue;
    const schutz = i - FORMEL_SCHUTZ.length;
    return schutz >= ab && src.startsWith(FORMEL_SCHUTZ, schutz) ? schutz : i;
  }
  return -1;
}

/** Formel im Text am Anfang von `src`, sonst null (`formelLesenAb`). */
export function textFormelLesen(src: string, lage: SchutzLage = 'sonst'): FormelFund | null {
  return formelLesenAb(new Formelsuche(src), 0, lage);
}

/** Erste Stelle in `src`, an der eine Formel im Text beginnen könnte (samt Schutz davor), sonst -1. */
export function textFormelStart(src: string): number {
  return formelStartAb(new Formelsuche(src), 0);
}

/**
 * Formeln für einen Leser, der einen Text von vorn nach hinten liest und an jeder Stelle nach einer Formel am Anfang des
 * Rests (`lesen`) und nach der nächsten im Rest (`start`) fragt (marked: je Lauf über einen Inline-Text). Jeder Rest ist
 * ein Ende des Texts, mit dem der Lauf begann (`stelle`); eine `Formelsuche` über ihn gilt für alle, ihre Ergebnisse je
 * `$` und die Leerzeilen sind so einmal ermittelt. Eine neue Suche je Rest kostete je Formel den ganzen Rest: Das Lesen
 * eines Absatzes mit vielen Formeln wuchs quadratisch.
 * Der zuletzt gefundene Anfang gilt weiter, solange er im Rest liegt; neu gesucht wird, wo das Zeichen vor dem Rest
 * dessen erstes anders lesen ließe als allein (`\` vor `\` oder `$`, `$` vor `$`).
 */
export class FormelLauf {
  private readonly suche: Formelsuche;
  /** Zuletzt gefragte Stelle und der dort gefundene Anfang (-1: keiner). */
  private zuletzt: { ab: number; fund: number } | null = null;

  constructor(readonly text: string) {
    this.suche = new Formelsuche(text);
  }

  /**
   * Stelle, an der `rest` im Text beginnt; null, wo er kein Ende des Texts ist. Verglichen werden die Länge, das letzte
   * Zeichen und der Anfang des Rests: Ein Lauf fragt nur nach Enden seines Texts, den ganzen Rest zu vergleichen wäre
   * quadratisch.
   */
  stelle(rest: string): number | null {
    const ab = this.text.length - rest.length;
    if (ab < 0 || (rest && this.text.at(-1) !== rest.at(-1)) || !this.text.startsWith(rest.slice(0, VERGLEICH_ZEICHEN), ab)) return null;
    return ab;
  }

  /** Formel am Anfang des Rests ab `ab` (wie `textFormelLesen` mit ihm). */
  lesen(ab: number, lage: SchutzLage = 'sonst'): FormelFund | null {
    return formelLesenAb(this.suche, ab, lage);
  }

  /** Nächster Anfang einer Formel im Rest ab `ab`, gezählt ab dort (wie `textFormelStart` mit ihm). */
  start(ab: number): number {
    const z = this.zuletzt;
    const [davor, erstes] = [this.text[ab - 1], this.text[ab]];
    const andersAllein = (davor === '\\' && (erstes === '\\' || erstes === '$')) || (davor === '$' && erstes === '$');
    if (z && !andersAllein && z.ab <= ab && (z.fund < 0 || ab <= z.fund)) return z.fund < 0 ? -1 : z.fund - ab;
    const fund = formelStartAb(this.suche, ab);
    this.zuletzt = { ab, fund };
    return fund < 0 ? -1 : fund - ab;
  }
}

/** Wie viele Zeichen vom Anfang eines Rests `FormelLauf.stelle` vergleicht. */
const VERGLEICH_ZEICHEN = 16;

/** Erstes `$$` ab `von` (für den Formelblock); `\x` wird übersprungen. */
function doppeltesEnde(src: string, von: number): number {
  for (let i = von; i < src.length - 1; i++) {
    if (src[i] === '\\') {
      i++;
      continue;
    }
    if (src[i] === '$' && src[i + 1] === '$') return i;
  }
  return -1;
}

const BLOCK_ANFANG = /^ {0,3}\$\$/;

/** Formelblock am Anfang von `src` (samt abschließendem Zeilenumbruch), sonst null. */
export function blockFormelLesen(src: string): FormelFund | null {
  if (!BLOCK_ANFANG.test(src)) return null;
  const zeilen = src.split('\n');
  const erste = zeilen[0].replace(/^ {0,3}\$\$/, '');
  if (/^[ \t]*$/.test(erste)) return mehrzeiligLesen(zeilen);
  return kompaktLesen(zeilen, erste);
}

function abschlussZeilen(zeilen: string[], bis: number): string {
  const teil = zeilen.slice(0, bis + 1).join('\n');
  return bis + 1 < zeilen.length ? `${teil}\n` : teil;
}

/** `$$` allein, Formelzeilen, `$$` allein. */
function mehrzeiligLesen(zeilen: string[]): FormelFund | null {
  for (let i = 1; i < zeilen.length; i++) {
    if (/^ {0,3}\$\$[ \t]*$/.test(zeilen[i])) {
      return { raw: abschlussZeilen(zeilen, i), latex: zeilen.slice(1, i).join('\n'), doppelt: true };
    }
    if (/^[ \t]*$/.test(zeilen[i])) return null;
  }
  return null;
}

/** `$$x$$` in einer Zeile oder `$$x` ... `y$$` über mehrere Zeilen, danach nur Leerraum. */
function kompaktLesen(zeilen: string[], erste: string): FormelFund | null {
  const teile = [erste];
  for (let i = 0; i < zeilen.length; i++) {
    if (i > 0) {
      if (/^[ \t]*$/.test(zeilen[i])) return null;
      teile.push(zeilen[i]);
    }
    const bisher = teile.join('\n');
    const ende = doppeltesEnde(bisher, 0);
    if (ende < 0) continue;
    if (!/^[ \t]*$/.test(bisher.slice(ende + 2))) return null;
    const latex = bisher.slice(0, ende);
    if (!latex.trim()) return null;
    return { raw: abschlussZeilen(zeilen, i), latex, doppelt: true };
  }
  return null;
}

/*
 * Leerzeilen beenden nach der Pandoc-Regel jede Formel. In LaTeX-Formeln haben sie keine Bedeutung
 * und entfallen beim Schreiben, damit die Formel beim erneuten Lesen eine Formel bleibt.
 */

/** Fasst Leerzeilen innerhalb des LaTeX zu einem Zeilenumbruch zusammen. */
export function leerzeilenZusammenfassen(latex: string): string {
  return latex.replace(/\n(?:[ \t]*\n)+/g, '\n');
}

/** Entfernt alle leeren Zeilen, auch am Anfang und Ende (für den Formelblock). */
export function leereZeilenEntfernen(latex: string): string {
  return latex
    .split('\n')
    .filter((zeile) => zeile.trim() !== '')
    .join('\n');
}

/**
 * Schreibweise einer Formel im Text. Bei `$x$` hebt Leerraum am Rand die Formel auf und entfällt deshalb;
 * leere Formeln entfallen.
 */
export function textFormelSchreiben(latex: string, doppelt: boolean): string {
  const sauber = leerzeilenZusammenfassen(latex);
  if (!sauber.trim()) return '';
  return doppelt ? `$$${sauber}$$` : `$${sauber.trim()}$`;
}

export function blockFormelSchreiben(latex: string): string {
  const sauber = leereZeilenEntfernen(latex);
  return sauber ? `$$\n${sauber}\n$$` : '$$\n$$';
}

/**
 * Maskiert Dollarzeichen in normalem Text, die beim erneuten Lesen eine Formel öffnen würden.
 * Für die Markdown-Brücke gedacht (Textknoten), damit `\$x\$` nicht zur Formel wird.
 */
export function dollarMaskieren(text: string): string {
  if (!text.includes('$')) return text;
  const suche = new Formelsuche(text);
  let ergebnis = '';
  let bis = 0;
  for (let i = text.indexOf('$'); i >= 0; i = text.indexOf('$', i + 1)) {
    if (suche.istMaskiert(i) || !suche.an(i)) continue;
    ergebnis += `${text.slice(bis, i)}\\`;
    bis = i;
  }
  return ergebnis + text.slice(bis);
}
