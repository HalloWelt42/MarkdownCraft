/**
 * Inline-Code mit Leerraum am Rand, etwa `` `## ` ``. Tiptap schiebt Leerraum am Rand jeder Auszeichnung
 * vor bzw. hinter sie (bei Betonung nötig: `**a **` wäre keine), auch beim Code; das Leerzeichen stünde dann als Text
 * außerhalb. Im Code gehört es zum Inhalt. Nach CommonMark gilt dort:
 * - Leerraum bleibt erhalten, nur wenn der Inhalt vorn und hinten mit einem Leerzeichen beginnt bzw. endet (und nicht
 *   nur aus Leerzeichen besteht), entfällt je eines. Dann steht vorn und hinten ein Leerzeichen mehr als Polster.
 * - Beginnt oder endet der Inhalt mit einem Backtick, polstert Tiptap selbst.
 * Umsetzung: Vor dem Schreiben bekommt Code mit Leerraum am Rand ein Platzhalterzeichen außen (Nichtzeichen aus Unicode,
 * die in Text nicht vorkommen), damit Tiptap den Rand nicht abtrennt; nach dem Schreiben wird es zum Polster oder entfällt.
 */
import type { JSONContent } from '@tiptap/core';
import type { MarkdownManager } from '@tiptap/markdown';

/** Platzhalter, der nach dem Schreiben entfällt. */
const RAND = '﷐';
/** Platzhalter, der nach dem Schreiben ein Leerzeichen wird (Polster nach CommonMark). */
const POLSTER = '﷑';
const PLATZHALTER = /[﷐﷑]/g;

const istCode = (knoten: JSONContent) => knoten.type === 'text' && (knoten.marks ?? []).some((m) => m.type === 'code');

/**
 * Text eines Code-Knotens mit Platzhaltern an den Rändern, die Leerraum tragen. Code nur aus Leerraum (`` ` ` ``) verlöre
 * sonst sogar die Auszeichnung; CommonMark entfernt dort nichts, er braucht also kein Polster.
 */
function randGeschuetzt(text: string): string {
  if (text.trim() === text) return text;
  const polstern = text.trim() !== '' && text.startsWith(' ') && text.endsWith(' ');
  const platzhalter = polstern ? POLSTER : RAND;
  const vorne = /^\s/.test(text) ? platzhalter : '';
  const hinten = /\s$/.test(text) ? platzhalter : '';
  return vorne + text + hinten;
}

function knotenSchuetzen(knoten: JSONContent[]): JSONContent[] {
  return knoten.map((k) => (istCode(k) && k.text ? { ...k, text: randGeschuetzt(k.text) } : k));
}

/** Ausschnitt des MarkdownManagers, den Behälter und Brücke zum Schreiben nutzen. */
interface SchreibenderManager {
  renderNodes(knoten: JSONContent | JSONContent[], eltern?: JSONContent, trenner?: string, index?: number, ebene?: number): string;
}

const ergaenzt = new WeakSet<MarkdownManager>();

/** Hängt den Schutz an das Schreiben des Managers; mehrfacher Aufruf mit demselben Manager wirkt nur einmal. */
export function codeRandErhalten(manager: MarkdownManager): void {
  if (ergaenzt.has(manager)) return;
  const ziel = manager as unknown as SchreibenderManager;
  const schreiben = ziel.renderNodes.bind(manager);
  ziel.renderNodes = (knoten, eltern, trenner, index, ebene) => {
    const geschuetzt = Array.isArray(knoten) ? knotenSchuetzen(knoten) : knoten;
    return schreiben(geschuetzt, eltern, trenner, index, ebene).replace(PLATZHALTER, (z) => (z === POLSTER ? ' ' : ''));
  };
  ergaenzt.add(manager);
}
