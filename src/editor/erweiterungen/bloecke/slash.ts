/**
 * Slash-Einträge der Blöcke: Tabelle, Code, Formel im Text, Formelblock (Gruppe Blöcke),
 * Diagramm aus Text und SVG (Gruppe Diagramme).
 */
import { TEXTE_BLOECKE } from '../../../texte/editor-bloecke';
import type { SlashEintrag } from '../../vertrag';
import { formelWerkstattSlash } from './formel/slash';
import { rasterOeffnen } from './tabelle/raster';

const S = TEXTE_BLOECKE.slash;

export function bloeckeSlash(): SlashEintrag[] {
  return [
    {
      id: 'tabelle',
      gruppe: 'bloecke',
      titel: S.tabelle.titel,
      beschreibung: S.tabelle.beschreibung,
      symbol: 'fa-solid fa-table',
      suchwoerter: [...S.tabelle.suchwoerter],
      kuerzel: '| |',
      // Erst die Größe im Raster wählen, dann anlegen.
      ausfuehren: (editor, bereich) => {
        editor.chain().focus().deleteRange(bereich).run();
        rasterOeffnen(editor);
      },
    },
    {
      id: 'code',
      gruppe: 'bloecke',
      titel: S.code.titel,
      beschreibung: S.code.beschreibung,
      symbol: 'fa-solid fa-code',
      suchwoerter: [...S.code.suchwoerter],
      kuerzel: '```',
      ausfuehren: (editor, bereich) => editor.chain().focus().deleteRange(bereich).setCodeBlock().run(),
    },
    {
      id: 'formel-text',
      gruppe: 'bloecke',
      titel: S.formelText.titel,
      beschreibung: S.formelText.beschreibung,
      symbol: 'fa-solid fa-square-root-variable',
      suchwoerter: [...S.formelText.suchwoerter],
      kuerzel: '$x$',
      imText: true,
      ausfuehren: (editor, bereich) => editor.chain().focus().deleteRange(bereich).formelEinfuegen().run(),
    },
    {
      id: 'formel-block',
      gruppe: 'bloecke',
      titel: S.formelBlock.titel,
      beschreibung: S.formelBlock.beschreibung,
      symbol: 'fa-solid fa-superscript',
      suchwoerter: [...S.formelBlock.suchwoerter],
      kuerzel: '$$',
      ausfuehren: (editor, bereich) => editor.chain().focus().deleteRange(bereich).formelBlockEinfuegen().run(),
    },
    formelWerkstattSlash(),
    {
      id: 'diagramm',
      gruppe: 'diagramme',
      titel: S.diagramm.titel,
      beschreibung: S.diagramm.beschreibung,
      symbol: 'fa-solid fa-diagram-project',
      suchwoerter: [...S.diagramm.suchwoerter],
      kuerzel: '```mermaid',
      ausfuehren: (editor, bereich) => editor.chain().focus().deleteRange(bereich).diagrammEinfuegen().run(),
    },
    {
      id: 'svg',
      gruppe: 'diagramme',
      titel: S.svg.titel,
      beschreibung: S.svg.beschreibung,
      symbol: 'fa-solid fa-bezier-curve',
      suchwoerter: [...S.svg.suchwoerter],
      kuerzel: '```svg',
      ausfuehren: (editor, bereich) => editor.chain().focus().deleteRange(bereich).svgEinfuegen().run(),
    },
  ];
}
