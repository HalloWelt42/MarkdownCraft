/**
 * Auf- und Zuklappen von Überschriften und Aufklappern, mit einem Zustand für beide.
 *
 * - Eine Überschrift verbirgt ihren Abschnitt: die folgenden Geschwister im selben Container bis zur nächsten
 *   gleich hohen oder höheren Überschrift; ein Aufklapper mit Überschrift als Titel zählt wie eine Überschrift.
 *   Das gilt auf jeder Ebene (oberste, Aufklapper, Spalten, Hinweisbox, Zitat), nur nicht in den Containern
 *   aus `ohneKlappen` (Tabellenzellen, Listenpunkte: dort fehlt links der Platz für den Pfeil). Eine Überschrift ohne
 *   Abschnitt (gleich danach die nächste) hat keinen Pfeil.
 * - Ein Aufklapper verbirgt seinen Inhalt. Vorgabe ist der Zustand in der Datei (`<details open>`).
 * - Der Zustand gehört dem Gerät, nie der Datei: Was von der Vorgabe abweicht, geht je Überschrift bzw. Aufklapper
 *   (Schlüssel aus Anker oder Titel) an den Speicher des Kontexts und gilt nach dem Neuladen wieder.
 * - Springen (Gliederung, Link, Suche) legt das Ziel frei; die Schreibmarke bleibt nie in Verborgenem.
 * - Zieht eine Überschrift mit ihrem Abschnitt (oder ein Aufklapper) als Ganzes um, bleibt sie, wie sie war.
 * - Halt für Tab ist beim Bearbeiten nur der Knopf des innersten Abschnitts bzw. Aufklappers mit der Auswahl; das meldet
 *   `klappHalte` an die Regel für alle Bedienelemente (`tabhalt.ts`).
 */
import { Extension, type Editor } from '@tiptap/core';
import type { Node as PMKnoten } from '@tiptap/pm/model';
import { NodeSelection, Plugin, PluginKey, Selection, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import { AnkerVergabe } from '../../../markdown/anker';
import type { KlappSpeicher } from '../../vertrag';
import { TEXTE_EDITOR_BASIS as T } from '../../../texte/editor-basis';
import { abschnittIn, abschnittsKnoten } from './abschnitt';
import { dekorationenNachfuehren, geaenderteBloecke, type GeaenderteBloecke } from './dekorationsfolge';
import { symbol } from './dom';
import { haltQuelleAnmelden, verlaufTaste } from './tabhalt';
import { BASIS_KNOTEN } from './knotennamen';
import { ueberschriftenListe } from './ueberschriften';
import { umgezogeneStelle } from './umzug';

export interface KlappOptionen {
  /** Speicher der Seite, die der Editor gerade zeigt; null: der Zustand gilt nur, solange sie offen ist. */
  speicher: () => KlappSpeicher | null;
  /** Container, in denen Überschriften keinen Klapp-Pfeil bekommen. */
  ohneKlappen: readonly string[];
}

/** Was klappt: eine Überschrift mit ihrem Abschnitt oder ein Aufklapper mit seinem Inhalt. */
export type KlappArt = 'ueberschrift' | 'aufklapper';

interface Klappbar {
  art: KlappArt;
  pos: number;
  ende: number;
  /** Schlüssel im Speicher: `u:` Überschrift, `a:` Aufklapper mit Überschrift, `t:` Aufklapper mit Titel (je Anker). */
  schluessel: string;
  vorgabeZu: boolean;
  zu: boolean;
  /** Zugeklappt verborgen: [von, bis). */
  von: number;
  bis: number;
  /** Ende des Texts der Überschrift bzw. des Titels; dorthin geht die Schreibmarke beim Zuklappen. */
  titelEnde: number;
  /** Text der Überschrift bzw. des Titels. */
  titel: string;
}

export type KlappAktion =
  | { art: 'umschalten'; pos: number }
  | { art: 'setzen'; pos: number; zu: boolean }
  /** Öffnet alles, was `pos` verbirgt; `mitZiel` auch die Überschrift bzw. den Aufklapper an `pos` selbst. */
  | { art: 'freilegen'; pos: number; mitZiel: boolean }
  | { art: 'alle'; zu: boolean };

interface KlappStand {
  speicher: KlappSpeicher | null;
  /** Stelle -> zugeklappt, nur Abweichungen von der Vorgabe. */
  gesetzt: ReadonlyMap<number, boolean>;
  klappbare: readonly Klappbar[];
  dekorationen: DecorationSet;
}

const klappSchluessel = new PluginKey<KlappStand>('ktKlappen');

const KNOTEN = BASIS_KNOTEN;

// ---------- Was sich klappen lässt ----------

function klappbareBestimmen(doc: PMKnoten, gesetzt: ReadonlyMap<number, boolean>, ohneKlappen: ReadonlySet<string>): Klappbar[] {
  const anker = new Map(ueberschriftenListe(doc).map((u) => [u.pos, u.anker]));
  const titelVergabe = new AnkerVergabe();
  const liste: Klappbar[] = [];
  doc.descendants((knoten, pos, eltern, index) => {
    if (knoten.type.name === KNOTEN.ueberschrift) {
      if (eltern && !ohneKlappen.has(eltern.type.name)) {
        const { von, bis, leer } = abschnittIn(eltern, index, pos);
        // Ohne Abschnitt (gleich die nächste Überschrift) gibt es nichts zu klappen und keinen Pfeil.
        if (!leer) liste.push({ art: 'ueberschrift', pos, ende: von, schluessel: `u:${anker.get(pos)}`, vorgabeZu: false, zu: gesetzt.get(pos) ?? false, von, bis, titelEnde: von - 1, titel: knoten.textContent });
      }
      return false;
    }
    if (knoten.type.name === KNOTEN.aufklapper && knoten.childCount === 2) {
      const titel = knoten.child(0);
      const titelAnker = anker.get(pos + 1);
      const schluessel = titelAnker !== undefined ? `a:${titelAnker}` : `t:${titelVergabe.anker(titel.textContent)}`;
      const vorgabeZu = !knoten.attrs.offenInDatei;
      const von = pos + 1 + titel.nodeSize;
      liste.push({
        art: 'aufklapper',
        pos,
        ende: pos + knoten.nodeSize,
        schluessel,
        vorgabeZu,
        zu: gesetzt.get(pos) ?? vorgabeZu,
        von,
        bis: von + knoten.child(1).nodeSize,
        titelEnde: pos + titel.nodeSize,
        titel: titel.textContent,
      });
      return true;
    }
    return !knoten.isTextblock;
  });
  return liste;
}

/**
 * Neue Stelle einer Überschrift bzw. eines Aufklappers, der mit `tr` als Ganzes umgezogen ist (Ziehen am Griff, "Nach
 * oben" und "Nach unten", Rückgängig davon): derselbe Knoten (`umzug.ts`, nie eine Kopie), eine Überschrift
 * mit demselben Abschnitt. Sonst null, und es gilt die Vorgabe; so verbirgt nichts, was zugeklappt ankommt, einen Block,
 * der vorher zu sehen war.
 */
function umgezogen(tr: Transaction, pos: number): number | null {
  const ziel = umgezogeneStelle(tr, pos);
  if (ziel === null) return null;
  const vorher = abschnittsKnoten(tr.before, pos);
  const nachher = abschnittsKnoten(tr.doc, ziel);
  return vorher.length === nachher.length && vorher.every((k, i) => k === nachher[i]) ? ziel : null;
}

/** Äußerster zugeklappter Bereich, der `pos` verbirgt. */
function verbergenderBereich(klappbare: readonly Klappbar[], pos: number): Klappbar | undefined {
  return klappbare.find((k) => k.zu && k.von <= pos && pos < k.bis);
}

function aktionAnwenden(klappbare: readonly Klappbar[], gesetzt: Map<number, boolean>, aktion: KlappAktion): void {
  const zuVon = (k: Klappbar) => gesetzt.get(k.pos) ?? k.vorgabeZu;
  switch (aktion.art) {
    case 'umschalten':
    case 'setzen': {
      const k = klappbare.find((x) => x.pos === aktion.pos);
      if (k) gesetzt.set(k.pos, aktion.art === 'setzen' ? aktion.zu : !zuVon(k));
      return;
    }
    case 'freilegen':
      for (const k of klappbare) {
        const verbirgt = k.von <= aktion.pos && aktion.pos < k.bis;
        const istZiel = aktion.mitZiel && aktion.pos >= k.pos && aktion.pos < k.von;
        if ((verbirgt || istZiel) && zuVon(k)) gesetzt.set(k.pos, false);
      }
      return;
    case 'alle':
      for (const k of klappbare) gesetzt.set(k.pos, aktion.zu);
  }
}

// ---------- Darstellung ----------

/** Beschriftung und Zustand eines Pfeils; ändert nur, was abweicht. */
function pfeilBeschriften(knopf: HTMLElement, zu: boolean, titel: string): void {
  const beschriftung = zu ? T.ueberschrift.ausklappen(titel) : T.ueberschrift.einklappen(titel);
  if (knopf.getAttribute('aria-label') !== beschriftung) {
    knopf.title = beschriftung;
    knopf.setAttribute('aria-label', beschriftung);
  }
  if (knopf.getAttribute('aria-expanded') !== String(!zu)) knopf.setAttribute('aria-expanded', String(!zu));
}

/** Klasse des Knopfs, der klappt, je Art; er steht direkt im Block: Pfeil der Überschrift, Knopf des Aufklappers. */
const KNOPF_KLASSE: Record<KlappArt, string> = { ueberschrift: 'kt-klapp', aufklapper: 'kt-aufklapper-knopf' };

/**
 * Knopf, der klappt, für Überschriften und Aufklapper gleich: Die Maus nimmt dem Text den Fokus nicht. Ein Halt für
 * Tab ist er beim Bearbeiten nur, solange die Auswahl in seinem Abschnitt bzw. Aufklapper steht (`klappHalte`); Enter
 * und Leertaste klappen. Tasten behält er für sich bis auf Rückgängig und Wiederholen (`verlaufTaste`).
 */
export function klappKnopf(art: KlappArt, umschalten: () => void, weitereKlassen = ''): HTMLButtonElement {
  const knopf = document.createElement('button');
  knopf.type = 'button';
  knopf.className = `${KNOPF_KLASSE[art]}${weitereKlassen ? ` ${weitereKlassen}` : ''}`;
  knopf.contentEditable = 'false';
  knopf.append(symbol('fa-solid fa-chevron-right'));
  knopf.addEventListener('mousedown', (e) => e.preventDefault());
  knopf.addEventListener('click', (e) => {
    e.preventDefault();
    umschalten();
  });
  return knopf;
}

/** Pfeil vor einer Überschrift. */
function ueberschriftPfeil(view: EditorView, getPos: () => number | undefined, zu: boolean, titel: string): HTMLElement {
  const knopf = klappKnopf(
    'ueberschrift',
    () => {
      const pos = getPos();
      if (pos !== undefined) klappUmschalten(view, view.state.doc.resolve(pos).before());
    },
    'kt-nicht-drucken',
  );
  pfeilBeschriften(knopf, zu, titel);
  return knopf;
}

function dekorationenBauen(doc: PMKnoten, klappbare: readonly Klappbar[]): Decoration[] {
  const dekorationen: Decoration[] = [];
  for (const k of klappbare) {
    if (k.art === 'aufklapper') {
      // Die Ansicht des Aufklappers liest `klappOffen` und zeigt den Inhalt nur mit der Klasse `kt-offen`.
      dekorationen.push(Decoration.node(k.pos, k.ende, k.zu ? {} : { class: 'kt-offen' }, { klappOffen: !k.zu }));
      continue;
    }
    // Vor dem Text, links in der Rinne; absolut gesetzt, damit der Text nicht rückt. Beim Klappen bleibt der Pfeil
    // dasselbe Element, so bleibt der Fokus der Tastatur auf ihm; Beschriftung und Zustand zieht `pfeileAbgleichen` nach.
    dekorationen.push(
      Decoration.widget(k.pos + 1, (view, getPos) => ueberschriftPfeil(view, getPos, k.zu, k.titel), {
        side: -1,
        ignoreSelection: true,
        key: 'kt-klapp',
        stopEvent: (e) => !verlaufTaste(e),
      }),
    );
    if (!k.zu) continue;
    dekorationen.push(Decoration.node(k.pos, k.ende, { class: 'kt-zugeklappt' }));
    const $von = doc.resolve(k.von);
    const eltern = $von.parent;
    let stelle = k.von;
    for (let i = $von.index(); stelle < k.bis && i < eltern.childCount; i++) {
      const kind = eltern.child(i);
      dekorationen.push(Decoration.node(stelle, stelle + kind.nodeSize, { class: 'kt-eingeklappt' }));
      stelle += kind.nodeSize;
    }
  }
  return dekorationen;
}

/** Zeigt `k` dasselbe wie `alt`, das um `versatz` rückte? Eine zugeklappte Überschrift nie: Sie blendet Blöcke hinter sich aus. */
function gleichGerueckt(alt: Klappbar, k: Klappbar, versatz: number): boolean {
  const eigenstaendig = k.art === 'aufklapper' || (!k.zu && !alt.zu);
  return eigenstaendig && k.art === alt.art && k.zu === alt.zu && k.pos === alt.pos + versatz;
}

/**
 * Dekorationen für `klappbare`: In einem geänderten Dokument nur die der geänderten Blöcke neu, solange davor und dahinter
 * dasselbe klappt wie vorher (eine Überschrift verliert ihren Pfeil, wenn ihr Abschnitt leer wird). Sonst alle.
 */
function dekorationenFuer(doc: PMKnoten, klappbare: readonly Klappbar[], alt?: { stand: KlappStand; doc: PMKnoten }): DecorationSet {
  const alle = () => DecorationSet.create(doc, dekorationenBauen(doc, klappbare));
  if (!alt) return alle();
  const b: GeaenderteBloecke = geaenderteBloecke(alt.doc, doc);
  const davor = klappbare.filter((k) => k.pos < b.von);
  const davorAlt = alt.stand.klappbare.filter((k) => k.pos < b.von);
  const danach = klappbare.filter((k) => k.pos >= b.bisNeu);
  const danachAlt = alt.stand.klappbare.filter((k) => k.pos >= b.bisAlt);
  const gleich = (neu: Klappbar[], vorher: Klappbar[], versatz: number) => neu.length === vorher.length && neu.every((k, i) => gleichGerueckt(vorher[i], k, versatz));
  if (!gleich(davor, davorAlt, 0) || !gleich(danach, danachAlt, b.bisNeu - b.bisAlt)) return alle();
  const mitte = klappbare.filter((k) => k.pos >= b.von && k.pos < b.bisNeu);
  // Was in den geänderten Blöcken zu ist, blendet auch Blöcke dahinter aus, neu wie vorher.
  const zu = (k: Klappbar) => k.art === 'ueberschrift' && k.zu;
  if (mitte.some(zu) || alt.stand.klappbare.some(zu)) return alle();
  return dekorationenNachfuehren(alt.stand.dekorationen, doc, b, () => dekorationenBauen(doc, mitte));
}

/**
 * Steht die Auswahl in `k`? Eine Marke zählt mit ihrer Stelle und gehört auch genau am Ende noch dazu (alles markiert,
 * Lücke am Ende eines Containers). Ein ausgewählter Knoten zählt mit seinem Anfang und nur dort, wo er liegt: Beginnt er
 * genau am Ende, gehört er nicht mehr dazu (etwa eine Überschrift ohne Abschnitt hinter dem Abschnitt davor).
 */
function enthaeltAuswahl(k: Klappbar, state: EditorState): boolean {
  const { selection } = state;
  if (selection instanceof NodeSelection) return k.pos <= selection.from && selection.from < k.bis;
  return k.pos <= selection.head && selection.head <= k.bis;
}

/**
 * Halt für Tab beim Bearbeiten (gemeldet an `tabhalt.ts`): nur der Knopf des innersten Abschnitts bzw. Aufklappers,
 * in dem die Auswahl steht (Überschrift bzw. Titel eingeschlossen), nicht jeder Knopf der Seite. Ein Abschnitt reicht
 * bis `bis`, ein Aufklapper bis zum Ende seines Inhalts, das ebenfalls `bis` ist (`enthaeltAuswahl`). Beginnt am Ende
 * schon der nächste Abschnitt, gewinnt er als der später beginnende.
 */
function klappHalte(view: EditorView): { alle: HTMLElement[]; halt: HTMLElement | null } {
  const klappbare = klappSchluessel.getState(view.state)?.klappbare ?? [];
  let halt: Klappbar | undefined;
  for (const k of klappbare) {
    if (enthaeltAuswahl(k, view.state) && (!halt || k.pos > halt.pos)) halt = k;
  }
  const alle = klappbare.map((k) => knopfVon(view, k)).filter((knopf): knopf is HTMLElement => knopf !== null);
  return { alle, halt: halt ? knopfVon(view, halt) : null };
}

/** Der Knopf der Art `art` direkt im Block `dom`, sonst null. */
function knopfIn(dom: Node | null, art: KlappArt): HTMLElement | null {
  return dom instanceof HTMLElement ? dom.querySelector<HTMLElement>(`:scope > .${KNOPF_KLASSE[art]}`) : null;
}

/** Der Knopf, mit dem `k` klappt, im Dokument. */
function knopfVon(view: EditorView, k: Klappbar): HTMLElement | null {
  return knopfIn(view.nodeDOM(k.pos), k.art);
}

/** Der Klapp-Pfeil vor dem Block `dom` (eine Überschrift mit Abschnitt), sonst null. */
export function klappPfeilAn(dom: Node | null): HTMLElement | null {
  return knopfIn(dom, 'ueberschrift');
}

/**
 * Beschriftung und `aria-expanded` der Pfeile folgen dem Zustand und dem Titel ihrer Überschrift. Ein neuer Pfeil ist
 * schon richtig beschriftet; nachzuziehen sind nur die, deren Titel oder Zustand vom vorigen Stand abweicht.
 */
function pfeileAbgleichen(view: EditorView, stand: KlappStand, vorher: KlappStand): void {
  const gleichViele = stand.klappbare.length === vorher.klappbare.length;
  stand.klappbare.forEach((k, i) => {
    if (k.art !== 'ueberschrift') return;
    const alt = vorher.klappbare[i];
    if (gleichViele && alt.art === k.art && alt.zu === k.zu && alt.titel === k.titel) return;
    const knopf = knopfVon(view, k);
    if (knopf) pfeilBeschriften(knopf, k.zu, k.titel);
  });
}

// ---------- Zustand ----------

function standBauen(
  doc: PMKnoten, speicher: KlappSpeicher | null, gesetzt: Map<number, boolean>, ohneKlappen: ReadonlySet<string>, alt?: { stand: KlappStand; doc: PMKnoten },
): KlappStand {
  const klappbare = klappbareBestimmen(doc, gesetzt, ohneKlappen);
  const bereinigt = new Map(klappbare.filter((k) => gesetzt.has(k.pos) && k.zu !== k.vorgabeZu).map((k) => [k.pos, k.zu]));
  return { speicher, gesetzt: bereinigt, klappbare, dekorationen: dekorationenFuer(doc, klappbare, alt) };
}

function gespeichertLesen(speicher: KlappSpeicher | null): Record<string, boolean> {
  try {
    return speicher?.lesen() ?? {};
  } catch {
    return {};
  }
}

/** Was in den Speicher gehört, als stabiler Text zum Vergleichen. */
function aufzeichnung(stand: KlappStand): string {
  const eintraege = stand.klappbare.filter((k) => stand.gesetzt.has(k.pos)).map((k) => [k.schluessel, k.zu] as const);
  return JSON.stringify(Object.fromEntries(eintraege));
}

function aktionenVon(tr: Transaction): KlappAktion[] {
  const meta = tr.getMeta(klappSchluessel) as KlappAktion | KlappAktion[] | undefined;
  return meta === undefined ? [] : Array.isArray(meta) ? meta : [meta];
}

/** Hängt Klapp-Aktionen an eine Transaktion (etwa: neuer Aufklapper steht offen). */
export function klappAktion(tr: Transaction, ...aktionen: KlappAktion[]): Transaction {
  return tr.setMeta(klappSchluessel, [...aktionenVon(tr), ...aktionen]);
}

/**
 * Auswahl und Schreibmarke nie in Verborgenem:
 * - Bringt eine Änderung die Auswahl dorthin (Enter am Ende einer zugeklappten Überschrift, Ebene ändern, Rückgängig,
 *   Block verschieben, Ablegen hinter einer zugeklappten Überschrift, wo das Abgelegte zu ihrem Abschnitt gehört),
 *   klappt auf, was sie verbirgt: Was sich gerade ändert, verschwindet nicht. Das gilt für jede Auswahl, auch für
 *   einen abgelegten Block (Knotenauswahl).
 * - Springt die Schreibmarke hinein (Pfeiltasten, Klick) oder klappt ihr Abschnitt zu: vorwärts hinter den Bereich,
 *   sonst ans Ende seines Titels.
 */
function schreibmarkeHolen(transaktionen: readonly Transaction[], alt: EditorState, neu: EditorState): Transaction | null {
  const auswahl = neu.selection;
  const klappte = transaktionen.some((tr) => aktionenVon(tr).length > 0);
  const geaendert = transaktionen.some((tr) => tr.docChanged);
  if (!klappte && !geaendert && !transaktionen.some((tr) => tr.selectionSet)) return null;
  const stand = klappSchluessel.getState(neu);
  const bereich = stand && verbergenderBereich(stand.klappbare, auswahl.from);
  if (!bereich) return null;
  if (!klappte && geaendert) return klappAktion(neu.tr, { art: 'freilegen', pos: auswahl.from, mitZiel: false }).setMeta('addToHistory', false);
  if (!auswahl.empty || !(auswahl instanceof TextSelection)) return null;
  const vorwaerts = !klappte && alt.selection.from < auswahl.from;
  const ziel = (vorwaerts ? Selection.findFrom(neu.doc.resolve(bereich.bis), 1, true) : null) ?? TextSelection.create(neu.doc, bereich.titelEnde);
  return neu.tr.setSelection(ziel).setMeta('addToHistory', false);
}

// ---------- Tasten an verborgenem Inhalt ----------

/** Zugeklappte Überschrift, an deren Textende die Schreibmarke steht. */
function zugeklappteAmEnde(state: EditorState): Klappbar | undefined {
  const { $head, empty } = state.selection;
  if (!empty || $head.parentOffset !== $head.parent.content.size) return undefined;
  const stand = klappSchluessel.getState(state);
  return stand?.klappbare.find((k) => k.art === 'ueberschrift' && k.zu && k.titelEnde === $head.pos);
}

/**
 * Rücktaste am Anfang eines Blocks direkt hinter verborgenem Inhalt bzw. Entf am Ende einer zugeklappten Überschrift:
 * Statt unsichtbar mit Verborgenem zu verbinden, klappt der Abschnitt auf; der nächste Tastendruck wirkt wie gewohnt.
 */
function verborgenesNichtVerbinden(editor: Editor, richtung: 'zurueck' | 'vor'): boolean {
  const { state } = editor;
  const stand = klappSchluessel.getState(state);
  if (!stand) return false;
  if (richtung === 'vor') {
    const k = zugeklappteAmEnde(state);
    if (!k) return false;
    senden(editor.view, { art: 'setzen', pos: k.pos, zu: false });
    return true;
  }
  const { $head, empty } = state.selection;
  if (!empty || $head.parentOffset !== 0 || $head.depth === 0) return false;
  const davor = $head.before() - 1;
  if (davor < 0 || !verbergenderBereich(stand.klappbare, davor)) return false;
  senden(editor.view, { art: 'freilegen', pos: davor, mitZiel: false });
  return true;
}

export const Klappen = Extension.create<KlappOptionen>({
  name: 'ktKlappen',

  addKeyboardShortcuts() {
    return {
      Backspace: () => verborgenesNichtVerbinden(this.editor, 'zurueck'),
      Delete: () => verborgenesNichtVerbinden(this.editor, 'vor'),
    };
  },

  addOptions() {
    return { speicher: () => null, ohneKlappen: ['tableCell', 'tableHeader', 'listItem', 'taskItem'] };
  },

  addProseMirrorPlugins() {
    const ohneKlappen = new Set(this.options.ohneKlappen);
    const speicherFuerSeite = this.options.speicher;
    return [
      new Plugin<KlappStand>({
        key: klappSchluessel,
        state: {
          init: (_, state) => {
            const speicher = speicherFuerSeite();
            const gespeichert = gespeichertLesen(speicher);
            const gesetzt = new Map<number, boolean>();
            for (const k of klappbareBestimmen(state.doc, gesetzt, ohneKlappen)) {
              const zu = gespeichert[k.schluessel];
              if (typeof zu === 'boolean' && zu !== k.vorgabeZu) gesetzt.set(k.pos, zu);
            }
            return standBauen(state.doc, speicher, gesetzt, ohneKlappen);
          },
          apply: (tr, alt, _altState, neu) => {
            const aktionen = aktionenVon(tr);
            if (!tr.docChanged && aktionen.length === 0) return alt;
            const gesetzt = new Map<number, boolean>();
            const entfernt: [number, boolean][] = [];
            for (const [pos, zu] of alt.gesetzt) {
              const abgebildet = tr.mapping.mapResult(pos, 1);
              if (abgebildet.deleted) entfernt.push([pos, zu]);
              else gesetzt.set(abgebildet.pos, zu);
            }
            for (const [pos, zu] of entfernt) {
              const ziel = umgezogen(tr, pos);
              if (ziel !== null && !gesetzt.has(ziel)) gesetzt.set(ziel, zu);
            }
            if (aktionen.length) {
              const klappbare = klappbareBestimmen(neu.doc, gesetzt, ohneKlappen);
              for (const aktion of aktionen) aktionAnwenden(klappbare, gesetzt, aktion);
            }
            return standBauen(neu.doc, alt.speicher, gesetzt, ohneKlappen, { stand: alt, doc: tr.before });
          },
        },
        appendTransaction: schreibmarkeHolen,
        props: {
          decorations: (state) => klappSchluessel.getState(state)?.dekorationen,
        },
        view(view) {
          let stand = klappSchluessel.getState(view.state)!;
          let zuletzt = aufzeichnung(stand);
          const abmelden = haltQuelleAnmelden(view, klappHalte);
          return {
            destroy() {
              abmelden();
            },
            update(v) {
              const neu = klappSchluessel.getState(v.state)!;
              if (neu === stand) return;
              pfeileAbgleichen(v, neu, stand);
              const wechsel = neu.speicher !== stand.speicher;
              stand = neu;
              const text = aufzeichnung(neu);
              if (wechsel || text === zuletzt) {
                zuletzt = text;
                return;
              }
              zuletzt = text;
              try {
                neu.speicher?.schreiben(JSON.parse(text) as Record<string, boolean>);
              } catch {
                /* nicht speicherbar: gilt, solange die Seite offen ist */
              }
            },
          };
        },
      }),
    ];
  },
});

// ---------- Bedienung ----------

function senden(view: EditorView, ...aktionen: KlappAktion[]): void {
  view.dispatch(klappAktion(view.state.tr, ...aktionen).setMeta('addToHistory', false));
}

/** Klappt die Überschrift oder den Aufklapper an `pos` um (Pfeil, Knopf). */
export function klappUmschalten(view: EditorView, pos: number): void {
  senden(view, { art: 'umschalten', pos });
}

/** Ist der Aufklapper oder die Überschrift an `pos` zugeklappt? */
export function istZugeklappt(state: EditorState, pos: number): boolean {
  return !!klappSchluessel.getState(state)?.klappbare.find((k) => k.pos === pos)?.zu;
}

/** Legt frei, was `pos` verbirgt; mit `mitZiel` auch den Aufklapper bzw. die Überschrift an `pos`. */
export function freilegen(editor: Editor, pos: number, mitZiel = false): void {
  const stand = klappSchluessel.getState(editor.state);
  if (!stand?.klappbare.some((k) => k.zu && ((k.von <= pos && pos < k.bis) || (mitZiel && pos >= k.pos && pos < k.von)))) return;
  senden(editor.view, { art: 'freilegen', pos, mitZiel });
}

/** Wie viele Überschriften und Aufklapper offen bzw. zu sind (für "Alle aufklappen" und "Alle zuklappen"). */
export function klappStand(state: EditorState): { offen: number; zu: number } {
  const klappbare = klappSchluessel.getState(state)?.klappbare ?? [];
  const zu = klappbare.filter((k) => k.zu).length;
  return { offen: klappbare.length - zu, zu };
}

export function alleKlappen(editor: Editor, zu: boolean): void {
  senden(editor.view, { art: 'alle', zu });
}

/** Springt zur Überschrift mit dem Anker (auch URL-kodiert) und legt sie frei; false, wenn es sie nicht gibt. */
export function springeZuAnker(editor: Editor, anker: string): boolean {
  const gesucht = ankerLesbar(anker.replace(/^#/, ''));
  const ziel = ueberschriftenListe(editor.state.doc).find((u) => u.anker === gesucht);
  if (!ziel) return false;
  const tr = klappAktion(editor.state.tr, { art: 'freilegen', pos: ziel.pos, mitZiel: true });
  tr.setSelection(TextSelection.near(tr.doc.resolve(ziel.pos + 1)));
  editor.view.dispatch(tr.setMeta('addToHistory', false).scrollIntoView());
  const dom = editor.view.nodeDOM(ziel.pos);
  if (dom instanceof HTMLElement && typeof dom.scrollIntoView === 'function') dom.scrollIntoView({ block: 'start' });
  return true;
}

function ankerLesbar(anker: string): string {
  try {
    return decodeURIComponent(anker);
  } catch {
    return anker;
  }
}
