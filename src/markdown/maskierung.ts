/**
 * Maskierung im Fließtext (docs/FORMAT.md, "Maskierung"):
 * - Schreibweisen des MarkdownCraft-Dialekts. Tiptap maskiert nur die Zeichen von CommonMark (`\`, `` ` ``, `*`, `_`, `[`,
 *   `]`, `~`). Wörtliches `^x^`, `==x==` oder `$x$` in einem Textknoten würde beim nächsten Laden zu Hochstellung,
 *   Markierung oder Formel. Hier bekommen genau diese Stellen einen Rückstrich; anderer Text bleibt unberührt.
 * - `&` und `<` als Zeichenreferenz nur, wo sonst eine Referenz, HTML oder ein Autolink entstünde (*   src/markdown/htmlzeichen.ts); Tiptap schriebe jedes `&`, `<` und `>` so.
 * - Eine Ziffer direkt hinter einer Formel als Zeichenreferenz (`$x$&#49;`): Vor einer Ziffer endete die Formel nach der
 *   Pandoc-Regel nicht, `$x$1` wäre Text (`zifferNachFormel`).
 * - `$` mit Rückstrich, wo es mit dem Umfeld des Textknotens eine Formel bildete oder eine verschöbe (*   src/markdown/umfeld.ts): Was vor und hinter dem Knoten steht, entscheidet mit.
 * - Zeilenanfang von Absätzen und Text von Überschriften: was dort einen anderen Block begänne.
 */
import type { JSONContent } from '@tiptap/core';
import type { MarkdownManager } from '@tiptap/markdown';
import { blockFormelLesen, dollarMaskieren, FORMEL_SCHUTZ, textFormelLesen } from '../integration/formel/pandoc';
import { findeHochgestellt, istMarkierungsAnfang } from './dialekt';
import { htmlZeichenMaskieren, type TextLage } from './htmlzeichen';
import { brauchtSchutz, ZEILENANFANG_SCHUTZ } from './notiz';
import { dialektStreng, dollarImUmfeld, folgtAufFormel, lage, letzterImBlock, vorgaenger, type DollarSicht } from './umfeld';

function istMaskiert(text: string, stelle: number): boolean {
  let anzahl = 0;
  for (let i = stelle - 1; i >= 0 && text[i] === '\\'; i--) anzahl++;
  return anzahl % 2 === 1;
}

/** Maskiert jedes `^`, das eine Hochstellung öffnen würde. */
function hochstellungMaskieren(text: string): string {
  let ergebnis = '';
  for (let i = 0; i < text.length; i++) {
    const oeffnet = text[i] === '^' && !istMaskiert(text, i) && findeHochgestellt(text.slice(i)) !== null;
    ergebnis += oeffnet ? '\\^' : text[i];
  }
  return ergebnis;
}

/** Maskiert jedes `==`, das eine Markierung öffnen würde (beide Zeichen, sonst bliebe `==` dahinter wirksam). */
function markierungMaskieren(text: string): string {
  let ergebnis = '';
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '=' && !istMaskiert(text, i) && istMarkierungsAnfang(text.slice(i))) {
      ergebnis += '\\=\\=';
      i++;
      continue;
    }
    ergebnis += text[i];
  }
  return ergebnis;
}

/** Name der Marke, die als `==x==` steht (Tiptap-Markierung, src/editor/erweiterungen/basis/text.ts). */
const MARKIERUNG_MARKE = 'highlight';

/**
 * Text in einer Markierung (`==x==`), schon maskiert: Ein `=` am Rand oder neben einem weiteren `=` beendete die
 * Markierung zu früh oder gehörte zu ihren Zeichen (`==A===`, `==A==B==`) und bekommt einen Rückstrich; ein einzelnes
 * `=` in der Mitte bleibt, wie es ist (FORMAT.md, "Text"). Der Rand des Textknotens gilt als Rand der Markierung, auch
 * wenn sie weiterläuft; `\=` ist dort immer richtig.
 */
function markierungsInhaltMaskieren(text: string): string {
  const stuecke = text.match(/\\[\s\S]|[\s\S]/g) ?? [];
  return stuecke
    .map((stueck, i) => {
      if (stueck !== '=') return stueck;
      const amRand = i === 0 || i === stuecke.length - 1;
      return amRand || stuecke[i - 1] === '=' || stuecke[i + 1] === '=' ? '\\=' : stueck;
    })
    .join('');
}

/** Maskiert jedes `^`, `~` und `=`, das noch keinen Rückstrich hat (`dialektStreng`). */
function dialektZeichenMaskieren(text: string): string {
  let ergebnis = '';
  for (let i = 0; i < text.length; i++) ergebnis += '^~='.includes(text[i]) && !istMaskiert(text, i) ? `\\${text[i]}` : text[i];
  return ergebnis;
}

/** Maskiert Text, der schon nach CommonMark maskiert ist, zusätzlich für den Dialekt. */
export function dialektMaskieren(text: string): string {
  return dollarMaskieren(markierungMaskieren(hochstellungMaskieren(text)));
}

/** Ausschnitt des MarkdownManagers, der Textknoten maskiert (in Tiptap nicht öffentlich typisiert). */
interface MaskierenderManager {
  escapeMarkdownSyntax(text: string): string;
  encodeTextForMarkdown(text: string, knoten: JSONContent, eltern?: JSONContent): string;
  /** Knoten und Marken, deren Text wörtlich bleibt (Code). */
  codeTypes: ReadonlySet<string>;
}

/** Text im Code (Codeblock oder Code-Marke) bleibt wörtlich, wie bei Tiptap. */
function imCode(codeArten: ReadonlySet<string>, knoten: JSONContent, eltern?: JSONContent): boolean {
  if (eltern?.type && codeArten.has(eltern.type)) return true;
  return (knoten.marks ?? []).some((m) => codeArten.has(m.type));
}

/**
 * Endet mit dem Text sein Absatz oder seine Überschrift (letzter Knoten, ohne Auszeichnung)? Dann folgt in der Zeile
 * kein Markdown mehr, das eine im Text begonnene Form (`<a b`) vollenden könnte. Sonst (ausgezeichnet, weitere Knoten,
 * anderer Elternknoten) bleibt das Ende offen. Der Knoten zählt an seiner Stelle im Umfeld (`lage`).
 */
function endetBlock(knoten: JSONContent, eltern?: JSONContent): boolean {
  const block = eltern?.type === 'paragraph' || eltern?.type === 'heading';
  return block && !lage(knoten).marks?.length && letzterImBlock(knoten, eltern);
}

/** Marke eines Links und Schreibweise einer nackten Adresse (src/editor/erweiterungen/basis/links.ts). */
const LINK_MARKE = 'link';
const NACKTE_ADRESSE = 'nackt';

const istNackteAdresse = (k?: JSONContent) => (k?.marks ?? []).some((m) => m.type === LINK_MARKE && m.attrs?.schreibweise === NACKTE_ADRESSE);

/** Steht der Text (auch ausgezeichnet) direkt hinter einer nackten Adresse (`https://beispiel.de`)? */
function folgtAufAdresse(knoten: JSONContent, eltern?: JSONContent): boolean {
  if (istNackteAdresse(lage(knoten))) return false;
  return istNackteAdresse(vorgaenger(knoten, eltern));
}

/**
 * Eine Ziffer am Anfang als Zeichenreferenz (`&#49;`), wo der Text auf eine Formel folgt (`folgtAufFormel` in
 * src/markdown/umfeld.ts): Vor einer Ziffer endet eine Formel nach der Pandoc-Regel nicht (`$x$1` ist Text, `$x$&#49;`
 * eine Formel und `1`), und ein Begrenzer, der hinter der Formel schließt, wirkt vor ihr nicht (`**$x$**1`).
 */
function zifferNachFormel(markdown: string, nachFormel: boolean): string {
  return nachFormel && /^[0-9]/.test(markdown) ? `&#${markdown.charCodeAt(0)};${markdown.slice(1)}` : markdown;
}

/** Lage eines Textknotens für `htmlZeichenMaskieren`. */
function textLage(knoten: JSONContent, eltern?: JSONContent): TextLage {
  return { offenesEnde: !endetBlock(knoten, eltern), nachAdresse: folgtAufAdresse(knoten, eltern) };
}

/**
 * Eigene Kodierung für bestimmte Textknoten (etwa den Text eines `[[Wiki]]`-Links, der nur `\`, `[`, `]` und im
 * Ziel `|` maskiert); null heißt: übliche Maskierung.
 */
export type EigeneKodierung = (text: string, knoten: JSONContent) => string | null;

const ergaenzt = new WeakSet<MarkdownManager>();

/**
 * Setzt die Maskierung von MarkdownCraft in den Manager: Rückstriche nach CommonMark und Dialekt, `&` und `<` nur, wo nötig
 * (Tiptap schriebe jedes `&`, `<`, `>` als Zeichenreferenz); Code bleibt wörtlich. Text, für den `eigene` eine
 * Kodierung liefert, bekommt genau diese. Mehrfacher Aufruf mit demselben Manager wirkt nur einmal. Ohne die erwarteten
 * Teile (andere Tiptap-Version) bleibt der Manager unverändert; die Rundlauftests in `markdown-rundlauf` fallen dann auf.
 */
export function dialektMaskierungEinsetzen(manager: MarkdownManager, eigene?: EigeneKodierung): void {
  if (ergaenzt.has(manager)) return;
  const ziel = manager as unknown as MaskierenderManager;
  if (typeof ziel.escapeMarkdownSyntax !== 'function' || typeof ziel.encodeTextForMarkdown !== 'function') return;
  if (!(ziel.codeTypes instanceof Set)) return;
  const commonMark = ziel.escapeMarkdownSyntax.bind(manager);
  ziel.escapeMarkdownSyntax = (text) => dialektMaskieren(commonMark(text));
  // Wie Geschwister ohne diese Maskierung im Umfeld stehen: Code wörtlich in Backticks, eigens kodierter Text wörtlich.
  const sicht: DollarSicht = (k) => {
    if (k.type !== 'text') return null;
    if (imCode(ziel.codeTypes, k)) return { bild: `\`${k.text ?? ''}\``, maskierbar: false };
    const eigen = eigene?.(k.text ?? '', k);
    return eigen !== null && eigen !== undefined ? { bild: eigen, maskierbar: false } : null;
  };
  ziel.encodeTextForMarkdown = (text, knoten, eltern) => {
    const eigen = eigene?.(text, knoten);
    if (eigen !== null && eigen !== undefined) return eigen;
    if (imCode(ziel.codeTypes, knoten, eltern)) return text;
    const dialekt = dialektStreng(eltern) ? dialektZeichenMaskieren(ziel.escapeMarkdownSyntax(text)) : ziel.escapeMarkdownSyntax(text);
    const maskiert = dollarImUmfeld(dialekt, knoten, eltern, sicht);
    const kodiert = htmlZeichenMaskieren(maskiert, textLage(knoten, eltern));
    const markiert = (lage(knoten).marks ?? []).some((m) => m.type === MARKIERUNG_MARKE) ? markierungsInhaltMaskieren(kodiert) : kodiert;
    return zifferNachFormel(markiert, folgtAufFormel(knoten, eltern));
  };
  ergaenzt.add(manager);
}

// ---------- Zeilenanfang ----------

/**
 * Leerraum am Zeilenanfang: CommonMark entfernt ihn im Absatz, ab 4 Leerzeichen (oder einem Tabulator) wird die erste
 * Zeile ein Codeblock, und vor einem Blockzeichen (`  # x`) zählt er nicht. Das erste Zeichen steht deshalb als
 * Zeichenreferenz (`&#32;`, `&#9;`), wie Tiptap es für ausgezeichnete Absätze schon tut; der Leser macht wieder Text daraus.
 */
function leerraumAmAnfang(zeile: string): string {
  return `&#${zeile.charCodeAt(0)};${zeile.slice(1)}`;
}

/** Marken einer Aufzählung (`-`, `+`, `*`), allein oder mit Leerraum dahinter. */
const AUFZAEHLUNG = /^[-+*](?=[ \t]|$)/;
/** ATX-Überschrift `#` bis `######`. */
const UEBERSCHRIFT = /^#{1,6}(?=[ \t]|$)/;
/** Trennlinie aus `-`, `*` oder `_` (mindestens drei, Leerraum dazwischen erlaubt). */
const TRENNLINIE = /^([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
/** Unterstreichung einer Setext-Überschrift; macht die Zeile davor zur Überschrift. */
const UNTERSTREICHUNG = /^(?:=+|-+)[ \t]*$/;
/** Trennzeile einer GFM-Tabelle mit `|` oder `:` (reine Striche fängt die Unterstreichung). */
const TABELLENTRENNER = /^(?=[^\n]*[|:])\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;
/**
 * Nummer einer Liste. In einer Folgezeile unterbricht für CommonMark nur eine Liste ab 1 den Absatz, im Inneren eines
 * Listenpunkts liest marked aber jede Nummer als neue Liste; daher gilt die Regel für jede Zeile.
 */
const NUMMER = /^(\d{1,9})([.)])(?=[ \t]|$)/;
/** Zaun eines Behälters (`:::details`); er unterbricht einen Absatz, gilt also in jeder Zeile. */
const BEHAELTER_ZAUN = /^:{3,}/;
/**
 * Erklärung einer Definitionsliste (`: x`): Folgt sie auf bis zu drei Zeilen, liest MarkdownCraft den Block als
 * Definitionsliste (Rohblock, src/editor/erweiterungen/basis/rohblock.ts), CommonMark nicht. Gilt in jeder Folgezeile.
 */
const ERKLAERUNG = /^:[ \t]/;
/** Zitat (auch eine Hinweisbox `> [!typ]`); es unterbricht einen Absatz, gilt also in jeder Zeile. */
const ZITAT = /^>/;

/** Leerraum als Zeichenreferenzen; so bleibt er auch dort Text, wo CommonMark Leerraum entfernt. */
function leerraumAlsText(leerraum: string): string {
  return leerraum.replace(/[ \t]/g, (z) => `&#${z.charCodeAt(0)};`);
}

/**
 * Maskiert eine Zeile eines Absatzes, die CommonMark oder MarkdownCraft sonst als anderen Block läse. `erste`: die erste
 * Zeile des Absatzes (dort beginnt ein Block); sonst eine Folgezeile nach einem Zeilenumbruch (dort zählen nur Blöcke,
 * die einen Absatz unterbrechen, dazu Unterstreichung, Tabellentrenner und die Erklärung einer Definitionsliste).
 * Den Zeilenumbruch selbst (`\` am Ende) enthält `zeile` nicht. Zeichen, die Tiptap ohnehin maskiert (`` ` ``, `~`,
 * `*`, `_`, `[`, `\`), brauchen hier nichts, ebenso `<` vor einem HTML-Block (`&lt;div`, src/markdown/htmlzeichen.ts).
 * `>` steht im Text wörtlich und begänne hier ein Zitat.
 */
function zeileMaskieren(zeile: string, erste: boolean, weich = false): string {
  // Eine Zeile nur aus Leerraum beendete den Absatz oder entfiele am Ende; ihr Leerraum bleibt als Zeichenreferenz.
  // Nach einem weichen Zeilenwechsel (aus der Datei) bleibt er, wie er gelesen wurde.
  if (/^[ \t]/.test(zeile)) return weich ? zeile : zeile.trim() ? leerraumAmAnfang(zeile) : leerraumAlsText(zeile);
  const maskiert = rueckstrichAmAnfang(zeile, erste);
  if (maskiert !== zeile) return maskiert;
  // Eine Notiz am Zeilenanfang (Spanne, Kommentar) begänne einen HTML-Block.
  if (brauchtSchutz(zeile)) return ZEILENANFANG_SCHUTZ + zeile;
  return zeile;
}

/** Der Rückstrich vor einem Blockzeichen am Anfang einer Zeile (`\#`, `\-`, `1\.`, `\>` ...); sonst die Zeile, wie sie ist. */
function rueckstrichAmAnfang(zeile: string, erste: boolean): string {
  if (UEBERSCHRIFT.test(zeile) || AUFZAEHLUNG.test(zeile) || TRENNLINIE.test(zeile) || UNTERSTREICHUNG.test(zeile)) return `\\${zeile}`;
  if (ZITAT.test(zeile)) return `\\${zeile}`;
  const nummer = NUMMER.exec(zeile);
  if (nummer) return `${nummer[1]}\\${zeile.slice(nummer[1].length)}`;
  if (TABELLENTRENNER.test(zeile) || BEHAELTER_ZAUN.test(zeile)) return `\\${zeile}`;
  if (!erste && ERKLAERUNG.test(zeile)) return `\\${zeile}`;
  return zeile;
}

/**
 * Inline-Markdown mit Zeilen, wie es im Absatz steht, für das Probelesen (src/markdown/umfeld.ts): Jede Folgezeile
 * bekommt den Rückstrich, den `absatzMaskieren` ihr gibt. Erst damit liest der Leser dasselbe wie später aus der Datei;
 * ohne `\>` hielte er etwa `<=b` bis zum `>` der nächsten Zeile für einen HTML-Tag (Gegenprüfung).
 * Zeichenreferenzen (Leerraum, Schutz einer Notiz) setzt es nicht: Sie lesen sich als dieselben Zeichen bzw. nimmt der
 * Leser des Absatzes mit.
 */
export function folgezeilenWieGeschrieben(markdown: string): string {
  if (!markdown.includes('\n')) return markdown;
  return umbruchZeilen(markdown)
    .map((zeile, i) => zeile.split('\n').map((teil, j) => (i === 0 && j === 0 ? teil : rueckstrichAmAnfang(teil, false))).join('\n'))
    .join(ZEILENUMBRUCH);
}

/** Zeilenumbruch, wie MarkdownCraft ihn schreibt: Rückstrich am Zeilenende. */
export const ZEILENUMBRUCH = '\\\n';

/** Harte Umbrüche am Ende eines Absatzes (`\` und Zeilenende). */
const UMBRUECHE_AM_ENDE = /(?:\\\n)+$/;

/**
 * Markdown eines Absatzes (Zeilen getrennt durch harte Umbrüche `\`) so, dass er beim nächsten Laden derselbe Absatz
 * ist: jede Zeile, die mit einem Blockzeichen beginnt, bekommt die knappste Maskierung nach CommonMark (`\#`, `\-`,
 * `1\.`, `\---`, `\===`, `\:::`, `\>`, `\: x` in einer Folgezeile, `&#32;`), eine Zeile mit einer Notiz vorn den Schutz
 * `&#8288;`. Text ohne solche Zeilen bleibt Zeichen für Zeichen, wie er ist.
 *
 * Unterstreichung (`===`, `---`) und Tabellentrenner (`| --- |`) gelten auch in der ersten Zeile: In einer Hinweisbox
 * folgt der erste Absatz für CommonMark direkt auf die Kopfzeile `[!typ]` und machte sie sonst zur Überschrift bzw. zum
 * Kopf einer Tabelle.
 *
 * Umbrüche am Ende des Absatzes entfallen: Dort gälte in CommonMark keine Schreibweise ohne HTML, und `\` am
 * Ende eines Absatzes ist ein Zeichen. Ein Absatz nur aus Umbrüchen entfällt wie ein leerer Absatz.
 *
 * Ein weicher Zeilenwechsel (einfaches Zeilenende, wie es eine Datei aus einem anderen Programm mitbringt) beginnt
 * ebenso eine Zeile: Auch dahinter wird maskiert, sonst wäre `\>` dort beim nächsten Laden ein Zitat.
 */
export function absatzMaskieren(markdown: string): string {
  const ende = UMBRUECHE_AM_ENDE.exec(markdown);
  const rumpf = ende ? markdown.slice(0, ende.index) : markdown;
  if (!rumpf) return '';
  return umbruchZeilen(formelblockMaskieren(rumpf))
    .map((zeile, i) =>
      zeile
        .split('\n')
        .map((teil, j) => zeileMaskieren(teil, i === 0 && j === 0, j > 0))
        .join('\n'),
    )
    .join(ZEILENUMBRUCH);
}

/**
 * Anfang eines Absatzes, den der Leser als Formelblock läse (`$$` am Anfang). Ob er das tut, entscheidet sein
 * Leser am ganzen Absatz (`blockFormelLesen`): `$$x$$ und` ist kein Block und bleibt, wie es ist. Sonst bekommt das
 * `$$` einen Rückstrich, wo es Text ist (`\$$`); wo es eine Formel im Text beginnt (`$$x$$` allein im Absatz), steht
 * davor `&#8288;` (`FORMEL_SCHUTZ`), das ihr Leser mit ihr nimmt, mit einem Rückstrich wäre sie Text. Text, der eine
 * Formel öffnete, hat schon seinen Rückstrich (src/markdown/umfeld.ts), ein `$$`, das eine liest, ist also eine. Der
 * Formelblock unterbricht keinen Absatz und gilt nur am Anfang.
 */
function formelblockMaskieren(rumpf: string): string {
  if (!rumpf.startsWith('$$') || !blockFormelLesen(rumpf)) return rumpf;
  return textFormelLesen(rumpf) ? FORMEL_SCHUTZ + rumpf : `\\${rumpf}`;
}

/**
 * Zerlegt Markdown an den Zeilenumbrüchen (`\` am Zeilenende). Ein Rückstrich zählt nur, wenn er selbst nicht maskiert
 * ist (`a\\` ist ein Zeichen und kein Umbruch). Andere Zeilenwechsel bleiben in ihrer Zeile.
 */
function umbruchZeilen(markdown: string): string[] {
  const zeilen: string[] = [];
  let anfang = 0;
  for (let i = 0; i < markdown.length; i++) {
    if (markdown[i] !== '\\') continue;
    if (markdown[i + 1] === '\n') {
      zeilen.push(markdown.slice(anfang, i));
      anfang = i + 2;
      i++;
    } else {
      i++;
    }
  }
  zeilen.push(markdown.slice(anfang));
  return zeilen;
}

/**
 * Markdown im Text als eine Zeile (Überschrift, Titel eines Aufklappers): Zeilenumbrüche und Zeilenwechsel werden je
 * ein Leerzeichen (eine Überschrift ist eine Zeile).
 */
export function einzeiligSchreiben(markdown: string): string {
  return umbruchZeilen(markdown)
    .join(' ')
    .replace(/[ \t]*\n[ \t]*/g, ' ');
}

/**
 * Text einer ATX-Überschrift (`## Text`) oder eines Titels in einer Zaunzeile: Leerraum am Anfang entfiele, Rauten am
 * Ende nach einem Leerzeichen (`C #`) wären die schließende Folge der Überschrift, und eine Überschrift endet mit der
 * Zeile. Leerraum und Rauten werden maskiert, ein harter Umbruch wird ein Leerzeichen; sonst bleibt der Text, wie er
 * ist.
 */
export function ueberschriftMaskieren(inhalt: string): string {
  const zeile = einzeiligSchreiben(inhalt);
  const vorne = /^[ \t]/.test(zeile) ? leerraumAmAnfang(zeile) : zeile;
  return vorne.replace(/(^|[ \t])(#+[ \t]*)$/, '$1\\$2');
}

/**
 * Titel eines Aufklappers in seiner Zaunzeile, wenn er keine Überschrift ist (FORMAT.md, "Aufklapper"): eine Zeile,
 * Leerraum am Rand als Zeichenreferenz, `#` am Anfang als `\#` (sonst wäre er eine Überschrift).
 */
export function zaunTitelMaskieren(inhalt: string): string {
  const zeile = einzeiligSchreiben(inhalt);
  const vorne = /^[ \t]/.test(zeile) ? leerraumAmAnfang(zeile) : zeile;
  const rand = vorne.replace(/[ \t]$/, (z) => `&#${z.charCodeAt(0)};`);
  return rand.startsWith('#') ? `\\${rand}` : rand;
}
