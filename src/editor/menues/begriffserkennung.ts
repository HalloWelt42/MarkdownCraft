/**
 * Vorschläge beim Schreiben: Kurz nach dem Tippen prüft `kontext.begriffeErkennen` den
 * aktuellen Absatz. Bekannte Begriffe und Seitentitel erscheinen dezent gepunktet unterstrichen; beim
 * Überfahren steht eine kleine Taste "Verlinken" bereit, Tab direkt nach dem Wort nimmt an.
 * Nicht in Code, Links, Überschriften und laufenden Vorschlagslisten und nie für die eigene Seite.
 * Abschaltbar (`linkVorschlaege`).
 */
import { editorSignal } from '../abbau';
import { Extension, type Editor } from '@tiptap/core';
import type { Node as PmNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, type EditorState, type Transaction } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import type { ComponentProps } from 'svelte';
import type { EditorKontext } from '../vertrag';
import { einstellungen } from '../../kern/einstellungen.svelte';
import { T } from '../../texte/editor-menues';
import { Schwebend } from './schwebend';
import { AUSBLENDEN_NACH } from './vorschaukarte';
import VerlinkenTaste from './VerlinkenTaste.svelte';

/** Pause nach dem letzten Tastendruck bis zur Erkennung. */
export const ERKENNEN_NACH = 300;

export interface Kandidat {
  from: number;
  to: number;
  /** Wiki-Ziel: Begriff oder Seitentitel. */
  ziel: string;
  /** Text an der Stelle beim Erkennen; ändert er sich, entfällt der Vorschlag. */
  text: string;
}

interface Zustand {
  kandidaten: Kandidat[];
  deko: DecorationSet;
}

export const ERKENNUNG = new PluginKey<Zustand>('ktBegriffserkennung');
const KLASSE = 'kt-linkvorschlag';
/** Platzhalter für Knoten im Text (Formel, Emoji ...), damit Positionen stimmen. */
const OBJEKT = '￼';

/** Text des Blocks mit Position je Zeichen; gesperrt sind Zeichen in Links und Code. */
function blockText(block: PmNode, anfang: number): { text: string; pos: number[]; gesperrt: boolean[] } {
  let text = '';
  const pos: number[] = [];
  const gesperrt: boolean[] = [];
  block.forEach((kind, versatz) => {
    const sperre = kind.marks.some((m) => m.type.name === 'link' || m.type.spec.code === true);
    const inhalt = kind.isText ? (kind.text ?? '') : OBJEKT;
    for (let i = 0; i < inhalt.length; i++) {
      pos.push(anfang + versatz + i);
      gesperrt.push(sperre || !kind.isText);
    }
    text += inhalt;
  });
  return { text, pos, gesperrt };
}

/** Steht die Stelle in einer laufenden Seitensuche ("[[Pla", "@Pla")? Dort gehört Tab der Liste. */
function inEingabe(davor: string): boolean {
  return davor.lastIndexOf('[[') > davor.lastIndexOf(']]') || /@\S*$/.test(davor);
}

/**
 * Bereiche laufender Vorschlagslisten ("/", "[[", "@", ":"), gleich aus welchem Paket: Ihre Plugins führen
 * einen Zustand mit `active` und `range`. Dort gehören Text und Tab der Liste, nicht dem Vorschlag.
 */
export function laufendeSuchen(state: EditorState): { from: number; to: number }[] {
  const bereiche: { from: number; to: number }[] = [];
  for (const plugin of state.plugins) {
    const z = plugin.getState(state) as { active?: unknown; range?: { from?: unknown; to?: unknown } } | undefined;
    if (z?.active === true && typeof z.range?.from === 'number' && typeof z.range.to === 'number') bereiche.push({ from: z.range.from, to: z.range.to });
  }
  return bereiche;
}

const ueberlappt = (a: { from: number; to: number }, b: { from: number; to: number }) => a.from < b.to && b.from < a.to;

function eigeneSeite(kontext: EditorKontext, ziel: string): boolean {
  const eigene = kontext.seitenPfad();
  if (!eigene || !kontext.linkAufloesen) return false;
  try {
    const z = kontext.linkAufloesen(ziel);
    return z.art === 'seite' && z.pfad === eigene;
  } catch {
    return false;
  }
}

/** Vorschläge im Block an der Schreibmarke. */
export function kandidatenFinden(state: EditorState, kontext: EditorKontext): Kandidat[] {
  if (!kontext.begriffeErkennen) return [];
  const { $from } = state.selection;
  const block = $from.parent;
  if (!block.isTextblock || block.type.spec.code || block.type.name === 'heading') return [];
  const { text, pos, gesperrt } = blockText(block, $from.start());
  if (!text.trim()) return [];
  let funde: { start: number; ende: number; ziel: string }[];
  try {
    funde = kontext.begriffeErkennen(text);
  } catch (fehler) {
    console.error(fehler);
    return [];
  }
  const suchen = laufendeSuchen(state);
  return funde
    .filter((f) => f.start >= 0 && f.ende <= text.length && f.start < f.ende && f.ziel)
    .filter((f) => !gesperrt.slice(f.start, f.ende).some(Boolean) && !inEingabe(text.slice(0, f.start)))
    .filter((f) => !eigeneSeite(kontext, f.ziel))
    .map((f) => ({ from: pos[f.start], to: pos[f.ende - 1] + 1, ziel: f.ziel, text: text.slice(f.start, f.ende) }))
    .filter((k) => !suchen.some((b) => ueberlappt(k, b)));
}

function dekorieren(doc: PmNode, kandidaten: Kandidat[]): DecorationSet {
  return DecorationSet.create(
    doc,
    kandidaten.map((k) => Decoration.inline(k.from, k.to, { class: KLASSE, title: T.link.vorschlag(k.ziel) }, { kandidat: k })),
  );
}

const WORTZEICHEN = /[\p{L}\p{N}]/u;

/** Zeichen direkt vor bzw. hinter der Stelle im selben Block ('' am Rand). */
function nachbar(doc: PmNode, pos: number, richtung: -1 | 1): string {
  const $pos = doc.resolve(pos);
  if (richtung === -1) return pos > $pos.start() ? doc.textBetween(pos - 1, pos) : '';
  return pos < $pos.end() ? doc.textBetween(pos, pos + 1) : '';
}

/** Kandidaten durch eine Änderung tragen; geänderter Text oder ein angehängter Buchstabe ("Alphas") verwirft sie. */
function abbilden(tr: Transaction, kandidaten: Kandidat[]): Kandidat[] {
  return kandidaten
    .map((k) => ({ ...k, from: tr.mapping.map(k.from, 1), to: tr.mapping.map(k.to, -1) }))
    .filter((k) => k.from < k.to && k.to <= tr.doc.content.size && tr.doc.textBetween(k.from, k.to) === k.text)
    .filter((k) => !WORTZEICHEN.test(nachbar(tr.doc, k.from, -1)) && !WORTZEICHEN.test(nachbar(tr.doc, k.to, 1)));
}

export function kandidatenVon(state: EditorState): Kandidat[] {
  return ERKENNUNG.getState(state)?.kandidaten ?? [];
}

/** Setzt den Wiki-Link auf den Vorschlag; Weiterschreiben danach ist wieder normaler Text. */
export function vorschlagAnnehmen(editor: Editor, kandidat: Kandidat): boolean {
  const typ = editor.schema.marks.link;
  const { state } = editor;
  if (!typ || state.doc.textBetween(kandidat.from, kandidat.to) !== kandidat.text) return false;
  const tr = state.tr
    .addMark(kandidat.from, kandidat.to, typ.create({ href: kandidat.ziel, schreibweise: 'wiki' }))
    .removeStoredMark(typ)
    .setMeta(ERKENNUNG, kandidatenVon(state).filter((k) => k !== kandidat));
  editor.view.dispatch(tr);
  return true;
}

/** Tab direkt hinter einem Vorschlag (ohne Auswahl, ohne Zusatztaste)? Liefert ihn. */
export function kandidatVorMarke(state: EditorState, ereignis: KeyboardEvent): Kandidat | undefined {
  if (ereignis.key !== 'Tab' || ereignis.shiftKey || ereignis.altKey || ereignis.ctrlKey || ereignis.metaKey) return undefined;
  const { empty, from } = state.selection;
  if (!empty || laufendeSuchen(state).length > 0) return undefined;
  return kandidatenVon(state).find((k) => k.to === from);
}

/** Taste "Verlinken" beim Überfahren eines Vorschlags. */
class TastenSteuerung {
  private fenster: Schwebend<ComponentProps<typeof VerlinkenTaste>> | null = null;
  private element: HTMLElement | null = null;
  private zeitgeber: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly editor: Editor) {}

  ueber(view: EditorView, ziel: EventTarget | null): void {
    const el = (ziel as HTMLElement | null)?.closest?.(`.${KLASSE}`) as HTMLElement | null;
    if (!el || !view.dom.contains(el) || !this.editor.isEditable) return;
    clearTimeout(this.zeitgeber);
    if (el === this.element && this.fenster) return;
    this.schliessen();
    const kandidat = this.kandidatAn(view, el);
    if (!kandidat) return;
    this.element = el;
    this.fenster = new Schwebend(VerlinkenTaste, {
      ziel: kandidat.ziel,
      annehmen: () => {
        this.schliessen();
        vorschlagAnnehmen(this.editor, kandidat);
      },
      behalten: () => clearTimeout(this.zeitgeber),
      loslassen: () => this.loslassen(),
    }, {
      anker: () => (el.isConnected ? el.getBoundingClientRect() : null),
      seite: 'oben',
      abstand: 2,
      signal: editorSignal(this.editor),
      beiSchliessen: () => {
        this.fenster = null;
        this.element = null;
      },
    });
  }

  private kandidatAn(view: EditorView, el: HTMLElement): Kandidat | undefined {
    try {
      const pos = view.posAtDOM(el, 0);
      return kandidatenVon(view.state).find((k) => k.from <= pos && pos < k.to);
    } catch {
      return undefined;
    }
  }

  weg(ziel: EventTarget | null): void {
    if ((ziel as HTMLElement | null)?.closest?.(`.${KLASSE}`)) this.loslassen();
  }

  loslassen(): void {
    clearTimeout(this.zeitgeber);
    this.zeitgeber = setTimeout(() => this.schliessen(), AUSBLENDEN_NACH);
  }

  schliessen(): void {
    clearTimeout(this.zeitgeber);
    this.fenster?.schliessen();
  }
}

export interface BegriffserkennungOptionen {
  kontext: EditorKontext | null;
}

export const Begriffserkennung = Extension.create<BegriffserkennungOptionen>({
  name: 'ktBegriffserkennung',
  // Vor Listen und Tabellen, die Tab ebenfalls belegen.
  priority: 900,

  addOptions() {
    return { kontext: null };
  },

  addProseMirrorPlugins() {
    const { kontext } = this.options;
    if (!kontext?.begriffeErkennen) return [];
    const editor = this.editor;
    const taste = new TastenSteuerung(editor);
    const aktiv = () => einstellungen.linkVorschlaege && editor.isEditable;
    return [
      new Plugin<Zustand>({
        key: ERKENNUNG,
        state: {
          init: () => ({ kandidaten: [], deko: DecorationSet.empty }),
          apply(tr, alt) {
            const neu = tr.getMeta(ERKENNUNG) as Kandidat[] | undefined;
            if (neu) return { kandidaten: neu, deko: dekorieren(tr.doc, neu) };
            if (!tr.docChanged) return alt;
            const kandidaten = abbilden(tr, alt.kandidaten);
            return { kandidaten, deko: dekorieren(tr.doc, kandidaten) };
          },
        },
        props: {
          decorations: (state) => (aktiv() ? ERKENNUNG.getState(state)?.deko : DecorationSet.empty),
          handleKeyDown: (view, ereignis) => {
            if (!aktiv()) return false;
            const kandidat = kandidatVorMarke(view.state, ereignis);
            if (!kandidat) return false;
            taste.schliessen();
            return vorschlagAnnehmen(editor, kandidat);
          },
          handleDOMEvents: {
            mouseover: (view, e) => {
              if (aktiv()) taste.ueber(view, e.target);
              return false;
            },
            mouseout: (_view, e) => {
              taste.weg(e.target);
              return false;
            },
          },
        },
        view: () => {
          let zeitgeber: ReturnType<typeof setTimeout> | undefined;
          const pruefen = () => {
            if (editor.isDestroyed) return;
            const { state } = editor;
            const kandidaten = aktiv() ? kandidatenFinden(state, kontext) : [];
            if (kandidaten.length === 0 && kandidatenVon(state).length === 0) return;
            editor.view.dispatch(state.tr.setMeta(ERKENNUNG, kandidaten).setMeta('addToHistory', false));
          };
          return {
            update: (view, vorher) => {
              if (view.state.doc === vorher.doc) return;
              taste.schliessen();
              clearTimeout(zeitgeber);
              zeitgeber = setTimeout(pruefen, ERKENNEN_NACH);
            },
            destroy: () => {
              clearTimeout(zeitgeber);
              taste.schliessen();
            },
          };
        },
      }),
    ];
  },
});
