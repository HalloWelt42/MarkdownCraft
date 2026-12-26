/**
 * Listenpunkte und Aufgaben mit eigener Markdown-Ausgabe. Tiptap setzt jeden Block nach dem ersten
 * Absatz eines Punkts ohne Leerzeile darunter; CommonMark liest dann vieles als Fortsetzung des Absatzes davor:
 * `[TOC]`, ein Bild, eine Formel `$$`, eine Tabelle oder eine Fußnote würden Text, eine Trennlinie `---` machte
 * den Absatz zur Überschrift. MarkdownCraft schreibt deshalb jeden weiteren Block nach einer Leerzeile; nur eine Unterliste
 * folgt ihrem Absatz direkt (`- a` / `  - b`), wo sie ihn ohnehin unterbricht. Leerzeilen bleiben ohne Einrückung.
 * Zwischen zwei Blöcken eines Punkts steht dieselbe Fuge wie überall (src/markdown/blockfolge.ts); den
 * Listentrenner dort liest `Listentrenner` unten.
 */
import {
  Extension, type JSONContent, type MarkdownRendererHelpers, type MarkdownToken, type NodeViewRendererProps, type RenderContext,
} from '@tiptap/core';
import type { ResolvedPos } from '@tiptap/pm/model';
import type { Transaction } from '@tiptap/pm/state';
import type { NodeView } from '@tiptap/pm/view';
import { getListMarker, ListItem, OrderedList, TaskItem, TaskList } from '@tiptap/extension-list';
import { blockFuge } from '../../../markdown/blockfolge';
import { findeListenTrenner, istListenTrenner, LISTEN_TRENNER_TOKEN } from '../../../markdown/dialekt';
import { modusFolgen } from './modus';

/** Text eines leeren ersten Absatzes in einem verschachtelten Punkt (wie Tiptap; sonst läse CommonMark `-` als Linie). */
const LEERER_PUNKT = '&nbsp;';

interface PunktForm {
  /** Marke samt Leerzeichen, etwa `- `, `3. ` oder `- [x] `. */
  marke: string;
  /**
   * Marke eines Punkts ohne Text in der ersten Zeile. `- ` mit Leerzeichen am Zeilenende liest marked nicht als
   * Listenpunkt, sondern als Absatz `- ` (CommonMark: leerer Punkt); Aufgaben brauchen das Leerzeichen hinter `[ ]`.
   */
  markeLeer: string;
  /**
   * Einrückung der weiteren Blöcke und der Folgezeilen des ersten Absatzes. Folgezeilen ohne Einrückung (faule
   * Fortsetzung) läse CommonMark gleich, marked aber prüft sie ab der Einrückung des Inhalts: Nach `\## x` endete der
   * Punkt.
   */
  einzug: string;
}

/** Unterlisten, die einen Absatz unterbrechen: Aufzählung, Aufgaben, nummeriert ab 1 (CommonMark). */
function unterbrichtAbsatz(kind: JSONContent): boolean {
  if (kind.type === 'bulletList' || kind.type === 'taskList') return true;
  return kind.type === 'orderedList' && Number(kind.attrs?.start ?? 1) === 1;
}

function einruecken(text: string, einzug: string, ersteZeile: boolean): string {
  return text
    .split('\n')
    .map((zeile, i) => (zeile && (ersteZeile || i > 0) ? einzug + zeile : zeile))
    .join('\n');
}

export function punktSchreiben(knoten: JSONContent, h: MarkdownRendererHelpers, form: PunktForm, verschachtelt: boolean): string {
  const [erster, ...weitere] = knoten.content ?? [];
  if (!erster) return '';
  let haupt = einruecken(h.renderChildren([erster]), form.einzug, false);
  if (verschachtelt && erster.type === 'paragraph' && !erster.content?.length) haupt = LEERER_PUNKT;
  let ausgabe = (haupt ? form.marke : form.markeLeer) + haupt;
  let vorher = erster;
  weitere.forEach((kind, i) => {
    const text = h.renderChild?.(kind, i + 1) ?? h.renderChildren([kind]);
    if (text === undefined || text === null) return;
    // Ohne Text in der ersten Zeile folgt der Block direkt (`- ` / `  # Titel`); nach einer Leerzeile wäre der Punkt
    // zu Ende (CommonMark: höchstens eine Leerzeile am Anfang).
    const direkt = (vorher === erster && !haupt) || (vorher.type === 'paragraph' && unterbrichtAbsatz(kind));
    ausgabe += (direkt ? '\n' : einruecken(blockFuge(vorher.type, kind.type), form.einzug, true)) + einruecken(text.replace(/\n+$/, ''), form.einzug, true);
    vorher = kind;
  });
  return ausgabe;
}

/** Marke des Punkts in seiner Liste: `- ` oder die Nummer wie bei Tiptap. */
function marke(ctx: RenderContext | undefined): string {
  if (ctx?.parentType !== 'orderedList') return '- ';
  const eltern = (ctx.meta?.parentAttrs ?? {}) as { start?: number; type?: string };
  // `?? 1`: eine Liste darf mit 0 beginnen (CommonMark), `|| 1` machte daraus 1.
  return getListMarker(eltern.type, (eltern.start ?? 1) - 1 + (ctx.index || 0), '. ');
}

/**
 * Blöcke eines Punkts ohne Leerzeilen am Rand. Vorn steht eine, wenn die erste Zeile nur die Marke trägt (`-` / `  a`):
 * Tiptap fände dann keinen ersten Absatz und setzte Text ohne Absatz (der ganze Block fiele auf den Rohblock zurück).
 * Hinten stehen Leerzeilen bis zum nächsten Punkt; ab zwei machte Tiptap daraus einen leeren Absatz im Punkt.
 */
function ohneLeerzeilenAmRand(tokens: MarkdownToken[]): MarkdownToken[] {
  let anfang = 0;
  let ende = tokens.length;
  while (anfang < ende && tokens[anfang].type === 'space') anfang++;
  while (ende > anfang && tokens[ende - 1].type === 'space') ende--;
  return tokens.slice(anfang, ende);
}

/** Ist der erste Block des Punkts das `&nbsp;`, das MarkdownCraft für einen leeren ersten Absatz schreibt (wie in der Datei)? */
function leererErsterAbsatz(erstes: MarkdownToken | undefined): boolean {
  return !!erstes && (erstes.type === 'text' || erstes.type === 'paragraph') && [LEERER_PUNKT, '\u00a0'].includes(String(erstes.raw ?? '').trim());
}

export const Listenpunkt = ListItem.extend({
  // `&nbsp;` als erster Absatz ist der leere Absatz, den `punktSchreiben` so schreibt; sonst käme er als Text "&nbsp;"
  // zurück und würde beim nächsten Speichern `&amp;nbsp;` (Zeichenreferenzen).
  parseMarkdown(token, h) {
    const tokens = ohneLeerzeilenAmRand(token.tokens ?? []);
    const punkt = this.parent?.({ ...token, tokens }, h) ?? [];
    if (!leererErsterAbsatz(tokens[0])) return punkt;
    const erster = (Array.isArray(punkt) ? punkt[0] : punkt)?.content?.[0];
    if (erster?.type === 'paragraph') erster.content = [];
    return punkt;
  },
  renderMarkdown: (knoten, h, ctx) => {
    const m = marke(ctx);
    // Nummerierte Punkte richten ihren Inhalt an der Marke aus (`1. ` = 3 Zeichen), Aufzählungen 2 Leerzeichen tief.
    const einzug = ctx?.parentType === 'orderedList' ? ' '.repeat(Math.max(h.indent('').length, m.length)) : h.indent('');
    return punktSchreiben(knoten, h, { marke: m, markeLeer: m.trimEnd(), einzug }, (ctx?.level ?? 1) > 1);
  },
});

function aufgabenForm(haken: string, einzug: string): PunktForm {
  const marke = `- [${haken}] `;
  return { marke, markeLeer: marke, einzug };
}

export const Aufgabe = TaskItem.extend({
  // Blöcke unter einer Aufgabe in einem Listenpunkt lext marked ohne die oberste Ebene: Absätze kämen als Text ohne
  // Absatz, und der ganze Listenpunkt fiele auf den Rohblock zurück. Den Rest nach Unteraufgaben lext Tiptap
  // für sich; ein Listentrenner dort sähe die Liste davor nicht und wird hier zugeordnet.
  parseMarkdown(token, h) {
    const verschachtelt = (token.nestedTokens as MarkdownToken[] | undefined) ?? [];
    for (const t of verschachtelt) if (t.type === 'text') t.type = 'paragraph';
    listenTrennerZuordnen(verschachtelt);
    return this.parent?.(token, h) ?? [];
  },
  renderMarkdown: (knoten, h) =>
    punktSchreiben(knoten, h, aufgabenForm(knoten.attrs?.checked ? 'x' : ' ', h.indent('')), false),
  addCommands() {
    return {
      ...this.parent?.(),
      aufgabeAbhaken:
        () =>
        ({ state, tr, dispatch }) => {
          const stelle = aufgabeAnSchreibmarke(state.selection.$head);
          if (stelle === null) return false;
          if (dispatch) abhaken(tr, stelle);
          return true;
        },
    };
  },
  addNodeView() {
    const ansichtVonTiptap = this.parent?.();
    if (!ansichtVonTiptap) return null;
    return (eigenschaften) => kaestchenBedienen(ansichtVonTiptap(eigenschaften), eigenschaften);
  },
});

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    ktAufgabe: {
      /** Hakt die Aufgabe mit der Schreibmarke ab oder nimmt den Haken weg; außerhalb einer Aufgabe geht es nicht. */
      aufgabeAbhaken: () => ReturnType;
    };
  }
}

/** Stelle der innersten Aufgabe um `$stelle` oder null. */
function aufgabeAnSchreibmarke($stelle: ResolvedPos): number | null {
  for (let tiefe = $stelle.depth; tiefe > 0; tiefe--) if ($stelle.node(tiefe).type.name === 'taskItem') return $stelle.before(tiefe);
  return null;
}

function abhaken(tr: Transaction, stelle: number): void {
  const knoten = tr.doc.nodeAt(stelle);
  if (knoten) tr.setNodeMarkup(stelle, undefined, { ...knoten.attrs, checked: !knoten.attrs.checked });
}

/**
 * Das Kästchen einer Aufgabe mit der Tastatur: Enter und Leertaste haken ab, der Fokus bleibt auf dem
 * Kästchen (Tiptap holte ihn beim Abhaken in den Text). Andere Tasten gehen nicht an den Text (`tabhalt.ts`), Tab führt
 * weiter. Beim Lesen ist es gesperrt (`aria-disabled`, das Aussehen bleibt) und damit kein Halt; Tiptap nähme den Haken
 * dort ohnehin gleich wieder weg.
 */
function kaestchenBedienen(ansicht: NodeView, { view, getPos }: NodeViewRendererProps): NodeView {
  const kaestchen = ansicht.dom instanceof HTMLElement ? ansicht.dom.querySelector<HTMLInputElement>('input[type="checkbox"]') : null;
  if (!kaestchen) return ansicht;
  const sperren = (bearbeitbar: boolean) => {
    if (bearbeitbar) kaestchen.removeAttribute('aria-disabled');
    else kaestchen.setAttribute('aria-disabled', 'true');
  };
  sperren(view.editable);
  const abmelden = modusFolgen(view, sperren);
  kaestchen.addEventListener('keydown', (e) => {
    if ((e.key !== 'Enter' && e.key !== ' ') || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    const stelle = getPos();
    if (!view.editable || typeof stelle !== 'number') return;
    const tr = view.state.tr;
    abhaken(tr, stelle);
    view.dispatch(tr);
  });
  const abbauVonTiptap = ansicht.destroy?.bind(ansicht);
  // Sperren und Halt für Tab ändern nur Attribute des Kästchens, nicht den Inhalt.
  ansicht.ignoreMutation = (m) => m.type === 'attributes' && m.target === kaestchen;
  ansicht.destroy = () => {
    abmelden();
    abbauVonTiptap?.();
  };
  return ansicht;
}

/**
 * Nummerierte Liste, gelesen von marked wie jede Liste (CommonMark). Der eigene Leser von Tiptap zieht den Inhalt
 * eines Punkts um ein Zeichen zu wenig aus (`1. ` ist 3 Zeichen breit, abgezogen werden 2): Absätze und Code darunter
 * bekamen ein Leerzeichen vorne, das mit jedem Speichern wuchs, und die zweite Aufgabe einer Unterliste wurde ein
 * Unterpunkt der ersten. Der leere Tokenizer gibt jede Zeile an marked weiter. Römische und Buchstaben-
 * Nummern (`i.`, `a.`) kennt CommonMark nicht; sie bleiben Text, wie in anderen Programmen.
 */
export const NummerierteListe = OrderedList.extend({
  markdownTokenizer: { name: 'orderedList', level: 'block', start: () => -1, tokenize: () => undefined },
  // Punkte wie bei der Aufzählung über den Listenpunkt, sonst gingen Auszeichnungen in engen Listen verloren.
  parseMarkdown: (token, helpers) => {
    if (token.type !== 'list' || !token.ordered) return [];
    const start = token.start === '' || token.start === undefined ? 1 : Number(token.start);
    return helpers.createNode('orderedList', start === 1 ? undefined : { start }, helpers.parseChildren(token.items ?? []));
  },
});

/** Erste nicht leere Zeile eine Aufgabe `- [ ] x`? (Großzügig: Genau prüft der Leser von Tiptap.) */
const AUFGABE_VORN = /^\s*[-+*]\s+\[[ xX]\]\s/;

/**
 * Das Stück von `src`, das der Leser der Aufgabenliste höchstens braucht, oder null ohne Aufgabe am Anfang. Die Liste
 * endet spätestens an der ersten Zeile ohne Einzug, die keine Aufgabe ist; diese Zeile gehört noch dazu, denn der Leser
 * schaut hinter Leerzeilen auf sie.
 */
export function aufgabenAusschnitt(src: string): string | null {
  if (!AUFGABE_VORN.test(src)) return null;
  const danach = /\n(?=\S)(?![-+*][^\S\n]+\[[ xX]\][^\S\n])/g;
  danach.lastIndex = src.search(/\S/);
  const treffer = danach.exec(src);
  const ende = treffer ? src.indexOf('\n', treffer.index + 1) : -1;
  return ende < 0 ? src : src.slice(0, ende + 1);
}

const aufgabenLeser = TaskList.config.markdownTokenizer!;

/**
 * Aufgabenliste von Tiptap. Ihr Leser teilt jedes Mal den ganzen Rest der Datei in Zeilen, auch wenn dort keine Aufgabe
 * steht; er bekommt nur noch das Stück, das er braucht, mit demselben Ergebnis.
 */
export const Aufgabenliste = TaskList.extend({
  markdownTokenizer: {
    ...aufgabenLeser,
    tokenize(src, tokens, lexer) {
      const ausschnitt = aufgabenAusschnitt(src);
      return ausschnitt === null ? undefined : aufgabenLeser.tokenize(ausschnitt, tokens, lexer);
    },
  },
});

/** Tokenarten einer Liste: marked (`list`) und die Aufgabenliste von Tiptap (`taskList`). */
const LISTEN_TOKENS = new Set(['list', 'taskList']);

const istListe = (t: MarkdownToken | undefined) => !!t && LISTEN_TOKENS.has(t.type ?? '');

/** Macht einen leeren Kommentar zwischen zwei Listen-Tokens zum Listentrenner (für getrennt gelexte Teile). */
function listenTrennerZuordnen(tokens: MarkdownToken[]): void {
  const bloecke = tokens.filter((t) => t.type !== 'space');
  bloecke.forEach((t, i) => {
    if (t.type === 'html' && istListe(bloecke[i - 1]) && istListe(bloecke[i + 1]) && istListenTrenner(t.raw ?? '')) {
      t.type = LISTEN_TRENNER_TOKEN;
    }
  });
}

/**
 * Liest den Listentrenner `<!-- -->` zwischen zwei Listen (src/markdown/blockfolge.ts) als Abstand: Er ergibt keinen
 * Knoten, und die Brücke zählt ihn auf der obersten Ebene zum Abstand. Ohne Liste davor und danach bleibt ein leerer
 * Kommentar, was er war (Rohblock).
 */
export const Listentrenner = Extension.create({
  name: 'listentrenner',
  markdownTokenName: LISTEN_TRENNER_TOKEN,
  markdownTokenizer: {
    name: LISTEN_TRENNER_TOKEN,
    level: 'block',
    start: () => -1,
    tokenize(src, tokens) {
      // Zuerst der Text: Er entscheidet fast immer, ohne die Tokens davor durchzugehen.
      const raw = findeListenTrenner(src);
      return raw && istListe([...tokens].reverse().find((t) => t.type !== 'space')) ? { type: LISTEN_TRENNER_TOKEN, raw } : undefined;
    },
  },
  parseMarkdown: () => [],
});
