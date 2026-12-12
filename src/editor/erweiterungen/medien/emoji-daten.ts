/**
 * Emoji-Zeichen ohne Editor: Liste, Suche und die zuletzt gewählten Zeichen des Geräts. Genutzt von der
 * Emoji-Auswahl im Editor (`emoji.ts`) und der Wahl des Seitensymbols.
 */
import { emojis, type EmojiItem } from '@tiptap/extension-emoji';

export const EMOJI_GRENZE = 48;
/** So viele zuletzt gewählte Zeichen merkt sich das Gerät (eine Reihe der Auswahl). */
export const EMOJI_ZULETZT = 8;
const ZULETZT_SCHLUESSEL = 'klartext.emoji.zuletzt';

/** Nur Zeichen mit Unicode-Gegenstück; Ersatzbilder entfallen (keine Abrufe aus dem Netz). */
export const ZEICHEN: EmojiItem[] = emojis.filter((eintrag) => !!eintrag.emoji).map(({ fallbackImage: _bild, ...eintrag }) => eintrag);

/** Ohne Anfrage zeigt die Auswahl die Gesichter, die mit "grinning" beginnen. */
const GESICHTER_AB = Math.max(0, ZEICHEN.findIndex((eintrag) => eintrag.name === 'grinning'));

function passt(eintrag: EmojiItem, anfrage: string): 0 | 1 | 2 | null {
  if (eintrag.shortcodes.some((kurz) => kurz.startsWith(anfrage))) return 0;
  if (eintrag.shortcodes.some((kurz) => kurz.includes(anfrage)) || eintrag.name.includes(anfrage)) return 1;
  if (eintrag.tags.some((tag) => tag.startsWith(anfrage))) return 2;
  return null;
}

/** Treffer für eine Anfrage, beste zuerst; leere Anfrage zeigt die ersten Gesichter. */
export function emojiSuchen(anfrage: string, grenze = EMOJI_GRENZE): EmojiItem[] {
  const klein = anfrage.trim().toLowerCase();
  if (!klein) return ZEICHEN.slice(GESICHTER_AB, GESICHTER_AB + grenze);
  const stufen: EmojiItem[][] = [[], [], []];
  for (const eintrag of ZEICHEN) {
    const stufe = passt(eintrag, klein);
    if (stufe !== null) stufen[stufe].push(eintrag);
  }
  return stufen.flat().slice(0, grenze);
}

/** Eintrag zu einem Zeichen; ein Zeichen, das die Liste nicht kennt (etwa aus einem Vorspann), steht für sich. */
export function emojiEintrag(zeichen: string): EmojiItem {
  return ZEICHEN.find((eintrag) => eintrag.emoji === zeichen) ?? { emoji: zeichen, name: zeichen, shortcodes: [], tags: [] };
}

/** Zuletzt gewählte Zeichen, neuestes zuerst. */
export function emojiZuletzt(): EmojiItem[] {
  try {
    const roh = JSON.parse(localStorage.getItem(ZULETZT_SCHLUESSEL) ?? '[]') as unknown;
    return Array.isArray(roh) ? roh.filter((z): z is string => typeof z === 'string' && z !== '').slice(0, EMOJI_ZULETZT).map(emojiEintrag) : [];
  } catch {
    return [];
  }
}

/** Merkt ein gewähltes Zeichen vorn in der Liste. */
export function emojiBenutzt(zeichen: string): void {
  try {
    const liste = [zeichen, ...emojiZuletzt().map((e) => e.emoji ?? '').filter((z) => z !== zeichen)].slice(0, EMOJI_ZULETZT);
    localStorage.setItem(ZULETZT_SCHLUESSEL, JSON.stringify(liste));
  } catch {
    // Ohne Speicher im Browser bleibt die Liste leer.
  }
}
