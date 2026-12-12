/**
 * SVG im Code-Editor: XML-Hervorhebung und Vorschläge nur aus dem, was die Anzeige darstellt (Schema und
 * Bereinigung in integration/svg). Bei Attributen mit festen Werten nur diese Werte, bei Farben die Farben der App
 * mit Probe, bei Verweisen die Kennungen der Grafik. Prüfen und Ordnen kommen aus integration/svg.
 */
import { startCompletion, type Completion, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete';
import { syntaxTree } from '@codemirror/language';
import type { EditorState } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { autoCloseTags, xmlLanguage } from '@codemirror/lang-xml';
import type { SyntaxNode } from '@lezer/common';
import { svgOrdnen } from '../../integration/svg/ordnen';
import { svgPruefen } from '../../integration/svg/pruefen';
import { attributeVon, kinderVon, wertArt, type WertArt } from '../../integration/svg/schema';
import { FARB_TITEL } from '../../texte/editor-bloecke';
import { SVG_ATTRIBUT_TEXTE, SVG_ELEMENT_TEXTE, TEXTE_CODE_EDITOR as T } from '../../texte/code-editor';
import { FARB_PALETTE } from '../../markdown/dialekt';
import type { CodeSprache, FarbVorschlag } from './editor';

const NAME = /^[:\-.\w]*$/;

function text(state: EditorState, k: SyntaxNode | null): string {
  return k ? state.sliceDoc(k.from, k.to) : '';
}

function tagVon(element: SyntaxNode | null): SyntaxNode | null {
  return element?.getChild('OpenTag') ?? element?.getChild('SelfClosingTag') ?? null;
}

function elementName(state: EditorState, element: SyntaxNode | null): string | null {
  const name = tagVon(element)?.getChild('TagName');
  return name ? text(state, name) : null;
}

function elternElement(k: SyntaxNode): SyntaxNode | null {
  for (let p = k.parent; p; p = p.parent) if (p.name === 'Element') return p;
  return null;
}

export type Ort =
  | { art: 'element'; von: number; eltern: string | null }
  | { art: 'schliessen'; von: number; element: string }
  | { art: 'attribut'; von: number; element: string; vorhanden: string[] }
  | { art: 'wert'; von: number; bis: number; element: string; attribut: string; ohneAnfuehrung: boolean };

/** Wo steht die Schreibmarke: im Namen eines Elements, eines Attributs, in einem Wert? */
export function ortBestimmen(state: EditorState, pos: number): Ort | null {
  const an = syntaxTree(state).resolveInner(pos, -1);
  let tag: SyntaxNode | null = null;
  for (let k: SyntaxNode | null = an; k && !tag; k = k.parent) {
    if (k.name === 'OpenTag' || k.name === 'SelfClosingTag' || k.name === 'CloseTag' || k.name === 'MismatchedCloseTag') tag = k;
  }
  if (tag && (tag.to > pos || tag.lastChild?.type.isError)) {
    const element = tag.parent;
    const name = text(state, tag.getChild('TagName'));
    const schliessend = tag.name === 'CloseTag' || tag.name === 'MismatchedCloseTag';
    const vorhanden = tag.getChildren('Attribute').map((a) => text(state, a.getChild('AttributeName')));
    if (an.name === 'TagName') {
      if (schliessend) return { art: 'schliessen', von: an.from, element: elementName(state, element) ?? name };
      return { art: 'element', von: an.from, eltern: element ? elementName(state, elternElement(element)) : null };
    }
    if (an.name === 'AttributeName') return { art: 'attribut', von: an.from, element: name, vorhanden };
    if (an.name === 'AttributeValue') {
      const roh = text(state, an);
      const attribut = text(state, an.parent?.getChild('AttributeName') ?? null);
      const offen = /^["']/.test(roh);
      const bis = offen && roh.length > 1 && roh.endsWith(roh[0]) ? an.to - 1 : an.to;
      return { art: 'wert', von: an.from + (offen ? 1 : 0), bis: Math.max(bis, pos), element: name, attribut, ohneAnfuehrung: !offen };
    }
    const davor = an === tag || an.name === 'Attribute' ? an.childBefore(pos) : an;
    if (davor?.name === 'StartTag') return { art: 'element', von: pos, eltern: element ? elementName(state, elternElement(element)) : null };
    if (davor?.name === 'StartCloseTag') return { art: 'schliessen', von: pos, element: elementName(state, element) ?? '' };
    if (davor?.name === 'Is') {
      const attribut = text(state, davor.parent?.getChild('AttributeName') ?? null);
      return { art: 'wert', von: pos, bis: pos, element: name, attribut, ohneAnfuehrung: true };
    }
    if (davor && name) return { art: 'attribut', von: pos, element: name, vorhanden };
    return null;
  }
  if (an.name === 'StartCloseTag' && an.parent) return { art: 'schliessen', von: pos, element: elementName(state, an.parent) ?? '' };
  return null;
}

/** Kennungen (id) in der Grafik mit dem Namen ihres Elements. */
function kennungen(state: EditorState): { id: string; element: string }[] {
  const ergebnis: { id: string; element: string }[] = [];
  syntaxTree(state).iterate({
    enter: (k) => {
      if (k.name !== 'Attribute') return;
      if (text(state, k.node.getChild('AttributeName')) !== 'id') return false;
      const wert = text(state, k.node.getChild('AttributeValue')).replace(/^["']|["']$/g, '');
      const element = k.node.parent ? text(state, k.node.parent.getChild('TagName')) : '';
      if (wert) ergebnis.push({ id: wert, element });
      return false;
    },
  });
  return ergebnis;
}

/** Farben der App aus dem aktiven Farbschema, dazu die Farben, die schon im Code stehen. */
function farbVorschlaege(state: EditorState): FarbVorschlag[] {
  const stil = typeof document === 'undefined' ? null : getComputedStyle(document.documentElement);
  const vorschlaege: FarbVorschlag[] = [
    { label: 'currentColor', detail: T.textfarbe, farbe: 'currentColor', boost: 3 },
    { label: 'none', detail: T.keineFarbe, boost: 2 },
    { label: 'transparent', detail: T.durchsichtig },
  ];
  for (const id of FARB_PALETTE) {
    const wert = stil?.getPropertyValue(`--kt-farbe-${id}`).trim();
    if (wert) vorschlaege.push({ label: wert, detail: FARB_TITEL[id], farbe: wert });
  }
  const bekannt = new Set(vorschlaege.map((v) => v.label.toLowerCase()));
  for (const treffer of state.doc.toString().matchAll(/#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g)) {
    const wert = treffer[0];
    if (bekannt.has(wert.toLowerCase())) continue;
    bekannt.add(wert.toLowerCase());
    vorschlaege.push({ label: wert, detail: T.imCode, farbe: wert, boost: -1 });
  }
  return vorschlaege;
}

function wertVorschlaege(state: EditorState, art: WertArt): Completion[] {
  switch (art.art) {
    case 'auswahl':
    case 'vorschlag':
      return art.werte.map((w) => ({ label: w, type: 'constant' }));
    case 'farbe':
      return [
        ...farbVorschlaege(state),
        ...kennungen(state)
          .filter((k) => /Gradient$|^pattern$/.test(k.element))
          .map((k) => ({ label: `url(#${k.id})`, detail: T.verweisAuf(k.element) })),
      ];
    case 'verweis':
      return kennungen(state)
        .filter((k) => art.ziele.includes(k.element))
        .map((k) => ({ label: `#${k.id}`, detail: T.verweisAuf(k.element) }));
    case 'url':
      return [
        { label: 'none', detail: T.ohneVerweis },
        ...kennungen(state)
          .filter((k) => art.ziele.includes(k.element))
          .map((k) => ({ label: `url(#${k.id})`, detail: T.verweisAuf(k.element) })),
      ];
    default:
      return [];
  }
}

/** Hat das Attribut Werte zur Auswahl? Dann öffnen sich die Vorschläge gleich nach dem Einfügen. */
function hatWertVorschlaege(state: EditorState, element: string, attribut: string): boolean {
  const art = wertArt(element, attribut);
  return Boolean(art && wertVorschlaege(state, art).length > 0);
}

/** Attribut als `name=""`, die Schreibmarke zwischen den Anführungszeichen. */
function attributEinfuegen(element: string, name: string) {
  return (view: EditorView, _vorschlag: Completion, von: number, bis: number) => {
    const folgt = view.state.sliceDoc(bis, bis + 1);
    const einfuegen = folgt === '=' ? name : `${name}=""`;
    view.dispatch({
      changes: { from: von, to: bis, insert: einfuegen },
      selection: { anchor: von + name.length + (folgt === '=' ? 0 : 2) },
      userEvent: 'input.complete',
    });
    if (folgt !== '=' && hatWertVorschlaege(view.state, element, name)) startCompletion(view);
  };
}

export function svgVorschlaege(kontext: CompletionContext): CompletionResult | null {
  const ort = ortBestimmen(kontext.state, kontext.pos);
  if (!ort) return null;
  switch (ort.art) {
    case 'element':
      return {
        from: ort.von,
        options: kinderVon(ort.eltern).map((name) => ({ label: name, type: 'type', detail: SVG_ELEMENT_TEXTE[name] })),
        validFor: NAME,
      };
    case 'schliessen':
      if (!ort.element) return null;
      return {
        from: ort.von,
        to: kontext.pos + (kontext.state.sliceDoc(kontext.pos, kontext.pos + 1) === '>' ? 1 : 0),
        options: [{ label: `${ort.element}>`, type: 'type' }],
        validFor: NAME,
      };
    case 'attribut': {
      const attribute = attributeVon(ort.element);
      const options = Object.keys(attribute)
        .filter((name) => !ort.vorhanden.includes(name))
        .map((name) => ({ label: name, type: 'property', detail: SVG_ATTRIBUT_TEXTE[name], apply: attributEinfuegen(ort.element, name) }));
      return { from: ort.von, options, validFor: NAME };
    }
    case 'wert': {
      const art = wertArt(ort.element, ort.attribut);
      if (!art || ort.ohneAnfuehrung) return null;
      const options = wertVorschlaege(kontext.state, art);
      if (!options.length) return null;
      return { from: ort.von, to: ort.bis, options, validFor: /^[^"'<>]*$/ };
    }
  }
}

export const SVG_SPRACHE: CodeSprache = {
  erweiterungen: [xmlLanguage, autoCloseTags, xmlLanguage.data.of({ autocomplete: svgVorschlaege })],
  pruefen: svgPruefen,
  ordnen: (code) => svgOrdnen(code),
};
