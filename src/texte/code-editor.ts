/**
 * Texte des Code-Editors in Blöcken mit Vorschau (SVG, Diagramm aus Text): Knöpfe, Hinweise der Prüfung,
 * Beschreibungen der Vorschläge. Kurz, wie man es einem Kollegen sagt.
 */
import { katalog } from '../sprachen/katalog';

/** Wortlaut aus den Katalogen src/sprachen/<sprache>/code-editor.json (tools/sprachen/herausziehen.mjs). */
const { m } = katalog('code-editor');

export const TEXTE_CODE_EDITOR = {
  ordnen: m('TEXTE_CODE_EDITOR.ordnen'),
  ordnenTitel: m('TEXTE_CODE_EDITOR.ordnenTitel'),
  ordnenGesperrt: m('TEXTE_CODE_EDITOR.ordnenGesperrt'),
  ordnenFertig: m('TEXTE_CODE_EDITOR.ordnenFertig'),
  rueckgaengig: m('TEXTE_CODE_EDITOR.rueckgaengig'),
  rueckgaengigTitel: m('TEXTE_CODE_EDITOR.rueckgaengigTitel'),
  befunde: m('TEXTE_CODE_EDITOR.befunde'),
  zeile: (zeile: number) => m('TEXTE_CODE_EDITOR.zeile', { zeile }),
  letzterStand: m('TEXTE_CODE_EDITOR.letzterStand'),
  textfarbe: m('TEXTE_CODE_EDITOR.textfarbe'),
  keineFarbe: m('TEXTE_CODE_EDITOR.keineFarbe'),
  ohneVerweis: m('TEXTE_CODE_EDITOR.ohneVerweis'),
  durchsichtig: m('TEXTE_CODE_EDITOR.durchsichtig'),
  verweisAuf: (name: string) => m('TEXTE_CODE_EDITOR.verweisAuf', { name }),
  imCode: m('TEXTE_CODE_EDITOR.imCode'),
};

/** Meldungen der Prüfung beim Tippen (SVG). */
export const TEXTE_SVG_PRUEFUNG = {
  schreibweise: m('TEXTE_SVG_PRUEFUNG.schreibweise'),
  ohneAnfuehrung: m('TEXTE_SVG_PRUEFUNG.ohneAnfuehrung'),
  ohneWert: (name: string) => m('TEXTE_SVG_PRUEFUNG.ohneWert', { name }),
  offen: (name: string) => m('TEXTE_SVG_PRUEFUNG.offen', { name }),
  passtNicht: (zu: string, offen: string) => m('TEXTE_SVG_PRUEFUNG.passtNicht', { zu, offen }),
  keinSvg: m('TEXTE_SVG_PRUEFUNG.keinSvg'),
  verboten: (name: string) => m('TEXTE_SVG_PRUEFUNG.verboten', { name }),
  unbekannt: (name: string) => m('TEXTE_SVG_PRUEFUNG.unbekannt', { name }),
  falscherOrt: (name: string, eltern: string) => m('TEXTE_SVG_PRUEFUNG.falscherOrt', { name, eltern }),
  ereignis: (name: string) => m('TEXTE_SVG_PRUEFUNG.ereignis', { name }),
  verweisAussen: (name: string) => m('TEXTE_SVG_PRUEFUNG.verweisAussen', { name }),
  urlAussen: m('TEXTE_SVG_PRUEFUNG.urlAussen'),
  attributUnbekannt: (name: string, element: string) => m('TEXTE_SVG_PRUEFUNG.attributUnbekannt', { element, name }),
  wirktNicht: (name: string, element: string) => m('TEXTE_SVG_PRUEFUNG.wirktNicht', { name, element }),
  auswahl: (name: string, werte: readonly string[]) => m('TEXTE_SVG_PRUEFUNG.auswahl', { name, werte: werte.join(', ') }),
  zahl: (name: string) => m('TEXTE_SVG_PRUEFUNG.zahl', { name }),
  laenge: (name: string) => m('TEXTE_SVG_PRUEFUNG.laenge', { name }),
  anteil: (name: string) => m('TEXTE_SVG_PRUEFUNG.anteil', { name }),
  zahlen: (name: string) => m('TEXTE_SVG_PRUEFUNG.zahlen', { name }),
  farbe: m('TEXTE_SVG_PRUEFUNG.farbe'),
  verweisForm: (name: string) => m('TEXTE_SVG_PRUEFUNG.verweisForm', { name }),
  urlForm: (name: string) => m('TEXTE_SVG_PRUEFUNG.urlForm', { name }),
  verweisFehlt: (id: string) => m('TEXTE_SVG_PRUEFUNG.verweisFehlt', { id }),
  doppelteId: (id: string) => m('TEXTE_SVG_PRUEFUNG.doppelteId', { id }),
};

/** Meldungen zu Diagrammen aus Text. */
export const TEXTE_MERMAID_PRUEFUNG = {
  hier: m('TEXTE_MERMAID_PRUEFUNG.hier'),
  unbekannteArt: m('TEXTE_MERMAID_PRUEFUNG.unbekannteArt'),
  allgemein: m('TEXTE_MERMAID_PRUEFUNG.allgemein'),
};

/** Meldungen der Prüfung von Formeln (Formelfeld und Formel-Werkstatt), mit der Stelle im LaTeX. */
export const TEXTE_LATEX_PRUEFUNG = {
  unbekannterBefehl: (befehl: string) => m('TEXTE_LATEX_PRUEFUNG.unbekannterBefehl', { befehl }),
  unbekannteUmgebung: (name: string) => m('TEXTE_LATEX_PRUEFUNG.unbekannteUmgebung', { name }),
  klammerZuViel: m('TEXTE_LATEX_PRUEFUNG.klammerZuViel'),
  fehltNoch: m('TEXTE_LATEX_PRUEFUNG.fehltNoch'),
  argumentFehlt: (zeichen: string) => m('TEXTE_LATEX_PRUEFUNG.argumentFehlt', { zeichen }),
  ohneRight: m('TEXTE_LATEX_PRUEFUNG.ohneRight'),
  ohneLeft: m('TEXTE_LATEX_PRUEFUNG.ohneLeft'),
  ohneEnd: m('TEXTE_LATEX_PRUEFUNG.ohneEnd'),
  endPasstNicht: (anfang: string, ende: string) => m('TEXTE_LATEX_PRUEFUNG.endPasstNicht', { ende, anfang }),
  keineKlammer: (befehl: string) => m('TEXTE_LATEX_PRUEFUNG.keineKlammer', { befehl }),
  doppeltHoch: m('TEXTE_LATEX_PRUEFUNG.doppeltHoch'),
  doppeltTief: m('TEXTE_LATEX_PRUEFUNG.doppeltTief'),
  spalteOhneMatrix: m('TEXTE_LATEX_PRUEFUNG.spalteOhneMatrix'),
  dollar: m('TEXTE_LATEX_PRUEFUNG.dollar'),
  allgemein: m('TEXTE_LATEX_PRUEFUNG.allgemein'),
};

/** Befehle für die Vorschläge im Formelfeld, die es nicht als Baustein der Formel-Werkstatt gibt. */
export const LATEX_BEFEHL_TEXTE = {
  mathrm: m('LATEX_BEFEHL_TEXTE.mathrm'),
  mathbf: m('LATEX_BEFEHL_TEXTE.mathbf'),
  boldsymbol: m('LATEX_BEFEHL_TEXTE.boldsymbol'),
  mathcal: m('LATEX_BEFEHL_TEXTE.mathcal'),
  operatorname: m('LATEX_BEFEHL_TEXTE.operatorname'),
  qquad: m('LATEX_BEFEHL_TEXTE.qquad'),
  displaystyle: m('LATEX_BEFEHL_TEXTE.displaystyle'),
} as const;

/** Kurzbeschreibungen der SVG-Elemente in den Vorschlägen. */
export const SVG_ELEMENT_TEXTE: Readonly<Record<string, string>> = {
  svg: m('SVG_ELEMENT_TEXTE.svg'),
  g: m('SVG_ELEMENT_TEXTE.g'),
  defs: m('SVG_ELEMENT_TEXTE.defs'),
  symbol: m('SVG_ELEMENT_TEXTE.symbol'),
  rect: m('SVG_ELEMENT_TEXTE.rect'),
  circle: m('SVG_ELEMENT_TEXTE.circle'),
  ellipse: m('SVG_ELEMENT_TEXTE.ellipse'),
  line: m('SVG_ELEMENT_TEXTE.line'),
  polyline: m('SVG_ELEMENT_TEXTE.polyline'),
  polygon: m('SVG_ELEMENT_TEXTE.polygon'),
  path: m('SVG_ELEMENT_TEXTE.path'),
  text: m('SVG_ELEMENT_TEXTE.text'),
  tspan: m('SVG_ELEMENT_TEXTE.tspan'),
  textPath: m('SVG_ELEMENT_TEXTE.textPath'),
  title: m('SVG_ELEMENT_TEXTE.title'),
  desc: m('SVG_ELEMENT_TEXTE.desc'),
  style: m('SVG_ELEMENT_TEXTE.style'),
  image: m('SVG_ELEMENT_TEXTE.image'),
  linearGradient: m('SVG_ELEMENT_TEXTE.linearGradient'),
  radialGradient: m('SVG_ELEMENT_TEXTE.radialGradient'),
  stop: m('SVG_ELEMENT_TEXTE.stop'),
  pattern: m('SVG_ELEMENT_TEXTE.pattern'),
  clipPath: m('SVG_ELEMENT_TEXTE.clipPath'),
  mask: m('SVG_ELEMENT_TEXTE.mask'),
  marker: m('SVG_ELEMENT_TEXTE.marker'),
  filter: m('SVG_ELEMENT_TEXTE.filter'),
  feGaussianBlur: m('SVG_ELEMENT_TEXTE.feGaussianBlur'),
  feOffset: m('SVG_ELEMENT_TEXTE.feOffset'),
  feDropShadow: m('SVG_ELEMENT_TEXTE.feDropShadow'),
  feFlood: m('SVG_ELEMENT_TEXTE.feFlood'),
  feBlend: m('SVG_ELEMENT_TEXTE.feBlend'),
  feComposite: m('SVG_ELEMENT_TEXTE.feComposite'),
  feColorMatrix: m('SVG_ELEMENT_TEXTE.feColorMatrix'),
  feMerge: m('SVG_ELEMENT_TEXTE.feMerge'),
  feMergeNode: m('SVG_ELEMENT_TEXTE.feMergeNode'),
  feMorphology: m('SVG_ELEMENT_TEXTE.feMorphology'),
  feTurbulence: m('SVG_ELEMENT_TEXTE.feTurbulence'),
  feDisplacementMap: m('SVG_ELEMENT_TEXTE.feDisplacementMap'),
  feComponentTransfer: m('SVG_ELEMENT_TEXTE.feComponentTransfer'),
  feFuncR: m('SVG_ELEMENT_TEXTE.feFuncR'),
  feFuncG: m('SVG_ELEMENT_TEXTE.feFuncG'),
  feFuncB: m('SVG_ELEMENT_TEXTE.feFuncB'),
  feFuncA: m('SVG_ELEMENT_TEXTE.feFuncA'),
};

/** Kurzbeschreibungen häufiger Attribute in den Vorschlägen. */
export const SVG_ATTRIBUT_TEXTE: Readonly<Record<string, string>> = {
  viewBox: m('SVG_ATTRIBUT_TEXTE.viewBox'),
  width: m('SVG_ATTRIBUT_TEXTE.width'),
  height: m('SVG_ATTRIBUT_TEXTE.height'),
  x: m('SVG_ATTRIBUT_TEXTE.x'),
  y: m('SVG_ATTRIBUT_TEXTE.y'),
  rx: m('SVG_ATTRIBUT_TEXTE.rx'),
  cx: m('SVG_ATTRIBUT_TEXTE.cx'),
  cy: m('SVG_ATTRIBUT_TEXTE.cy'),
  r: m('SVG_ATTRIBUT_TEXTE.r'),
  d: m('SVG_ATTRIBUT_TEXTE.d'),
  points: m('SVG_ATTRIBUT_TEXTE.points'),
  fill: m('SVG_ATTRIBUT_TEXTE.fill'),
  stroke: m('SVG_ATTRIBUT_TEXTE.stroke'),
  'stroke-width': m('SVG_ATTRIBUT_TEXTE.stroke-width'),
  'stroke-linecap': m('SVG_ATTRIBUT_TEXTE.stroke-linecap'),
  'stroke-linejoin': m('SVG_ATTRIBUT_TEXTE.stroke-linejoin'),
  'stroke-dasharray': m('SVG_ATTRIBUT_TEXTE.stroke-dasharray'),
  opacity: m('SVG_ATTRIBUT_TEXTE.opacity'),
  transform: m('SVG_ATTRIBUT_TEXTE.transform'),
  'text-anchor': m('SVG_ATTRIBUT_TEXTE.text-anchor'),
  'font-size': m('SVG_ATTRIBUT_TEXTE.font-size'),
  'font-weight': m('SVG_ATTRIBUT_TEXTE.font-weight'),
  href: m('SVG_ATTRIBUT_TEXTE.href'),
  offset: m('SVG_ATTRIBUT_TEXTE.offset'),
  'stop-color': m('SVG_ATTRIBUT_TEXTE.stop-color'),
};

/** Diagrammarten am Anfang, mit kurzer Beschreibung. */
export const MERMAID_ART_TEXTE: Readonly<Record<string, string>> = {
  flowchart: m('MERMAID_ART_TEXTE.flowchart'),
  graph: m('MERMAID_ART_TEXTE.graph'),
  sequenceDiagram: m('MERMAID_ART_TEXTE.sequenceDiagram'),
  classDiagram: m('MERMAID_ART_TEXTE.classDiagram'),
  'stateDiagram-v2': m('MERMAID_ART_TEXTE.stateDiagram-v2'),
  erDiagram: m('MERMAID_ART_TEXTE.erDiagram'),
  journey: m('MERMAID_ART_TEXTE.journey'),
  gantt: m('MERMAID_ART_TEXTE.gantt'),
  pie: m('MERMAID_ART_TEXTE.pie'),
  quadrantChart: m('MERMAID_ART_TEXTE.quadrantChart'),
  requirementDiagram: m('MERMAID_ART_TEXTE.requirementDiagram'),
  gitGraph: m('MERMAID_ART_TEXTE.gitGraph'),
  mindmap: m('MERMAID_ART_TEXTE.mindmap'),
  timeline: m('MERMAID_ART_TEXTE.timeline'),
  sankey: m('MERMAID_ART_TEXTE.sankey'),
  xychart: m('MERMAID_ART_TEXTE.xychart'),
  block: m('MERMAID_ART_TEXTE.block'),
  packet: m('MERMAID_ART_TEXTE.packet'),
  kanban: m('MERMAID_ART_TEXTE.kanban'),
  'architecture-beta': m('MERMAID_ART_TEXTE.architecture-beta'),
  'radar-beta': m('MERMAID_ART_TEXTE.radar-beta'),
  treemap: m('MERMAID_ART_TEXTE.treemap'),
};

/**
 * Vorlage je Diagrammart: der kleinste Inhalt, den die Art zeichnet, beim Wählen der Art eingesetzt
 * (integration/mermaid/sprache.ts). Quelltext der Diagramme: Schlüsselwörter, Pfeile und Zeichen bleiben, nur die
 * Beschriftungen gehören zur Sprache.
 */
export const MERMAID_VORLAGEN: Readonly<Record<string, string>> = {
  flowchart: m('MERMAID_VORLAGEN.flowchart'),
  graph: m('MERMAID_VORLAGEN.graph'),
  sequenceDiagram: m('MERMAID_VORLAGEN.sequenceDiagram'),
  classDiagram: m('MERMAID_VORLAGEN.classDiagram'),
  'stateDiagram-v2': m('MERMAID_VORLAGEN.stateDiagram-v2'),
  erDiagram: m('MERMAID_VORLAGEN.erDiagram'),
  journey: m('MERMAID_VORLAGEN.journey'),
  gantt: m('MERMAID_VORLAGEN.gantt'),
  pie: m('MERMAID_VORLAGEN.pie'),
  quadrantChart: m('MERMAID_VORLAGEN.quadrantChart'),
  requirementDiagram: m('MERMAID_VORLAGEN.requirementDiagram'),
  gitGraph: m('MERMAID_VORLAGEN.gitGraph'),
  mindmap: m('MERMAID_VORLAGEN.mindmap'),
  timeline: m('MERMAID_VORLAGEN.timeline'),
  sankey: m('MERMAID_VORLAGEN.sankey'),
  xychart: m('MERMAID_VORLAGEN.xychart'),
  block: m('MERMAID_VORLAGEN.block'),
  packet: m('MERMAID_VORLAGEN.packet'),
  kanban: m('MERMAID_VORLAGEN.kanban'),
  'architecture-beta': m('MERMAID_VORLAGEN.architecture-beta'),
  'radar-beta': m('MERMAID_VORLAGEN.radar-beta'),
  treemap: m('MERMAID_VORLAGEN.treemap'),
};

export const MERMAID_RICHTUNG_TEXTE: Readonly<Record<string, string>> = {
  TD: m('MERMAID_RICHTUNG_TEXTE.TD'),
  TB: m('MERMAID_RICHTUNG_TEXTE.TB'),
  BT: m('MERMAID_RICHTUNG_TEXTE.BT'),
  LR: m('MERMAID_RICHTUNG_TEXTE.LR'),
  RL: m('MERMAID_RICHTUNG_TEXTE.RL'),
};

/** Pfeile und Verbindungen in Diagrammen aus Text. */
export const MERMAID_PFEIL_TEXTE = {
  pfeil: m('MERMAID_PFEIL_TEXTE.pfeil'),
  linie: m('MERMAID_PFEIL_TEXTE.linie'),
  gestrichelt: m('MERMAID_PFEIL_TEXTE.gestrichelt'),
  dick: m('MERMAID_PFEIL_TEXTE.dick'),
  kreis: m('MERMAID_PFEIL_TEXTE.kreis'),
  kreuz: m('MERMAID_PFEIL_TEXTE.kreuz'),
  beide: m('MERMAID_PFEIL_TEXTE.beide'),
  mitText: m('MERMAID_PFEIL_TEXTE.mitText'),
  nachricht: m('MERMAID_PFEIL_TEXTE.nachricht'),
  antwort: m('MERMAID_PFEIL_TEXTE.antwort'),
  ohneSpitze: m('MERMAID_PFEIL_TEXTE.ohneSpitze'),
  antwortOhneSpitze: m('MERMAID_PFEIL_TEXTE.antwortOhneSpitze'),
  abgelehnt: m('MERMAID_PFEIL_TEXTE.abgelehnt'),
  asynchron: m('MERMAID_PFEIL_TEXTE.asynchron'),
  beidseitig: m('MERMAID_PFEIL_TEXTE.beidseitig'),
  erbt: m('MERMAID_PFEIL_TEXTE.erbt'),
  komposition: m('MERMAID_PFEIL_TEXTE.komposition'),
  aggregation: m('MERMAID_PFEIL_TEXTE.aggregation'),
  verbindung: m('MERMAID_PFEIL_TEXTE.verbindung'),
  abhaengig: m('MERMAID_PFEIL_TEXTE.abhaengig'),
  setztUm: m('MERMAID_PFEIL_TEXTE.setztUm'),
  gestricheltLinie: m('MERMAID_PFEIL_TEXTE.gestricheltLinie'),
  einsZuEins: m('MERMAID_PFEIL_TEXTE.einsZuEins'),
  einsZuVielen: m('MERMAID_PFEIL_TEXTE.einsZuVielen'),
  einsZuKeinOderVielen: m('MERMAID_PFEIL_TEXTE.einsZuKeinOderVielen'),
  vieleZuVielen: m('MERMAID_PFEIL_TEXTE.vieleZuVielen'),
  uebergang: m('MERMAID_PFEIL_TEXTE.uebergang'),
} as const;

export type MermaidPfeilId = keyof typeof MERMAID_PFEIL_TEXTE;
