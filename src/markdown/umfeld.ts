/**
 * Umfeld eines Knotens in seinem Textblock beim Schreiben. Eine Stelle für alles, was ein Stück
 * Markdown über die Grenze seines Knotens hinaus wissen muss; Maskierung (`maskierung.ts`), Auszeichnung um Einheiten
 * (`inlinemarken.ts`) und Schachtelung (`schachtelung.ts`) fragen hier, statt je nur ihren eigenen Knoten zu sehen.
 *
 * - Urbild: Beim Schreiben entstehen Kopien eines Knotens (ein Stück ohne Leerraum am Rand, ein Nachbar ohne die Marken
 *   der Einheit, eine Einheit ohne ihre Marken). Wer eine Kopie macht, meldet sie hier (`vertritt`); jede Frage nach dem
 *   Umfeld gilt dann dem Knoten, für den sie steht, an seiner Stelle im Elternknoten. So schreibt sich ein Knoten in
 *   einer Prüfung genauso wie am Ende.
 * - Nachbarn (`vorgaenger`, `letzterImBlock`): je Inhalt eines Elternknotens einmal ermittelt; ein Absatz hat oft
 *   Tausende Knoten, Suchen je Knoten machte das Schreiben quadratisch.
 * - Dollarzeichen im Text (`dollarImUmfeld`): Die Pandoc-Regel liest eine Formel über Knotengrenzen hinweg, ein `$` im
 *   Text kann mit dem `$` einer späteren Formel oder eines späteren Texts eine Formel bilden (`a $b ` vor `$x$` ergäbe
 *   die Formel `b $x`), direkt an einer Formel ihren Rand verschieben (`$x$$ a`, `a$$x$`). Solche `$` bekommen einen
 *   Rückstrich. Entschieden wird je Textblock einmal an einem Bild seines Markdowns (`dollarBild`); eine Formel, über
 *   deren Anfang hinaus eine Marke schließt, liest der Leser nicht (`markeEndetDazwischen`). Ob das am Ende stimmt,
 *   entscheidet der Leser am ganzen Textblock (`dollarStufen`): Rückstriche nur, wo es ohne sie falsch gelesen würde.
 * - Formel hinter Formel (`formelSchutz`): `$x$$y$` läse sich als Text. Vor der zweiten steht dann `&#8288;`, das der
 *   Leser der Formel nicht als Text liest; ebenso vor einer Formel `$$x$$` am Anfang eines Absatzes, die sonst ein
 *   Formelblock wäre (`maskierung.ts`, `absatzMaskieren`). Nur dort nimmt der Leser es mit der Formel
 *   (src/integration/formel/pandoc.ts, `SchutzLage`).
 * - Ziffer hinter Formel (`folgtAufFormel`): als Zeichenreferenz (`$x$&#49;`), auch wo die Formel ausgezeichnet ist und
 *   die Auszeichnung vor der Ziffer schließt (`**$x$**&#49;`): Dort wirkte `**` vor der rohen Ziffer nicht.
 */
import type { JSONContent } from '@tiptap/core';
import { FORMEL_SCHUTZ, Formelsuche, textFormelSchreiben } from '../integration/formel/pandoc';
import { Lesungen } from './lesungen';
import { folgezeilenWieGeschrieben } from './maskierung';

/** Knoten einer Formel im Text (src/editor/erweiterungen/bloecke/formel/knoten.ts). */
export const FORMEL_IM_TEXT = 'inlineMath';

type Marke = NonNullable<JSONContent['marks']>[number];
const gleicheMarke = (a: Marke, b: Marke) => a.type === b.type && JSON.stringify(a.attrs ?? {}) === JSON.stringify(b.attrs ?? {});
/** Marken in `a`, die `b` nicht hat. */
const nurIn = (a: readonly Marke[], b: readonly Marke[]) => a.filter((m) => !b.some((n) => gleicheMarke(m, n)));

// ---------- Urbild ----------

/** Knoten, für den eine Kopie steht, und wo ihr Text in seinem beginnt. */
export interface Urbild {
  knoten: JSONContent;
  versatz: number;
}

const urbilder = new WeakMap<JSONContent, Urbild>();

/**
 * Meldet `kopie` als Vertreter von `knoten` (ihr Text beginnt bei `versatz` in seinem). Ist `knoten` selbst eine Kopie,
 * gilt ihr Urbild. Gibt die Kopie zurück.
 */
export function vertritt<K extends JSONContent>(kopie: K, knoten: JSONContent, versatz = 0): K {
  const ur = urbild(knoten);
  if (kopie !== ur.knoten) urbilder.set(kopie, { knoten: ur.knoten, versatz: ur.versatz + versatz });
  return kopie;
}

/** Urbild eines Knotens; ein Knoten, der keine Kopie ist, ist sein eigenes. */
export function urbild(knoten: JSONContent): Urbild {
  return urbilder.get(knoten) ?? { knoten, versatz: 0 };
}

/**
 * Knoten, als den das Umfeld einen Text sieht: sein Urbild, wenn er an dessen Anfang beginnt; sonst ihn selbst (ein
 * Stück hinter Leerraum steht nicht dort, wo sein Knoten steht).
 */
export function lage(knoten: JSONContent): JSONContent {
  const ur = urbild(knoten);
  return ur.versatz === 0 ? ur.knoten : knoten;
}

// ---------- Nachbarn ----------

const stellen = new WeakMap<readonly JSONContent[], Map<JSONContent, number>>();

/** Stelle des Knotens (als `lage`) unter seinen Geschwistern; -1, wo er nicht darunter ist. */
function stelle(knoten: JSONContent, eltern?: JSONContent): number {
  const geschwister = eltern?.content;
  if (!geschwister) return -1;
  let je = stellen.get(geschwister);
  if (!je) {
    je = new Map(geschwister.map((k, i) => [k, i]));
    stellen.set(geschwister, je);
  }
  return je.get(lage(knoten)) ?? -1;
}

/** Knoten direkt vor dem Knoten in seinem Elternknoten. */
export function vorgaenger(knoten: JSONContent, eltern?: JSONContent): JSONContent | undefined {
  const i = stelle(knoten, eltern);
  return i > 0 ? eltern!.content![i - 1] : undefined;
}

/** Ist der Knoten der letzte seines Elternknotens? */
export function letzterImBlock(knoten: JSONContent, eltern?: JSONContent): boolean {
  const i = stelle(knoten, eltern);
  return i >= 0 && i === eltern!.content!.length - 1;
}

/** Marken, mit denen eine Einheit außen steht, wo an ihr welche entfallen (`aussenMarkenMelden`). */
const aussenMarken = new WeakMap<JSONContent, readonly Marke[]>();

/**
 * Meldet, mit welchen Marken die Einheit `knoten` außen geschrieben wird: An einer Einheit entfällt eine Marke, deren
 * Leser sie dort nicht fasst (src/markdown/inlinemarken.ts, etwa `^$$y^2$$^`). `undefined` nimmt die Meldung zurück.
 */
export function aussenMarkenMelden(knoten: JSONContent, marken: readonly Marke[] | undefined): void {
  const ur = urbild(knoten).knoten;
  if (marken) aussenMarken.set(ur, marken);
  else aussenMarken.delete(ur);
}

/** Marken eines Knotens, wie sie am Ende geschrieben werden: die seines Urbilds, ohne die, die an ihm entfallen. */
const markenVon = (knoten: JSONContent): readonly Marke[] => {
  const ur = urbild(knoten).knoten;
  return aussenMarken.get(ur) ?? ur.marks ?? [];
};

const istEinfacheFormel = (k?: JSONContent) => k?.type === FORMEL_IM_TEXT && !k.attrs?.doppelt && !!textFormelSchreiben(String(k.attrs?.latex ?? ''), false);

/**
 * Steht der Text direkt hinter einer Formel `$x$` (nicht `$$x$$`), ohne eine Marke, die die Formel nicht hat? Eine
 * solche Marke öffnete zwischen beiden (`$x$**1**`); sonst stehen sie direkt aneinander oder nur Schlüsse der Marken der
 * Formel dazwischen (`$x$1`, `**$x$1**`, `**$x$**1`).
 */
export function folgtAufFormel(knoten: JSONContent, eltern?: JSONContent): boolean {
  const formel = vorgaenger(knoten, eltern);
  if (!istEinfacheFormel(formel)) return false;
  return markenVon(knoten).every((m) => markenVon(formel!).some((n) => gleicheMarke(m, n)));
}

/**
 * Braucht die Formel vor sich `&#8288;` (siehe oben)? Ja direkt hinter einer Formel `$x$`, wenn zwischen beiden keine
 * Zeichen einer Marke stehen: Beide tragen dieselben Marken, oder die, die nur eine trägt, haben keine eigenen Zeichen
 * (`hatZeichen`). Sonst trennen deren Zeichen die beiden (`$x$**$y$**`), und der Leser nähme `&#8288;` als Text.
 */
export function formelSchutz(knoten: JSONContent, eltern: JSONContent | undefined, hatZeichen: (m: Marke) => boolean): boolean {
  if (urbild(knoten).knoten.type !== FORMEL_IM_TEXT) return false;
  const davor = vorgaenger(knoten, eltern);
  if (!istEinfacheFormel(davor)) return false;
  const [hier, dort] = [markenVon(knoten), markenVon(davor!)];
  return [...nurIn(hier, dort), ...nurIn(dort, hier)].every((m) => !hatZeichen(m));
}

/**
 * Markdown einer Einheit, wie der Leser es allein lesen soll (src/markdown/schachtelung.ts): ohne `FORMEL_SCHUTZ` am
 * Anfang. Der gehört zur Formel und gilt nur an ihrer Stelle im Textblock, hinter der Formel davor.
 */
export function einheitAllein(markdown: string): string {
  return markdown.startsWith(FORMEL_SCHUTZ) ? markdown.slice(FORMEL_SCHUTZ.length) : markdown;
}

// ---------- Dollarzeichen ----------

/** Wie ein Geschwister im Bild steht (`dollarBild`), und ob seine `$` einen Rückstrich bekommen können. */
export interface DollarStueck {
  bild: string;
  maskierbar: boolean;
}

/** Wie das Schreiben einen Knoten für das Bild sieht; null für einen Knoten wie jeden anderen (siehe `dollarBild`). */
export type DollarSicht = (knoten: JSONContent) => DollarStueck | null;

/** Zeichen im Bild für Markdown ohne `$`, Leerraum und Ziffer: Einheiten und Begrenzer zwischen Knoten. */
const FUELLER = 'x';

/**
 * Wie weit `dollarImUmfeld` maskiert: `eigen` nur, was jeder Text für sich verlangt (das tut die Maskierung ohnehin),
 * `umfeld` nach dem Plan über Knotengrenzen (`dollarPlan`), `streng` ebenso, ohne einer Marke zu trauen, die vor dem
 * Schluss einer Formel endet, `alle` jedes `$` im Text. Welche gilt, entscheidet `dollarStufen` am ganzen Textblock.
 */
type DollarStufe = 'eigen' | 'umfeld' | 'streng' | 'alle';

interface DollarPlan {
  /** `$` je Textknoten (Urbild), die einen Rückstrich bekommen: ihre Nummer unter den `$` seines Texts. */
  nummern: Map<JSONContent, Set<number>>;
  /** Blieb ein `$` ohne Rückstrich, weil eine Marke vor dem Schluss seiner Formel endet (`markeEndetDazwischen`)? */
  vertrautMarken: boolean;
  /** Blieb überhaupt ein `$` im Text ohne Rückstrich, neben anderen Knoten? Dann zählt, wie der Leser es liest. */
  offen: boolean;
}

/** Pläne je Inhalt eines Textblocks und Stufe; die Stufe, in der er gerade geschrieben wird (sonst `umfeld`). */
const plaene = new WeakMap<readonly JSONContent[], Partial<Record<DollarStufe, DollarPlan>>>();
const stufen = new WeakMap<readonly JSONContent[], DollarStufe>();
const LEER: DollarPlan = { nummern: new Map(), vertrautMarken: false, offen: false };

/**
 * Bild eines Textknotens: Rückstriche verdoppelt wie nach dem Maskieren. Leerraum am Rand ausgezeichneten Texts schreibt
 * die Schachtelung außerhalb der Begrenzer (src/markdown/schachtelung.ts, `leerraumAbtrennen`): Zwischen ihm und dem
 * Text steht dort ein Begrenzer, im Bild ein `FUELLER` (`~ ~$~`: vor dem `$` steht `~`, kein Leerraum).
 */
function textBild(k: JSONContent): string {
  const text = (k.text ?? '').replace(/\\/g, '\\\\');
  if (!k.marks?.length || !text.trim()) return text;
  const [anfang, ende] = [text.length - text.trimStart().length, text.trimEnd().length];
  const rand = (von: number, bis: number) => (bis > von ? FUELLER : '');
  return text.slice(0, anfang) + rand(0, anfang) + text.slice(anfang, ende) + rand(ende, text.length) + text.slice(ende);
}

/**
 * Bild des Markdowns eines Textblocks für die Pandoc-Regel: je Geschwister sein Stück (Text wie in `textBild`, eine
 * Formel, wie sie geschrieben wird, Code in Backticks, ein Zeilenumbruch, Rohtext wörtlich, anderes als `FUELLER`),
 * zwischen Geschwistern mit anderen Marken ein `FUELLER` für die Begrenzer. Das Bild weicht vom Markdown nur so ab,
 * dass es eher eine Formel zu viel liest als eine zu wenig: Ein `$` bekommt dann einen Rückstrich, den es nicht
 * bräuchte, und der Text bleibt. `beginn`: wo jedes Geschwister im Bild beginnt.
 */
function dollarBild(geschwister: readonly JSONContent[], sicht: DollarSicht) {
  let bild = '';
  const dollars: { knoten: JSONContent; nummer: number; stelle: number; anfang: boolean; ende: boolean; j: number }[] = [];
  const beginn: number[] = [];
  geschwister.forEach((k, j) => {
    const vorher = geschwister[j - 1];
    const markenWechsel = !!vorher && (nurIn(vorher.marks ?? [], k.marks ?? []).length > 0 || nurIn(k.marks ?? [], vorher.marks ?? []).length > 0);
    if (markenWechsel) bild += FUELLER;
    // Formel hinter Formel mit denselben Marken: davor `FORMEL_SCHUTZ` (`formelSchutz`); `$x$$y$` läse anders.
    else if (k.type === FORMEL_IM_TEXT && istEinfacheFormel(vorher)) bild += FORMEL_SCHUTZ;
    beginn.push(bild.length);
    const eigen = sicht(k);
    const stueck =
      eigen ??
      (k.type === 'text'
        ? { bild: textBild(k), maskierbar: true }
        : k.type === FORMEL_IM_TEXT
          ? { bild: textFormelSchreiben(String(k.attrs?.latex ?? ''), Boolean(k.attrs?.doppelt)), maskierbar: false }
          : k.type === 'hardBreak'
            ? { bild: '\\\n', maskierbar: false }
            : { bild: typeof k.attrs?.quelle === 'string' ? k.attrs.quelle : FUELLER, maskierbar: false });
    if (stueck.maskierbar) {
      let nummer = 0;
      for (let i = stueck.bild.indexOf('$'); i >= 0; i = stueck.bild.indexOf('$', i + 1)) {
        dollars.push({ knoten: k, nummer: nummer++, stelle: bild.length + i, anfang: i === 0, ende: i === stueck.bild.length - 1, j });
      }
    }
    bild += stueck.bild;
  });
  return { bild, dollars, beginn };
}

/**
 * Endet eine Marke des Geschwisters `j` vor dem Geschwister `bis`? Dann schließt ihr Begrenzer zwischen beiden, und der
 * Leser nimmt ihn mit allem darin, bevor er dort eine Formel sucht (`~$~ a$`, `==a $== b$`): Ein `$` in `j` öffnet
 * keine Formel, die erst in `bis` schließt. Kommen nur Marken hinzu, liest er die Formel zuerst (`$a **b$**`).
 */
function markeEndetDazwischen(geschwister: readonly JSONContent[], j: number, bis: number): boolean {
  const marken = geschwister[j].marks ?? [];
  for (let k = j + 1; k <= bis; k++) {
    if (nurIn(marken, geschwister[k].marks ?? []).length) return true;
  }
  return false;
}

/** Letztes Geschwister, das im Bild an oder vor `stelle` beginnt (`beginn` aufsteigend). */
function geschwisterAn(beginn: readonly number[], stelle: number): number {
  let [unten, oben] = [0, beginn.length - 1];
  while (unten < oben) {
    const mitte = (unten + oben + 1) >> 1;
    if (beginn[mitte] <= stelle) unten = mitte;
    else oben = mitte - 1;
  }
  return unten;
}

/**
 * Plan der `$` mit Rückstrich für einen Textblock (siehe oben): ein `$` im Text, das dort eine Formel öffnete (ohne
 * Marke, die vor ihrem Schluss endet: Deren Begrenzer nimmt der Leser zuerst, `markeEndetDazwischen`; `streng`: auch
 * dann; `alle`: jedes `$` * dann), oder das direkt an einer Formel steht (am Anfang des Texts hinter ihr, am Ende vor ihr). Von hinten nach
 * vorn: Ob ein `$` eine Formel öffnet, hängt nur an den Rückstrichen hinter ihm (`$a \$$y$`: erst der Rückstrich vor
 * dem zweiten macht das erste zum Anfang einer Formel), so genügt ein Durchgang. Die Rückstriche setzt die Suche nur in
 * Gedanken (`Formelsuche` mit `maskiert`), das Bild bleibt, wie es ist: linear auch bei Tausenden `$`.
 */
function dollarPlan(geschwister: readonly JSONContent[], sicht: DollarSicht, stufe: Exclude<DollarStufe, 'eigen'>): DollarPlan {
  const { bild, dollars, beginn } = dollarBild(geschwister, sicht);
  const maskiert = new Set<number>();
  const suche = new Formelsuche(bild, maskiert);
  const plan: DollarPlan = { nummern: new Map(), vertrautMarken: false, offen: false };
  const anFormel = (d: (typeof dollars)[number]) =>
    (d.anfang && geschwister[d.j - 1]?.type === FORMEL_IM_TEXT) || (d.ende && geschwister[d.j + 1]?.type === FORMEL_IM_TEXT);
  for (let n = dollars.length - 1; n >= 0; n--) {
    const d = dollars[n];
    if (suche.istMaskiert(d.stelle)) continue;
    if (stufe !== 'alle' && !anFormel(d)) {
      const formel = suche.an(d.stelle);
      if (!formel || (markeEndetDazwischen(geschwister, d.j, geschwisterAn(beginn, formel.ende - 1)) && stufe === 'umfeld')) {
        plan.vertrautMarken ||= !!formel;
        plan.offen = geschwister.length > 1;
        continue;
      }
    }
    maskiert.add(d.stelle);
    if (!plan.nummern.has(d.knoten)) plan.nummern.set(d.knoten, new Set());
    plan.nummern.get(d.knoten)!.add(d.nummer);
  }
  return plan;
}

/** Plan des Textblocks in der Stufe (`eigen`: keiner), einmal je Inhalt und Stufe. */
function planFuer(geschwister: readonly JSONContent[], sicht: DollarSicht, stufe: DollarStufe): DollarPlan {
  if (stufe === 'eigen') return LEER;
  const je = plaene.get(geschwister) ?? {};
  plaene.set(geschwister, je);
  if (!je[stufe]) {
    const mitDollar = geschwister.some((k) => k.type === 'text' && k.text?.includes('$'));
    je[stufe] = mitDollar ? dollarPlan(geschwister, sicht, stufe) : LEER;
  }
  return je[stufe]!;
}

/**
 * Setzt in maskiertes Markdown eines Textknotens die Rückstriche vor `$`, die sein Umfeld verlangt (siehe oben). Die
 * `$` im Markdown sind die seines Texts in derselben Reihenfolge; ein Stück eines Knotens zählt ab seinem `versatz`.
 * Ohne Elternknoten, oder wo der Knoten nicht darin steht, bleibt das Markdown, wie es ist.
 */
export function dollarImUmfeld(markdown: string, knoten: JSONContent, eltern: JSONContent | undefined, sicht: DollarSicht): string {
  const geschwister = eltern?.content;
  if (!geschwister || !markdown.includes('$')) return markdown;
  const plan = planFuer(geschwister, sicht, stufen.get(geschwister) ?? 'umfeld');
  const ur = urbild(knoten);
  const nummern = plan.nummern.get(ur.knoten);
  if (!nummern) return markdown;
  let nummer = 0;
  for (let i = 0; i < ur.versatz; i++) if (ur.knoten.text?.[i] === '$') nummer++;
  let ergebnis = '';
  let bis = 0;
  for (let i = markdown.indexOf('$'); i >= 0; i = markdown.indexOf('$', i + 1), nummer++) {
    if (!nummern.has(nummer) || istMaskiert(markdown, i)) continue;
    ergebnis += `${markdown.slice(bis, i)}\\`;
    bis = i;
  }
  return ergebnis + markdown.slice(bis);
}

const istMaskiert = (text: string, i: number) => {
  let rueck = 0;
  while (i - rueck - 1 >= 0 && text[i - rueck - 1] === '\\') rueck++;
  return rueck % 2 === 1;
};

/**
 * Text, als den der Leser einen Knoten im Text wieder liest, der kein Textknoten ist (ein Emoji als sein Zeichen); null
 * für einen Knoten, den er als Knoten liest. Kommt vom Editor (src/editor/dateiform.ts).
 */
export type KnotenAlsText = (knoten: JSONContent) => string | null;

/**
 * Zeichen eines Knotens im Text, wie der Leser sie wieder liest; null, wo er ihn als Knoten liest. Ein Textknoten liest
 * sich als sein Text, Rohtext (`quelle`) als seine Quelle (zwei Stücke HTML mit Text dazwischen liest er als eines:
 * `<kbd>`, `Strg`, `</kbd>` als `<kbd>Strg</kbd>`), ein Knoten, den das Schreiben als Text schreibt (`alsText`), als
 * dieser Text. Für den Vergleich von Soll und Gelesenem (hier und in src/markdown/schachtelung.ts): So bleibt Text Text,
 * und die Sicherung fragt den Leser nicht ohne Not.
 */
export function gelesenerText(knoten: JSONContent, alsText?: KnotenAlsText): string | null {
  if (knoten.type === 'text') return knoten.text ?? '';
  if (typeof knoten.attrs?.quelle === 'string') return knoten.attrs.quelle;
  return alsText?.(knoten) ?? null;
}

/**
 * Text, Knoten und Marken eines Inhalts als Zeichenkette, zum Vergleich von Soll und Gelesenem (`dollarStufen`): je
 * Knoten seine Zeichen (`gelesenerText`), je anderer Knoten seine Art (eine Formel mit LaTeX), mit `mitMarken` vor jedem
 * Wechsel der Marken ihre Arten.
 */
function inhaltBild(inhalt: readonly JSONContent[], alsText: KnotenAlsText | undefined, mitMarken = true): string {
  let bild = '';
  let marken = '';
  for (const k of inhalt) {
    const jetzt = mitMarken ? (k.marks ?? []).map((m) => m.type).sort().join(',') : '';
    if (jetzt !== marken) bild += `\u0001${(marken = jetzt)}\u0001`;
    const text = gelesenerText(k, alsText);
    if (text !== null) bild += text;
    else bild += `\u0000${k.type}${k.type === FORMEL_IM_TEXT ? `${k.attrs?.doppelt ? '$$' : '$'}${String(k.attrs?.latex ?? '')}` : ''}\u0000`;
  }
  return bild;
}

/**
 * Wie weit der Leser den Text anders liest als `sollText` (`inhaltBild` ohne Marken). Mit doppelt gelesener Marke
 * (`doppeltAusgezeichnet`) käme der Absatz als Rohblock ins Dokument: Dann gilt sein ganzer Text als anders.
 */
function textAbweichung(sollText: string, gelesen: readonly JSONContent[] | null, alsText: KnotenAlsText | undefined): number {
  if (!gelesen) return Number.POSITIVE_INFINITY;
  return doppeltAusgezeichnet(gelesen) ? sollText.length + 1 : abweichung(sollText, inhaltBild(gelesen, alsText, false));
}

/** Wie weit zwei Bilder auseinander liegen: Länge ohne gemeinsamen Anfang und gemeinsames Ende (0: gleich). */
function abweichung(a: string, b: string): number {
  const kuerzer = Math.min(a.length, b.length);
  let vorn = 0;
  while (vorn < kuerzer && a[vorn] === b[vorn]) vorn++;
  let hinten = 0;
  while (hinten < kuerzer - vorn && a[a.length - 1 - hinten] === b[b.length - 1 - hinten]) hinten++;
  return Math.max(a.length, b.length) - vorn - hinten;
}

// ---------- Lesen ----------

/** Ausschnitt des MarkdownManagers, der Inline-Markdown liest (in Tiptap nicht öffentlich typisiert). */
export interface LesenderManager {
  createLexer(): { inlineTokens(quelle: string): unknown[] };
  parseInlineTokens(tokens: unknown[]): JSONContent[];
  activeParseLexer?: unknown;
}

/**
 * Bis zu wie vielen Zeichen Markdown beim Schreiben zur Probe gelesen wird (Abschnitte der Schachtelung, Stufen der `$`):
 * Liest der Leser einen Entwurf falsch, sucht marked zu jedem Begrenzer den Schluss bis ans Ende, das Lesen wächst
 * dann quadratisch mit der Länge.
 */
export const PRUEFEN_BIS = 10_000;

/**
 * Trägt ein gelesener Knoten dieselbe Marke zweimal (`~~a ~~b~~ c~~` liest `b` doppelt durchgestrichen)? Im Dokument
 * ist das nicht gültig, der ganze Absatz bliebe beim Laden ein Rohblock (src/markdown/bruecke.ts); er gilt deshalb als
 * falsch gelesen.
 */
export function doppeltAusgezeichnet(inhalt: readonly JSONContent[]): boolean {
  return inhalt.some((k) => new Set((k.marks ?? []).map((m) => m.type)).size < (k.marks ?? []).length);
}

/**
 * Lesungen des Textblocks, den ein Manager gerade schreibt, je Quelle (`imSchreibvorgang`). Ein Textblock liest beim
 * Schreiben dieselbe Quelle oft mehrmals: die Schachtelung einen Entwurf, den sie danach prüft, jede Stufe der `$` und
 * jeder Entwurf der Sicherung dieselben Abschnitte. Was der Leser liest, hängt nur an der Quelle; gelesen wird sie so
 * einmal. Das Gelesene wird nur verglichen, nie verändert.
 */
let vorgang: { manager: object; lesungen: Map<string, JSONContent[] | null> } | null = null;

/** Führt `schreiben` als Schreibvorgang eines Textblocks aus (`vorgang`); ein Vorgang darin gehört zu ihm. */
function imSchreibvorgang<T>(manager: object, schreiben: () => T): T {
  if (vorgang) return schreiben();
  vorgang = { manager, lesungen: new Map() };
  try {
    return schreiben();
  } finally {
    vorgang = null;
  }
}

/**
 * Liest Inline-Markdown wie der Leser, mit dem Dialekt des Managers, einen Zeilenumbruch am Ende wie davor
 * (`UMBRUCH_AM_ENDE`); null, wo das nicht geht. Im Schreibvorgang eines Textblocks jede Quelle einmal (`vorgang`).
 */
export function inlineLesen(manager: LesenderManager, quelle: string): JSONContent[] | null {
  const gemerkt = vorgang?.manager === manager ? vorgang.lesungen : null;
  const bekannt = gemerkt?.get(quelle);
  if (bekannt !== undefined) return bekannt;
  const gelesen = umbruchLesen(manager, quelle);
  gemerkt?.set(quelle, gelesen);
  return gelesen;
}

/** Liest wie der Leser, einen Zeilenumbruch am Ende wie davor (`UMBRUCH_AM_ENDE`). */
function umbruchLesen(manager: LesenderManager, quelle: string): JSONContent[] | null {
  const umbruch = UMBRUCH_AM_ENDE.test(quelle);
  const wieGeschrieben = folgezeilenWieGeschrieben(quelle);
  const gelesen = inlineTokensLesen(manager, umbruch ? wieGeschrieben + NACH_UMBRUCH : wieGeschrieben);
  const letzter = gelesen?.at(-1);
  if (!umbruch || letzter?.type !== 'text' || !letzter.text?.endsWith(NACH_UMBRUCH)) return gelesen;
  const rest = letzter.text.slice(0, -NACH_UMBRUCH.length);
  return [...gelesen!.slice(0, -1), ...(rest ? [{ ...letzter, text: rest }] : [])];
}

/**
 * Zeilenumbruch am Ende einer Quelle (`\` oder zwei Leerzeichen vor dem Zeilenwechsel): Der Leser liest ihn nur mit
 * etwas dahinter. Eine Quelle, die auf ihn endet, steht im Textblock vor weiterem Text (oder am Ende, wo kein Umbruch
 * bleibt, wie er auch geschrieben wird); gelesen wird sie deshalb mit `NACH_UMBRUCH` dahinter, das danach wieder entfällt.
 */
const UMBRUCH_AM_ENDE = /(?:\\| {2,})\n$/;
const NACH_UMBRUCH = 'x';

/** Liest Inline-Markdown wie der Leser, mit dem Dialekt des Managers; null, wo das nicht geht. */
function inlineTokensLesen(manager: LesenderManager, quelle: string): JSONContent[] | null {
  const vorher = manager.activeParseLexer;
  try {
    const lexer = manager.createLexer();
    manager.activeParseLexer = lexer;
    return manager.parseInlineTokens(lexer.inlineTokens(quelle));
  } catch {
    return null;
  } finally {
    manager.activeParseLexer = vorher;
  }
}

const kannLesen = (manager: object): manager is LesenderManager => {
  const ziel = manager as Partial<LesenderManager>;
  return typeof ziel.createLexer === 'function' && typeof ziel.parseInlineTokens === 'function';
};

// ---------- Einsetzen ----------

/** Ausschnitt des MarkdownManagers, der Knoten schreibt (in Tiptap nicht öffentlich typisiert). */
interface KnotenSchreibenderManager {
  renderNodeToMarkdown(knoten: JSONContent, eltern?: JSONContent, index?: number, ebene?: number, meta?: Record<string, unknown>): string;
  renderNodes(knoten: JSONContent | JSONContent[], eltern?: JSONContent, trenner?: string, index?: number, ebene?: number): string;
  getMarkOpening?(art: string, marke: Marke): string;
}

const ergaenzt = new WeakSet<object>();

/**
 * Setzt das Schreiben mit Umfeld in den Manager: Hinter einer Formel `$x$` steht vor einer Formel `FORMEL_SCHUTZ`
 * (`formelSchutz`), und der Inhalt eines Textblocks wird in der Stufe der `$` geschrieben, die der Leser richtig liest
 * (`dollarStufen`), notfalls ohne Marken, wo er seinen Text sonst anders läse (`textgleich`). Nach allen anderen
 * Ergänzungen des Schreibens einsetzen: Geprüft wird, was am Ende dasteht.
 * Mehrfacher Aufruf mit demselben Manager wirkt nur einmal; ohne die erwarteten Teile (andere Tiptap-Version) bleibt er
 * unverändert, die Rundlauftests fallen dann auf.
 */
export function formelUmfeldEinsetzen(manager: object, alsText?: KnotenAlsText): void {
  if (ergaenzt.has(manager)) return;
  const ziel = manager as KnotenSchreibenderManager;
  if (typeof ziel.renderNodeToMarkdown !== 'function' || typeof ziel.renderNodes !== 'function') return;
  const hatZeichen = (m: Marke) => (typeof ziel.getMarkOpening === 'function' ? ziel.getMarkOpening(m.type, m) !== '' : true);
  const knotenSchreiben = ziel.renderNodeToMarkdown.bind(manager);
  ziel.renderNodeToMarkdown = (knoten, eltern, index, ebene, meta) => {
    const markdown = knotenSchreiben(knoten, eltern, index, ebene, meta);
    return markdown && knoten.type === FORMEL_IM_TEXT && formelSchutz(knoten, eltern, hatZeichen) ? FORMEL_SCHUTZ + markdown : markdown;
  };
  if (kannLesen(manager)) {
    const inhaltSchreiben = ziel.renderNodes.bind(manager);
    ziel.renderNodes = (knoten, eltern, trenner, index, ebene) => {
      const schreiben = () => inhaltSchreiben(knoten, eltern, trenner, index, ebene);
      if (!Array.isArray(knoten) || eltern?.content !== knoten || stufen.has(knoten)) return schreiben();
      return imSchreibvorgang(manager, () => {
        const geschrieben = dollarStufen(manager, knoten, schreiben, alsText);
        if (entwuerfe.has(knoten)) return geschrieben.markdown;
        // Ohne Marken als eigener Inhalt seines Textblocks: Umfeld, Schachtelung und Stufen gelten für ihn neu.
        return textgleich(manager, knoten, geschrieben, alsText, (inhalt) => ziel.renderNodes(inhalt, { ...eltern, content: inhalt }, trenner, index, ebene));
      });
    };
  }
  ergaenzt.add(manager);
}

/**
 * Inhalt eines Textblocks in der Stufe der `$` (`DollarStufe`), die der Leser am ganzen Textblock richtig liest: Wo
 * kein `$` im Text neben anderen Knoten steht oder alle schon einen Rückstrich haben, ist er geschrieben. Sonst zuerst
 * `eigen` (so stehen Rückstriche nur, wo es ohne sie falsch gelesen würde), dann
 * `umfeld`, dann, wo der Plan einer Marke traute, `streng` (die Schachtelung kann eine Marke noch abnehmen,
 * `stueckOhneMarke`), zuletzt `alle` (das Bild kann sich irren). Liest der Leser keine richtig, gilt die mit der
 * kleinsten Abweichung im Text, bei gleicher die mit der kleinsten in den Marken, dann die frühere: Lieber eine Marke
 * verlieren als Text. Über `PRUEFEN_BIS` Zeichen gilt `umfeld` ungeprüft.
 */
function dollarStufen(manager: LesenderManager, knoten: JSONContent[], schreiben: () => string, alsText: KnotenAlsText | undefined): Geschrieben {
  const umfeld = schreiben();
  const plan = plaene.get(knoten)?.umfeld;
  // Über `PRUEFEN_BIS` gilt der Plan ungeprüft: Jedes Lesen kostet dort quadratisch, wie in der Sicherung (`schachtelung.ts`).
  if (!plan || (!plan.nummern.size && !plan.offen) || umfeld.length > PRUEFEN_BIS) return { markdown: umfeld };
  const soll = inhaltBild(knoten, alsText);
  const reihe: DollarStufe[] = [
    'eigen',
    'umfeld',
    ...(plan.vertrautMarken ? (['streng'] as const) : []),
    'alle',
  ];
  const sollText = inhaltBild(knoten, alsText, false);
  let beste: Required<Geschrieben> & { marken: number } | null = null;
  try {
    for (const stufe of reihe) {
      stufen.set(knoten, stufe);
      const markdown = stufe === 'umfeld' ? umfeld : schreiben();
      const gelesen = inlineLesen(manager, markdown);
      const weg = { markdown, text: textAbweichung(sollText, gelesen, alsText), marken: gelesen ? abweichung(soll, inhaltBild(gelesen, alsText)) : Number.POSITIVE_INFINITY };
      if (weg.marken === 0) return weg;
      if (!beste || weg.text < beste.text || (weg.text === beste.text && weg.marken < beste.marken)) beste = weg;
    }
  } finally {
    stufen.delete(knoten);
  }
  return beste!;
}

/** Markdown eines Textblock-Inhalts; `text`: wie weit der Leser seinen Text anders liest, wo das schon geprüft ist. */
interface Geschrieben {
  markdown: string;
  text?: number;
}

/** Was die Entwürfe einer Sicherung zusammen für letzte Auswege gelesen haben (src/markdown/schachtelung.ts, `AUSWEG_ZEICHEN`). */
export interface AuswegBudget {
  gelesen: number;
}

/**
 * Inhalte, die `textgleich` als Entwurf neu schreibt (streng maskiert, ohne Marken), je mit dem Budget ihrer Sicherung;
 * sie prüft sie nicht noch einmal.
 */
const entwuerfe = new WeakMap<readonly JSONContent[], AuswegBudget>();

/** Je Textblock-Inhalt das meiste, was sein Schreiben in einem Abschnitt gelesen hat (`auswegGelesen`). */
const geschriebenGelesen = new WeakMap<readonly JSONContent[], AuswegBudget>();

/**
 * Das Budget der letzten Auswege, wo der Textblock gerade einen Entwurf der Sicherung (`textgleich`) schreibt: Alle
 * Entwürfe einer Sicherung teilen eines, und es beginnt mit dem, was das Schreiben davor schon gelesen hat. So bleibt
 * ihnen nur, was jenes übrig ließ; sonst hebelte die Sicherung `AUSWEG_ZEICHEN` aus.
 */
export function sicherungsEntwurf(eltern: JSONContent | undefined): AuswegBudget | undefined {
  return eltern?.content && entwuerfe.get(eltern.content);
}

/** Meldet, wie viel das Schreiben dieses Textblocks (kein Entwurf) im laufenden Abschnitt gelesen hat. */
export function auswegGelesen(eltern: JSONContent | undefined, zeichen: number): void {
  const inhalt = eltern?.content;
  if (!inhalt || entwuerfe.has(inhalt)) return;
  const bisher = geschriebenGelesen.get(inhalt);
  if (bisher) bisher.gelesen = Math.max(bisher.gelesen, zeichen);
  else geschriebenGelesen.set(inhalt, { gelesen: zeichen });
}

/** Gemerkte Prüfungen der Sicherung je Manager (Markdown und Soll: wie weit der Leser den Text anders liest). */
const pruefungen = new WeakMap<object, Lesungen<number>>();

/** Inhalte, deren Text jedes Zeichen des Dialekts maskiert bekommt (`dialektStreng`). */
const strengMaskiert = new WeakSet<readonly JSONContent[]>();

/**
 * Bekommt im Text dieses Textblocks jedes `^`, `~` und `=` einen Rückstrich (src/markdown/maskierung.ts)? Sonst nur,
 * wo es im eigenen Textknoten eine Auszeichnung öffnete; über die Grenze des Knotens sieht die Maskierung nicht
 * (`^'` vor `^ (` ergäbe `^'^`, `^` vor dem Rohtext `[^1]` eine Hochstellung). Das setzt `textgleich`.
 */
export function dialektStreng(eltern: JSONContent | undefined): boolean {
  return !!eltern?.content && strengMaskiert.has(eltern.content);
}

/**
 * Letzte Sicherung eines Textblocks (kein Text geht verloren): Liest der Leser seinen Text anders, wird er
 * neu geschrieben, zuerst mit allen Marken und strenger Maskierung (`dialektStreng`, kostet keine Marke), dann ohne
 * die Marken einer Art, zuerst der Art an den wenigsten Zeichen, zuletzt ohne alle Marken, je erst üblich und dann
 * streng maskiert. Es gilt der erste Entwurf, dessen Text der Leser gleich liest, sonst der mit der kleinsten
 * Abweichung im Text: Lieber Marken verlieren als Text. Das trifft, was die Auswege an einzelnen Stellen nicht lösen
 * (src/markdown/schachtelung.ts, `stueckOhneMarke`), etwa Hoch- oder Tiefstellung über Leerraum, deren Begrenzer
 * sonst als Text stünden. Ohne Marken und ohne `^`, `~`, `=` im Text oder über `PRUEFEN_BIS` Zeichen bleibt es beim
 * Geschriebenen.
 */
function textgleich(
  manager: LesenderManager,
  knoten: JSONContent[],
  geschrieben: Geschrieben,
  alsText: KnotenAlsText | undefined,
  ohne: (inhalt: JSONContent[]) => string,
): string {
  const gefaehrdet = (k: JSONContent) => !!k.marks?.length || (k.type === 'text' && /[\^~=]/.test(k.text ?? ''));
  if (!knoten.some(gefaehrdet) || geschrieben.markdown.length > PRUEFEN_BIS) return geschrieben.markdown;
  const sollText = inhaltBild(knoten, alsText, false);
  // Gemerkt wie die Lesungen der Schachtelung: Derselbe Absatz noch einmal geschrieben liest nichts.
  const gemerkt = pruefungen.get(manager) ?? new Lesungen<number>(() => 8);
  pruefungen.set(manager, gemerkt);
  const textWeg = (markdown: string) => {
    const schluessel = `${markdown.length}:${markdown}${sollText}`;
    const bekannt = gemerkt.get(schluessel);
    if (bekannt !== undefined) return bekannt;
    const weg = textAbweichung(sollText, inlineLesen(manager, markdown), alsText);
    gemerkt.set(schluessel, weg);
    return weg;
  };
  let beste = { markdown: geschrieben.markdown, text: geschrieben.text ?? textWeg(geschrieben.markdown) };
  if (!beste.text) return beste.markdown;
  const zeichenJeArt = new Map<string, number>();
  for (const k of knoten) {
    for (const m of k.marks ?? []) zeichenJeArt.set(m.type, (zeichenJeArt.get(m.type) ?? 0) + (k.type === 'text' ? (k.text ?? '').length : 1));
  }
  const arten = [...zeichenJeArt.keys()].sort((a, b) => zeichenJeArt.get(a)! - zeichenJeArt.get(b)!);
  // Je Entwurf erst üblich, dann streng maskiert: Streng nur, wo es nötig ist, sonst schriebe sich das Gelesene anders.
  const versuche = [[], ...(arten.length > 1 ? arten.map((art) => [art]) : []), ...(arten.length ? [arten] : [])].flatMap((weg) =>
    weg.length ? [{ weg, streng: false }, { weg, streng: true }] : [{ weg, streng: true }],
  );
  const budget: AuswegBudget = { gelesen: geschriebenGelesen.get(knoten)?.gelesen ?? 0 };
  for (const { weg, streng } of versuche) {
    const inhalt = knoten.map((k) => (k.marks?.some((m) => weg.includes(m.type)) ? { ...k, marks: k.marks.filter((m) => !weg.includes(m.type)) } : k));
    entwuerfe.set(inhalt, budget);
    if (streng) strengMaskiert.add(inhalt);
    const markdown = ohne(inhalt);
    const text = textWeg(markdown);
    if (text < beste.text) beste = { markdown, text };
    if (!text) break;
  }
  return beste.markdown;
}
