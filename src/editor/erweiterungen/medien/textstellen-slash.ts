/**
 * Textstellen aus BücherFreunde einfügen: Je Stelle ein gewöhnliches Zitat, darunter Buch und Ort als Link zur
 * Stelle im Buch. In der Seite steht nur Markdown, sie braucht BücherFreunde danach nicht mehr.
 */
import type { JSONContent } from '@tiptap/core';
import type { SlashEintrag } from '../../vertrag';
import { quelleVon, type Textstelle } from '../../../kern/textstellen';
import { TEXTE_MEDIEN } from '../../../texte/editor-medien';
import type { MedienDienst } from './dienst';
import { wahlEinsetzen } from './wahl-einsetzen';

export function zitatKnoten(t: Textstelle): JSONContent {
  const absaetze = t.text.split(/\n\s*\n/).map((a) => a.replace(/\s+/g, ' ').trim()).filter(Boolean);
  return {
    type: 'blockquote',
    content: [
      ...absaetze.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })),
      { type: 'paragraph', content: [{ type: 'text', text: quelleVon(t), marks: [{ type: 'link', attrs: { href: t.adresse } }] }] },
    ],
  };
}

export function textstellenSlash(dienst: MedienDienst): SlashEintrag[] {
  const anbindung = dienst.textstellen();
  if (!anbindung) return [];
  const texte = TEXTE_MEDIEN.slash.textstelle;
  return [
    {
      id: 'medien-textstelle', gruppe: 'einbetten', titel: texte.titel, beschreibung: texte.beschreibung, suchwoerter: [...texte.suchwoerter],
      symbol: 'fa-solid fa-book', verfuegbar: () => anbindung.bereit(),
      ausfuehren: (editor, bereich) => void wahlEinsetzen(editor, bereich, () => anbindung.waehlen(), (wahl) => wahl.map(zitatKnoten)),
    },
  ];
}
