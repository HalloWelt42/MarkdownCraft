/**
 * `&` und `<` im Fließtext (docs/FORMAT.md, "Maskierung"): Sie stehen als Zeichenreferenz (`&amp;`, `&lt;`)
 * nur dort, wo CommonMark oder MarkdownCraft sonst etwas anderes läse, sonst wörtlich. `>` bleibt im Fließtext wörtlich;
 * am Zeilenanfang eines Absatzes maskiert ihn `absatzMaskieren` (src/markdown/maskierung.ts) als Zitat.
 *
 * - `&` vor einer gültigen Zeichenreferenz (`&amp;`, `&copy;`, `&#8288;`, `&#x41;`) wird `&amp;`.
 * - `<` vor einer Form, die ein Leser als HTML oder Autolink nimmt, wird `&lt;`: Tag, Endtag, Kommentar (`<!--`, auch
 *   ohne Ende, so bleiben die Notizen `<!-- kt:... -->` eindeutig), Verarbeitungsanweisung, Deklaration, CDATA,
 *   Autolink, E-Mail-Autolink. Gemessen an CommonMark und marked (dem Leser von MarkdownCraft) zusammen: marked erlaubt im
 *   Tagnamen zusätzlich `_`, im Endtag `:`.
 * - Endet der Text, solange eine solche Form noch entstehen kann (`<a b="x`), und kann danach weiteres Markdown folgen
 *   (andere Auszeichnung, weitere Knoten), wird `<` ebenfalls `&lt;`; der Rest könnte die Form vollenden.
 * - Am Zeilenanfang wird `<` auch dann `&lt;`, wenn dort ein HTML-Block begänne (`<div`, `<?`, `<!x`), denn dafür
 *   genügt der Anfang der Form.
 * - Direkt hinter einer nackten Adresse (`https://beispiel.de`) liest GFM die Adresse bis zum nächsten Leerraum oder `<`
 *   weiter und lässt nur Satzzeichen und eine Zeichenreferenz am Ende weg. Jedes `>` und `&` bis dahin steht deshalb
 *   als `&gt;` bzw. `&amp;`, auch nach Satzzeichen (`.>`, `)&`) und in Auszeichnung (`**>**`).
 *
 * Geprüft wird das fertige Markdown des Textes (nach den Rückstrichen), so wie ein Leser es sieht, und von hinten nach
 * vorn: Ob ein `<` eine Form beginnt, hängt davon ab, wie die Zeichen dahinter schon geschrieben sind.
 */

/** Wo der Text steht; bestimmt, ob am Ende noch etwas folgen kann. */
export interface TextLage {
  /** Kann hinter dem Text noch Markdown derselben Zeile folgen (Auszeichnung, weitere Knoten)? */
  offenesEnde: boolean;
  /** Steht der Text direkt hinter einer nackten Adresse, die GFM sonst fortsetzte? */
  nachAdresse: boolean;
}

// ---------- Formen nach CommonMark und marked ----------

/** Tagname: CommonMark `[A-Za-z][A-Za-z0-9-]*`, marked zusätzlich `_`. */
const TAGNAME = '[A-Za-z][\\w-]*';
const ATTRIBUTNAME = '[A-Za-z_:][\\w.:-]*';
const WERT = `(?:[^\\s"'=<>\`]+|'[^']*'|"[^"]*")`;
const ATTRIBUT = `\\s+${ATTRIBUTNAME}(?:\\s*=\\s*${WERT})?`;
const SCHEMA = '[A-Za-z][A-Za-z0-9+.-]{1,31}';
const ADRESSZEICHEN = "[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]";
const DOMAINTEIL = '[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?';

const TAG = `<${TAGNAME}(?:${ATTRIBUT})*\\s*\\/?>`;
const ENDTAG = '<\\/[A-Za-z][\\w:-]*\\s*>';
const VERARBEITUNG = '<\\?[\\s\\S]*?\\?>';
const DEKLARATION = '<![A-Za-z][^>]*>';
const CDATA = '<!\\[CDATA\\[[\\s\\S]*?\\]\\]>';
const AUTOLINK = `<${SCHEMA}:[^\\x00-\\x20<>]*>`;
const EMAIL = `<${ADRESSZEICHEN}+@${DOMAINTEIL}(?:\\.${DOMAINTEIL})*>`;

/** Formen ab `<`, die maskiert werden; ein Kommentar schon ab `<!--`, denn marked liest ihn auch ohne Ende. */
const FORMEN = [TAG, ENDTAG, '<!--', VERARBEITUNG, DEKLARATION, CDATA, AUTOLINK, EMAIL];

/**
 * HTML und Autolinks im Text, wie CommonMark und marked sie lesen, jeweils ganz (ein Kommentar bis `-->`). Für
 * Auswertungen ohne Editor (Suche, Vorschautext): Was hier nicht passt, ist Text, auch `a < b > c`.
 */
export const HTML_IM_TEXT = new RegExp([TAG, ENDTAG, '<!--(?:-?>|[\\s\\S]*?-->)', VERARBEITUNG, DEKLARATION, CDATA, AUTOLINK, EMAIL].join('|'), 'g');

/** Anfänge dieser Formen, die am Ende des Textes noch offen sind (`<a b="x`, `</p`, `<!`, `<?x`, `<a@b`). */
const ANFAENGE = [
  `<(?:${TAGNAME}(?:${ATTRIBUT})*(?:\\s+(?:${ATTRIBUTNAME}(?:\\s*(?:=\\s*(?:[^\\s"'=<>\`]+|'[^']*|"[^"]*)?)?)?)?|\\s*\\/)?)?`,
  '<\\/(?:[A-Za-z][\\w:-]*\\s*)?',
  '<!-?',
  '<!\\[(?:C(?:D(?:A(?:T(?:A(?:\\[[\\s\\S]*)?)?)?)?)?)?',
  '<![A-Za-z][^>]*',
  '<\\?[\\s\\S]*',
  `<${SCHEMA}:[^\\x00-\\x20<>]*`,
  `<${ADRESSZEICHEN}+(?:@[A-Za-z0-9.-]*)?`,
];

/** Tags, die am Zeilenanfang einen HTML-Block beginnen (CommonMark 0.31, Bedingung 6, und marked). */
const BLOCKTAGS =
  'address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|' +
  'fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|' +
  'menuitem|meta|nav|noframes|ol|optgroup|option|p|param|search|section|summary|table|tbody|td|tfoot|th|thead|title|tr|' +
  'track|ul';

/** Beginn eines HTML-Blocks am Zeilenanfang (Bedingungen 1 bis 6; 7 ist ein vollständiger Tag, siehe FORMEN). */
const BLOCKANFANG = new RegExp(
  `^(?:<(?:script|pre|style|textarea)(?:[\\s>]|$)|<!--|<\\?|<![A-Za-z]|<!\\[CDATA\\[|<\\/?(?:${BLOCKTAGS})(?:[\\s>]|\\/>|$))`,
  'i',
);

const FORM = new RegExp(`^(?:${FORMEN.join('|')})`);
const ANFANG = new RegExp(`^(?:${ANFAENGE.join('|')})$`);

// ---------- Zeichenreferenzen ----------

/** Zeichenreferenz ab `&`: dezimal (bis 7 Ziffern), hexadezimal (bis 6) oder ein Name, der gelten muss. */
const REFERENZ = /^&(?:#[0-9]{1,7}|#[xX][0-9a-fA-F]{1,6}|([A-Za-z][A-Za-z0-9]{0,31}));/;

const namen = new Map<string, boolean>();
let pruefer: HTMLElement | null | undefined;

/**
 * Ist `&name;` eine Zeichenreferenz aus HTML5? Die Liste der Namen kennt der HTML-Leser des Browsers (wie bei
 * micromark im Browser): Was er zu einem anderen Text macht, gilt. Ältere Namen ohne `;` (`&copy` in `&copyx;`) zählen
 * nicht, denn CommonMark verlangt das Semikolon. Ohne DOM gilt jeder Name (dann wird eher zu viel maskiert).
 */
function nameGilt(name: string): boolean {
  const bekannt = namen.get(name);
  if (bekannt !== undefined) return bekannt;
  if (pruefer === undefined) pruefer = typeof document === 'undefined' ? null : document.createElement('span');
  let gilt = true;
  if (pruefer) {
    const referenz = `&${name};`;
    pruefer.innerHTML = referenz;
    const gelesen = pruefer.textContent ?? referenz;
    gilt = gelesen !== referenz && (name === 'semi' || !gelesen.endsWith(';'));
  }
  namen.set(name, gilt);
  return gilt;
}

/** Beginnt `folge` mit einer vollständigen Zeichenreferenz, die CommonMark liest (`&amp;`, `&#49;`, nicht `&para x`)? */
export function referenzFolgt(folge: string): boolean {
  const treffer = REFERENZ.exec(folge);
  return treffer !== null && (treffer[1] === undefined || nameGilt(treffer[1]));
}

// ---------- Maskieren ----------

/** Steht die Stelle am Anfang einer Zeile (davor in dieser Zeile nur Leerraum)? */
function amZeilenanfang(markdown: string, stelle: number): boolean {
  let i = stelle - 1;
  while (i >= 0 && (markdown[i] === ' ' || markdown[i] === '\t')) i--;
  return i < 0 || markdown[i] === '\n';
}

/** Beginnt `folge` (ab `<`) etwas, das ein Leser nicht als Text nähme? */
function formFolgt(folge: string, lage: TextLage, zeilenanfang: boolean): boolean {
  return FORM.test(folge) || (lage.offenesEnde && ANFANG.test(folge)) || (zeilenanfang && BLOCKANFANG.test(folge));
}

/**
 * Maskiert `&` und `<` im fertigen Markdown eines Textknotens, wo es nötig ist (siehe oben). Rückstriche im Text sind
 * dort schon verdoppelt; vor `&` und `<` steht also nie ein wirksamer.
 */
export function htmlZeichenMaskieren(markdown: string, lage: TextLage): string {
  // Bis hier läse GFM eine nackte Adresse davor weiter (bis zum ersten Leerraum oder `<`).
  const leerraum = markdown.search(/[\s<]/);
  const adresseBis = !lage.nachAdresse ? 0 : leerraum < 0 ? markdown.length : leerraum;
  const stellen = [...markdown.matchAll(/[&<>]/g)].map((t) => t.index);
  let rest = '';
  let bis = markdown.length;
  for (const stelle of stellen.reverse()) {
    rest = markdown.slice(stelle + 1, bis) + rest;
    const zeichen = markdown[stelle];
    const folge = zeichen + rest;
    const maskieren =
      zeichen === '>' ? stelle < adresseBis
        : zeichen === '&' ? referenzFolgt(folge) || stelle < adresseBis
          : formFolgt(folge, lage, amZeilenanfang(markdown, stelle));
    rest = (maskieren ? ERSATZ[zeichen] : zeichen) + rest;
    bis = stelle;
  }
  return markdown.slice(0, bis) + rest;
}

const ERSATZ: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };
