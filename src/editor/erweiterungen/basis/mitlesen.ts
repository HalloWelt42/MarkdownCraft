/**
 * Vorlesen mit Mitlesen: Der Text, den die Vertonung sprechen soll, und wo im Dokument jedes seiner Zeichen
 * steht; dazu die Hinterlegung des gesprochenen Satzes (gelb) und des schon Gelesenen (leise).
 *
 * Vorgelesen werden Absätze, Überschriften, Listenpunkte, Zitate und Zellen. Code, Formeln, wörtliche Blöcke und
 * erzeugte Verzeichnisse bleiben still. Blöcke trennt eine Leerzeile, damit die Vertonung dort eine Pause macht.
 */
import { Extension, type Editor } from '@tiptap/core';
import type { Node as PMKnoten } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';

/** Knoten, deren Inhalt nie vorgelesen wird. */
const STILL = new Set(['codeBlock', 'blockMath', 'rohblock', 'rohtext', 'diagramm', 'svgBlock', 'inhaltsverzeichnis', 'unterseiten']);

/** Ein Stück Text im Dokument: ab Zeichen `text` im Vorlesetext steht es ab Position `pos`. */
export interface Spanne {
  text: number;
  pos: number;
  laenge: number;
}

export interface Vorlesetext {
  text: string;
  spannen: Spanne[];
}

/** Text zum Vorlesen zwischen `von` und `bis` (Dokumentpositionen) samt Lage jedes Zeichens. */
export function vorlesetext(doc: PMKnoten, von = 0, bis = doc.content.size): Vorlesetext {
  let text = '';
  const spannen: Spanne[] = [];
  doc.nodesBetween(von, bis, (knoten, pos) => {
    if (STILL.has(knoten.type.name) || knoten.type.spec.code) return false;
    if (!knoten.isTextblock) return true;
    let block = '';
    const start = text.length + (text ? 2 : 0);
    knoten.forEach((kind, versatz) => {
      const p = pos + 1 + versatz;
      if (kind.isText) {
        const a = Math.max(p, von);
        const e = Math.min(p + kind.nodeSize, bis);
        if (e <= a) return;
        spannen.push({ text: start + block.length, pos: a, laenge: e - a });
        block += kind.text!.slice(a - p, e - p);
      } else if (kind.type.name === 'hardBreak' && p >= von && p < bis) {
        block += ' ';
      }
    });
    if (block.trim()) text += (text ? '\n\n' : '') + block;
    else spannen.splice(spannen.length - countAt(spannen, start), countAt(spannen, start));
    return false;
  });
  return { text, spannen };
}

/** Wie viele Spannen am Ende ab Zeichen `start` beginnen (die eines leeren Blocks fallen weg). */
function countAt(spannen: Spanne[], start: number): number {
  let n = 0;
  for (let i = spannen.length - 1; i >= 0 && spannen[i].text >= start; i--) n++;
  return n;
}

/** Dokumentposition zu Zeichen `zeichen` des Vorlesetexts; am Ende einer Spanne deren Ende. */
export function positionVon(v: Vorlesetext, zeichen: number): number | null {
  let davor: Spanne | null = null;
  for (const s of v.spannen) {
    if (zeichen < s.text) return davor && zeichen <= davor.text + davor.laenge ? davor.pos + (zeichen - davor.text) : s.pos;
    if (zeichen <= s.text + s.laenge) return s.pos + (zeichen - s.text);
    davor = s;
  }
  return davor ? davor.pos + davor.laenge : null;
}

/** Abschnitte für die Vertonung (je höchstens `hoechstens` Zeichen): an Leerzeilen, sonst am Satzende, sonst hart. */
export function abschnitte(text: string, hoechstens = 7000): { von: number; text: string }[] {
  const aus: { von: number; text: string }[] = [];
  let von = 0;
  while (von < text.length) {
    let bis = Math.min(text.length, von + hoechstens);
    if (bis < text.length) {
      const fenster = text.slice(von, bis);
      const absatz = fenster.lastIndexOf('\n\n');
      const satz = Math.max(fenster.lastIndexOf('. '), fenster.lastIndexOf('! '), fenster.lastIndexOf('? '));
      if (absatz > hoechstens / 3) bis = von + absatz;
      else if (satz > hoechstens / 3) bis = von + satz + 1;
    }
    const stueck = text.slice(von, bis);
    if (stueck.trim()) aus.push({ von, text: stueck });
    von = bis;
    while (von < text.length && /\s/.test(text[von])) von++;
  }
  return aus;
}

// ---- Hinterlegen ----

export interface Mitlesestand {
  /** Ab hier wurde vorgelesen (das Gelesene ist leise). */
  anfang: number;
  /** Der gesprochene Satz. */
  von: number;
  bis: number;
}

const SCHLUESSEL = new PluginKey<Mitlesestand | null>('ktMitlesen');

interface Rollstand {
  /** Zuletzt selbst gerollt (performance.now). */
  hand: number;
}

const ROLLSTAND = new WeakMap<EditorView, Rollstand>();

/** Hinterlegt den gesprochenen Satz; null nimmt die Hinterlegung weg. Ändert weder Datei noch Verlauf. */
export function mitlesenSetzen(editor: Editor, stand: Mitlesestand | null): void {
  if (editor.isDestroyed) return;
  // Beginnt das Mitlesen neu, folgt die Seite gleich, auch wenn eben noch jemand selbst gerollt hat.
  const rolle = ROLLSTAND.get(editor.view);
  if (rolle && stand && !SCHLUESSEL.getState(editor.state)) rolle.hand = -Infinity;
  editor.view.dispatch(editor.state.tr.setMeta(SCHLUESSEL, { stand }).setMeta('addToHistory', false));
}

/**
 * Ruhiges Mitlaufen: Die Seite springt nicht bei jedem Satz in die Mitte. Der gesprochene Satz darf wandern,
 * solange er im oberen Teil des sichtbaren Bereichs steht. Rutscht er unter die untere Linie (oder ist er nicht zu
 * sehen), rollt die Seite sanft um genau so viel, dass er wieder an der Lesezeile steht; die Zeilen selbst bleiben, wo
 * sie sind. Rollt jemand selbst (Rad, Finger, Tasten, Rollbalken), folgt die Seite eine Weile nicht. Erkannt wird das
 * an der Absicht (Rad, Wischen, Rolltasten, Griff an den Rollbalken), nicht am Rollen selbst: Das sanfte Rollen der
 * Seite dauert, und ein Zeitfenster dafür hielt eigenes Rollen mitunter für das der Seite.
 * Anteile der Höhe des sichtbaren Bereichs, von oben.
 */
export const MITLAUFEN = { lesezeile: 0.3, untereLinie: 0.55, obereLinie: 0.08, handPauseMs: 6000 } as const;

/** Tasten, mit denen jemand selbst rollt. */
const ROLLTASTEN = new Set(['PageUp', 'PageDown', 'ArrowUp', 'ArrowDown', 'Home', 'End', ' ']);

/** Das Element, das den Editor rollt; ohne eigenes die Seite. */
function rollbereich(element: HTMLElement): HTMLElement {
  for (let e = element.parentElement; e; e = e.parentElement) {
    const y = getComputedStyle(e).overflowY;
    if ((y === 'auto' || y === 'scroll') && e.scrollHeight > e.clientHeight + 1) return e;
  }
  return (document.scrollingElement as HTMLElement | null) ?? document.documentElement;
}

/** Sichtbarer Teil des Rollbereichs (zwischen Rand des Bereichs und Rand des Fensters), in px des Fensters. */
function sichtband(bereich: HTMLElement): { oben: number; hoehe: number } {
  const fenster = window.visualViewport?.height ?? window.innerHeight;
  const seite = bereich === document.scrollingElement || bereich === document.documentElement;
  const kasten = seite ? { top: 0, bottom: fenster } : bereich.getBoundingClientRect();
  const oben = Math.max(kasten.top, 0);
  return { oben, hoehe: Math.max(Math.min(kasten.bottom, fenster) - oben, 1) };
}

/** Rollt sanft, damit der gesprochene Satz an der Lesezeile steht, wenn er unter die Linie gerutscht oder weg ist. */
export function mitlesenZeigen(editor: Editor): void {
  const stand = SCHLUESSEL.getState(editor.state);
  if (!stand || editor.isDestroyed) return;
  const rolle = ROLLSTAND.get(editor.view);
  if (rolle && performance.now() - rolle.hand < MITLAUFEN.handPauseMs) return;
  const element = editor.view.dom.querySelector('.kt-mitlesen');
  if (!(element instanceof HTMLElement)) return;
  const bereich = rollbereich(editor.view.dom);
  const band = sichtband(bereich);
  const oben = element.getBoundingClientRect().top - band.oben;
  if (oben >= band.hoehe * MITLAUFEN.obereLinie && oben <= band.hoehe * MITLAUFEN.untereLinie) return;
  const ruhig = matchMedia('(prefers-reduced-motion: reduce)').matches;
  bereich.scrollBy({ top: oben - band.hoehe * MITLAUFEN.lesezeile, behavior: ruhig ? 'auto' : 'smooth' });
}

export const Mitlesen = Extension.create({
  name: 'ktMitlesen',
  addProseMirrorPlugins() {
    return [
      new Plugin<Mitlesestand | null>({
        key: SCHLUESSEL,
        state: {
          init: () => null,
          apply(tr, alt) {
            const meta = tr.getMeta(SCHLUESSEL) as { stand: Mitlesestand | null } | undefined;
            if (meta) return meta.stand;
            if (!alt || !tr.docChanged) return alt;
            const von = tr.mapping.map(alt.von, 1);
            const bis = tr.mapping.map(alt.bis, -1);
            return { anfang: tr.mapping.map(alt.anfang, 1), von, bis: Math.max(von, bis) };
          },
        },
        view(view) {
          // Rollen, das nicht von der Seite selbst kommt, hält das Mitlaufen eine Weile an (MITLAUFEN.handPauseMs).
          const rolle: Rollstand = { hand: -Infinity };
          ROLLSTAND.set(view, rolle);
          const absicht = () => {
            if (SCHLUESSEL.getState(view.state)) rolle.hand = performance.now();
          };
          const taste = (e: KeyboardEvent) => {
            if (ROLLTASTEN.has(e.key)) absicht();
          };
          // Griff an den Rollbalken: Der Druck trifft den rollenden Bereich selbst, nicht seinen Inhalt.
          const druck = (e: PointerEvent) => {
            if (e.target instanceof Element && e.target === rollbereich(view.dom)) absicht();
          };
          const optionen = { capture: true, passive: true };
          const ereignisse = [['wheel', absicht], ['touchmove', absicht], ['keydown', taste], ['pointerdown', druck]] as const;
          for (const [art, f] of ereignisse) window.addEventListener(art, f as EventListener, optionen);
          return {
            destroy() {
              for (const [art, f] of ereignisse) window.removeEventListener(art, f as EventListener, optionen);
              ROLLSTAND.delete(view);
            },
          };
        },
        props: {
          decorations(state) {
            const stand = SCHLUESSEL.getState(state);
            if (!stand) return null;
            const groesse = state.doc.content.size;
            const deko: Decoration[] = [];
            const anfang = Math.min(stand.anfang, groesse);
            const von = Math.min(stand.von, groesse);
            const bis = Math.min(stand.bis, groesse);
            if (von > anfang) deko.push(Decoration.inline(anfang, von, { class: 'kt-gelesen' }));
            if (bis > von) deko.push(Decoration.inline(von, bis, { class: 'kt-mitlesen' }));
            return DecorationSet.create(state.doc, deko);
          },
        },
      }),
    ];
  },
});
