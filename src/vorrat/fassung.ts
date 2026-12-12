/**
 * Fassungswechsel der Web-App als reine Regel. Eine neue Fassung wartet im Browser, bis die Seite sie
 * übernimmt; geladen wird nie mitten in der Bearbeitung.
 *
 * - Ist die Seite schon die neue Fassung (frisch übers Netz gekommen), wird übernommen, ohne neu zu laden.
 * - Von selbst neu geladen wird nur bei einem passenden Anlass: im Startfenster, beim Seitenwechsel oder wenn das
 *   Fenster nach vorn kommt; nur in Ruhe und je Fassung nur einmal.
 * - Sonst bietet der Kopf die Taste "Neue Version"; ein Druck darauf lädt, sobald nichts Ungespeichertes offen ist.
 */

export type FassungsAnlass = 'start' | 'takt' | 'seitenwechsel' | 'sichtbar' | 'taste';

export interface FassungsLage {
  /** Eine neue Fassung ist installiert und wartet. */
  wartet: boolean;
  /** Die Seite ist schon diese Fassung. */
  gleich: boolean;
  /** Nichts spricht gegen Neuladen (`kern/ruhe.ts`); bei der Taste ohne die Frist nach der letzten Eingabe. */
  ruhig: boolean;
  /** Für diese Fassung wurde in dieser Sitzung schon einmal von selbst neu geladen. */
  versucht: boolean;
  /** Die Seite läuft noch im Startfenster. */
  imStartfenster: boolean;
  anlass: FassungsAnlass;
}

/** `uebernehmen`: ohne Neuladen; `neu_laden`: übernehmen und neu laden; `taste`: die Taste zeigen; `nichts`. */
export type FassungsSchritt = 'nichts' | 'uebernehmen' | 'neu_laden' | 'taste';

export function fassungEntscheiden(l: FassungsLage): FassungsSchritt {
  if (!l.wartet) return 'nichts';
  if (l.gleich) return 'uebernehmen';
  if (l.anlass === 'taste') return l.ruhig ? 'neu_laden' : 'nichts';
  const anlassPasst = l.anlass === 'seitenwechsel' || l.anlass === 'sichtbar' || l.imStartfenster;
  if (anlassPasst && l.ruhig && !l.versucht) return 'neu_laden';
  return 'taste';
}
