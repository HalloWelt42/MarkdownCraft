/**
 * Slash-Eintrag "Formel-Werkstatt": neue Formel gleich in der großen Überlagerung bauen
 * (im leeren Absatz als Block, sonst im Text). Wird in `bloecke/slash.ts` neben den Formel-Einträgen geführt.
 */
import { TEXTE_WERKSTATT } from '../../../../texte/formel-werkstatt';
import type { SlashEintrag } from '../../../vertrag';

const S = TEXTE_WERKSTATT.slash;

export function formelWerkstattSlash(): SlashEintrag {
  return {
    id: 'formel-werkstatt',
    gruppe: 'bloecke',
    titel: S.titel,
    beschreibung: S.beschreibung,
    symbol: 'fa-solid fa-square-root-variable',
    suchwoerter: [...S.suchwoerter],
    ausfuehren: (editor, bereich) => editor.chain().focus().deleteRange(bereich).formelWerkstattEinfuegen().run(),
  };
}
