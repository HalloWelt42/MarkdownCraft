/**
 * Befehle unter "Einfügen": einer je Slash-Eintrag des Editors der Seite, über das Register in Menü und
 * Befehlen. Angemeldet, sobald ein Editor der Seite entsteht; dieselben Einträge melden nichts neu an, damit das Menü
 * der App nicht bei jedem Seitenwechsel neu entsteht. Ziel ist wie bei Format der Editor der Seite (`editorZiel`).
 */
import type { Editor } from '@tiptap/core';
import { registrieren } from '../../kern/befehle';
import { alsBefehl, einfuegeAktionen } from '../../editor/menues/befehle';
import { editorZiel } from '../befehle';

let angemeldet: { schluessel: string; abmelden: () => void } | null = null;

export function einfuegeBefehleAnmelden(editor: Editor): void {
  const aktionen = einfuegeAktionen(editor);
  const schluessel = aktionen.map((a) => a.id).join('\n');
  if (angemeldet?.schluessel === schluessel) return;
  angemeldet?.abmelden();
  angemeldet = { schluessel, abmelden: registrieren(...aktionen.map((a) => alsBefehl(a, editorZiel))) };
}
