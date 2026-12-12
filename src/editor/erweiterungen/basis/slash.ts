/** Slash-Einträge der Basis-Bausteine (Gruppen text, listen, bloecke, einfuegen). */
import type { Editor, Range } from '@tiptap/core';
import type { SlashEintrag, SlashGruppe } from '../../vertrag';
import type {} from '../../menues/link';
import { TEXTE_EDITOR_BASIS as T } from '../../../texte/editor-basis';

type Texte = { titel: string; beschreibung: string; suchwoerter: readonly string[] };

function eintrag(
  id: string,
  gruppe: SlashGruppe,
  texte: Texte,
  symbol: string,
  ausfuehren: (editor: Editor, bereich: Range) => void,
  kuerzel?: string,
  imText = false,
): SlashEintrag {
  return { id, gruppe, titel: texte.titel, beschreibung: texte.beschreibung, suchwoerter: [...texte.suchwoerter], symbol, kuerzel, imText, ausfuehren };
}

const kette = (editor: Editor, bereich: Range) => editor.chain().focus().deleteRange(bereich);

export function basisSlash(): SlashEintrag[] {
  const ueberschriften = ([1, 2, 3] as const).map((ebene) =>
    eintrag(
      `ueberschrift-${ebene}`,
      'text',
      T.slash.ueberschrift(ebene),
      'fa-solid fa-heading',
      (e, b) => kette(e, b).setHeading({ level: ebene }).run(),
      `${'#'.repeat(ebene)} `,
    ),
  );
  return [
    eintrag('absatz', 'text', T.slash.absatz, 'fa-solid fa-paragraph', (e, b) => kette(e, b).setParagraph().run()),
    ...ueberschriften,
    eintrag('zitat', 'text', T.slash.zitat, 'fa-solid fa-quote-right', (e, b) => kette(e, b).setBlockquote().run(), '> '),
    eintrag('aufzaehlung', 'listen', T.slash.aufzaehlung, 'fa-solid fa-list-ul', (e, b) => kette(e, b).toggleBulletList().run(), '- '),
    eintrag('nummeriert', 'listen', T.slash.nummeriert, 'fa-solid fa-list-ol', (e, b) => kette(e, b).toggleOrderedList().run(), '1. '),
    eintrag('aufgaben', 'listen', T.slash.aufgaben, 'fa-solid fa-list-check', (e, b) => kette(e, b).toggleTaskList().run(), '[] '),
    eintrag('hinweisbox', 'bloecke', T.slash.hinweis, 'fa-solid fa-circle-info', (e, b) => kette(e, b).setHinweisbox('info').run(), ':::info'),
    eintrag('aufklapper', 'bloecke', T.slash.aufklapper, 'fa-solid fa-square-caret-down', (e, b) => kette(e, b).aufklapperEinpacken().run(), ':::details'),
    // Dasselbe Link-Fenster wie Mod+K; ohne Auswahl setzt es den Text des gewählten Ziels an der Schreibmarke ein.
    eintrag('link', 'einfuegen', T.slash.link, 'fa-solid fa-link', (e, b) => {
      kette(e, b).run();
      e.commands.linkFensterAnSchreibmarke();
    }, undefined, true),
    eintrag('trennlinie', 'einfuegen', T.slash.trennlinie, 'fa-solid fa-minus', (e, b) => kette(e, b).setHorizontalRule().run(), '---'),
    eintrag('seitenumbruch', 'einfuegen', T.slash.seitenumbruch, 'fa-solid fa-scissors', (e, b) =>
      kette(e, b).insertContent({ type: 'seitenumbruch' }).run(),
    ),
    eintrag('inhaltsverzeichnis', 'einfuegen', T.slash.inhaltsverzeichnis, 'fa-solid fa-list', (e, b) =>
      kette(e, b).insertContent({ type: 'inhaltsverzeichnis' }).run(),
    ),
    eintrag('unterseiten', 'einfuegen', T.slash.unterseiten, 'fa-solid fa-folder-tree', (e, b) =>
      kette(e, b).insertContent({ type: 'unterseiten' }).run(),
    ),
  ];
}
