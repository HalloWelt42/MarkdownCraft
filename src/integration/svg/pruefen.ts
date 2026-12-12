/**
 * Prüfung des SVG-Quelltexts beim Tippen: Schreibweise (XML), Elemente und Attribute, die die Anzeige weglässt
 * (gefragt wird die Bereinigung selbst, `bereinigen.ts`), Werte, die nicht passen, und Verweise ins Leere.
 * Reine Logik ohne Editor; die Stellen kommen aus dem Syntaxbaum des XML-Parsers.
 */
import { parser } from '@lezer/xml';
import type { SyntaxNode, Tree } from '@lezer/common';
import type { Befund } from '../befund';
import { TEXTE_SVG_PRUEFUNG as T } from '../../texte/code-editor';
import { attributErlaubt, elementErlaubt, verweisErlaubt, zeigtNachAussen } from './bereinigen';
import { BEKANNTE_ATTRIBUTE, attributeVon, elementSchema, wertArt, type WertArt } from './schema';

/** Bekannte SVG- und HTML-Elemente, die die Anzeige aus Sicherheitsgründen weglässt (sonst: unbekannt). */
const VERBOTEN = new Set([
  'script', 'foreignobject', 'animate', 'animatemotion', 'animatetransform', 'set', 'discard', 'iframe',
  'object', 'embed', 'video', 'audio', 'canvas', 'html', 'body', 'div', 'span', 'img',
]);

const ZAHL = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;
const EINHEIT = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?(px|em|rem|ex|ch|pt|pc|cm|mm|in|q|vw|vh|vmin|vmax|%)?$/i;
const FARBWORTE = new Set(['none', 'currentcolor', 'transparent', 'inherit']);
const URL_VERWEIS = /^url\(\s*['"]?#([^'")\s]+)['"]?\s*\)/i;

export function istFarbe(wert: string): boolean {
  const v = wert.trim();
  if (FARBWORTE.has(v.toLowerCase())) return true;
  if (URL_VERWEIS.test(v)) return true;
  if (typeof document === 'undefined') return true;
  const probe = document.createElement('span').style;
  probe.color = v;
  return probe.color !== '';
}

function istAnteil(wert: string): boolean {
  const v = wert.trim();
  if (v.endsWith('%')) return ZAHL.test(v.slice(0, -1)) && Number(v.slice(0, -1)) >= 0 && Number(v.slice(0, -1)) <= 100;
  return ZAHL.test(v) && Number(v) >= 0 && Number(v) <= 1;
}

function istZahlenListe(wert: string): boolean {
  const v = wert.trim();
  if (v === 'none') return true;
  const teile = v.split(/[\s,]+/).filter(Boolean);
  return teile.length > 0 && teile.every((t) => EINHEIT.test(t));
}

/** Meldung, wenn ein Wert nicht zur Art passt; null, wenn er passt. */
export function wertPruefen(name: string, wert: string, art: WertArt): string | null {
  const v = wert.trim();
  if (v === 'inherit') return null;
  switch (art.art) {
    case 'auswahl':
      return art.werte.includes(v) ? null : T.auswahl(name, art.werte);
    case 'zahl':
      return ZAHL.test(v) ? null : T.zahl(name);
    case 'laenge':
      return EINHEIT.test(v) || v === 'auto' ? null : T.laenge(name);
    case 'anteil':
      return istAnteil(v) ? null : T.anteil(name);
    case 'zahlen':
      return istZahlenListe(v) ? null : T.zahlen(name);
    case 'farbe':
      return istFarbe(v) ? null : T.farbe;
    case 'verweis':
      return v.startsWith('#') || /^data:image\//i.test(v) ? null : T.verweisForm(name);
    case 'url':
      return v === 'none' || URL_VERWEIS.test(v) ? null : T.urlForm(name);
    default:
      return null;
  }
}

/** Kennung, auf die ein Wert verweist (`#name` oder `url(#name)`), sonst null. */
export function verweisZiel(wert: string): string | null {
  const v = wert.trim();
  if (v.startsWith('#')) return v.slice(1);
  return urlZiel(v);
}

/** Kennung in `url(#name)`, sonst null. */
export function urlZiel(wert: string): string | null {
  return URL_VERWEIS.exec(wert.trim())?.[1] ?? null;
}

interface Kontext {
  code: string;
  befunde: Befund[];
  ids: Set<string>;
  verweise: { id: string; von: number; bis: number }[];
}

function text(k: Kontext, knoten: SyntaxNode): string {
  return k.code.slice(knoten.from, knoten.to);
}

function melden(k: Kontext, von: number, bis: number, meldung: string, schwere: Befund['schwere'] = 'fehler'): void {
  k.befunde.push({ von, bis: Math.max(bis, von + 1), schwere, meldung });
}

const ENTITAETEN: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/** Löst Entitäten auf (`&quot;`, `&#35;`), wie es der Parser der Anzeige tut; Unbekanntes bleibt stehen. */
export function entitaetenAufloesen(roh: string): string {
  return roh.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (ganz, hex: string | undefined, dez: string | undefined, name: string | undefined) => {
    if (name !== undefined) return ENTITAETEN[name] ?? ganz;
    const code = Number.parseInt(hex ?? dez!, hex !== undefined ? 16 : 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ganz;
  });
}

/** Wert eines Attributs ohne Anführungszeichen und mit aufgelösten Entitäten, mit den Stellen im Code. */
function attributWert(k: Kontext, wert: SyntaxNode): { text: string; von: number; bis: number } {
  const roh = text(k, wert);
  const mitAnfuehrung = /^["']/.test(roh);
  const von = wert.from + (mitAnfuehrung ? 1 : 0);
  const bis = wert.to - (mitAnfuehrung && roh.length > 1 && /["']$/.test(roh) ? 1 : 0);
  return { text: entitaetenAufloesen(k.code.slice(von, bis)), von, bis };
}

function attributPruefen(k: Kontext, element: string, elementBekannt: boolean, attribut: SyntaxNode): void {
  const nameKnoten = attribut.getChild('AttributeName');
  if (!nameKnoten) return;
  const name = text(k, nameKnoten);
  const wertKnoten = attribut.getChild('AttributeValue');
  if (!wertKnoten) {
    // Ohne Wert: entweder fehlt er ganz (`fill`) oder steht ohne Anführungszeichen (`x=1`).
    if (attribut.getChild('Is')) melden(k, nameKnoten.from, attribut.to, T.ohneAnfuehrung);
    else melden(k, nameKnoten.from, nameKnoten.to, T.ohneWert(name));
    return;
  }
  const wert = attributWert(k, wertKnoten);
  const klein = name.toLowerCase();
  if (klein === 'id') {
    if (k.ids.has(wert.text)) melden(k, wert.von, wert.bis, T.doppelteId(wert.text), 'hinweis');
    k.ids.add(wert.text);
  }
  if (!elementBekannt) return;
  if (klein.startsWith('on')) return melden(k, nameKnoten.from, attribut.to, T.ereignis(name));
  if ((klein === 'href' || klein === 'xlink:href') && !verweisErlaubt(wert.text, element)) {
    return melden(k, wert.von, wert.bis, T.verweisAussen(name));
  }
  if (zeigtNachAussen(wert.text)) return melden(k, wert.von, wert.bis, T.urlAussen);
  if (!attributErlaubt(element, name, wert.text)) {
    return melden(k, nameKnoten.from, nameKnoten.to, T.attributUnbekannt(name, element), 'hinweis');
  }
  const schema = elementSchema(element);
  if (schema && BEKANNTE_ATTRIBUTE.has(name) && !(name in attributeVon(element))) {
    return melden(k, nameKnoten.from, nameKnoten.to, T.wirktNicht(name, element), 'hinweis');
  }
  const art = wertArt(element, name);
  const meldung = art ? wertPruefen(name, wert.text, art) : null;
  if (meldung) melden(k, wert.von, wert.bis, meldung);
  // Bei Farben ist `#abc` eine Farbe; nur `url(#name)` verweist.
  const ziel = art?.art === 'verweis' ? verweisZiel(wert.text) : art?.art === 'url' || art?.art === 'farbe' ? urlZiel(wert.text) : null;
  if (ziel) k.verweise.push({ id: ziel, von: wert.von, bis: wert.bis });
}

/**
 * Inhalt eines `<style>` so, wie die Anzeige ihn liest: alle Teile zusammen (der Parser trennt Text, Entitäten und
 * CDATA), Entitäten aufgelöst, CDATA ohne Klammern. Liefert auch die Stelle des ganzen Inhalts.
 */
function stilInhalt(k: Kontext, element: SyntaxNode): { text: string; von: number; bis: number } | null {
  const teile: string[] = [];
  let von = -1;
  let bis = -1;
  for (let kind = element.firstChild; kind; kind = kind.nextSibling) {
    if (kind.name !== 'Text' && kind.name !== 'Cdata' && kind.name !== 'EntityReference' && kind.name !== 'CharacterReference') continue;
    const roh = text(k, kind);
    teile.push(kind.name === 'Cdata' ? roh.replace(/^<!\[CDATA\[/, '').replace(/\]\]>$/, '') : entitaetenAufloesen(roh));
    if (von < 0) von = kind.from;
    bis = kind.to;
  }
  return von < 0 ? null : { text: teile.join(''), von, bis };
}

function elementPruefen(k: Kontext, element: SyntaxNode, eltern: string | null): void {
  const tag = element.getChild('OpenTag') ?? element.getChild('SelfClosingTag');
  const nameKnoten = tag?.getChild('TagName');
  if (!tag || !nameKnoten) return;
  const name = text(k, nameKnoten);
  const erlaubt = elementErlaubt(name);
  if (!erlaubt) {
    melden(k, nameKnoten.from, nameKnoten.to, VERBOTEN.has(name.toLowerCase()) ? T.verboten(name) : T.unbekannt(name));
  } else if (eltern === null && name !== 'svg') {
    melden(k, nameKnoten.from, nameKnoten.to, T.keinSvg);
  } else if (eltern !== null) {
    const kinder = elementSchema(eltern)?.kinder;
    if (kinder && elementSchema(name) && !kinder.includes(name)) melden(k, nameKnoten.from, nameKnoten.to, T.falscherOrt(name, eltern), 'hinweis');
  }
  for (const attribut of tag.getChildren('Attribute')) attributPruefen(k, name, erlaubt, attribut);
  // Ein Tag, das schon in sich nicht stimmt, gilt dem Parser auch als offen; das wäre eine zweite Meldung zur selben Ursache.
  if (element.getChild('MissingCloseTag') && !tag.lastChild?.type.isError) melden(k, nameKnoten.from, nameKnoten.to, T.offen(name));
  // Was die Anzeige weglässt, nimmt seinen Inhalt mit: dort nichts weiter melden.
  if (!erlaubt) return;
  for (let kind = element.firstChild; kind; kind = kind.nextSibling) {
    if (kind.name === 'Element') elementPruefen(k, kind, name);
    else if (kind.name === 'MismatchedCloseTag') {
      const zu = kind.getChild('TagName');
      melden(k, kind.from, kind.to, T.passtNicht(zu ? text(k, zu) : '', name));
    }
  }
  const stil = name === 'style' ? stilInhalt(k, element) : null;
  if (stil && zeigtNachAussen(stil.text)) melden(k, stil.von, stil.bis, T.urlAussen);
}

function fehlerMelden(k: Kontext, baum: Tree): void {
  baum.iterate({
    enter: (knoten) => {
      if (!knoten.type.isError) return;
      // Eine Fehlerstelle direkt hinter `=` meint einen Wert ohne Anführungszeichen; das meldet schon das Attribut.
      if (knoten.node.parent?.name === 'Attribute') return;
      if (knoten.node.prevSibling?.name === 'Attribute' && knoten.node.prevSibling.getChild('AttributeValue') === null) return;
      melden(k, knoten.from, knoten.to, T.schreibweise);
    },
  });
}

/** Alle Befunde zum Quelltext, nach Stelle sortiert. */
export function svgPruefen(code: string): Befund[] {
  const k: Kontext = { code, befunde: [], ids: new Set(), verweise: [] };
  if (!code.trim()) return [];
  const baum = parser.parse(code);
  let svgDa = false;
  for (let knoten = baum.topNode.firstChild; knoten; knoten = knoten.nextSibling) {
    if (knoten.name === 'Element') {
      svgDa = true;
      elementPruefen(k, knoten, null);
    }
  }
  fehlerMelden(k, baum);
  if (!svgDa) melden(k, 0, Math.min(code.length, 1), T.keinSvg);
  for (const v of k.verweise) if (!k.ids.has(v.id)) melden(k, v.von, v.bis, T.verweisFehlt(v.id), 'hinweis');
  const gesehen = new Set<string>();
  return k.befunde
    .filter((b) => {
      const schluessel = `${b.von}:${b.meldung}`;
      if (gesehen.has(schluessel)) return false;
      gesehen.add(schluessel);
      return true;
    })
    .map((b) => ({ ...b, bis: Math.min(b.bis, Math.max(code.length, b.von)) }))
    .sort((a, b) => a.von - b.von);
}
