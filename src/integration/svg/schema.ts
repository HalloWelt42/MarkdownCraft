/**
 * Was der Code-Editor für SVG vorschlägt: Elemente, ihre Attribute und die Art ihrer Werte. Vorgeschlagen wird nur,
 * was die Bereinigung der Anzeige auch durchlässt (`bereinigen.ts`, geprüft in tests/code-editor-svg.test.ts); was
 * hier fehlt, aber erlaubt ist, meldet die Prüfung nicht als Fehler. Reine Daten und Abfragen ohne Editor.
 */
import { attributErlaubt, elementErlaubt } from './bereinigen';

export type WertArt =
  /** Nur diese Werte. */
  | { art: 'auswahl'; werte: readonly string[] }
  /** Diese Werte als Vorschlag, andere gehen auch (etwa Namen von Filter-Ergebnissen). */
  | { art: 'vorschlag'; werte: readonly string[] }
  /** Farbe, `none`, `currentColor` oder `url(#name)`. */
  | { art: 'farbe' }
  /** Zahl, auch mit Einheit oder Prozent. */
  | { art: 'laenge' }
  /** Reine Zahl. */
  | { art: 'zahl' }
  /** Zahl von 0 bis 1 oder Prozent. */
  | { art: 'anteil' }
  /** Mehrere Zahlen (viewBox, points, Strichmuster). */
  | { art: 'zahlen' }
  /** Verweis in die Grafik: `#name`; `ziele` nennt die Elemente, auf die er zeigen kann. */
  | { art: 'verweis'; ziele: readonly string[] }
  /** Verweis als `url(#name)` oder `none`; `ziele` wie oben. */
  | { art: 'url'; ziele: readonly string[] }
  /** Freier Text (Pfad, Transformation, Stil, Namen). */
  | { art: 'frei' };

const AUSWAHL = (...werte: string[]): WertArt => ({ art: 'auswahl', werte });
const FARBE: WertArt = { art: 'farbe' };
const LAENGE: WertArt = { art: 'laenge' };
const ZAHL: WertArt = { art: 'zahl' };
const ANTEIL: WertArt = { art: 'anteil' };
const ZAHLEN: WertArt = { art: 'zahlen' };
const VERWEIS = (...ziele: string[]): WertArt => ({ art: 'verweis', ziele });
const URL = (...ziele: string[]): WertArt => ({ art: 'url', ziele });
const VERLAEUFE = ['linearGradient', 'radialGradient'];
const FREI: WertArt = { art: 'frei' };

type Attribute = Readonly<Record<string, WertArt>>;

/** Gelten an jedem Element. */
export const KERN_ATTRIBUTE: Attribute = { id: FREI, class: FREI, style: FREI };

/** Darstellung: an Formen, Gruppen und Text. */
export const DARSTELLUNG: Attribute = {
  fill: FARBE,
  'fill-opacity': ANTEIL,
  'fill-rule': AUSWAHL('nonzero', 'evenodd'),
  stroke: FARBE,
  'stroke-width': LAENGE,
  'stroke-opacity': ANTEIL,
  'stroke-linecap': AUSWAHL('butt', 'round', 'square'),
  'stroke-linejoin': AUSWAHL('miter', 'round', 'bevel'),
  'stroke-dasharray': ZAHLEN,
  'stroke-dashoffset': LAENGE,
  'stroke-miterlimit': ZAHL,
  opacity: ANTEIL,
  color: FARBE,
  transform: FREI,
  'clip-path': URL('clipPath'),
  'clip-rule': AUSWAHL('nonzero', 'evenodd'),
  mask: URL('mask'),
  filter: URL('filter'),
  display: AUSWAHL('inline', 'block', 'none'),
  visibility: AUSWAHL('visible', 'hidden'),
  'vector-effect': AUSWAHL('none', 'non-scaling-stroke'),
  'shape-rendering': AUSWAHL('auto', 'optimizeSpeed', 'crispEdges', 'geometricPrecision'),
  'paint-order': AUSWAHL('normal', 'stroke', 'fill', 'markers'),
  'marker-start': URL('marker'),
  'marker-mid': URL('marker'),
  'marker-end': URL('marker'),
};

/** Schrift: an Text und Gruppen. */
export const SCHRIFT: Attribute = {
  'font-family': { art: 'vorschlag', werte: ['sans-serif', 'serif', 'monospace'] },
  'font-size': LAENGE,
  'font-weight': AUSWAHL('normal', 'bold', 'lighter', 'bolder', '100', '200', '300', '400', '500', '600', '700', '800', '900'),
  'font-style': AUSWAHL('normal', 'italic', 'oblique'),
  'text-anchor': AUSWAHL('start', 'middle', 'end'),
  'dominant-baseline': AUSWAHL('auto', 'middle', 'central', 'hanging', 'alphabetic', 'ideographic', 'mathematical', 'text-top', 'text-bottom'),
  'letter-spacing': LAENGE,
  'word-spacing': LAENGE,
  'text-decoration': AUSWAHL('none', 'underline', 'overline', 'line-through'),
};

const ANSICHT: Attribute = {
  viewBox: ZAHLEN,
  preserveAspectRatio: AUSWAHL(
    'none', 'xMidYMid meet', 'xMinYMin meet', 'xMaxYMax meet', 'xMidYMin meet', 'xMidYMax meet',
    'xMidYMid slice', 'xMinYMin slice', 'xMaxYMax slice',
  ),
};
const RECHTECK: Attribute = { x: LAENGE, y: LAENGE, width: LAENGE, height: LAENGE };
const EINHEITEN = AUSWAHL('userSpaceOnUse', 'objectBoundingBox');
const VERLAUF: Attribute = { gradientUnits: EINHEITEN, gradientTransform: FREI, spreadMethod: AUSWAHL('pad', 'reflect', 'repeat'), href: VERWEIS(...VERLAEUFE) };
const TEXT_LAGE: Attribute = { x: ZAHLEN, y: ZAHLEN, dx: ZAHLEN, dy: ZAHLEN, rotate: ZAHLEN, textLength: LAENGE, lengthAdjust: AUSWAHL('spacing', 'spacingAndGlyphs') };

/** Eingang eines Filterbausteins: die Grafik selbst oder das Ergebnis eines anderen Bausteins. */
const EINGANG: WertArt = { art: 'vorschlag', werte: ['SourceGraphic', 'SourceAlpha'] };
const FILTER_BAUSTEIN: Attribute = { in: EINGANG, result: FREI, ...RECHTECK };
const FILTER_FARBE: Attribute = { 'flood-color': FARBE, 'flood-opacity': ANTEIL, 'color-interpolation-filters': AUSWAHL('auto', 'sRGB', 'linearRGB') };
const FUNKTION: Attribute = {
  type: AUSWAHL('identity', 'table', 'discrete', 'linear', 'gamma'),
  tableValues: ZAHLEN, slope: ZAHL, intercept: ZAHL, amplitude: ZAHL, exponent: ZAHL, offset: ZAHL,
};
const KANAL = AUSWAHL('R', 'G', 'B', 'A');

export interface ElementSchema {
  /** Eigene Attribute, dazu immer die Kern-Attribute. */
  attribute: Attribute;
  /** Darstellungs- und Schrift-Attribute gelten hier. */
  darstellung?: boolean;
  schrift?: boolean;
  /** Erlaubte Kinder; fehlt die Angabe, alle Formen und Gruppen. */
  kinder?: readonly string[];
  /** Enthält Text statt Elementen. */
  text?: boolean;
}

/** Formen, Gruppen und Bausteine, die überall in der Grafik stehen dürfen. */
export const INHALT = [
  'g', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'path', 'text', 'image',
  'defs', 'symbol', 'linearGradient', 'radialGradient', 'pattern', 'clipPath', 'mask', 'marker', 'filter',
  'title', 'desc', 'style',
] as const;

const FILTER_BAUSTEINE = [
  'feGaussianBlur', 'feOffset', 'feDropShadow', 'feFlood', 'feBlend', 'feComposite', 'feColorMatrix', 'feMerge',
  'feMorphology', 'feTurbulence', 'feDisplacementMap', 'feComponentTransfer',
] as const;

export const ELEMENTE: Readonly<Record<string, ElementSchema>> = {
  svg: { attribute: { xmlns: AUSWAHL('http://www.w3.org/2000/svg'), ...ANSICHT, ...RECHTECK }, darstellung: true, schrift: true },
  g: { attribute: {}, darstellung: true, schrift: true },
  defs: { attribute: {} },
  symbol: { attribute: { ...ANSICHT, ...RECHTECK }, darstellung: true, schrift: true },
  rect: { attribute: { ...RECHTECK, rx: LAENGE, ry: LAENGE, pathLength: ZAHL }, darstellung: true },
  circle: { attribute: { cx: LAENGE, cy: LAENGE, r: LAENGE, pathLength: ZAHL }, darstellung: true },
  ellipse: { attribute: { cx: LAENGE, cy: LAENGE, rx: LAENGE, ry: LAENGE, pathLength: ZAHL }, darstellung: true },
  line: { attribute: { x1: LAENGE, y1: LAENGE, x2: LAENGE, y2: LAENGE, pathLength: ZAHL }, darstellung: true },
  polyline: { attribute: { points: ZAHLEN, pathLength: ZAHL }, darstellung: true },
  polygon: { attribute: { points: ZAHLEN, pathLength: ZAHL }, darstellung: true },
  path: { attribute: { d: FREI, pathLength: ZAHL }, darstellung: true },
  text: { attribute: TEXT_LAGE, darstellung: true, schrift: true, kinder: ['tspan', 'textPath', 'title'], text: true },
  tspan: { attribute: TEXT_LAGE, darstellung: true, schrift: true, kinder: ['tspan'], text: true },
  textPath: {
    attribute: { href: VERWEIS('path'), startOffset: LAENGE, method: AUSWAHL('align', 'stretch') },
    darstellung: true, schrift: true, kinder: ['tspan'], text: true,
  },
  title: { attribute: {}, kinder: [], text: true },
  desc: { attribute: {}, kinder: [], text: true },
  style: { attribute: {}, kinder: [], text: true },
  // Bilder stehen eingebettet da (`data:image/...`), ein Verweis in die Grafik zeigt kein Bild.
  image: { attribute: { href: VERWEIS(), ...RECHTECK, preserveAspectRatio: ANSICHT.preserveAspectRatio }, darstellung: true },
  linearGradient: { attribute: { x1: LAENGE, y1: LAENGE, x2: LAENGE, y2: LAENGE, ...VERLAUF }, kinder: ['stop'] },
  radialGradient: { attribute: { cx: LAENGE, cy: LAENGE, r: LAENGE, fx: LAENGE, fy: LAENGE, ...VERLAUF }, kinder: ['stop'] },
  stop: { attribute: { offset: ANTEIL, 'stop-color': FARBE, 'stop-opacity': ANTEIL }, kinder: [] },
  pattern: {
    attribute: { ...RECHTECK, ...ANSICHT, patternUnits: EINHEITEN, patternContentUnits: EINHEITEN, patternTransform: FREI, href: VERWEIS('pattern') },
  },
  clipPath: { attribute: { clipPathUnits: EINHEITEN } },
  mask: { attribute: { ...RECHTECK, maskUnits: EINHEITEN, maskContentUnits: EINHEITEN } },
  marker: {
    attribute: {
      ...ANSICHT, refX: LAENGE, refY: LAENGE, markerWidth: LAENGE, markerHeight: LAENGE,
      markerUnits: AUSWAHL('strokeWidth', 'userSpaceOnUse'), orient: { art: 'vorschlag', werte: ['auto', 'auto-start-reverse'] },
    },
    darstellung: true,
  },
  filter: { attribute: { ...RECHTECK, filterUnits: EINHEITEN, primitiveUnits: EINHEITEN }, kinder: FILTER_BAUSTEINE },
  feGaussianBlur: { attribute: { ...FILTER_BAUSTEIN, stdDeviation: ZAHLEN, edgeMode: AUSWAHL('duplicate', 'wrap', 'none') }, kinder: [] },
  feOffset: { attribute: { ...FILTER_BAUSTEIN, dx: ZAHL, dy: ZAHL }, kinder: [] },
  feDropShadow: { attribute: { ...FILTER_BAUSTEIN, dx: ZAHL, dy: ZAHL, stdDeviation: ZAHLEN, ...FILTER_FARBE }, kinder: [] },
  feFlood: { attribute: { ...FILTER_BAUSTEIN, ...FILTER_FARBE }, kinder: [] },
  feBlend: {
    attribute: {
      ...FILTER_BAUSTEIN, in2: EINGANG,
      mode: AUSWAHL(
        'normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn', 'hard-light',
        'soft-light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity',
      ),
    },
    kinder: [],
  },
  feComposite: {
    attribute: { ...FILTER_BAUSTEIN, in2: EINGANG, operator: AUSWAHL('over', 'in', 'out', 'atop', 'xor', 'arithmetic'), k1: ZAHL, k2: ZAHL, k3: ZAHL, k4: ZAHL },
    kinder: [],
  },
  feColorMatrix: { attribute: { ...FILTER_BAUSTEIN, type: AUSWAHL('matrix', 'saturate', 'hueRotate', 'luminanceToAlpha'), values: ZAHLEN }, kinder: [] },
  feMerge: { attribute: { result: FREI, ...RECHTECK }, kinder: ['feMergeNode'] },
  feMergeNode: { attribute: { in: EINGANG }, kinder: [] },
  feMorphology: { attribute: { ...FILTER_BAUSTEIN, operator: AUSWAHL('erode', 'dilate'), radius: ZAHLEN }, kinder: [] },
  feTurbulence: {
    attribute: {
      result: FREI, ...RECHTECK, type: AUSWAHL('fractalNoise', 'turbulence'), baseFrequency: ZAHLEN, numOctaves: ZAHL, seed: ZAHL,
      stitchTiles: AUSWAHL('stitch', 'noStitch'),
    },
    kinder: [],
  },
  feDisplacementMap: {
    attribute: { ...FILTER_BAUSTEIN, in2: EINGANG, scale: ZAHL, xChannelSelector: KANAL, yChannelSelector: KANAL },
    kinder: [],
  },
  feComponentTransfer: { attribute: FILTER_BAUSTEIN, kinder: ['feFuncR', 'feFuncG', 'feFuncB', 'feFuncA'] },
  feFuncR: { attribute: FUNKTION, kinder: [] },
  feFuncG: { attribute: FUNKTION, kinder: [] },
  feFuncB: { attribute: FUNKTION, kinder: [] },
  feFuncA: { attribute: FUNKTION, kinder: [] },
};

/** Elementname in der Schreibweise des Schemas (SVG unterscheidet Groß und Klein: linearGradient). */
export function elementSchema(name: string): ElementSchema | undefined {
  return ELEMENTE[name];
}

/** Elemente, die in `eltern` stehen dürfen (null = ganz außen), nur solche, die die Anzeige zeigt. */
export function kinderVon(eltern: string | null): string[] {
  if (eltern === null) return ['svg'];
  const schema = elementSchema(eltern);
  const kinder = schema?.kinder ?? INHALT;
  return kinder.filter((name) => elementErlaubt(name));
}

/** Alle Attribute eines Elements mit der Art ihrer Werte, nur solche, die die Anzeige behält. */
export function attributeVon(element: string): Record<string, WertArt> {
  const schema = elementSchema(element);
  if (!schema) return {};
  const alle: Record<string, WertArt> = {
    ...schema.attribute,
    ...(schema.darstellung ? DARSTELLUNG : {}),
    ...(schema.schrift ? SCHRIFT : {}),
    ...KERN_ATTRIBUTE,
  };
  return Object.fromEntries(Object.entries(alle).filter(([name, art]) => attributErlaubt(element, name, beispielWert(art))));
}

/** Ein Wert, den die Art erlaubt; Verweise prüft die Bereinigung am Wert. */
function beispielWert(art: WertArt): string {
  return art.art === 'verweis' ? '#a' : art.art === 'url' ? 'url(#a)' : '1';
}

/** Alle Attribute, die das Schema an irgendeinem Element kennt. */
export const BEKANNTE_ATTRIBUTE: ReadonlySet<string> = new Set([
  ...Object.values(ELEMENTE).flatMap((e) => Object.keys(e.attribute)),
  ...Object.keys(DARSTELLUNG),
  ...Object.keys(SCHRIFT),
  ...Object.keys(KERN_ATTRIBUTE),
]);

/** Art der Werte eines Attributs an einem Element; auch Darstellungs-Attribute an Elementen ohne eigenes Schema. */
export function wertArt(element: string, attribut: string): WertArt | undefined {
  const schema = elementSchema(element);
  return schema?.attribute[attribut] ?? DARSTELLUNG[attribut] ?? SCHRIFT[attribut] ?? KERN_ATTRIBUTE[attribut];
}
