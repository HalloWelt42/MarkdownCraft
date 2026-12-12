/**
 * Eigene Sprechweisen für Formeln (je Sprache aus dem Katalog), dort, wo die Sprachregeln (speech-rule-engine 4.1.5,
 * ClearSpeak) das MathML von KaTeX nicht treffen. Sie schreiben das MathML vor dem Vorlesen um: die Teile, die
 * gesprochen werden sollen, als `<mtext>`, den Rest lesen die Sprachregeln wie gewohnt.
 *
 * Warum nicht die Regeln der Sprachregeln selbst: Den Binomialkoeffizienten lesen sie nur mit der Vorliebe
 * `Matrix_Combinatoric` als "n über k" (sonst als Spaltenmatrix) und ohne Klammern um zusammengesetzte Teile;
 * ihre Regeln für Strecke und Periode greifen in 4.1.5 gar nicht (auch englisch nicht), den Strich von `\bar`
 * (U+02C9) kennen sie nicht, den von `\overline` (U+203E) lesen sie als "Überschrift"; "quer" kennen sie nicht,
 * die Vorliebe `Bar_Conjugate` liest jeden Strich als komplexe Konjugation.
 *
 * Übliche deutsche Sprechweisen (Lehrbücher und Formelsammlungen; DIN 1302 nennt Zeichen und Bedeutung):
 * - Binomialkoeffizient: "n über k".
 * - Überstrich (`\overline`, `\bar`) je nach Inhalt:
 *   - zwei Punkte (Großbuchstaben, auch mit Index oder Strich wie A_1, A'): "Strecke A B",
 *   - Ziffern nach dem Dezimalzeichen: "0 Komma Periode 3",
 *   - ein einzelnes Zeichen (Mittelwert, konjugiert komplexe Zahl, Gegenereignis, Komplement): "x quer",
 *   - ein zusammengesetzter Ausdruck: "Klammer auf A Vereinigung B Klammer zu quer" (so lesen die Sprachregeln
 *     auch "Klammer auf n minus 1 Klammer zu Fakultät").
 * Zusammengesetzte Teile des Binomialkoeffizienten stehen ebenso in Klammern, der ganze Binomialkoeffizient dann,
 * wenn sonst ein Wort ihn zerreißt: nach Summe oder Produkt ("bis n über Klammer auf n über k Klammer zu"), mit
 * Hochzahl oder Index ("Klammer auf n über k Klammer zu hoch 2") und als Faktor ohne Malzeichen, sonst hieße
 * `\binom{n}{k} p^k` "n über k p hoch k" und `2\binom{n}{k}` "2 n über k" ("Klammer auf n über k Klammer zu p hoch k").
 */

import { SPRECHWEISE_TEXTE } from '../../texte/formel-werkstatt';

/**
 * Platzhalter für die Teile der Formel in den Sprechweisen (`SPRECHWEISE_TEXTE`): Die Vorlage der Sprache legt Wörter
 * und Reihenfolge fest ("x quer", "x bar"), an den Marken stehen die Teile aus dem MathML.
 */
const MARKEN = ['\uE000', '\uE001'] as const;

/** Striche über einem Ausdruck: Makron, Modifikator-Makron (`\bar`), Überstrich (`\overline`), kombinierend. */
const UEBERSTRICH = /^[¯ˉ‾̅]$/;
const DEZIMALZEICHEN = /[.,]$/;
const SKRIPTE = new Set(['msub', 'msup', 'msubsup']);
const GRENZEN = new Set([...SKRIPTE, 'munder', 'mover', 'munderover']);
/** Große Operatoren, die die Sprachregeln mit "über" an ihren Inhalt anschließen. */
const GROSSE_OPERATOREN = /^[\u2211\u220f\u2210\u22c3\u22c2\u222b-\u2233]$/;
/** Elemente, deren Kinder eine Reihe bilden; bei den übrigen (Bruch, Index, Wurzel mit Grad) hat jedes Kind seine Rolle. */
const REIHEN = new Set(['math', 'semantics', 'mrow', 'mstyle', 'mpadded', 'mphantom', 'menclose', 'msqrt', 'mtd']);
/** Was in einer Reihe nicht zählt: Abstände und die Annotation mit dem Quelltext. */
const STILL = new Set(['mspace', 'annotation', 'annotation-xml']);

const kinder = (e: Element): Element[] => [...e.children];
const text = (e: Element | null | undefined): string => e?.textContent?.trim() ?? '';

/** Ein `<mrow>` mit genau einem Kind steht für dieses Kind. */
function kern(e: Element): Element {
  return e.localName === 'mrow' && e.children.length === 1 ? kern(e.children[0]) : e;
}

/** Einfach ist ein einzelnes Zeichen oder eine Zahl, auch mit Index oder Hochzahl; das liest sich ohne Klammern. */
function einfach(e: Element): boolean {
  const k = kern(e);
  if (['mi', 'mn', 'mtext'].includes(k.localName)) return true;
  return SKRIPTE.has(k.localName) && k.children.length > 0 && einfach(k.children[0]);
}

/** Ein Punkt der Geometrie: ein Großbuchstabe, auch mit Index oder Strich. */
function punkt(e: Element): boolean {
  const k = kern(e);
  if (k.localName === 'mi') return /^[A-Z]$/.test(text(k));
  return SKRIPTE.has(k.localName) && k.children.length > 0 && punkt(k.children[0]);
}

/** Steht der Ausdruck als Inhalt hinter einem großen Operator (Summe, Produkt, Integral)? */
function nachGrossemOperator(e: Element): boolean {
  let vorher = e.previousElementSibling;
  while (vorher && GRENZEN.has(vorher.localName)) vorher = vorher.children[0] ?? null;
  return vorher?.localName === 'mo' && GROSSE_OPERATOREN.test(text(vorher));
}

function nachbar(e: Element, richtung: 'vorher' | 'nachher'): Element | null {
  let n = richtung === 'vorher' ? e.previousElementSibling : e.nextElementSibling;
  while (n && STILL.has(n.localName)) n = richtung === 'vorher' ? n.previousElementSibling : n.nextElementSibling;
  return n;
}

/**
 * Steht der Ausdruck als Faktor ohne Malzeichen in einer Reihe (`2\binom{n}{k}`, `\binom{n}{k} p^k`,
 * `\binom{n}{k}(1-p)`, `\binom{n}{k}!`)? Ein Nachbar zählt als Faktor, wenn er kein Operator ist, außer einer
 * Klammer, die den Faktor davor schließt oder den danach öffnet, und dem Ausrufezeichen danach.
 */
function alsFaktor(e: Element): boolean {
  if (!e.parentElement || !REIHEN.has(e.parentElement.localName)) return false;
  const vorher = nachbar(e, 'vorher');
  const nachher = nachbar(e, 'nachher');
  const faktorVorher = !!vorher && (vorher.localName !== 'mo' || /^[)\]]$/.test(text(vorher)));
  const faktorNachher = !!nachher && (nachher.localName !== 'mo' || /^[([!]$/.test(text(nachher)));
  return faktorVorher || faktorNachher;
}

/** Ist der Ausdruck Grundlage einer Hochzahl oder eines Index? */
function mitSkript(e: Element): boolean {
  const eltern = e.parentElement;
  return !!eltern && SKRIPTE.has(eltern.localName) && eltern.children[0] === e;
}

/** Folgt der Ausdruck auf ein Dezimalzeichen (`0,\overline{3}` oder `0{,}1\overline{6}`)? */
function nachDezimalzeichen(e: Element): boolean {
  const vorher = e.previousElementSibling;
  if (!vorher) return false;
  if (DEZIMALZEICHEN.test(text(vorher)) || (vorher.localName === 'mn' && /[.,]/.test(text(vorher)))) return true;
  return vorher.localName === 'mn' && DEZIMALZEICHEN.test(text(vorher.previousElementSibling));
}

class Umschreiber {
  constructor(private readonly dok: Document) {}

  private element(name: string, inhalt: (Element | string)[] = []): Element {
    const e = this.dok.createElementNS(this.dok.documentElement.namespaceURI, name);
    for (const teil of inhalt) e.append(typeof teil === 'string' ? this.dok.createTextNode(teil) : teil);
    return e;
  }

  private wort(w: string): Element {
    return this.element('mtext', [w]);
  }

  /** Eine Sprechweise: die Wörter der Vorlage als `<mtext>`, an den Marken die Teile (je Marke eine Folge). */
  private sprechen(vorlage: string, ...teile: Element[][]): Element[] {
    return vorlage.split(/([\uE000\uE001])/).flatMap((stueck) => {
      const i = MARKEN.indexOf(stueck as (typeof MARKEN)[number]);
      if (i >= 0) return teile[i] ?? [];
      return stueck.trim() ? [this.wort(stueck.trim())] : [];
    });
  }

  /** Gesprochene Klammern um eine Folge. */
  private klammer(teile: Element[]): Element[] {
    return this.sprechen(SPRECHWEISE_TEXTE.klammer(MARKEN[0]), teile);
  }

  /** Einfache Teile bleiben, zusammengesetzte kommen in gesprochene Klammern. */
  private geklammert(e: Element): Element[] {
    return einfach(e) ? [e] : this.klammer([e]);
  }

  /** `\binom{n}{k}`: KaTeX schreibt `<mrow><mo>(</mo><mfrac linethickness="0px">…</mfrac><mo>)</mo></mrow>`. */
  private binom(e: Element): Element | null {
    const [auf, bruch, zu] = kinder(e);
    if (e.localName !== 'mrow' || e.children.length !== 3 || text(auf) !== '(' || text(zu) !== ')') return null;
    if (bruch.localName !== 'mfrac' || bruch.children.length !== 2) return null;
    if (Number.parseFloat(bruch.getAttribute('linethickness') ?? '') !== 0) return null;
    const [oben, unten] = kinder(bruch);
    const gesprochen = this.sprechen(SPRECHWEISE_TEXTE.ueber(MARKEN[0], MARKEN[1]), this.geklammert(oben), this.geklammert(unten));
    if (!nachGrossemOperator(e) && !mitSkript(e) && !alsFaktor(e)) return this.element('mrow', gesprochen);
    return this.element('mrow', this.klammer(gesprochen));
  }

  /** `\overline{…}` und `\bar{…}`: `<mover>` mit einem Strich als zweitem Kind. */
  private ueberstrich(e: Element): Element | null {
    if (e.localName !== 'mover' || e.children.length !== 2 || !UEBERSTRICH.test(text(e.children[1]))) return null;
    const inhalt = e.children[0];
    const teile = kinder(kern(inhalt));
    if (kern(inhalt).localName === 'mrow' && teile.length === 2 && teile.every(punkt)) {
      return this.element('mrow', this.sprechen(SPRECHWEISE_TEXTE.strecke(MARKEN[0]), [inhalt]));
    }
    if (kern(inhalt).localName === 'mn' && nachDezimalzeichen(e)) return this.element('mrow', this.sprechen(SPRECHWEISE_TEXTE.periode(MARKEN[0]), [inhalt]));
    return this.element('mrow', this.sprechen(SPRECHWEISE_TEXTE.quer(MARKEN[0]), this.geklammert(inhalt)));
  }

  /** Von innen nach außen, damit ein Strich über einem Binomialkoeffizienten dessen Sprechweise schon sieht. */
  umschreiben(e: Element): void {
    for (const kind of kinder(e)) this.umschreiben(kind);
    if (e.localName === 'annotation' || e.localName === 'annotation-xml') return;
    const neu = this.binom(e) ?? this.ueberstrich(e);
    if (neu) e.replaceWith(neu);
  }
}

/** MathML mit den eigenen Sprechweisen; unlesbares MathML bleibt, wie es ist. */
export function sprechweisenAnwenden(mathml: string): string {
  const dok = new DOMParser().parseFromString(mathml, 'application/xml');
  if (dok.getElementsByTagName('parsererror').length) return mathml;
  new Umschreiber(dok).umschreiben(dok.documentElement);
  return new XMLSerializer().serializeToString(dok);
}
