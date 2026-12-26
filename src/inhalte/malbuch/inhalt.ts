/** Texte und Bildmaße des Malbuchs; nur über `malbuchInhalt()` laden, damit sie nicht in den Start der App geraten. */
import type { MalbuchInhalt } from './index';
import bilder from './bilder.json';

const dateien = import.meta.glob('./*.md', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

export const INHALT: MalbuchInhalt = {
  texte: Object.fromEntries(Object.entries(dateien).map(([pfad, text]) => [pfad.slice(2, -3), text])),
  bilder,
};
