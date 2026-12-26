/**
 * Bilder der Hilfe im Editor: Jede Bildmarke (bilder.ts) ist ein Rohblock. Dieses Plugin verbirgt ihn und setzt
 * davor eine Abbildung mit dem Bild zur Art des aktiven Farbschemas, der Beschreibung als Alt-Text und Unterschrift.
 * Steht das Bild nicht in der Liste oder lädt es nicht, bleibt die Abbildung verborgen. Wechselt das Farbschema
 * (`data-art` an der Wurzel), wechselt das Bild mit.
 */
import type { Node as PMKnoten } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { aktiveArt, bildAusMarke, bildListeLaden, bildOrdner, bildWaehlen, type BildListe, type BildVermerk } from './bilder';

export const KLASSE_BILD = 'kt-hilfe-bild';
export const KLASSE_BILD_MARKE = 'kt-hilfe-bild-marke';

const schluessel = new PluginKey<DecorationSet>('ktHilfeBilder');

function abbildung(v: BildVermerk): HTMLElement {
  const figur = document.createElement('figure');
  figur.className = KLASSE_BILD;
  figur.hidden = true;
  figur.dataset.kennung = v.kennung;
  figur.contentEditable = 'false';
  const bild = document.createElement('img');
  bild.alt = v.beschreibung;
  bild.decoding = 'async';
  bild.addEventListener('load', () => { figur.hidden = false; });
  bild.addEventListener('error', () => { figur.hidden = true; });
  const unterschrift = document.createElement('figcaption');
  unterschrift.textContent = v.beschreibung;
  figur.append(bild, unterschrift);
  return figur;
}

/** Setzt in jeder Abbildung unter `wurzel` das Bild zur aktuellen Art; ohne passendes Bild bleibt sie verborgen. */
export function abbildungenAktualisieren(wurzel: HTMLElement, liste: BildListe, art = aktiveArt(), ordner = bildOrdner()): void {
  for (const figur of wurzel.querySelectorAll<HTMLElement>(`figure.${KLASSE_BILD}`)) {
    const bild = figur.querySelector('img');
    const gewaehlt = bild ? bildWaehlen(liste, figur.dataset.kennung ?? '', art, ordner) : null;
    if (!bild || !gewaehlt) {
      figur.hidden = true;
      bild?.removeAttribute('src');
      continue;
    }
    if (bild.getAttribute('src') === gewaehlt.adresse) continue;
    figur.hidden = true;
    bild.width = gewaehlt.breite;
    bild.height = gewaehlt.hoehe;
    bild.src = gewaehlt.adresse;
  }
}

function kennzeichnen(doc: PMKnoten): DecorationSet {
  const liste: Decoration[] = [];
  doc.forEach((knoten, pos) => {
    if (knoten.type.name !== 'rohblock') return;
    const vermerk = bildAusMarke(String(knoten.attrs.quelle ?? ''));
    if (!vermerk) return;
    liste.push(Decoration.node(pos, pos + knoten.nodeSize, { class: KLASSE_BILD_MARKE, 'aria-hidden': 'true' }));
    liste.push(Decoration.widget(pos, () => abbildung(vermerk), { key: `bild:${vermerk.kennung}`, side: -1, ignoreSelection: true }));
  });
  return DecorationSet.create(doc, liste);
}

export function bildPlugin(laden: () => Promise<BildListe> = () => bildListeLaden(), ordner?: string): Plugin {
  return new Plugin<DecorationSet>({
    key: schluessel,
    state: {
      init: (_, zustand) => kennzeichnen(zustand.doc),
      apply: (tr, alt) => (tr.docChanged ? kennzeichnen(tr.doc) : alt),
    },
    props: { decorations: (zustand) => schluessel.getState(zustand) },
    view(ansicht) {
      let liste: BildListe | null = null;
      let aus = false;
      const aktualisieren = () => { if (liste && !aus) abbildungenAktualisieren(ansicht.dom, liste, aktiveArt(), ordner); };
      void laden().then((l) => { liste = l; aktualisieren(); }).catch(() => {});
      const beobachter = new MutationObserver(aktualisieren);
      beobachter.observe(document.documentElement, { attributes: true, attributeFilter: ['data-art'] });
      return {
        update: aktualisieren,
        destroy() {
          aus = true;
          beobachter.disconnect();
        },
      };
    },
  });
}
