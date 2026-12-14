/**
 * Ziehgriff links am Block beim Überfahren: Plus (Block darunter, Slash-Menü) und Griff
 * (Ziehen verschiebt, Klick öffnet das Blockmenü). Mit dem Finger am Tablet steht er am Block der Schreibmarke
 * (griff-beruehrung.ts), langes Drücken öffnet ebenfalls das Blockmenü, weiterziehen verschiebt den Block. Jeder Block
 * hat seinen Griff, auch in Listen, Hinweisboxen, Aufklappern und Spalten. Am Telefon ist links kein Platz: Dort
 * erscheint der Griff nur auf Abruf, wenn langes Drücken auf den Rand oder einen Block ohne Text das Kontextmenü
 * öffnet, oben links im Block (über einer Tabelle im freien Streifen) und ohne Plus. An einer Überschrift mit
 * Klapp-Pfeil bleibt er dann weg, er läge auf ihrem Text, ebenso überall sonst, wo er dort auf Text läge;
 * das Menü hängt dann am Block. Jedes Menü eines Blocks lässt den Block frei.
 */
import { Extension, type Editor } from '@tiptap/core';
import { DragHandlePlugin, normalizeNestedOptions, type DragHandleRule } from '@tiptap/extension-drag-handle';
import { NodeSelection, TextSelection } from '@tiptap/pm/state';
import { mount, unmount } from 'svelte';
import type { EditorKontext } from '../vertrag';
import { T } from '../../texte/editor-menues';
import { menueZeigen, type Schwebend } from '../erweiterungen/bloecke/gemeinsam/schwebend';
import { beimAbbau, editorSignal, spaeter } from '../abbau';
import { blockAn, blockTeile, darunterEinfuegen, type BlockOrt } from './blockoperationen';
import { griffBeruehrung } from './griff-beruehrung';
import Ziehgriff from './Ziehgriff.svelte';
import { einzelnGreifbar, ziehbilderAbsichern } from '../ziehen';
import { klappPfeilAn } from '../erweiterungen/basis/klappen';
import type { LangdruckZiehen } from '../langdruck';

export interface GriffOptionen {
  kontext: EditorKontext | null;
}

/** Griff an einem Block zeigen, solange ein Menü für ihn offen ist (Kontextmenü am Finger). */
export interface GriffAbruf {
  /**
   * Stellt den Griff an den Block an `pos` und hält ihn dort; liefert den Griffknopf als Anker oder null. Null auch, wo
   * er auf Abruf auf Text stünde: an einer Überschrift mit Pfeil.
   */
  zeigen(pos: number): HTMLElement | null;
  /** Gibt den Griff wieder frei (am Telefon verschwindet er). */
  freigeben(): void;
}

export interface GriffSpeicher {
  /**
   * Markdown eines Blocks wie in der Datei (unveränderte Blöcke byte-genau); setzt die Editor-Fabrik
   * mit `MarkdownCraftEditor.blockAlsMarkdown`. Ohne sie schreibt das Blockmenü den Block neu.
   */
  blockAlsMarkdown: ((pos: number) => string) | null;
  /** Abruf des Griffs; setzt die Erweiterung beim Aufbau. */
  abruf: GriffAbruf | null;
}

declare module '@tiptap/core' {
  interface Storage {
    ktGriff: GriffSpeicher;
  }
}

/** Liegt `rahmen` auf sichtbarem Text in `dom`? Auf Abruf darf der Griff nie Text verdecken. */
function liegtAufText(dom: HTMLElement, rahmen: DOMRect): boolean {
  const schneidet = (r: DOMRect) =>
    Math.min(r.right, rahmen.right) - Math.max(r.left, rahmen.left) > 0.5 && Math.min(r.bottom, rahmen.bottom) - Math.max(r.top, rahmen.top) > 0.5;
  const texte = document.createTreeWalker(dom, NodeFilter.SHOW_TEXT);
  const bereich = document.createRange();
  for (let n = texte.nextNode(); n; n = texte.nextNode()) {
    if (!n.textContent?.trim()) continue;
    bereich.selectNodeContents(n);
    if ([...bereich.getClientRects()].some(schneidet)) return true;
  }
  return false;
}

/**
 * Mit dem Finger stehen Plus und Griff übereinander (88 px) und gehören in die freie Rinne links vom ganzen Text, auch
 * für Blöcke in Listen, Hinweisboxen und Aufklappern: Links von einem inneren Block lägen sie auf Aufzählungszeichen,
 * Symbolen oder dem Text darunter. Liefert, um wie viel der Griff dafür weiter nach links rückt.
 */
function einzugZurRinne(editor: Editor, block: { getBoundingClientRect(): { left: number } }): number {
  if (typeof window === 'undefined' || !window.matchMedia?.('(pointer: coarse)').matches) return 0;
  const wurzel = editor.view.dom as HTMLElement;
  const textLinks = wurzel.getBoundingClientRect().left + (parseFloat(getComputedStyle(wurzel).paddingLeft) || 0);
  return Math.max(0, block.getBoundingClientRect().left - textLinks);
}

/** Griff zeigt auf die erste Zeile des Blocks: Höhe nach deren Zeilenhöhe. */
function zeilenhoeheUebernehmen(editor: Editor, element: HTMLElement, pos: number): void {
  const dom = editor.view.nodeDOM(pos);
  if (!(dom instanceof HTMLElement)) return;
  const stil = getComputedStyle(dom);
  const zeile = parseFloat(stil.lineHeight);
  const oben = parseFloat(stil.paddingTop) || 0;
  if (Number.isFinite(zeile)) element.style.setProperty('--kt-griff-zeile', `${zeile + oben}px`);
  else element.style.removeProperty('--kt-griff-zeile');
}

/**
 * Wie weit ein Klapp-Pfeil (klappen.ts) in der ersten Zeile des Blocks links über den Block hinausragt; um so viel
 * rückt der Griff nach links, damit beide nebeneinander stehen.
 */
function pfeilUeberstand(editor: Editor, pos: number): number {
  const dom = editor.view.nodeDOM(pos);
  if (!(dom instanceof HTMLElement)) return 0;
  const block = dom.getBoundingClientRect();
  let ueberstand = 0;
  for (const pfeil of dom.querySelectorAll<HTMLElement>('.kt-klapp')) {
    const r = pfeil.getBoundingClientRect();
    if (r.width === 0 || r.top > block.top + r.height) continue;
    ueberstand = Math.max(ueberstand, block.left - r.left);
  }
  return ueberstand;
}

/**
 * Jeder einzeln greifbare Block hat seinen Griff (Regel in `editor/ziehen`); die Regeln des Pakets geben die
 * Zeile eines Listeneintrags an den Eintrag ab.
 */
const GRIFF_REGELN: DragHandleRule[] = [
  {
    id: 'ktEinzelnGreifbar',
    evaluate: ({ node, $pos, depth }) => {
      const ahnen = Array.from({ length: Math.max(0, depth - 1) }, (_, i) => $pos.node(i + 1));
      return einzelnGreifbar(node, ahnen) ? 0 : 1000;
    },
  },
];

/** Klasse des Rahmens, wenn der Griff nur auf Abruf erscheint (Telefon), und solange er gezeigt wird. */
const AUF_ABRUF = 'kt-griff-auf-abruf';
const GEZEIGT = 'kt-griff-gezeigt';

class GriffSteuerung implements GriffAbruf {
  private ort: BlockOrt | null = null;
  /** Abstand nach links für den Block unter dem Griff (Klapp-Pfeil davor). */
  versatz = 0;
  private menue: Schwebend | null = null;
  /** Der Griff steht auf Abruf an einem Block (Kontextmenü am Finger). */
  private gehalten = false;

  constructor(
    private readonly editor: Editor,
    private readonly element: HTMLElement,
    private readonly kontext: EditorKontext | null,
    private readonly amRand: boolean,
  ) {}

  blockGeaendert(pos: number): void {
    if (this.menue || this.gehalten) return;
    this.ort = pos >= 0 ? blockAn(this.editor, pos) : null;
    this.versatz = this.ort ? pfeilUeberstand(this.editor, this.ort.pos) : 0;
    if (this.ort) zeilenhoeheUebernehmen(this.editor, this.element, this.ort.pos);
  }

  plus = (): void => {
    const ort = this.ort && blockAn(this.editor, this.ort.pos);
    if (ort) darunterEinfuegen(this.editor, ort);
  };

  private sperren(an: boolean): void {
    if (this.editor.isDestroyed) return;
    this.editor.view.dispatch(this.editor.state.tr.setMeta('lockDragHandle', an));
  }

  menueOeffnen = (anker: HTMLElement): void => {
    const ort = this.ort && blockAn(this.editor, this.ort.pos);
    if (!ort || this.menue) return;
    const { state, view } = this.editor;
    // Schreibmarke in den Block, damit "Umwandeln in" den aktuellen Typ zeigt.
    view.dispatch(state.tr.setSelection(TextSelection.near(state.doc.resolve(ort.pos + 1))).setMeta('lockDragHandle', true));
    const dom = view.nodeDOM(ort.pos);
    this.menue = menueZeigen(anker, blockTeile(this.editor, ort, this.kontext), {
      // Das Menü lässt den Block frei, zu dem es gehört.
      freilassen: () => (dom instanceof HTMLElement && dom.isConnected ? dom.getBoundingClientRect() : null),
      titel: T.griff.menue,
      klasse: 'blockmenue',
      fokus: true,
      signal: editorSignal(this.editor),
      beimSchliessen: (grund) => {
        this.menue = null;
        if (grund === 'abbau' || this.editor.isDestroyed) return;
        if (this.gehalten) this.freigeben();
        else this.sperren(false);
        // Nur mit der Tastatur zurück in den Text; ein Tippen daneben holt die Bildschirmtastatur nicht wieder.
        if (grund === 'escape' && !this.editor.view.hasFocus()) this.editor.view.focus();
      },
    });
  };

  /** Finger: lange auf den Griff drücken, dann weiterziehen verschiebt den Block (das Blockmenü geht dabei zu). */
  ziehen: LangdruckZiehen = {
    beginnen: () => {
      const ort = this.ort && blockAn(this.editor, this.ort.pos);
      const zug = this.editor.storage.ktAblage?.zug;
      if (!ort || !zug) return false;
      this.menue?.schliessen();
      return zug.beginnen(NodeSelection.create(this.editor.state.doc, ort.pos));
    },
    bewegen: (x, y) => this.editor.storage.ktAblage?.zug?.bewegen(x, y),
    ende: (ablegen) => {
      this.editor.storage.ktAblage?.zug?.beenden(ablegen);
      if (!this.editor.isDestroyed) this.editor.view.dispatch(this.editor.state.tr.setMeta('hideDragHandle', true));
    },
  };

  zeigen(pos: number): HTMLElement | null {
    const ort = blockAn(this.editor, pos);
    const dom = ort ? this.editor.view.nodeDOM(ort.pos) : null;
    if (!ort || !(dom instanceof HTMLElement) || this.menue) return null;
    // Auf Abruf steht der Griff oben links im Block. Vor einer Überschrift steht dort ihr Pfeil, links davon ist kein
    // Platz, und der Griff läge auf ihrem Text: Dort bleibt er weg, das Menü genügt.
    if (!this.amRand && klappPfeilAn(dom)) return null;
    this.ort = ort;
    this.gehalten = true;
    this.versatz = pfeilUeberstand(this.editor, ort.pos);
    zeilenhoeheUebernehmen(this.editor, this.element, ort.pos);
    this.sperren(true);
    this.element.classList.add(GEZEIGT);
    Object.assign(this.element.style, { visibility: '', pointerEvents: 'auto', position: 'absolute' });
    const block = dom.getBoundingClientRect();
    const bezug = (this.element.offsetParent ?? this.element.parentElement)?.getBoundingClientRect();
    const links = this.amRand ? block.left - this.element.offsetWidth - this.versatz - einzugZurRinne(this.editor, dom) : block.left;
    this.element.style.left = `${links - (bezug?.left ?? 0)}px`;
    this.element.style.top = `${block.top - (bezug?.top ?? 0)}px`;
    // Am Telefon steht er im Block; läge er dort auf Text, bleibt er weg, das Menü hängt am Block.
    if (!this.amRand && liegtAufText(dom, this.element.getBoundingClientRect())) {
      this.freigeben();
      return null;
    }
    return this.element.querySelector<HTMLElement>('button.ziehen');
  }

  freigeben(): void {
    if (!this.gehalten) return;
    this.gehalten = false;
    this.element.classList.remove(GEZEIGT);
    if (!this.amRand) this.element.style.visibility = 'hidden';
    this.sperren(false);
  }
}

export const Griff = Extension.create<GriffOptionen, GriffSpeicher>({
  name: 'ktGriff',

  addOptions() {
    return { kontext: null };
  },

  addStorage() {
    return { blockAlsMarkdown: null, abruf: null };
  },

  addProseMirrorPlugins() {
    const editor = this.editor;
    const element = document.createElement('div');
    const amRand = griffAmRandMoeglich();
    element.className = `kt-griff-rahmen kt-nicht-drucken${amRand ? '' : ` ${AUF_ABRUF}`}`;
    // Bis zum ersten Block verborgen; das Paket blendet ihn erst beim Überfahren ein und stünde sonst ungesetzt im Text.
    element.style.visibility = 'hidden';
    const steuerung = new GriffSteuerung(editor, element, this.options.kontext, amRand);
    this.storage.abruf = steuerung;
    const instanz = mount(Ziehgriff, { target: element, props: { plus: amRand ? steuerung.plus : null, menue: steuerung.menueOeffnen, ziehen: steuerung.ziehen } });
    const { plugin, unbind } = DragHandlePlugin({
      pluginKey: 'ktGriff',
      editor,
      element,
      nestedOptions: normalizeNestedOptions({ rules: GRIFF_REGELN, edgeDetection: 'none' }),
      // Am Telefon mit Fingern ist links neben dem Text kein Platz (schmaler Rand): dort stellt ihn nur der Abruf.
      computePositionConfig: {
        placement: 'left-start',
        strategy: 'absolute',
        middleware: [{
          name: 'ktKlappPfeil',
          fn: ({ x, y, elements }) => ({ x: x - steuerung.versatz - einzugZurRinne(editor, elements.reference), y }),
        }],
      },
      onNodeChange: ({ pos }) => steuerung.blockGeaendert(pos),
      // Das Bild beim Ziehen baut das Paket als Kopie des Blocks; es geht durch dieselbe Übergabe wie jedes Bild des
      // Editors: ohne Kennungen, träge, gleich nach dem Aufnehmen fort.
      onElementDragStart: ziehbilderAbsichern,
      // Nach dem Ablegen ist der Griff verborgen; vergisst er den Block nicht, erschiene er über ihm nie wieder.
      onElementDragEnd: () => spaeter(editorSignal(editor), () => {
        editor.view.dispatch(editor.state.tr.setMeta('hideDragHandle', true));
      }),
    });
    // Das Blockmenü hängt selbst am Signal des Editors.
    beimAbbau(editorSignal(editor), () => {
      unbind();
      void unmount(instanz);
    });
    // Am Tablet folgt der Griff der Schreibmarke; am Telefon nicht, dort verdeckte er die Zeile darüber.
    return amRand ? [plugin, griffBeruehrung(element)] : [plugin];
  },
});

/** Ob links neben dem Text Platz für Griff und Plus ist (nicht bei Fingerbedienung in schmaler Breite). */
export function griffAmRandMoeglich(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
  return !window.matchMedia('(pointer: coarse) and (max-width: 48rem)').matches;
}
