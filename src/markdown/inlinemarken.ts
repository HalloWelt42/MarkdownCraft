/**
 * Auszeichnung um Einheiten im Text: Stücke, die Markdown als Ganzes schreibt und die dort mit einem Satzzeichen beginnen
 * und enden. Das sind Knoten, die kein Text sind (Bild im Text, Formel, Status, Emoji, Rohtext), und Code im
 * Text. Tiptap legt eine Marke beim Lesen nur auf Textknoten (`**![x](b.png)**` ergab das Bild ohne Fett)
 * und schließt beim Schreiben vor einem solchen Knoten jede offene Marke, ohne seine eigenen zu öffnen; Code ordnet es
 * wie jede Marke nach ihrem Rang, andere Auszeichnung geriete so in den Code (`` `**x**` `` ist wörtlicher Text). Hier:
 * - Lesen: Die Marke kommt auch an Knoten, die kein Text sind.
 * - Schreiben: Eine ausgezeichnete Einheit geht als Platzhalter-Text mit ihren übrigen Marken durch das Schreiben, so
 *   setzt Tiptap die Auszeichnung um sie wie um Text (`**a ![x](b.png) c**`, `**`name`**` in einem Stück); danach tritt
 *   ihr Markdown an die Stelle des Platzhalters. Code steht damit immer innen, und gilt eine Auszeichnung nur für einen
 *   Teil des Codes, wird jedes Stück ein eigener Code (`**`a`**`b``).
 * Ausgenommen sind der Zeilenumbruch (Auszeichnung über einen Umbruch schreibt Tiptap selbst) und Marken, deren Inhalt
 * wörtlich ist: Code und Marken mit eigener Kodierung (Wiki-Link, siehe `EigeneKodierung`); darin stünde eine Einheit nur
 * als Text. Solche Marken entfallen an einem Knoten, er steht dann außerhalb von ihnen. Code im Text eines Wiki-Links
 * entfällt, der Text bleibt im Link.
 *
 * Eine Marke entfällt an der Einheit auch, wo sie dort nicht gelesen würde:
 * - Fett, kursiv oder durchgestrichen, wo ihr Begrenzer an der Einheit im Markdown an ein Zeichen stößt, neben dem
 *   er nicht wirkt (`begrenzer.ts`): ein Zeichen, das weder Leerraum noch Satzzeichen ist, etwa ein Buchstabe, eine
 *   Ziffer oder ein Zeichen ohne Breite (nach CommonMark: `a**![x](b.png)**b` ist Text mit Sternchen), eine Tilde hinter
 *   `*` (marked zählt sie dort nicht zu den Satzzeichen: `**`a`**~~b~~` bliebe Text) und eine Tilde hinter `~~`. Das
 *   Zeichen ist der Rand des Nachbarn, geschrieben mit den Marken, die die Einheit nicht hat
 *   (`[Wort](u)` beginnt mit einer Klammer); beginnt oder endet er mit Sternchen, verschmelzen sie mit dem Begrenzer,
 *   es zählt das Zeichen dahinter (`*`a`***`b`**` wirkt, `**`a`***b*` nicht). Grenzt die Einheit selbst dort mit einem
 *   Buchstaben oder einer Ziffer an den Begrenzer, auch hinter Sternchen, die mit ihm verschmelzen, wirkt er
 *   (`*` vor einem Status `**S**` ergibt `***S**`), solange der verschmolzene Lauf nach der Regel der Drei ein Paar
 *   findet: Fett um einen Status zwischen `a` und `.` ergäbe `a****S**...**.`, 4 und 2 Sternchen paaren nicht, das Fett
 *   entfällt dort. Das sind Vermutungen nach CommonMark: Ob der Leser die Marke an der Einheit so liest, prüft
 *   `schachtelung.ts` beim Schreiben und nimmt sie sonst weg (`stueckOhneMarke`).
 * - Hoch-, Tiefstellung und Markierung, deren Leser die Einheit in ihrer Schreibweise nicht ganz fasst (FORMAT.md,
 *   "Text": kein Leerraum in `^x^` und `~x~`, kein `==` in `==x==`), etwa `` `a b` `` hochgestellt.
 * Die Einheit steht dann außerhalb dieser Auszeichnung, der Text bleibt Text. Folgt so Code auf Code mit denselben
 * Marken außen, wird beides ein Code; ihre Zäune stießen sonst aneinander (`` `a``b` `` ist ein Code mit `a``b`).
 */
import type { JSONContent } from '@tiptap/core';
import type { MarkdownManager } from '@tiptap/markdown';
import type { Schema } from '@tiptap/pm/model';
import { BEGRENZER, wirktAmRand, wirktNeben } from './begrenzer';
import { findeHochgestellt, findeMarkierung, findeTiefgestellt, type InlineTreffer } from './dialekt';
import type { EigeneKodierung } from './maskierung';
import { aussenMarkenMelden, vertritt } from './umfeld';

/** Knoten, die eine Marke wie Text tragen; der Zeilenumbruch nicht (siehe oben). */
const ZEILENUMBRUCH = 'hardBreak';

/** Liest der Leser die Schreibweise `auf` + Markdown + `zu` ganz als diese Marke? */
const fasstGanz = (finde: (src: string) => InlineTreffer | null, auf: string, zu: string) => (markdown: string) =>
  finde(`${auf}${markdown}${zu}`)?.inhalt === markdown;

/** Marken des Dialekts mit Regeln für ihren Inhalt (FORMAT.md, "Text"), je mit der Prüfung durch ihren Leser. */
const INHALT_GEPRUEFT: Record<string, (markdown: string) => boolean> = {
  superscript: fasstGanz(findeHochgestellt, '^', '^'),
  subscript: fasstGanz(findeTiefgestellt, '~', '~'),
  highlight: fasstGanz(findeMarkierung, '==', '=='),
};

/** Platzhalter für die n-te Einheit: Nichtzeichen aus Unicode, die in Text nicht vorkommen, um die Nummer. */
const PLATZHALTER_AUF = '﷒';
const PLATZHALTER_ZU = '﷓';
const PLATZHALTER = /﷒(\d+)﷓/g;

/** Markdown eines Nachbarn, wie er an eine Einheit grenzt (`begrenzungWirkt`). */
type Nachbar = (k: JSONContent) => string;
/** Öffnung und Schluss der Marken außer `ohne`, die nur die Einheit hat, neben dem Nachbarn `k` (`begrenzungWirkt`). */
type Rahmen = (k: JSONContent, ohne: Marke) => [string, string];

/** Je Manager das Markdown der Einheiten der Textblöcke, die er gerade schreibt (der innerste zuletzt). */
const einheitenJe = new WeakMap<MarkdownManager, string[][]>();

/**
 * Setzt in Markdown, das beim Schreiben eines Textblocks entsteht, das Markdown seiner Einheiten für die Platzhalter
 * ein, so wie es am Ende dasteht; außerhalb des Schreibens bleibt es, wie es ist. Für Prüfungen des Geschriebenen mit
 * dem Leser, bevor das Schreiben fertig ist (`schachtelung.ts`).
 */
export function platzhalterEinsetzen(manager: MarkdownManager, markdown: string): string {
  const einheiten = einheitenJe.get(manager)?.at(-1);
  return einheiten ? markdown.replace(PLATZHALTER, (ganz, i: string) => einheiten[Number(i)] ?? ganz) : markdown;
}

type Marke = NonNullable<JSONContent['marks']>[number];

/** Ausschnitt des MarkdownManagers, den das Lesen und Schreiben hier braucht (in Tiptap nicht öffentlich typisiert). */
interface AuszeichnenderManager {
  applyMarkToContent(marke: string, inhalt: JSONContent[], attrs?: Record<string, unknown>): JSONContent[];
  renderNodes(knoten: JSONContent | JSONContent[], eltern?: JSONContent, trenner?: string, index?: number, ebene?: number): string;
  codeTypes: ReadonlySet<string>;
}

const ergaenzt = new WeakSet<MarkdownManager>();

/**
 * Hängt Lesen und Schreiben der Auszeichnung um Einheiten an den Manager; `eigene` ist die Kodierung, mit der Marken
 * wörtlichen Text bekommen. Mehrfacher Aufruf mit demselben Manager wirkt nur einmal; ohne die erwarteten Teile (andere
 * Tiptap-Version) bleibt er unverändert, die Rundlauftests fallen dann auf.
 */
export function inlineAuszeichnungErhalten(manager: MarkdownManager, schema: Schema, eigene?: EigeneKodierung): void {
  if (ergaenzt.has(manager)) return;
  const ziel = manager as unknown as AuszeichnenderManager;
  if (typeof ziel.applyMarkToContent !== 'function' || typeof ziel.renderNodes !== 'function' || !(ziel.codeTypes instanceof Set)) return;
  const arten = new Set(
    Object.values(schema.nodes)
      .filter((art) => art.isInline && !art.isText && art.name !== ZEILENUMBRUCH)
      .map((art) => art.name),
  );
  const traegtMarken = (k: JSONContent) => k.type !== undefined && arten.has(k.type);
  const istCodeMarke = (m: Marke) => ziel.codeTypes.has(m.type);
  const istCode = (k?: JSONContent) => k?.type === 'text' && (k.marks ?? []).some(istCodeMarke);
  // Wörtlich ist eine Marke, unter der Text eigens kodiert wird (Code, Wiki-Link); daran prüft sie ein Platzhalter.
  const woertlich = (m: Marke) => istCodeMarke(m) || (eigene?.(PLATZHALTER_AUF, { type: 'text', text: PLATZHALTER_AUF, marks: [m] }) ?? null) !== null;

  const anwenden = ziel.applyMarkToContent.bind(manager);
  ziel.applyMarkToContent = (marke, inhalt, attrs) =>
    anwenden(marke, inhalt, attrs).map((k) => (traegtMarken(k) ? { ...k, marks: [...(k.marks ?? []), attrs ? { type: marke, attrs } : { type: marke }] } : k));

  /** Code im Text eines Wiki-Links (eigene Kodierung) entfällt: Der Leser läse ihn dort als Text. */
  const codeImWoertlichen = (k: JSONContent): JSONContent =>
    istCode(k) && k.marks!.some((m) => !istCodeMarke(m) && woertlich(m)) ? { ...k, marks: k.marks!.filter((m) => !istCodeMarke(m)) } : k;

  /** Einheit mit Marken, die außen stehen: Knoten mit Marken, Code mit weiterer Marke. */
  const istAusgezeichneteEinheit = (k: JSONContent) =>
    (traegtMarken(k) && !!k.marks?.length) || (istCode(k) && k.marks!.some((m) => !istCodeMarke(m)));

  const gleicheMarke = (m: Marke, n: Marke) => m.type === n.type && JSON.stringify(m.attrs ?? {}) === JSON.stringify(n.attrs ?? {});

  /**
   * Kann die Begrenzung der Marke `m` an der Einheit `i` mit diesem Markdown wirken (siehe oben)? Sonst steht sie
   * außerhalb von ihr. Wo die Einheit selbst mit einem Buchstaben oder einer Ziffer an den Begrenzer grenzt, auch nach
   * Sternchen, die mit ihm verschmelzen (ein Status `**S**`), wirkt er gleich, was daneben steht (`wirktAmRand`).
   * `nachbar` schreibt einen Nachbarn mit den Marken, die die Einheit nicht hat; `rahmen` Öffnung und Schluss der
   * Marken, die nur die Einheit hat und die eigene Zeichen ohne Begrenzer schreiben. Stehen sie außen, grenzt der
   * Begrenzer an sie (Zeichen ohne Breite, dann `[~~$x$~~](u)`: an die Klammer des Links, nicht an das Zeichen); welche
   * Anordnung der Leser so liest, prüft `schachtelung.ts`.
   */
  const begrenzungWirkt = (knoten: JSONContent[], i: number, m: Marke, markdown: string, nachbar: Nachbar, rahmen: Rahmen): boolean => {
    const begrenzer = BEGRENZER[m.type];
    if (!begrenzer) return true;
    const offen = (k?: JSONContent): k is JSONContent => !!k && !(k.marks ?? []).some((n) => n.type === m.type);
    const [vorher, nachher] = [knoten[i - 1], knoten[i + 1]];
    const davor = (k: JSONContent) => [nachbar(k), nachbar(k) + rahmen(k, m)[0]];
    const dahinter = (k: JSONContent) => [nachbar(k), rahmen(k, m)[1] + nachbar(k)];
    if (offen(vorher) && !wirktAmRand(begrenzer, markdown, 'anfang') && !davor(vorher).some((md) => wirktNeben(begrenzer, md, 'ende'))) return false;
    return !offen(nachher) || wirktAmRand(begrenzer, markdown, 'ende') || dahinter(nachher).some((md) => wirktNeben(begrenzer, md, 'anfang'));
  };

  /** Liest der Leser der Marke `m` die Einheit mit diesem Markdown in ihrer Schreibweise? */
  const inhaltGelesen = (m: Marke, markdown: string) => INHALT_GEPRUEFT[m.type]?.(markdown) ?? true;

  /** Steht die Marke `m` außen um die Einheit `i` mit diesem Markdown, so dass der Leser sie dort wieder findet? */
  const aussenGelesen = (knoten: JSONContent[], i: number, m: Marke, markdown: string, nachbar: Nachbar, rahmen: Rahmen) =>
    !woertlich(m) && begrenzungWirkt(knoten, i, m, markdown, nachbar, rahmen) && inhaltGelesen(m, markdown);

  /** Marken eines Knotens beim Schreiben außer Code: am Platzhalter die, die außen stehen. */
  const aussenMarken = (k: JSONContent, geschrieben: JSONContent) =>
    istAusgezeichneteEinheit(k) ? (geschrieben.marks ?? []) : (k.marks ?? []).filter((m) => !istCodeMarke(m));
  const gleicheMarken = (a: Marke[], b: Marke[]) => a.length === b.length && a.every((m) => b.some((n) => gleicheMarke(m, n)));

  /**
   * Erste Stelle, an der Code auf Code mit denselben Marken außen folgt, sonst -1. Ist dort eine Marke entfallen (siehe
   * oben), stießen ihre Zäune aneinander und ergäben einen anderen Code (`` `a``b` `` statt `a` und `b`).
   */
  const zaeuneStossen = (liste: JSONContent[], ersetzt: JSONContent[]) =>
    liste.findIndex(
      (k, i) => istCode(k) && istCode(liste[i + 1]) && gleicheMarken(aussenMarken(k, ersetzt[i]), aussenMarken(liste[i + 1], ersetzt[i + 1])),
    );

  /** Verbindet den Code an `i` und `i + 1` zu einem Code mit den Marken `aussen`; sein Text bleibt ganz. */
  const codeVerbinden = (liste: JSONContent[], i: number, aussen: Marke[]): JSONContent[] => {
    const code = (liste[i].marks ?? []).filter(istCodeMarke);
    const verbunden = { type: 'text', text: `${liste[i].text ?? ''}${liste[i + 1].text ?? ''}`, marks: [...code, ...aussen] };
    return [...liste.slice(0, i), verbunden, ...liste.slice(i + 2)];
  };

  // Kommen die Zeichen der Platzhalter schon im Text vor, schreibt Tiptap selbst (die Auszeichnung an Knoten entfällt).
  const mitPlatzhalterZeichen = (knoten: JSONContent[]) => knoten.some((k) => !!k.text && (k.text.includes(PLATZHALTER_AUF) || k.text.includes(PLATZHALTER_ZU)));

  const schreiben = ziel.renderNodes.bind(manager);
  ziel.renderNodes = (knoten, eltern, trenner, index, ebene) => {
    if (!Array.isArray(knoten) || mitPlatzhalterZeichen(knoten)) return schreiben(knoten, eltern, trenner, index, ebene);
    const vorbereitet = knoten.map(codeImWoertlichen);
    if (!vorbereitet.some(istAusgezeichneteEinheit)) return schreiben(vorbereitet, eltern, trenner, index, ebene);

    /** Markdown der Einheit ohne die Marken, die außen stehen; an ihrer Stelle im Umfeld (src/markdown/umfeld.ts). */
    const einheitSchreiben = (k: JSONContent, i: number): string =>
      istCode(k)
        ? schreiben([vertritt({ ...k, marks: k.marks!.filter(istCodeMarke) }, k)], eltern, '', i, ebene)
        : schreiben(vertritt({ ...k, marks: undefined }, k), eltern, '', i, ebene);

    /** Jede ausgezeichnete Einheit als Platzhalter mit den Marken, die außen stehen; ihr Markdown in `einheiten`. */
    const einsetzen = (liste: JSONContent[]) => {
      const einheiten: string[] = [];
      const ersetzt = liste.map((k, i): JSONContent => {
        if (!istAusgezeichneteEinheit(k)) return k;
        aussenMarkenMelden(k, undefined);
        let markdown = einheitSchreiben(k, i);
        // Der Nachbar, wie er an die Einheit grenzt: mit seinem Code und den Marken, die sie nicht hat, an seiner Stelle
        // im Umfeld (eine Ziffer hinter einer Formel steht dort als Zeichenreferenz, src/markdown/umfeld.ts).
        const nachbar = (n: JSONContent) => {
          const marks = (n.marks ?? []).filter((m) => istCodeMarke(m) || !(k.marks ?? []).some((e) => gleicheMarke(m, e)));
          return ziel.renderNodes([vertritt({ ...n, marks }, n)], eltern, '', i, ebene);
        };
        // Öffnung und Schluss der Marken außer `ohne`, die nur die Einheit hat und die keinen Begrenzer haben (Link).
        const rahmen = (n: JSONContent, ohne: Marke): [string, string] => {
          const nur = (e: Marke) => e !== ohne && !BEGRENZER[e.type] && !woertlich(e) && !(n.marks ?? []).some((x) => gleicheMarke(x, e));
          const marks = (k.marks ?? []).filter(nur);
          if (!marks.length) return ['', ''];
          const geschrieben = ziel.renderNodes([{ type: 'text', text: PLATZHALTER_AUF, marks }], eltern, '', i, ebene);
          const stelle = geschrieben.indexOf(PLATZHALTER_AUF);
          return stelle < 0 ? ['', ''] : [geschrieben.slice(0, stelle), geschrieben.slice(stelle + PLATZHALTER_AUF.length)];
        };
        const aussen = (k.marks ?? []).filter((m) => aussenGelesen(liste, i, m, markdown, nachbar, rahmen));
        if (traegtMarken(k) && aussen.length < k.marks!.length) {
          // Was ihr Markdown über die Nachbarn weiß (Formel hinter Formel, src/markdown/umfeld.ts), gilt ohne die
          // entfallenen Marken; ebenso, wo Tiptap sie ohne Platzhalter schreibt.
          aussenMarkenMelden(k, aussen);
          markdown = einheitSchreiben(k, i);
        }
        if (!aussen.length && !istCode(k)) return k;
        einheiten[i] = markdown;
        return { type: 'text', text: `${PLATZHALTER_AUF}${i}${PLATZHALTER_ZU}`, marks: aussen };
      });
      return { ersetzt, einheiten };
    };

    let liste = vorbereitet;
    for (;;) {
      const { ersetzt, einheiten } = einsetzen(liste);
      const stoss = zaeuneStossen(liste, ersetzt);
      if (stoss < 0) {
        const laufend = einheitenJe.get(manager) ?? [];
        einheitenJe.set(manager, laufend);
        laufend.push(einheiten);
        try {
          return schreiben(ersetzt, eltern, trenner, index, ebene).replace(PLATZHALTER, (_, i: string) => einheiten[Number(i)]);
        } finally {
          laufend.pop();
        }
      }
      liste = codeVerbinden(liste, stoss, aussenMarken(liste[stoss], ersetzt[stoss]));
    }
  };
  ergaenzt.add(manager);
}
