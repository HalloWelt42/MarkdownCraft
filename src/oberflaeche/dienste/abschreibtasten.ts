/**
 * Tasten des Abschreibens, damit beim Tippen keine Hand zur Maus muss:
 * - Alt mit Pfeil hoch oder runter bewegt nur das Lineal der Vorlage, die Schreibmarke bleibt stehen.
 * - Mitlaufen: Entsteht im Text durch Eingabe eine neue Zeile (neuer Absatz oder Zeilenumbruch), rückt das Lineal eine
 *   Zeile weiter. Gezählt wird nach der Taste: Hat die Eingabe nichts Neues angelegt (etwa die Wahl in einem
 *   Vorschlagsmenü), bleibt das Lineal stehen. Gewartet wird bis zu `NACHLAUF_MS`, denn auf iPad und iPhone legt der
 *   Editor den neuen Absatz erst nach der Taste an (er wartet dort auf die Wortkorrektur des Systems).
 */
import type { EditorView as CmView } from '@codemirror/view';
import type { EditorView as PmView } from '@tiptap/pm/view';
import { einstellungen } from '../../kern/einstellungen.svelte';
import { abschreibenAktiv, linealUm } from '../zustand/abschreiben.svelte';
import { sitzung } from '../zustand/sitzung.svelte';

/** So lange nach der Eingabetaste wird auf die neue Zeile gewartet (iOS legt sie im Editor erst nach etwa 200 ms an). */
export const NACHLAUF_MS = 600;

/** Ruft `fertig` auf, sobald `zaehlen` mehr als `vorher` liefert, höchstens bis `NACHLAUF_MS` vorbei sind. */
function aufNeueZeileWarten(zaehlen: () => number, vorher: number, fertig: () => void): void {
  const ende = performance.now() + NACHLAUF_MS;
  const pruefen = () => {
    if (!abschreibenAktiv()) return;
    if (zaehlen() > vorher) fertig();
    else if (performance.now() < ende) requestAnimationFrame(pruefen);
  };
  requestAnimationFrame(pruefen);
}

/** Zeilen im Editor: Textblöcke und harte Umbrüche (ein Umbruch ist eine Zeile wie ein neuer Absatz). */
function zeilenImEditor(view: PmView): number {
  let n = 0;
  view.state.doc.descendants((knoten) => {
    if (knoten.isTextblock || knoten.type.name === 'hardBreak') n++;
    return !knoten.isTextblock || knoten.childCount > 0;
  });
  return n;
}

/** Wo gerade geschrieben wird und wie viele Zeilen es dort gibt; null, wenn nicht im Text geschrieben wird. */
function schreibort(): { zaehlen: () => number } | null {
  const quelltext: CmView | null = sitzung.quelltext;
  if (quelltext?.hasFocus) return { zaehlen: () => quelltext.state.doc.lines };
  const view = sitzung.editor?.tiptap.view;
  if (view?.hasFocus()) return { zaehlen: () => zeilenImEditor(view) };
  return null;
}

/** Meldet die Tasten an; liefert die Abmeldung. */
export function abschreibTastenAnmelden(ziel: Window = window): () => void {
  const taste = (e: KeyboardEvent) => {
    if (!abschreibenAktiv() || e.isComposing) return;
    if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      e.stopPropagation();
      linealUm(e.key === 'ArrowUp' ? -1 : 1);
      return;
    }
    if (e.key !== 'Enter' || e.altKey || e.ctrlKey || e.metaKey) return;
    if (!einstellungen.abschreiben.mitlaufen || !einstellungen.abschreiben.lineal) return;
    const ort = schreibort();
    if (!ort) return;
    aufNeueZeileWarten(ort.zaehlen, ort.zaehlen(), () => linealUm(1));
  };
  ziel.addEventListener('keydown', taste, true);
  return () => ziel.removeEventListener('keydown', taste, true);
}
