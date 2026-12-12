/**
 * Gemeinsame Werkzeuge der Knotenansichten: Attribute ändern, Knoten ersetzen oder löschen, Auswahl.
 * Jede Ansicht bekommt dieselbe Umgebung und ändert das Dokument nur über diese; Dateien laufen über den
 * Mediendienst.
 */
import type { Editor, JSONContent, NodeViewRendererProps } from '@tiptap/core';
import { NodeSelection } from '@tiptap/pm/state';
import { closeHistory } from '@tiptap/pm/history';
import type { Node as PMNode } from '@tiptap/pm/model';
import { istBedienung } from '../bedienung/dom';

export class Umgebung {
  readonly editor: Editor;
  private readonly position: NodeViewRendererProps['getPos'];
  knoten: PMNode;
  /** Alles, was die Ansicht anmeldet oder öffnet, hängt hieran; ihr destroy ruft nur `abbauen()`. */
  private readonly abbau = new AbortController();

  constructor(props: NodeViewRendererProps) {
    this.editor = props.editor;
    this.position = props.getPos;
    this.knoten = props.node;
  }

  /** Signal der Ansicht: bricht mit ihrem Abbau ab. */
  get signal(): AbortSignal {
    return this.abbau.signal;
  }

  abbauen(): void {
    this.abbau.abort();
  }

  pos(): number | null {
    const wert = typeof this.position === 'function' ? this.position() : undefined;
    return typeof wert === 'number' ? wert : null;
  }

  bearbeitbar(): boolean {
    return this.editor.isEditable;
  }

  /**
   * Ändert Attribute des Knotens; der Knoten bleibt ausgewählt. Jede Änderung ist ein eigener Schritt im Verlauf, auch
   * kurz nach einer anderen (Größe, Ausrichtung, Alt-Text): Rückgängig nimmt genau sie zurück.
   *
   * `spaet`: Die Änderung kommt erst nach einem Abruf, während dessen weitergeschrieben werden kann (Bild aus dem Netz).
   * Dann bleibt die Auswahl, wo sie inzwischen ist; sonst ersetzte das nächste Zeichen den Knoten.
   */
  attributeSetzen(neu: Record<string, unknown>, { spaet = false }: { spaet?: boolean } = {}): void {
    const pos = this.pos();
    if (pos === null) return;
    const auswaehlen = !spaet || this.istAusgewaehlt();
    const tr = closeHistory(this.editor.state.tr);
    tr.setNodeMarkup(pos, undefined, { ...this.knoten.attrs, ...neu });
    if (auswaehlen) tr.setSelection(NodeSelection.create(tr.doc, pos));
    this.editor.view.dispatch(tr);
  }

  ersetzen(inhalt: JSONContent | JSONContent[]): void {
    const pos = this.pos();
    if (pos === null) return;
    this.editor.chain().focus().insertContentAt({ from: pos, to: pos + this.knoten.nodeSize }, inhalt).run();
  }

  loeschen(): void {
    const pos = this.pos();
    if (pos === null) return;
    this.editor.chain().focus().deleteRange({ from: pos, to: pos + this.knoten.nodeSize }).run();
  }

  /** Ist genau dieser Knoten ausgewählt (etwa gleich nach dem Einfügen)? */
  istAusgewaehlt(): boolean {
    const { selection } = this.editor.state;
    return selection instanceof NodeSelection && selection.from === this.pos();
  }

  auswaehlen(): void {
    const pos = this.pos();
    if (pos === null) return;
    this.editor.chain().focus().setNodeSelection(pos).run();
  }
}

/** Ereignisse in Bedienelementen gehören der Ansicht, nicht ProseMirror. */
export function ereignisAnhalten(ereignis: Event): boolean {
  return istBedienung(ereignis.target);
}

/** Atomare Ansichten verwalten ihr DOM selbst. */
export function aenderungIgnorieren(): boolean {
  return true;
}

/** Breite des Inhaltsbereichs, auf die sich Prozentangaben beziehen. */
export function bezugsBreite(dom: HTMLElement): number {
  return dom.getBoundingClientRect().width || dom.parentElement?.getBoundingClientRect().width || 0;
}

/**
 * Breite, auf die sich Prozent eines Elements im Fließtext beziehen: der Inhalt des nächsten Blocks darum (Absatz, in
 * einer Tabelle also die Zelle, sonst die Textbreite). Auszeichnungen wie Fett oder ein Link dazwischen zählen nicht.
 */
export function textBezugsBreite(dom: HTMLElement): number {
  let block = dom.parentElement;
  while (block && getComputedStyle(block).display.startsWith('inline')) block = block.parentElement;
  if (!block) return 0;
  const stil = getComputedStyle(block);
  return block.clientWidth - (parseFloat(stil.paddingLeft) || 0) - (parseFloat(stil.paddingRight) || 0);
}
