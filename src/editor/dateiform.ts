/**
 * Markdown-Brücke des Editors: eine Stelle für alles, was Editor (index.ts), Dokumentmodell ohne Ansicht (modell.ts)
 * und Prüfungen gleich lesen und schreiben müssen.
 */
import type { Editor } from '@tiptap/core';
import { MarkdownBruecke, type ErneuernPruefung, type MarkedKern } from '../markdown';
import { wikiTextKodieren } from './erweiterungen/basis/links';
import { emojiAlsText } from './erweiterungen/medien/emoji';

export function markdownBruecke(editor: Editor, kern: MarkedKern, erneuern?: Readonly<Record<string, ErneuernPruefung>>): MarkdownBruecke {
  return new MarkdownBruecke({
    manager: editor.markdown!,
    kern,
    schema: editor.schema,
    rohblock: 'rohblock',
    erneuern,
    textKodierung: wikiTextKodieren,
    knotenAlsText: emojiAlsText,
  });
}
