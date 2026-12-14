/**
 * Meldungen (Toasts) unten mittig, höchstens drei gleichzeitig. Fehler bleiben länger stehen. Die Frist einer Meldung
 * ruht, solange es einen Grund dafür gibt (Zeiger darüber, zusammengefasst verborgen); danach beginnt sie neu.
 */

export type MeldungsArt = 'info' | 'erfolg' | 'fehler';

export interface MeldungsAktion {
  titel: string;
  ausfuehren: () => void;
}

export interface Meldung {
  id: number;
  text: string;
  art: MeldungsArt;
  /** Erste Aktion (die meisten Meldungen haben höchstens eine). */
  aktion?: MeldungsAktion;
  /** Alle Aktionen, etwa die Wahl bei einem Zusammenstoß; stehen bei mehreren unter dem Text. */
  aktionen: MeldungsAktion[];
}

export interface MeldungsOptionen {
  /** Eigene Dauer statt der Vorgabe der Art (ms). */
  dauer?: number;
  /** Bleibt stehen, bis man sie schließt oder ihr Anlass vorbei ist (`meldungSchliessen`), ohne Frist. */
  bleibt?: boolean;
  /** Läuft, sobald die Meldung verschwindet (abgelaufen, geschlossen, verdrängt oder nach ihrer Aktion). */
  geschlossen?: () => void;
}

const HOECHSTENS = 3;
const DAUER: Record<MeldungsArt, number> = { info: 4000, erfolg: 3000, fehler: 9000 };

export const meldungen = $state<{ liste: Meldung[] }>({ liste: [] });

let naechsteId = 1;
const zeitgeber = new Map<number, ReturnType<typeof setTimeout>>();
const dauern = new Map<number, number>();
const beimSchliessen = new Map<number, () => void>();
/** Meldungen ohne Frist (`bleibt`). */
const ohneFrist = new Set<number>();
/** Gründe, aus denen die Frist einer Meldung gerade ruht. */
const ruhegruende = new Map<number, Set<MeldungsRuhe>>();

/** Warum eine Frist ruht: Zeiger über der Meldung oder der Zeile darüber, oder zusammengefasst verborgen. */
export type MeldungsRuhe = 'zeiger' | 'zeile' | 'verborgen';

/** Zeigt eine Meldung; liefert ihre Nummer, mit der `meldungSchliessen` sie vorzeitig schließt. */
export function melden(text: string, art: MeldungsArt = 'info', aktion?: MeldungsAktion | MeldungsAktion[], optionen: MeldungsOptionen = {}): number {
  // Gleiche Meldung ersetzt die alte, nur nicht mit einem Auftrag beim Schließen: Zwei gleichnamige Blätter weggewischt
  // sind zwei Rückgängig, und die erste Meldung vorzeitig zu schließen ließe ihren Papierkorb sofort laufen.
  const doppelt = optionen.geschlossen
    ? undefined
    : meldungen.liste.find((m) => m.text === text && m.art === art && !beimSchliessen.has(m.id));
  if (doppelt) meldungSchliessen(doppelt.id);
  const id = naechsteId++;
  const dauer = optionen.dauer ?? DAUER[art];
  dauern.set(id, dauer);
  if (optionen.geschlossen) beimSchliessen.set(id, optionen.geschlossen);
  const aktionen = aktion === undefined ? [] : Array.isArray(aktion) ? aktion : [aktion];
  meldungen.liste.push({ id, text, art, aktion: aktionen[0], aktionen });
  while (meldungen.liste.length > HOECHSTENS) meldungSchliessen(meldungen.liste[0].id);
  if (optionen.bleibt) ohneFrist.add(id);
  else zeitgeber.set(id, setTimeout(() => meldungSchliessen(id), dauer));
  return id;
}

export function meldungSchliessen(id: number): void {
  clearTimeout(zeitgeber.get(id));
  zeitgeber.delete(id);
  dauern.delete(id);
  ohneFrist.delete(id);
  ruhegruende.delete(id);
  const i = meldungen.liste.findIndex((m) => m.id === id);
  if (i >= 0) meldungen.liste.splice(i, 1);
  const danach = beimSchliessen.get(id);
  beimSchliessen.delete(id);
  danach?.();
}

/** Lässt die Frist ruhen, solange `grund` gilt (Überfahren, verborgen); mehrere Gründe zählen einzeln. */
export function meldungHalten(id: number, grund: MeldungsRuhe = 'zeiger'): void {
  if (!meldungen.liste.some((m) => m.id === id)) return;
  let gruende = ruhegruende.get(id);
  if (!gruende) ruhegruende.set(id, (gruende = new Set()));
  gruende.add(grund);
  clearTimeout(zeitgeber.get(id));
  zeitgeber.delete(id);
}

/** Nimmt `grund` zurück; ist es der letzte, beginnt die Frist neu. */
export function meldungWeiter(id: number, grund: MeldungsRuhe = 'zeiger'): void {
  const gruende = ruhegruende.get(id);
  if (!gruende?.delete(grund) || gruende.size > 0) return;
  ruhegruende.delete(id);
  const m = meldungen.liste.find((x) => x.id === id);
  if (m && !ohneFrist.has(id)) zeitgeber.set(id, setTimeout(() => meldungSchliessen(id), dauern.get(id) ?? DAUER[m.art]));
}
