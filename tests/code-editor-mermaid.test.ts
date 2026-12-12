/**
 * Code-Editor für Diagramme aus Text. Jede vorgeschlagene Diagrammart zeichnet die mitgelieferte Fassung,
 * Vorschläge je Ort (Art, Richtung, Schlüsselwort, Pfeil), Fehler aus dem Parser zeigen auf die richtige Zeile.
 */
import { describe, expect, test } from 'vitest';
import { CompletionContext, type Completion, type CompletionResult } from '@codemirror/autocomplete';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { DIAGRAMM_ARTEN, artErkennen, artZeile } from '../src/integration/mermaid/sprache';
import { mermaidBefund, quelltextZeile } from '../src/integration/mermaid/befund';
import { fehlerZeile } from '../src/integration/mermaid/kern';
import { MERMAID_SPRACHE, mermaidVorschlaege } from '../src/editor/code-editor/mermaid';

function zustand(doc: string): EditorState {
  return EditorState.create({ doc, extensions: [MERMAID_SPRACHE.erweiterungen] });
}

function vorschlaege(mitMarke: string, explizit = false): CompletionResult | null {
  const pos = mitMarke.indexOf('|');
  return mermaidVorschlaege(new CompletionContext(zustand(mitMarke.replace('|', '')), pos, explizit));
}

function namen(ergebnis: CompletionResult | null): string[] {
  return (ergebnis?.options ?? []).map((o) => o.label);
}

async function parserFehler(code: string): Promise<number | null> {
  const mermaid = (await import('mermaid')).default;
  try {
    await mermaid.parse(code);
    return null;
  } catch (fehler) {
    return fehlerZeile((fehler as Error).message);
  }
}

describe('Diagramm aus Text: Arten', () => {
  test.each(DIAGRAMM_ARTEN.map((a) => [a.name, a.vorlage]))('%s zeichnet die Vorlage', async (_name, vorlage) => {
    const mermaid = (await import('mermaid')).default;
    await expect(mermaid.parse(vorlage)).resolves.toBeTruthy();
  });

  test('Art erkennen, auch hinter Stil-Zeile, Kommentar und Vorspann', () => {
    expect(artErkennen('flowchart LR\n  A --> B')?.name).toBe('flowchart');
    expect(artErkennen('%%{init: {"theme":"forest"}}%%\n%% kt-scale: 1.5 %%\nsequenceDiagram')?.name).toBe('sequenceDiagram');
    expect(artErkennen('---\ntitle: Plan\n---\ngantt\n  title x')?.name).toBe('gantt');
    expect(artErkennen('stateDiagram\n  [*] --> A')?.name).toBe('stateDiagram-v2');
    expect(artErkennen('xychart-beta\n  bar [1]')?.name).toBe('xychart');
    expect(artErkennen('%% nur Kommentar')).toBeNull();
    expect(artZeile(['', '%% x', 'pie'])).toBe(2);
  });
});

describe('Diagramm aus Text: Vorschläge', () => {
  test('am Anfang die Diagrammarten', () => {
    const arten = namen(vorschlaege('|', true));
    expect(arten).toEqual(DIAGRAMM_ARTEN.map((a) => a.name));
    expect(namen(vorschlaege('%%{init: {}}%%\nseq|'))).toContain('sequenceDiagram');
  });

  test('im leeren Diagramm setzt die Wahl die Vorlage ein, sonst nur den Namen', () => {
    for (const [doc, erwartet] of [
      ['flo', 'flowchart TD\n  A --> B'],
      ['flo\n  X --> Y', 'flowchart\n  X --> Y'],
    ] as const) {
      const view = new EditorView({ state: zustand(doc) });
      const ergebnis = mermaidVorschlaege(new CompletionContext(view.state, 3, false))!;
      const wahl = ergebnis.options.find((o) => o.label === 'flowchart')!;
      (wahl.apply as (v: EditorView, c: Completion, von: number, bis: number) => void)(view, wahl, ergebnis.from, 3);
      expect(view.state.doc.toString()).toBe(erwartet);
      view.destroy();
    }
  });

  test('nach flowchart die Richtungen', () => {
    expect(namen(vorschlaege('flowchart |'))).toEqual(['TD', 'TB', 'BT', 'LR', 'RL']);
    expect(vorschlaege('pie |')).toBeNull();
  });

  test('Schlüsselwörter der Art am Zeilenanfang', () => {
    expect(namen(vorschlaege('flowchart TD\n  sub|'))).toContain('subgraph');
    expect(namen(vorschlaege('sequenceDiagram\n  par|'))).toContain('participant');
    expect(namen(vorschlaege('sequenceDiagram\n  par|'))).not.toContain('subgraph');
    expect(namen(vorschlaege('gantt\n  |', true))).toContain('dateFormat');
    expect(vorschlaege('flowchart TD\n  |')).toBeNull();
  });

  test('Pfeilformen hinter einem Knoten, je Art', () => {
    const ablauf = namen(vorschlaege('flowchart TD\n  A |'));
    expect(ablauf).toEqual(expect.arrayContaining(['-->', '---', '-.->', '==>', '<-->']));
    expect(namen(vorschlaege('flowchart TD\n  A[Start] -|'))).toContain('-->');
    expect(namen(vorschlaege('sequenceDiagram\n  Alice-|'))).toEqual(expect.arrayContaining(['->>', '-->>', '-x', '-)']));
    expect(namen(vorschlaege('classDiagram\n  Tier <|'))).toContain('<|--');
    expect(namen(vorschlaege('erDiagram\n  KUNDE |'))).toContain('||--o{');
    // Keine Pfeile nach Schlüsselwörtern oder mitten im Namen.
    expect(vorschlaege('sequenceDiagram\n  participant |')).toBeNull();
    expect(namen(vorschlaege('flowchart TD\n  Box|'))).not.toContain('-->');
  });
});

describe('Diagramm aus Text: Fehler mit Zeile', () => {
  test('Zeile des Parsers auf den Quelltext umgerechnet', () => {
    expect(quelltextZeile('flowchart TD\n  A --> (\n  B', 2)).toBe(1);
    expect(quelltextZeile('%%{init: {}}%%\nflowchart TD\n  A --> (', 2)).toBe(2);
    expect(quelltextZeile('---\ntitle: x\n---\nflowchart TD\n  A --> (', 2)).toBe(4);
    expect(quelltextZeile('graph LR\n A-->', 3)).toBe(1);
    // Gegenprüfung: Kommentarzeilen (auch die Größe, die MarkdownCraft selbst schreibt) zählt der Parser nicht mit.
    expect(quelltextZeile('%% kt-scale: 1.2 %%\nflowchart TD\n  A --> (', 2)).toBe(2);
    expect(quelltextZeile('flowchart TD\n  A --> B\n%% Ende', 9)).toBe(1);
  });

  test.each([
    ['flowchart TD\n  A --> B\n  B --> (\n  C --> D', 3],
    ['%%{init: {"theme":"forest"}}%%\nflowchart TD\n  A --> (\n  B', 3],
    ['---\ntitle: x\n---\nflowchart TD\n  A --> (\n  B', 5],
    ['sequenceDiagram\n  A->>B: x\n  A-<<B\n  B->>A: y', 3],
    // Gegenprüfung: Kommentare, die Größe von MarkdownCraft, Leerzeilen am Anfang, Stil-Anweisung mitten im Text, Vorspann mit Leerzeilen.
    ['%% kt-scale: 1.2 %%\nflowchart TD\n  A --> B\n  B --> (\n  C', 4],
    ['%%{init: {"theme":"forest"}}%%\n%% kt-scale: 1.2 %%\nflowchart TD\n  A --> (\n  B', 4],
    ['flowchart TD\n  %% Kommentar\n  A --> B\n  B --> (\n  C', 4],
    ['flowchart TD\n  A --> B\n\n  %% k\n\n  B --> (\n  C', 6],
    ['\n\nflowchart TD\n  A --> (\n  B', 4],
    ['flowchart TD\n%%{init: {"theme":"forest"}}%%\n  A --> (\n  B', 3],
    ['---\ntitle: x\n---\n\nflowchart TD\n  A --> (\n  B', 6],
    ['  ---\n  title: x\n  ---\n\n\nflowchart TD\n  A --> (\n  B', 7],
    ['flowchart TD\n  A --> \n%% k', 2],
    ['sequenceDiagram\n  %% k\n  A->>B: x\n  A-<<B', 4],
    ['classDiagram\n  %% k\n  class A {\n  A <|-- \n', 4],
    ['stateDiagram-v2\n  %% k\n  [*] --> A\n  A --> --> B', 4],
    ['pie\n  %% k\n  "A" : x', 3],
    ['gitGraph\n  %% k\n  commit\n  quatsch quatsch', 4],
  ])('echter Parser: %j zeigt auf Zeile %i', async (code, zeile) => {
    const befund = mermaidBefund(code, await parserFehler(code), false);
    expect(code.slice(0, befund.von).split('\n').length).toBe(zeile);
    expect(code.slice(befund.von, befund.bis)).toBe(code.split('\n')[zeile - 1]);
    expect(befund.meldung).toBe('Hier versteht das Diagramm etwas nicht.');
  });

  test('unbekannte Art markiert die erste Zeile', () => {
    const befund = mermaidBefund('%% Kommentar\nquatsch\n  a', null, true);
    expect(befund).toMatchObject({ von: 13, bis: 20, schwere: 'fehler' });
    expect(befund.meldung).toContain('Unbekannte Diagrammart');
  });
});
