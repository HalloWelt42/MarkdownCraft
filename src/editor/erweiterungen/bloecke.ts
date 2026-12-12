/**
 * Baugruppe Blöcke: Tabellen, Codeblöcke, Formeln, Diagramme aus Text und SVG.
 * Der Codeblock ersetzt den der Grundausstattung (StarterKit mit `codeBlock: false`).
 */
import type { EditorKontext, ErweiterungsPaket } from '../vertrag';
import { tabellenErweiterungen } from './bloecke/tabelle/knoten';
import { codeBlock } from './bloecke/code/codeblock';
import { blockFormel, textFormel } from './bloecke/formel/knoten';
import { diagrammKnoten } from './bloecke/mermaid/knoten';
import { svgKnoten } from './bloecke/svg/knoten';
import { bloeckeSlash } from './bloecke/slash';
import './bloecke/bloecke.css';

export function bloeckePaket(kontext: EditorKontext): ErweiterungsPaket {
  return {
    erweiterungen: [
      ...tabellenErweiterungen(),
      codeBlock(kontext),
      textFormel(kontext),
      blockFormel(kontext),
      diagrammKnoten(kontext),
      svgKnoten(kontext),
    ],
    slash: bloeckeSlash(),
  };
}
