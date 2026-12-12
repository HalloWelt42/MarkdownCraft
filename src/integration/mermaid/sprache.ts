/**
 * Sprache der Diagramme aus Text für den Code-Editor: Diagrammarten am Anfang, Schlüsselwörter je Art, Pfeilformen
 * und Richtungen. Jede Art hier zeichnet die mitgelieferte Fassung (geprüft in tests/code-editor-mermaid.test.ts).
 * Reine Daten und Abfragen ohne Editor.
 */
import { MERMAID_VORLAGEN, type MermaidPfeilId } from '../../texte/code-editor';

export interface Pfeil {
  zeichen: string;
  id: MermaidPfeilId;
}

export interface DiagrammArt {
  /** Wort am Anfang, so wie es im Quelltext steht. */
  name: string;
  /** Kleinster Inhalt, den die Art zeichnet: Vorlage beim Wählen, Prüfstein im Test. */
  vorlage: string;
  /** Wörter am Zeilenanfang. */
  schluessel: readonly string[];
  pfeile?: readonly Pfeil[];
  /** Nach dem Namen folgt eine Richtung (TD, LR, ...). */
  richtung?: boolean;
  /** Nach einem Doppelpunkt folgt Text bis zum Zeilenende (Nachricht, Beschriftung). */
  textNachDoppelpunkt?: boolean;
}

const ABLAUF_PFEILE: readonly Pfeil[] = [
  { zeichen: '-->', id: 'pfeil' },
  { zeichen: '---', id: 'linie' },
  { zeichen: '-.->', id: 'gestrichelt' },
  { zeichen: '==>', id: 'dick' },
  { zeichen: '--o', id: 'kreis' },
  { zeichen: '--x', id: 'kreuz' },
  { zeichen: '<-->', id: 'beide' },
  { zeichen: '-- Text -->', id: 'mitText' },
];

const ABLAUF_SCHLUESSEL = ['subgraph', 'end', 'direction', 'classDef', 'class', 'style', 'linkStyle', 'click'];

export const RICHTUNGEN = ['TD', 'TB', 'BT', 'LR', 'RL'] as const;

export const DIAGRAMM_ARTEN: readonly DiagrammArt[] = [
  { name: 'flowchart', vorlage: MERMAID_VORLAGEN.flowchart, schluessel: ABLAUF_SCHLUESSEL, pfeile: ABLAUF_PFEILE, richtung: true },
  { name: 'graph', vorlage: MERMAID_VORLAGEN.graph, schluessel: ABLAUF_SCHLUESSEL, pfeile: ABLAUF_PFEILE, richtung: true },
  {
    name: 'sequenceDiagram',
    vorlage: MERMAID_VORLAGEN.sequenceDiagram,
    schluessel: [
      'participant', 'actor', 'as', 'Note', 'note', 'left of', 'right of', 'over', 'loop', 'alt', 'else', 'opt', 'par', 'and',
      'critical', 'break', 'rect', 'end', 'autonumber', 'activate', 'deactivate', 'box', 'title', 'create', 'destroy', 'link',
    ],
    pfeile: [
      { zeichen: '->>', id: 'nachricht' },
      { zeichen: '-->>', id: 'antwort' },
      { zeichen: '->', id: 'ohneSpitze' },
      { zeichen: '-->', id: 'antwortOhneSpitze' },
      { zeichen: '-x', id: 'abgelehnt' },
      { zeichen: '-)', id: 'asynchron' },
      { zeichen: '<<->>', id: 'beidseitig' },
    ],
    textNachDoppelpunkt: true,
  },
  {
    name: 'classDiagram',
    vorlage: MERMAID_VORLAGEN.classDiagram,
    schluessel: ['class', 'namespace', 'note', 'note for', 'direction', 'classDef', 'style', 'link', 'click', 'callback', 'cssClass'],
    pfeile: [
      { zeichen: '<|--', id: 'erbt' },
      { zeichen: '*--', id: 'komposition' },
      { zeichen: 'o--', id: 'aggregation' },
      { zeichen: '-->', id: 'verbindung' },
      { zeichen: '..>', id: 'abhaengig' },
      { zeichen: '..|>', id: 'setztUm' },
      { zeichen: '--', id: 'linie' },
      { zeichen: '..', id: 'gestricheltLinie' },
    ],
  },
  {
    name: 'stateDiagram-v2',
    vorlage: MERMAID_VORLAGEN['stateDiagram-v2'],
    schluessel: ['state', 'note', 'note left of', 'note right of', 'end note', 'direction', 'classDef', 'class', '[*]'],
    pfeile: [{ zeichen: '-->', id: 'uebergang' }],
    textNachDoppelpunkt: true,
  },
  {
    name: 'erDiagram',
    vorlage: MERMAID_VORLAGEN.erDiagram,
    schluessel: ['direction'],
    pfeile: [
      { zeichen: '||--||', id: 'einsZuEins' },
      { zeichen: '||--|{', id: 'einsZuVielen' },
      { zeichen: '||--o{', id: 'einsZuKeinOderVielen' },
      { zeichen: '}o--o{', id: 'vieleZuVielen' },
    ],
  },
  { name: 'journey', vorlage: MERMAID_VORLAGEN.journey, schluessel: ['title', 'section'], textNachDoppelpunkt: true },
  {
    name: 'gantt',
    vorlage: MERMAID_VORLAGEN.gantt,
    schluessel: ['title', 'dateFormat', 'axisFormat', 'tickInterval', 'excludes', 'includes', 'todayMarker', 'section', 'weekday', 'after', 'milestone', 'done', 'active', 'crit'],
  },
  { name: 'pie', vorlage: MERMAID_VORLAGEN.pie, schluessel: ['title', 'showData'] },
  {
    name: 'quadrantChart',
    vorlage: MERMAID_VORLAGEN.quadrantChart,
    schluessel: ['title', 'x-axis', 'y-axis', 'quadrant-1', 'quadrant-2', 'quadrant-3', 'quadrant-4'],
  },
  {
    name: 'requirementDiagram',
    vorlage: MERMAID_VORLAGEN.requirementDiagram,
    schluessel: [
      'requirement', 'functionalRequirement', 'interfaceRequirement', 'performanceRequirement', 'physicalRequirement',
      'designConstraint', 'element', 'satisfies', 'traces', 'contains', 'derives', 'refines', 'verifies', 'copies',
      'id', 'text', 'risk', 'verifymethod', 'type', 'docref',
    ],
  },
  { name: 'gitGraph', vorlage: MERMAID_VORLAGEN.gitGraph, schluessel: ['commit', 'branch', 'checkout', 'switch', 'merge', 'cherry-pick', 'id', 'tag', 'type'] },
  { name: 'mindmap', vorlage: MERMAID_VORLAGEN.mindmap, schluessel: ['root'] },
  { name: 'timeline', vorlage: MERMAID_VORLAGEN.timeline, schluessel: ['title', 'section'], textNachDoppelpunkt: true },
  { name: 'sankey', vorlage: MERMAID_VORLAGEN.sankey, schluessel: [] },
  { name: 'xychart', vorlage: MERMAID_VORLAGEN.xychart, schluessel: ['title', 'x-axis', 'y-axis', 'bar', 'line', 'horizontal'] },
  { name: 'block', vorlage: MERMAID_VORLAGEN.block, schluessel: ['columns', 'block', 'end', 'space'] },
  { name: 'packet', vorlage: MERMAID_VORLAGEN.packet, schluessel: ['title'] },
  { name: 'kanban', vorlage: MERMAID_VORLAGEN.kanban, schluessel: [] },
  { name: 'architecture-beta', vorlage: MERMAID_VORLAGEN['architecture-beta'], schluessel: ['group', 'service', 'junction', 'in'] },
  { name: 'radar-beta', vorlage: MERMAID_VORLAGEN['radar-beta'], schluessel: ['title', 'axis', 'curve', 'max', 'min', 'ticks', 'showLegend', 'graticule'] },
  { name: 'treemap', vorlage: MERMAID_VORLAGEN.treemap, schluessel: [] },
];

/** Zeilen ohne Inhalt fürs Diagramm: leer, Kommentar (`%%`) oder Stil-Zeile (`%%{init}%%`). */
function istVorspann(zeile: string): boolean {
  const z = zeile.trim();
  return z === '' || z.startsWith('%%');
}

/** Nummer (ab 0) der Zeile, in der die Diagrammart steht, oder null, wenn noch keine dasteht. Vorspann `---` überspringt. */
export function artZeile(zeilen: readonly string[]): number | null {
  let i = 0;
  if (zeilen[0]?.trim() === '---') {
    const ende = zeilen.findIndex((z, n) => n > 0 && z.trim() === '---');
    if (ende < 0) return null;
    i = ende + 1;
  }
  for (; i < zeilen.length; i++) if (!istVorspann(zeilen[i])) return i;
  return null;
}

/** Art zu einem Wort am Anfang; `stateDiagram` ohne `-v2` und `-beta`-Formen gelten mit. */
export function artZuWort(wort: string): DiagrammArt | null {
  const genau = DIAGRAMM_ARTEN.find((a) => a.name === wort);
  if (genau) return genau;
  const ohneZusatz = wort.replace(/-(beta|v2)$/, '');
  return DIAGRAMM_ARTEN.find((a) => a.name.replace(/-(beta|v2)$/, '') === ohneZusatz) ?? null;
}

/** Diagrammart des Quelltexts oder null. */
export function artErkennen(code: string): DiagrammArt | null {
  const zeilen = code.split('\n');
  const nummer = artZeile(zeilen);
  if (nummer === null) return null;
  return artZuWort(zeilen[nummer].trim().split(/\s+/)[0] ?? '');
}
