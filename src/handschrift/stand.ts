/**
 * Stand einer Änderung an Strichen und Formen (docs/FORMAT.md, Abschnitt Handschrift): Ändern (verschieben,
 * färben, Stärke, Griffe, Rückgängig und Wiederholen einer Änderung) behält die Kennung und gibt dem Ding einen neuen
 * Stand, in der Datei `kt:stand`. Beim Zusammenführen zweier Geräte steht jedes Ding danach genau einmal da, mit der
 * jüngeren Änderung als Ganzes (`zusammenfuehren.ts`).
 *
 * Der Stand ist die Zeit der Änderung in ms seit 1970, aber immer größer als der Stand, den das Ding vorher trug: Drei
 * Änderungen in derselben Millisekunde oder nach einer zurückgestellten Uhr bleiben so in ihrer Reihenfolge, und wer
 * die Änderung eines anderen Geräts weiter ändert, ist jünger als sie, auch wenn seine Uhr nachgeht. Ein Ding ohne
 * Stand wurde seit dem Zeichnen nicht geändert (Stand 0); so lesen sich auch alle Dinge älterer Dateien. Eine Kopie
 * (Einfügen, Duplizieren) ist ein neues Ding mit neuer Kennung und bekommt bei ihrer Entstehung einen Stand
 * (`alsKopie`), damit das Zusammenführen sie nie für die Änderung einer älteren Fassung hält.
 *
 * Gleichstand (zwei Geräte in derselben Millisekunde) entscheidet der Inhalt: Es gilt die Fassung, deren Text in der
 * Datei (ohne Kennung) in der Sortierung nach Zeichencodes hinten steht. Das ergibt auf jedem Gerät dasselbe, ohne dass
 * die Datei ein Gerät nennen muss.
 */

export interface MitStand {
  id: string;
  /** Zeit der letzten Änderung in ms seit 1970; fehlt, solange das Ding nicht geändert wurde. */
  stand?: number;
}

/** Stand eines Dings, 0 ohne Änderung. */
export function standVon(x: MitStand): number {
  return x.stand ?? 0;
}

/** Stand der nächsten Änderung: die Zeit `jetzt`, mindestens aber eins über dem bisherigen. */
export function naechsterStand(bisher: number, jetzt: number = Date.now()): number {
  return Math.max(Math.round(jetzt), bisher + 1);
}

/** `neu` als Änderung von `vorher` (der Fassung, die es ersetzt): mit dem nächsten Stand. */
export function mitNeuemStand<T extends MitStand>(neu: T, vorher: MitStand, jetzt?: number): T {
  return { ...neu, stand: naechsterStand(standVon(vorher), jetzt) };
}

/** Dasselbe Ding ohne Stand: neu gezeichnet, noch nie geändert. */
export function ohneStand<T extends MitStand>(x: T): T {
  if (x.stand === undefined) return x;
  const { stand: _stand, ...rest } = x;
  return rest as T;
}

/**
 * `x` als Kopie (eingefügt, dupliziert), die schon ihre neue Kennung trägt: mit dem Stand ihrer Entstehung, nicht dem
 * der Vorlage. Ohne Stand sähe eine Kopie, deren Vorlage gelöscht ist (Ausschneiden und Einfügen), aus wie die
 * Änderung einer älteren Fassung (`alteAenderungen` in `zusammenfuehren.ts`), und hätten beide Geräte dasselbe Ding
 * so kopiert, bliebe beim Zusammenführen nur eine der beiden Kopien stehen.
 */
export function alsKopie<T extends MitStand>(x: T, jetzt?: number): T {
  return { ...x, stand: naechsterStand(0, jetzt) };
}

/** Stand aus der Datei: eine ganze Zahl über 0, sonst keiner. */
export function standAus(roh: string | null | undefined): number | undefined {
  if (roh === null || roh === undefined || !/^\d{1,16}$/.test(roh)) return undefined;
  const n = Number(roh);
  return Number.isSafeInteger(n) && n > 0 ? n : undefined;
}

/**
 * Die jüngere zweier Fassungen desselben Dings: die mit dem höheren Stand, bei Gleichstand die mit dem größeren Text
 * (`inhalt`: das Ding, wie es ohne Kennung in der Datei steht). Bei gleichem Stand und Inhalt `a`.
 */
export function juengere<T extends MitStand>(a: T, b: T, inhalt: (x: T) => string): T {
  const sa = standVon(a);
  const sb = standVon(b);
  if (sa !== sb) return sa > sb ? a : b;
  if (a === b) return a;
  return inhalt(b) > inhalt(a) ? b : a;
}

/** Dieselben Daten (Zahlen, Texte, Listen, Objekte); eine Angabe mit `undefined` zählt wie eine fehlende. */
export function gleicheDaten(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!gleicheDaten(a[i], b[i])) return false;
    return true;
  }
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  for (const k in x) if (x[k] !== undefined && !gleicheDaten(x[k], y[k])) return false;
  for (const k in y) if (y[k] !== undefined && x[k] === undefined) return false;
  return true;
}

/** Dieselbe Fassung: gleicher Stand und gleicher Inhalt. */
export function gleicheFassung(a: MitStand, b: MitStand): boolean {
  return a === b || (standVon(a) === standVon(b) && gleicheDaten(a, b));
}

/**
 * Dieselbe Gestalt: alles gleich außer dem Stand. Daran erkennt ein Schritt des Verlaufs seine Änderung wieder, auch
 * nachdem sie beim Speichern oder Zusammenführen neu gelesen wurde.
 */
export function gleicheGestalt(a: MitStand, b: MitStand): boolean {
  return a === b || gleicheDaten({ ...a, stand: undefined }, { ...b, stand: undefined });
}
