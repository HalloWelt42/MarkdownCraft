/**
 * Offene Eingaben vor dem Verlassen der Seite: Formelfeld, Formel-Werkstatt, Quelltext von Diagramm und
 * SVG und Rohblock halten Eingaben, die erst beim Beenden ins Dokument kommen. Solange so eine Eingabe offen ist,
 * meldet ihre Ansicht sie hier an. Die Hülle nimmt den Editor als einen Teilnehmer ihrer Pforte vor dem Verlassen
 * und ruft über `MarkdownCraftEditor` alle ab, noch bevor gespeichert und der Editor abgebaut wird; im Abbau
 * wäre es zu spät, dann ist schon das neue Dokument offen.
 *
 * Über das Neuladen: Was eine offene Eingabe noch nicht übernommen hat, liest `eingabenEntwuerfe` als
 * Entwurf je Knoten; die Hülle merkt ihn sich (`oberflaeche/dienste/entwuerfe.ts`). Nach dem Laden gibt
 * `entwuerfeEinsetzen` ihn an die Ansicht des Knotens zurück (Ereignis `ENTWURF_EREIGNIS`), die ihre Eingabe damit
 * wieder öffnet, noch nicht übernommen; übernommen wird erst, was der Nutzer danach tippt oder abschließt.
 *
 * Zurück kommt er nur an denselben Knoten: gleicher Typ an derselben Stelle, mit demselben Umfeld davor und dahinter
 * (`UMFELD`), und die Ansicht prüft dazu, dass die Quelle noch dieselbe ist. Hat ein anderes Gerät die Datei so
 * geändert, dass an der Stelle nun ein fremder, gleicher Knoten steht, stimmt das Umfeld nicht, und der Entwurf entfällt
 * still. Ein Knoten, der leer nicht in die Datei kommt (eine neue Formel im Text), fehlt nach dem Laden; stimmt das
 * Umfeld, legt der Editor ihn an seiner Stelle wieder an. Das ist keine Änderung (`ohneAenderung`): Die Seite gilt
 * nicht als geändert, und Rückgängig kennt den Schritt nicht. Seine Ansicht erfährt, dass er wieder angelegt ist;
 * übernimmt sie ihn, nimmt sie ihn ebenso zurück (`angelegtenEntfernen`) und fügt ihn neu ein, als einen Schritt, den
 * Rückgängig ganz zurücknimmt.
 */
import type { Node as PmNode } from '@tiptap/pm/model';
import type { Transaction } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';

export interface OffeneEingabe {
  /**
   * Übernimmt die Eingabe ins Dokument, ohne den Fokus zu holen. Was sich nur verwerfen ließe, fragt nach (in der App);
   * false heißt dann: bleiben.
   */
  uebernehmen(): boolean | Promise<boolean>;
  /** Verwirft die Eingabe (die Seite geht in den Papierkorb); nichts kommt ins Dokument. */
  verwerfen(): void;
  /**
   * Bringt, was schon getippt ist und nur auf eine Tipp-Pause wartet, sofort ins Dokument; die Eingabe bleibt offen
   * (Mod+S). Ohne `festhalten` steht schon alles im Dokument, was dort hingehört, solange die Eingabe offen ist.
   */
  festhalten?(): void;
  /** Holt den Fokus zur Eingabe, wenn sie bleiben wollte. */
  fokussieren?(): void;
  /** Was die Eingabe noch nicht übernommen hat, für das Neuladen; null, wenn nichts offen ist. */
  entwurf?(): KnotenEntwurf | null;
}

/** Entwurf einer Eingabe, wie die Ansicht ihres Knotens ihn kennt. */
export interface KnotenEntwurf {
  /** Welche Eingabe des Knotens offen ist, etwa `feld` oder `werkstatt` einer Formel. */
  readonly art: string;
  readonly pos: number;
  /** Quelle des Knotens im Dokument (LaTeX, Quelltext): Nur ein Knoten mit derselben Quelle nimmt den Entwurf zurück. */
  readonly vorher: string;
  /** Der laufende Text der Eingabe. */
  readonly text: string;
  /** Der Knoten kommt so nicht in die Datei (eine neue, leere Formel im Text): Nach dem Laden fehlt er an seiner Stelle. */
  readonly ungeschrieben?: boolean;
}

/** Entwurf einer Eingabe im Editor, wie er gemerkt wird: dazu Typ und Umfeld des Knotens. */
export interface EingabeEntwurf extends KnotenEntwurf {
  readonly typ: string;
  /** Text vor und hinter dem Knoten (je `UMFELD` Stellen), um denselben Knoten wiederzuerkennen. */
  readonly davor: string;
  readonly danach: string;
}

/** Wie weit das Umfeld eines Knotens vor und hinter ihm reicht, in Stellen des Dokuments. */
export const UMFELD = 64;

/** Ereignis an der Ansicht eines Knotens, das einen gemerkten Entwurf zurückgibt (`detail`: der `KnotenEntwurf`). */
export const ENTWURF_EREIGNIS = 'kt-entwurf';

const offen = new WeakMap<EditorView, Set<OffeneEingabe>>();

function liste(view: EditorView): OffeneEingabe[] {
  return [...(offen.get(view) ?? [])];
}

/** Meldet eine offene Eingabe an; sie gilt, bis `signal` abbricht (Eingabe beendet oder Ansicht abgebaut). */
export function eingabeAnmelden(view: EditorView, eingabe: OffeneEingabe, signal: AbortSignal): void {
  if (signal.aborted) return;
  let eintraege = offen.get(view);
  if (!eintraege) {
    eintraege = new Set();
    offen.set(view, eintraege);
  }
  const angemeldet = eintraege;
  angemeldet.add(eingabe);
  signal.addEventListener('abort', () => angemeldet.delete(eingabe), { once: true });
}

/**
 * Übernimmt alle offenen Eingaben der Ansicht nacheinander; false, sobald eine bleiben will. Wird die Ansicht dabei
 * abgebaut, ist nichts mehr offen: keine weitere Eingabe, true wie nach dem Abbau des Editors.
 */
export async function eingabenUebernehmen(view: EditorView): Promise<boolean> {
  for (const eingabe of liste(view)) {
    if (view.isDestroyed) return true;
    if (!(await eingabe.uebernehmen())) return false;
  }
  return true;
}

/** Hält fest, was die offenen Eingaben der Ansicht schon getippt haben; alle bleiben offen. */
export function eingabenFesthalten(view: EditorView): void {
  for (const eingabe of liste(view)) eingabe.festhalten?.();
}

/** Verwirft alle offenen Eingaben der Ansicht. */
export function eingabenVerwerfen(view: EditorView): void {
  for (const eingabe of liste(view)) eingabe.verwerfen();
}

/** Holt den Fokus zur ersten offenen Eingabe, die das kann (etwa die Werkstatt nach "Weiter bearbeiten"). */
export function eingabeFokussieren(view: EditorView): void {
  liste(view).find((e) => e.fokussieren)?.fokussieren?.();
}

/** Liest gemerkte Entwürfe; Unbrauchbares entfällt, ganz Unbrauchbares ist null. */
export function eingabenEntwuerfePruefen(gemerkt: unknown): EingabeEntwurf[] | null {
  if (!Array.isArray(gemerkt)) return null;
  const entwuerfe: EingabeEntwurf[] = [];
  for (const e of gemerkt) {
    const { art, pos, vorher, text, typ, davor, danach, ungeschrieben } = (e ?? {}) as Record<string, unknown>;
    const texte = [art, vorher, text, typ, davor, danach];
    if (!texte.every((w) => typeof w === 'string') || !Number.isInteger(pos)) continue;
    entwuerfe.push({
      art: art as string, pos: pos as number, vorher: vorher as string, text: text as string, typ: typ as string,
      davor: davor as string, danach: danach as string, ...(ungeschrieben === true ? { ungeschrieben: true } : {}),
    });
  }
  return entwuerfe.length ? entwuerfe : null;
}

/** Text vor `von` und hinter `bis`, je `UMFELD` Stellen; Knoten ohne Text zählen als ein Zeichen. */
function umfeld(doc: PmNode, von: number, bis: number): { davor: string; danach: string } {
  return {
    davor: doc.textBetween(Math.max(0, von - UMFELD), von, '\n', '\ufffc'),
    danach: doc.textBetween(bis, Math.min(doc.content.size, bis + UMFELD), '\n', '\ufffc'),
  };
}

/** Entwürfe aller offenen Eingaben der Ansicht, die etwas noch nicht übernommen haben. */
export function eingabenEntwuerfe(view: EditorView): EingabeEntwurf[] {
  const { doc } = view.state;
  const entwuerfe: EingabeEntwurf[] = [];
  for (const eingabe of liste(view)) {
    const entwurf = eingabe.entwurf?.();
    const knoten = entwurf ? doc.nodeAt(entwurf.pos) : null;
    if (entwurf && knoten) entwuerfe.push({ ...entwurf, typ: knoten.type.name, ...umfeld(doc, entwurf.pos, entwurf.pos + knoten.nodeSize) });
  }
  return entwuerfe;
}

/**
 * Gibt gemerkte Entwürfe an die Ansichten ihrer Knoten zurück, von vorn nach hinten (ein wieder angelegter Knoten
 * rückt die Stellen dahinter zurecht); was keinen gleichen Knoten findet, entfällt.
 */
export function entwuerfeEinsetzen(view: EditorView, entwuerfe: readonly EingabeEntwurf[]): void {
  for (const entwurf of [...entwuerfe].sort((a, b) => a.pos - b.pos)) {
    const gefunden = knotenFinden(view, entwurf);
    if (!gefunden) continue;
    const dom = view.nodeDOM(entwurf.pos);
    const detail: EntwurfZustellung = { entwurf, angelegt: gefunden === 'angelegt' };
    if (dom instanceof HTMLElement) dom.dispatchEvent(new CustomEvent<EntwurfZustellung>(ENTWURF_EREIGNIS, { detail }));
  }
}

/** Was die Ansicht eines Knotens bekommt: den Entwurf und ob ihr Knoten dafür wieder angelegt ist. */
export interface EntwurfZustellung {
  readonly entwurf: KnotenEntwurf;
  readonly angelegt: boolean;
}

/**
 * Steht derselbe Knoten an der Stelle des Entwurfs (`vorhanden`)? Ein ungeschriebener, der fehlt, wird dort wieder
 * angelegt (`angelegt`); sonst null.
 */
function knotenFinden(view: EditorView, entwurf: EingabeEntwurf): 'vorhanden' | 'angelegt' | null {
  const { doc } = view.state;
  if (entwurf.pos < 0 || entwurf.pos > doc.content.size) return null;
  const gleich = (u: { davor: string; danach: string }) => u.davor === entwurf.davor && u.danach === entwurf.danach;
  const knoten = doc.nodeAt(entwurf.pos);
  if (knoten?.type.name === entwurf.typ) return gleich(umfeld(doc, entwurf.pos, entwurf.pos + knoten.nodeSize)) ? 'vorhanden' : null;
  if (!entwurf.ungeschrieben || !gleich(umfeld(doc, entwurf.pos, entwurf.pos))) return null;
  const typ = view.state.schema.nodes[entwurf.typ];
  const $stelle = doc.resolve(entwurf.pos);
  if (!typ || !$stelle.parent.canReplaceWith($stelle.index(), $stelle.index(), typ)) return null;
  view.dispatch(ohneAenderung(view.state.tr.insert(entwurf.pos, typ.create())));
  return 'angelegt';
}

/**
 * Ein Schritt, der keine Änderung ist (ein Knoten für einen Entwurf, der leer nicht in die Datei kommt): außerhalb des
 * Verlaufs, und die Hülle erfährt nichts davon (Tiptap meldet ihn nicht als `update`).
 */
function ohneAenderung(tr: Transaction): Transaction {
  return tr.setMeta('addToHistory', false).setMeta('preventUpdate', true);
}

/** Nimmt einen wieder angelegten Knoten an `pos` zurück, so wie er kam: ohne Änderung. */
export function angelegtenEntfernen(view: EditorView, pos: number): void {
  const knoten = view.state.doc.nodeAt(pos);
  if (knoten) view.dispatch(ohneAenderung(view.state.tr.delete(pos, pos + knoten.nodeSize)));
}

/** Nimmt an der Ansicht eines Knotens gemerkte Entwürfe an, solange `signal` läuft; `angelegt` siehe `EntwurfZustellung`. */
export function entwurfEmpfangen(
  dom: HTMLElement,
  signal: AbortSignal,
  annehmen: (entwurf: KnotenEntwurf, angelegt: boolean) => void,
): void {
  dom.addEventListener(ENTWURF_EREIGNIS, (e) => {
    const { entwurf, angelegt } = (e as CustomEvent<EntwurfZustellung>).detail;
    annehmen(entwurf, angelegt);
  }, { signal });
}
