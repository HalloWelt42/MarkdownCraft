/**
 * Diagramm aus Text (Code-Zaun `mermaid`). Zeigt die Grafik; Klick öffnet den Quelltext daneben.
 * Thema folgt dem Farbschema, ein eigenes `%%{init}%%` hat Vorrang, `%% kt-scale %%` setzt die Größe.
 * Am Bildschirm wird erst in Sichtweite gezeichnet; für den Druck (`kontext.druck`) sofort und in Satzgröße.
 * Solange gezeichnet wird, trägt die Grafik `aria-busy`.
 */
import { InputRule, Node, type Editor } from '@tiptap/core';
import type { Node as PmNode } from '@tiptap/pm/model';
import { TEXTE_BLOECKE } from '../../../../texte/editor-bloecke';
import type { EditorKontext } from '../../../vertrag';
import {
  DIAGRAMM_SCHRIFT_PX, MASSSTAB_MAX, MASSSTAB_MIN, MASSSTAB_SCHRITT, MASSSTAB_STANDARD, STILE, massstabLesen, massstabSetzen, stilErkennen, stilSetzen,
} from '../../../../integration/mermaid/kern';
import { diagrammZeichnen } from '../../../../integration/mermaid/zeichnen';
import { abgeleitet, beimAbbau } from '../../../abbau';
import { element, ersteWort, symbolKnopf, zaunInfo } from '../gemeinsam/dom';
import { QuelltextAnsicht, einfuegenUndOeffnen, enterOeffnetBearbeitung } from '../gemeinsam/quelltext-ansicht';
import { zaunSchreiben, infoZeile } from '../code/codeblock';
import { MERMAID_SPRACHE } from '../../../code-editor/mermaid';
import type { CodeSprache } from '../../../code-editor/editor';
import { mermaidBefund } from '../../../../integration/mermaid/befund';

const T = TEXTE_BLOECKE.diagramm;
export const DIAGRAMM_SPRACHE = 'mermaid';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    diagramm: {
      /** Fügt ein Diagramm aus Text ein und öffnet den Quelltext. */
      diagrammEinfuegen: (quelltext?: string) => ReturnType;
    };
  }
}

/** Kennung des aktiven Farbschemas; ändert sie sich, stimmen die Diagrammfarben nicht mehr. */
function schemaKennung(kontext: EditorKontext): string {
  return `${document.documentElement.dataset.schema ?? ''}:${kontext.dunkel() ? 'dunkel' : 'hell'}`;
}

/** Beobachtet den Wechsel des Farbschemas (Attribute `data-art` und `data-schema` an der Wurzel). */
function beiSchemaWechsel(rueckruf: () => void): () => void {
  if (typeof MutationObserver === 'undefined') return () => undefined;
  const beobachter = new MutationObserver(rueckruf);
  beobachter.observe(document.documentElement, { attributes: true, attributeFilter: ['data-art', 'data-schema'] });
  return () => beobachter.disconnect();
}

/** Zeichnet erst, wenn der Block in Sichtweite kommt. */
function wennSichtbar(el: HTMLElement, rueckruf: () => void): () => void {
  if (typeof IntersectionObserver === 'undefined') {
    rueckruf();
    return () => undefined;
  }
  const beobachter = new IntersectionObserver((eintraege) => {
    if (!eintraege.some((e) => e.isIntersecting)) return;
    beobachter.disconnect();
    rueckruf();
  }, { rootMargin: '400px' });
  beobachter.observe(el);
  return () => beobachter.disconnect();
}

function hinweis(text: string, klasse = ''): HTMLElement {
  const el = element('div', `kt-quelltext-hinweis ${klasse}`.trim());
  el.textContent = text;
  return el;
}

class DiagrammAnsicht extends QuelltextAnsicht {
  /** Das laufende Zeichnen; ein neuer Stand und der Abbau brechen es ab, es verlässt dann die Warteschlange. */
  private zeichnung: AbortController | null = null;
  private sichtbar = false;
  private schema: string;

  constructor(node: PmNode, editor: Editor, getPos: () => number | undefined, kontext: EditorKontext) {
    super(node, editor, getPos, kontext, 'kt-diagramm', { quelltext: T.quelltext, fertig: T.fertig });
    this.schema = schemaKennung(kontext);
    this.starten();
    const zeigen = () => {
      this.sichtbar = true;
      this.darstellen(this.quelltext());
    };
    // Der Druck zeichnet einmal und sofort im Schema seiner Umgebung; der Bildschirm in Sichtweite und bei jedem Wechsel.
    if (kontext.druck) {
      zeigen();
      return;
    }
    beimAbbau(this.abbau.signal, wennSichtbar(this.dom, zeigen));
    beimAbbau(this.abbau.signal, beiSchemaWechsel(() => {
      const neu = schemaKennung(this.kontext);
      if (neu === this.schema) return;
      this.schema = neu;
      this.darstellen(this.quelltext());
    }));
  }

  protected mussNeuZeichnen(alt: PmNode, neu: PmNode): boolean {
    return alt.attrs.quelltext !== neu.attrs.quelltext;
  }

  protected sprache(): CodeSprache {
    return MERMAID_SPRACHE;
  }

  protected darstellen(quelltext: string): void {
    this.zeichnungAbbrechen();
    if (!quelltext.trim()) {
      this.standZeigen(null);
      this.befundeMelden(quelltext, []);
      this.grafik.replaceChildren(hinweis(T.leer, 'leer'));
      return;
    }
    if (!this.sichtbar) return;
    if (!this.grafik.querySelector('svg')) this.grafik.replaceChildren(hinweis(T.zeichnet, 'laedt'));
    this.grafik.setAttribute('aria-busy', 'true');
    // Bricht mit dem Abbau der Ansicht ab; der nächste Stand bricht es vorher ab.
    const zeichnung = abgeleitet(this.abbau.signal);
    this.zeichnung = zeichnung;
    // Farben aus der Umgebung des Blocks: in der Druckansicht das helle Schema, auch wenn die App dunkel ist.
    void diagrammZeichnen(quelltext, { dunkel: this.kontext.dunkel(), farbWurzel: this.dom, signal: zeichnung.signal }).then((ergebnis) => {
      if (zeichnung.signal.aborted || ergebnis.art === 'abgebrochen') return;
      this.zeichnung = null;
      this.grafik.removeAttribute('aria-busy');
      if (ergebnis.art === 'grafik') {
        this.standZeigen(null);
        this.befundeMelden(quelltext, []);
        this.grafikEinsetzen(ergebnis.svg, massstabLesen(quelltext));
      } else if (ergebnis.art === 'fehler') {
        const befund = mermaidBefund(quelltext, ergebnis.zeile, ergebnis.unbekannteArt);
        this.befundeMelden(quelltext, [befund]);
        const zeile = quelltext.slice(0, befund.von).split('\n').length;
        const meldung = ergebnis.unbekannteArt ? befund.meldung : ergebnis.zeile ? T.fehlerZeile(zeile) : T.fehler;
        // Beim Bearbeiten bleibt das letzte Diagramm stehen, darunter der Hinweis.
        if (this.bearbeitet && this.grafik.querySelector('.kt-diagramm-svg')) this.standZeigen(meldung);
        else this.grafik.replaceChildren(hinweis(meldung, 'fehler'));
      } else this.grafik.replaceChildren(hinweis(T.ladeFehler, 'fehler'));
    });
  }

  private zeichnungAbbrechen(): void {
    this.zeichnung?.abort();
    this.zeichnung = null;
  }

  private grafikEinsetzen(svgText: string, massstab: number): void {
    const huelle = element('div', 'kt-diagramm-svg');
    huelle.innerHTML = svgText;
    const svg = huelle.querySelector('svg');
    const breite = Number.parseFloat(svg?.getAttribute('viewBox')?.split(/[\s,]+/)[2] ?? '');
    if (svg && breite > 0) {
      // Der Bildschirm zeigt mit Maßstab 2 so groß wie die alte App. Gedruckt wird in Geviert: beim Standardmaßstab ist
      // die Beschriftung so groß wie der Text, gleich welche Druckschrift (Recherche 13, Mangel 8).
      svg.removeAttribute('width');
      svg.style.width = this.kontext.druck
        ? `${(breite * massstab) / MASSSTAB_STANDARD / DIAGRAMM_SCHRIFT_PX}rem`
        : `${breite * massstab}px`;
      svg.style.maxWidth = '100%';
      svg.style.height = 'auto';
    }
    this.grafik.replaceChildren(huelle);
  }

  private massstabAendern(schritt: number): void {
    const neu = massstabSetzen(this.quelltext(), massstabLesen(this.quelltext()) + schritt);
    this.attributeSetzen({ quelltext: neu });
  }

  private stilMenue(anker: HTMLElement): void {
    const aktuell = stilErkennen(this.quelltext());
    this.menueOeffnen(anker, STILE.map((stil) => ({
      art: 'eintrag' as const,
      titel: T.stile[stil.id],
      aktiv: stil.id === aktuell,
      aktion: () => this.attributeSetzen({ quelltext: stilSetzen(this.quelltext(), stil) }),
    })), T.stil);
  }

  protected werkzeuge(): HTMLElement[] {
    const massstab = massstabLesen(this.quelltext());
    const kleiner = symbolKnopf('fa-solid fa-magnifying-glass-minus', T.kleiner, () => this.massstabAendern(-MASSSTAB_SCHRITT));
    const groesser = symbolKnopf('fa-solid fa-magnifying-glass-plus', T.groesser, () => this.massstabAendern(MASSSTAB_SCHRITT));
    kleiner.disabled = massstab <= MASSSTAB_MIN;
    groesser.disabled = massstab >= MASSSTAB_MAX;
    const stil = symbolKnopf('fa-solid fa-palette', T.stil, () => this.stilMenue(stil));
    const bearbeiten = symbolKnopf('fa-solid fa-pen', T.bearbeiten, () => this.bearbeiten());
    return [kleiner, groesser, stil, bearbeiten];
  }
}

export function diagrammKnoten(kontext: EditorKontext) {
  return Node.create({
    name: 'diagramm',
    group: 'block',
    atom: true,
    selectable: true,
    draggable: true,
    /** Vor dem Codeblock, damit Code-Zäune `mermaid` hier landen. */
    priority: 200,

    addAttributes() {
      return {
        quelltext: { default: '', rendered: false },
        info: { default: '', rendered: false },
      };
    },

    parseHTML() {
      return [
        {
          tag: 'pre',
          priority: 60,
          getAttrs: (el) => (el.querySelector('code.language-mermaid') ? { quelltext: el.textContent ?? '' } : false),
        },
      ];
    },

    renderHTML({ node }) {
      return ['pre', { 'data-type': 'diagramm' }, ['code', { class: `language-${DIAGRAMM_SPRACHE}` }, node.attrs.quelltext]];
    },

    markdownTokenName: 'code',
    parseMarkdown: (token, h) => {
      const info = zaunInfo(token.raw);
      if (!/^ {0,3}(```|~~~)/.test(token.raw ?? '') || ersteWort(info).toLowerCase() !== DIAGRAMM_SPRACHE) return [];
      return h.createNode('diagramm', { quelltext: (token.text as string) ?? '', info: info.slice(DIAGRAMM_SPRACHE.length).trim() });
    },
    renderMarkdown: (node) => zaunSchreiben(infoZeile(DIAGRAMM_SPRACHE, node.attrs?.info), (node.attrs?.quelltext as string) ?? ''),

    addCommands() {
      return {
        diagrammEinfuegen:
          (quelltext = '') =>
          ({ editor, tr, dispatch }) => {
            if (dispatch) einfuegenUndOeffnen(editor, tr, this.type.create({ quelltext }));
            return true;
          },
      };
    },

    addKeyboardShortcuts() {
      return { Enter: () => enterOeffnetBearbeitung(this.editor, this.name) };
    },

    addInputRules() {
      return [
        new InputRule({
          find: /^```mermaid[\s\n]$/,
          handler: ({ state, range }) => {
            const $start = state.doc.resolve(range.from);
            if ($start.parent.type.name !== 'paragraph' || $start.depth < 1) return null;
            einfuegenUndOeffnen(this.editor, state.tr, this.type.create(), { from: $start.before(), to: $start.after() });
          },
        }),
      ];
    },

    addNodeView() {
      return ({ node, editor, getPos }) => new DiagrammAnsicht(node, editor, getPos, kontext);
    },
  });
}
