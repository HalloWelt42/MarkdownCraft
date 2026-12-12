/**
 * Beispielkästen der Hilfe im Editor: Die Marken um ein Beispiel (`logik.ts`) sind Rohblöcke. Dieses Plugin
 * kennzeichnet sie als Kopf und Fuß des Kastens und setzt hinter den Kopf die Kopfzeile mit "Beispiel" und, wo
 * es geht, der Taste "Ausprobieren". Die Taste steht im Text an ihrem Beispiel, so erreicht die
 * Tastatur sie in Lesereihenfolge. Die Fläche dahinter zeichnet die Anzeige.
 */
import type { Node as PMKnoten } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { T } from '../../texte/huelle';
import { BEISPIEL_ANFANG, BEISPIEL_ENDE } from './logik';

export const KLASSE_KOPF = 'kt-hilfe-beispiel-kopf';
export const KLASSE_FUSS = 'kt-hilfe-beispiel-fuss';
export const KLASSE_LEISTE = 'kt-hilfe-beispiel-leiste';

/** Öffnet das Beispiel Nummer `index` (Zählung ab 0 in der Reihenfolge der Kästen) zum Ausprobieren. */
export type BeispielAktion = (index: number) => void;

export const beispielSchluessel = new PluginKey<DecorationSet>('ktHilfeBeispiele');

function marke(knoten: PMKnoten): 'anfang' | 'ende' | null {
  if (knoten.type.name !== 'rohblock') return null;
  const quelle = String(knoten.attrs.quelle ?? '').trim();
  return quelle === BEISPIEL_ANFANG ? 'anfang' : quelle === BEISPIEL_ENDE ? 'ende' : null;
}

function kopfzeile(index: number, aktion: BeispielAktion | null): HTMLElement {
  const leiste = document.createElement('div');
  leiste.className = KLASSE_LEISTE;
  const titel = document.createElement('span');
  titel.textContent = T.hilfe.beispiel;
  leiste.append(titel);
  if (aktion) {
    const taste = document.createElement('button');
    taste.type = 'button';
    taste.className = 'kt-knopf flach';
    taste.title = T.hilfe.ausprobierenText;
    const symbol = document.createElement('i');
    symbol.className = 'fa-solid fa-pen-to-square';
    symbol.setAttribute('aria-hidden', 'true');
    const text = document.createElement('span');
    text.textContent = T.hilfe.ausprobieren;
    taste.append(symbol, text);
    taste.addEventListener('click', () => aktion(index));
    leiste.append(taste);
  }
  return leiste;
}

function kennzeichnen(doc: PMKnoten, aktion: BeispielAktion | null): DecorationSet {
  const liste: Decoration[] = [];
  let index = 0;
  doc.forEach((knoten, pos) => {
    const art = marke(knoten);
    const ende = pos + knoten.nodeSize;
    if (art === 'anfang') {
      const nummer = index++;
      liste.push(Decoration.node(pos, ende, { class: KLASSE_KOPF, 'aria-hidden': 'true' }));
      liste.push(Decoration.widget(ende, () => kopfzeile(nummer, aktion), {
        side: -1, key: `beispiel-${nummer}-${aktion ? 'aktion' : 'still'}`, ignoreSelection: true, stopEvent: () => true,
      }));
    } else if (art === 'ende') liste.push(Decoration.node(pos, ende, { class: KLASSE_FUSS, 'aria-hidden': 'true' }));
  });
  return DecorationSet.create(doc, liste);
}

/** `aktion` null: Kästen ohne "Ausprobieren" (etwa ohne Ort, an dem sich ein Entwurf speichern ließe). */
export function beispielPlugin(aktion: BeispielAktion | null = null): Plugin {
  return new Plugin<DecorationSet>({
    key: beispielSchluessel,
    state: {
      init: (_, zustand) => kennzeichnen(zustand.doc, aktion),
      apply: (tr, alt) => (tr.docChanged ? kennzeichnen(tr.doc, aktion) : alt),
    },
    props: { decorations: (zustand) => beispielSchluessel.getState(zustand) },
  });
}
