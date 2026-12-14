/**
 * Emoji über ":" mit Auswahlliste. Ergebnis ist immer das Unicode-Zeichen im Text (FORMAT.md), kein
 * eigener Knoten: auch `:name:` beim Tippen wird zum Zeichen. Eingefügter Text bleibt wörtlich.
 */
import { InputRule, type Editor, type JSONContent, type Range } from '@tiptap/core';
import { Emoji, shortcodeToEmoji, type EmojiItem } from '@tiptap/extension-emoji';
import { emojiAuswahl } from './bedienung/emoji-auswahl';
import { emojiBenutzt, emojiSuchen, ZEICHEN } from './emoji-daten';

export { EMOJI_GRENZE, emojiSuchen } from './emoji-daten';

/** Setzt das Zeichen an die Stelle der Eingabe ":anfrage". */
export function emojiEinsetzen(editor: Editor, bereich: Range, eintrag: EmojiItem): void {
  if (!eintrag.emoji) return;
  emojiBenutzt(eintrag.emoji);
  editor.chain().focus().insertContentAt(bereich, eintrag.emoji).run();
}

/** Name des Emoji-Knotens (der Erweiterung von Tiptap). */
const EMOJI_KNOTEN = 'emoji';

/** Wie ein Emoji in der Datei steht: als sein Zeichen, ein unbekanntes als `:name:`. */
function emojiMarkdown(name: string): string {
  return shortcodeToEmoji(name, ZEICHEN)?.emoji ?? `:${name}:`;
}

/**
 * Text, als den ein Emoji-Knoten geschrieben und wieder gelesen wird (src/markdown/umfeld.ts, `KnotenAlsText`); null
 * für jeden anderen Knoten.
 */
export function emojiAlsText(knoten: JSONContent): string | null {
  return knoten.type === EMOJI_KNOTEN ? emojiMarkdown(String(knoten.attrs?.name ?? '')) : null;
}

export function emojiErweiterung() {
  return Emoji.extend({
    addInputRules() {
      return [
        new InputRule({
          find: /:([a-zA-Z0-9_+-]+):$/,
          handler: ({ range, match, chain }) => {
            const eintrag = shortcodeToEmoji(match[1], this.options.emojis);
            if (eintrag?.emoji) chain().insertContentAt(range, eintrag.emoji).run();
          },
        }),
      ];
    },
    addPasteRules() {
      return [];
    },
    renderMarkdown(knoten) {
      return emojiMarkdown(String(knoten.attrs?.name ?? ''));
    },
  }).configure({
    emojis: ZEICHEN,
    enableEmoticons: false,
    suggestion: {
      char: ':',
      items: ({ query }) => emojiSuchen(query),
      command: ({ editor, range, props }) => emojiEinsetzen(editor, range, props as EmojiItem),
      render: emojiAuswahl,
    },
  });
}
