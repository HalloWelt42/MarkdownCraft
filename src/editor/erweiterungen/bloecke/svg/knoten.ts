/**
 * SVG-Block (```svg w=300 align=center bg=#fff). Zeigt die bereinigte Grafik; Werkzeuge beim Überfahren:
 * kleiner, größer, Größe (Stufen in Prozent der Spalte, als Pixel gespeichert, oder Originalgröße), Ausrichtung,
 * Hintergrund, Quelltext.
 */
import { InputRule, Node, type Editor } from '@tiptap/core';
import type { Node as PmNode } from '@tiptap/pm/model';
import { TEXTE_BLOECKE } from '../../../../texte/editor-bloecke';
import type { EditorKontext } from '../../../vertrag';
import {
  BREITE_ERSATZ, HINTERGRUENDE, breiteBegrenzen, breiteSkalieren, hintergrundFarbe, istSvgInfo, svgAbgeschirmtEinsetzen, svgElementBauen,
  svgInfoLesen, svgInfoSchreiben,
  type SvgAusrichtung, type SvgEinstellungen,
} from '../../../../integration/svg/kern';
import { element, symbolKnopf, zaunInfo } from '../gemeinsam/dom';
import { QuelltextAnsicht, einfuegenUndOeffnen, enterOeffnetBearbeitung } from '../gemeinsam/quelltext-ansicht';
import { zaunSchreiben } from '../code/codeblock';
import { GROESSE_SYMBOL, GROESSE_TITEL, groessenEintraege, stufeZuPixeln, type Groesse } from '../../../groessenwahl';
import { SVG_SPRACHE } from '../../../code-editor/svg';
import type { CodeSprache } from '../../../code-editor/editor';
import { SVG_KNOTEN } from './name';

const T = TEXTE_BLOECKE.svg;
const FAKTOR_KLEINER = 0.82;
const FAKTOR_GROESSER = 1.22;

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    svgBlock: {
      /** Fügt einen SVG-Block ein und öffnet den Quelltext. */
      svgEinfuegen: (quelltext?: string) => ReturnType;
    };
  }
}

export const SVG_VORLAGE = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 60">\n  <rect x="4" y="4" width="112" height="52" rx="6" fill="none" stroke="currentColor" stroke-width="2"/>\n</svg>';

function einstellungenVon(node: PmNode): SvgEinstellungen {
  return {
    breite: (node.attrs.breite as number | null) ?? null,
    ausrichtung: node.attrs.ausrichtung as SvgAusrichtung,
    hintergrund: node.attrs.hintergrund as string,
    rest: (node.attrs.rest as string[]) ?? [],
  };
}

const AUSRICHTUNGEN: { wert: SvgAusrichtung; titel: string; symbol: string }[] = [
  { wert: 'left', titel: T.links, symbol: 'fa-solid fa-align-left' },
  { wert: 'center', titel: T.mitte, symbol: 'fa-solid fa-align-center' },
  { wert: 'right', titel: T.rechts, symbol: 'fa-solid fa-align-right' },
];

class SvgAnsicht extends QuelltextAnsicht {
  private natuerlich: number | null = null;

  constructor(node: PmNode, editor: Editor, getPos: () => number | undefined, kontext: EditorKontext) {
    super(node, editor, getPos, kontext, 'kt-svg', { quelltext: T.quelltext, fertig: T.fertig });
    this.starten();
  }

  protected mussNeuZeichnen(alt: PmNode, neu: PmNode): boolean {
    return ['quelltext', 'breite', 'ausrichtung', 'hintergrund'].some((name) => alt.attrs[name] !== neu.attrs[name]);
  }

  protected sprache(): CodeSprache {
    return SVG_SPRACHE;
  }

  protected darstellen(quelltext: string): void {
    const rahmen = element('div', 'kt-svg-rahmen');
    const gebaut = quelltext.trim() ? svgElementBauen(quelltext) : null;
    // Beim Bearbeiten bleibt die letzte Grafik stehen, wenn der Code gerade nicht zu lesen ist.
    if (!gebaut && quelltext.trim() && this.bearbeitet && this.grafik.querySelector('.kt-svg-flaeche')) {
      this.standZeigen(T.unlesbar);
      return;
    }
    this.standZeigen(null);
    if (!gebaut) {
      rahmen.classList.add('hinweis');
      rahmen.textContent = quelltext.trim() ? T.unlesbar : T.leer;
      this.grafik.replaceChildren(rahmen);
      return;
    }
    this.natuerlich = gebaut.natuerlicheBreite;
    const e = einstellungenVon(this.node);
    rahmen.style.width = `${e.breite ?? gebaut.natuerlicheBreite ?? BREITE_ERSATZ}px`;
    rahmen.dataset.ausrichtung = e.ausrichtung;
    const farbe = hintergrundFarbe(e.hintergrund);
    if (farbe) {
      rahmen.style.backgroundColor = farbe;
      rahmen.classList.add('mit-hintergrund');
    }
    const flaeche = element('div', 'kt-svg-flaeche');
    svgAbgeschirmtEinsetzen(flaeche, gebaut.svg);
    rahmen.append(flaeche);
    this.grafik.replaceChildren(rahmen);
  }

  private einstellen(neu: Partial<SvgEinstellungen>): void {
    this.attributeSetzen({ ...einstellungenVon(this.node), ...neu }, true);
  }

  private ausrichtungsMenue(anker: HTMLElement): void {
    const aktuell = this.node.attrs.ausrichtung as SvgAusrichtung;
    this.menueOeffnen(anker, AUSRICHTUNGEN.map((a) => ({
      art: 'eintrag' as const,
      titel: a.titel,
      symbol: a.symbol,
      aktiv: a.wert === aktuell,
      aktion: () => this.einstellen({ ausrichtung: a.wert }),
    })), T.ausrichtung);
  }

  private hintergrundMenue(anker: HTMLElement): void {
    const aktuell = (this.node.attrs.hintergrund as string) || 'transparent';
    this.menueOeffnen(anker, [{
      art: 'farben',
      farben: HINTERGRUENDE.map((h) => ({
        titel: T.hintergruende[h.id],
        flaeche: h.wert === 'transparent' ? '' : h.wert,
        aktiv: h.wert === aktuell,
        aktion: () => this.einstellen({ hintergrund: h.wert }),
      })),
    }], T.hintergrund);
  }

  /** Breite der Spalte, auf die sich die Stufen beziehen. */
  private bezug(): number {
    return this.grafik.getBoundingClientRect().width;
  }

  private groesse(): Groesse | null {
    const breite = einstellungenVon(this.node).breite;
    return breite === null ? 'ohne' : stufeZuPixeln(breite, this.bezug());
  }

  /** Eine Stufe wird zur Breite in Pixeln der jetzigen Spalte (`w=...`), die Originalgröße entfernt die Angabe. */
  private groesseSetzen(groesse: Groesse): void {
    const bezug = this.bezug();
    if (groesse === 'ohne') this.einstellen({ breite: null });
    else if (bezug > 0) this.einstellen({ breite: breiteBegrenzen((bezug * groesse) / 100) });
  }

  private groessenMenue(anker: HTMLElement): void {
    const eintraege = groessenEintraege({ aktuell: () => this.groesse(), setzen: (g) => this.groesseSetzen(g), ohneBreite: 'originalgroesse' });
    this.menueOeffnen(anker, eintraege.map((g) => ({ art: 'eintrag' as const, ...g })), GROESSE_TITEL);
  }

  protected werkzeuge(): HTMLElement[] {
    const e = () => einstellungenVon(this.node);
    const kleiner = symbolKnopf('fa-solid fa-magnifying-glass-minus', T.kleiner, () => this.einstellen({ breite: breiteSkalieren(e(), this.natuerlich, FAKTOR_KLEINER) }));
    const groesser = symbolKnopf('fa-solid fa-magnifying-glass-plus', T.groesser, () => this.einstellen({ breite: breiteSkalieren(e(), this.natuerlich, FAKTOR_GROESSER) }));
    const groesse = symbolKnopf(GROESSE_SYMBOL, GROESSE_TITEL, () => this.groessenMenue(groesse));
    const ausrichtung = symbolKnopf(AUSRICHTUNGEN.find((a) => a.wert === e().ausrichtung)?.symbol ?? 'fa-solid fa-align-center', T.ausrichtung, () => this.ausrichtungsMenue(ausrichtung));
    const hintergrund = symbolKnopf('fa-solid fa-fill-drip', T.hintergrund, () => this.hintergrundMenue(hintergrund));
    const quelltext = symbolKnopf('fa-solid fa-code', T.quelltext, () => this.bearbeiten());
    return [kleiner, groesser, groesse, ausrichtung, hintergrund, quelltext];
  }
}

export function svgKnoten(kontext: EditorKontext) {
  return Node.create({
    name: SVG_KNOTEN,
    group: 'block',
    atom: true,
    selectable: true,
    draggable: true,
    priority: 200,

    addAttributes() {
      return {
        quelltext: { default: '', rendered: false },
        breite: { default: null, rendered: false },
        ausrichtung: { default: 'center', rendered: false },
        hintergrund: { default: 'transparent', rendered: false },
        rest: { default: [], rendered: false },
      };
    },

    parseHTML() {
      return [
        {
          tag: 'pre',
          priority: 60,
          getAttrs: (el) => {
            const code = el.querySelector('code.language-svg');
            return code ? { quelltext: code.textContent ?? '', ...svgInfoLesen(el.getAttribute('data-info') ?? 'svg') } : false;
          },
        },
      ];
    },

    renderHTML({ node }) {
      return ['pre', { 'data-type': 'svg', 'data-info': svgInfoSchreiben(einstellungenVon(node)) }, ['code', { class: 'language-svg' }, node.attrs.quelltext]];
    },

    markdownTokenName: 'code',
    parseMarkdown: (token, h) => {
      const info = zaunInfo(token.raw);
      if (!/^ {0,3}(```|~~~)/.test(token.raw ?? '') || !istSvgInfo(info)) return [];
      return h.createNode(SVG_KNOTEN, { quelltext: (token.text as string) ?? '', ...svgInfoLesen(info) });
    },
    renderMarkdown: (node) => {
      const attrs = node.attrs ?? {};
      const info = svgInfoSchreiben({
        breite: attrs.breite ?? null,
        ausrichtung: attrs.ausrichtung ?? 'center',
        hintergrund: attrs.hintergrund ?? 'transparent',
        rest: attrs.rest ?? [],
      });
      return zaunSchreiben(info, (attrs.quelltext as string) ?? '');
    },

    addCommands() {
      return {
        svgEinfuegen:
          (quelltext = SVG_VORLAGE) =>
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
          find: /^```svg[\s\n]$/,
          handler: ({ state, range }) => {
            const $start = state.doc.resolve(range.from);
            if ($start.parent.type.name !== 'paragraph' || $start.depth < 1) return null;
            einfuegenUndOeffnen(this.editor, state.tr, this.type.create({ quelltext: SVG_VORLAGE }), { from: $start.before(), to: $start.after() });
          },
        }),
      ];
    },

    addNodeView() {
      return ({ node, editor, getPos }) => new SvgAnsicht(node, editor, getPos, kontext);
    },
  });
}
