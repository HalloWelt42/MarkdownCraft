/**
 * Ablage des Schreibfelds je Seite: Was im Feld steht und noch nicht im Text, überlebt Neuladen, Schließen
 * des Browsers und den Wechsel der Seite. Striche sind zu groß für den Speicher der Seite, darum IndexedDB, je Seite ein
 * Eintrag unter Bereich und Pfad (wie der Zustand je Seite, `kern/seitenzustand.ts`).
 *
 * - `sichern` merkt den Stand sofort (gilt in dieser Sitzung) und schreibt ihn gereiht hinaus: je Seite nur den jüngsten
 *   Stand, nie einen älteren nach einem jüngeren. Ein leeres Feld entfernt den Eintrag.
 * - Scheitert IndexedDB (privates Fenster, Speicher voll), gilt der Stand, solange die App offen ist.
 * - Umbenennen und Verschieben nehmen den Stand an den neuen Ort mit (`umziehen`); Löschen räumt nichts auf.
 */
import { Datenbank } from '../../ablage/idb';
import type { RelPfad } from '../../ablage/schnittstelle';
import type { Umzug } from '../../kern/ereignisse';
import { umzugsZiel } from '../../kern/seitenzustand';
import type { Abschnitt } from './feld.svelte';

export const FELD_DB = 'klartext-schreibfeld';
const SPEICHER = 'felder';

/** Eintrag einer Seite in der Ablage. */
export interface FeldEintrag {
  bereichId: string;
  pfad: RelPfad;
  abschnitte: Abschnitt[];
  /** Zeit des Stands (ms seit 1970), zum Nachsehen. */
  zeit: number;
}

export function feldSchluessel(bereichId: string, pfad: RelPfad): string {
  return `${bereichId}:${pfad}`;
}

/** Nur, was wie ein Abschnitt aussieht; ein fremder oder alter Eintrag gilt als leer. */
function abschnitteAus(wert: unknown): Abschnitt[] {
  const liste = (wert as Partial<FeldEintrag> | null | undefined)?.abschnitte;
  if (!Array.isArray(liste)) return [];
  return liste.filter(
    (a): a is Abschnitt =>
      !!a && typeof a === 'object' && typeof a.id === 'string' && (a.art === 'schrift' || a.art === 'absatz') &&
      Array.isArray(a.striche) && Array.isArray(a.woerter) && typeof a.stand === 'string' && typeof a.fassung === 'number',
  );
}

export class FeldAblage {
  private readonly db: Datenbank;
  /** Stände dieser Sitzung je Schlüssel (null: leer); gilt vor der Datenbank. */
  private readonly staende = new Map<string, FeldEintrag | null>();
  /** Schlüssel, deren jüngster Stand noch hinaus muss. */
  private readonly ausstehend = new Set<string>();
  private kette: Promise<void> = Promise.resolve();

  constructor(fabrik: () => IDBFactory = () => indexedDB, private readonly jetzt: () => number = () => Date.now()) {
    this.db = new Datenbank(FELD_DB, fabrik, [SPEICHER], 1);
  }

  /** Stand einer Seite; leer, wenn es keinen gibt oder er nicht lesbar ist. */
  async lesen(bereichId: string, pfad: RelPfad): Promise<Abschnitt[]> {
    const schluessel = feldSchluessel(bereichId, pfad);
    if (this.staende.has(schluessel)) return this.staende.get(schluessel)?.abschnitte ?? [];
    try {
      return abschnitteAus(await this.db.lesen<FeldEintrag>(SPEICHER, schluessel));
    } catch {
      return [];
    }
  }

  /** Neuer Stand einer Seite; leer entfernt den Eintrag. */
  sichern(bereichId: string, pfad: RelPfad, abschnitte: readonly Abschnitt[]): void {
    const schluessel = feldSchluessel(bereichId, pfad);
    // Eigene Kopie: was hier liegt, ändert sich nicht mehr, und IndexedDB bekommt nur einfache Werte.
    const eintrag = abschnitte.length
      ? { bereichId, pfad, abschnitte: JSON.parse(JSON.stringify(abschnitte)) as Abschnitt[], zeit: this.jetzt() }
      : null;
    this.staende.set(schluessel, eintrag);
    if (this.ausstehend.has(schluessel)) return;
    this.ausstehend.add(schluessel);
    this.kette = this.kette.then(() => this.hinaus(schluessel));
  }

  /** Alles Gereihte ist geschrieben (oder gescheitert). */
  fertig(): Promise<void> {
    return this.kette;
  }

  /** Nach Umbenennen oder Verschieben im Bereich: Stände ziehen an den neuen Ort (auch nicht offener Seiten). */
  async umziehen(bereichId: string, umzuege: readonly Umzug[]): Promise<void> {
    await this.kette;
    const eintraege = new Map<string, Abschnitt[]>();
    try {
      for (const e of await this.db.alle<FeldEintrag>(SPEICHER)) {
        if (e?.bereichId === bereichId && typeof e.pfad === 'string') eintraege.set(e.pfad, abschnitteAus(e));
      }
    } catch {
      /* nicht lesbar: nur die Stände dieser Sitzung ziehen um */
    }
    for (const e of this.staende.values()) if (e?.bereichId === bereichId) eintraege.set(e.pfad, e.abschnitte);
    for (const [pfad, abschnitte] of eintraege) {
      const ziel = umzugsZiel(pfad, umzuege);
      if (ziel === null || !abschnitte.length) continue;
      this.sichern(bereichId, ziel, abschnitte);
      this.sichern(bereichId, pfad, []);
    }
  }

  private async hinaus(schluessel: string): Promise<void> {
    this.ausstehend.delete(schluessel);
    const eintrag = this.staende.get(schluessel);
    try {
      if (eintrag) await this.db.schreibenBestaetigt(SPEICHER, schluessel, eintrag);
      else await this.db.entfernen(SPEICHER, schluessel);
    } catch {
      /* nicht speicherbar: Der Stand gilt in dieser Sitzung (`staende`) */
    }
  }
}
