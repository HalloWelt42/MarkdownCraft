/**
 * Dauerhafte Listen der Ablage: zuletzt geöffnete Bereiche (mit zuletzt offener Seite),
 * gespeicherte Ordner-Griffe und Speicherbereiche im Browser. Ablage in IndexedDB, für Tests im Speicher.
 */
import type { RelPfad, ZuletztEintrag } from './schnittstelle';
import { Datenbank, SPEICHER, type SpeicherName } from './idb';

/** Schlüssel-Wert-Speicher; IndexedDB oder Arbeitsspeicher. */
export interface SchluesselSpeicher<T> {
  lesen(schluessel: string): Promise<T | undefined>;
  alle(): Promise<T[]>;
  /** Schreibt; scheitert, wenn der Wert nicht abgelegt ist (mit `bestaetigt`: erst, wenn er festgeschrieben ist). */
  schreiben(schluessel: string, wert: T): Promise<void>;
  entfernen(schluessel: string): Promise<void>;
}

/**
 * Speicher in IndexedDB. `bestaetigt` für Daten, die sonst nirgends liegen: Schreiben kehrt erst zurück, wenn die
 * Transaktion festgeschrieben ist, und scheitert, wenn sie dabei abbricht (etwa Speicher voll).
 */
export function idbSpeicher<T>(db: Datenbank, name: SpeicherName, o: { bestaetigt?: boolean } = {}): SchluesselSpeicher<T> {
  return {
    lesen: (s) => db.lesen<T>(name, s),
    alle: () => db.alle<T>(name),
    schreiben: (s, w) => (o.bestaetigt ? db.schreibenBestaetigt(name, s, w) : db.schreiben(name, s, w)),
    entfernen: (s) => db.entfernen(name, s),
  };
}

export function speicherImArbeitsspeicher<T>(): SchluesselSpeicher<T> {
  const daten = new Map<string, T>();
  return {
    lesen: async (s) => daten.get(s),
    alle: async () => [...daten.values()],
    schreiben: async (s, w) => void daten.set(s, w),
    entfernen: async (s) => void daten.delete(s),
  };
}

export interface SpeicherbereichEintrag {
  id: string;
  name: string;
  angelegt: number;
  /**
   * Liegt seit dann im Papierkorb im Browser (Ordner `bereiche-papierkorb/<id>`); der Eintrag bleibt für Name
   * und Wiederherstellen. Fehlt bei Bereichen in der Liste.
   */
  entfernt?: number;
}

export const ZULETZT_VORGABEN = {
  /** So viele zuletzt geöffnete Seiten merkt sich jeder Bereich (`benutzt`). */
  seiten: 100,
} as const;

export class ZuletztListe {
  constructor(
    private readonly speicher: SchluesselSpeicher<ZuletztEintrag>,
    private readonly uhr: () => number = () => Date.now(),
  ) {}

  async alle(): Promise<ZuletztEintrag[]> {
    try {
      return (await this.speicher.alle()).sort((a, b) => b.zuletzt - a.zuletzt);
    } catch {
      return [];
    }
  }

  lesen(id: string): Promise<ZuletztEintrag | undefined> {
    return this.speicher.lesen(id).catch(() => undefined);
  }

  /** Neu eintragen oder als zuletzt genutzt markieren; die gemerkten Seiten bleiben erhalten. */
  async eintragen(eintrag: Omit<ZuletztEintrag, 'zuletzt'>): Promise<ZuletztEintrag> {
    const vorher = await this.lesen(eintrag.id);
    const neu: ZuletztEintrag = { seite: vorher?.seite, ...(vorher?.benutzt ? { benutzt: vorher.benutzt } : {}), ...eintrag, zuletzt: this.uhr() };
    await this.speicher.schreiben(neu.id, neu).catch(() => undefined);
    return neu;
  }

  /** Merkt die offene Seite; sie kommt auch vorn in die Liste der zuletzt geöffneten Seiten (`benutzt`). */
  async merkeSeite(id: string, seite: RelPfad | undefined): Promise<void> {
    const vorher = await this.lesen(id);
    if (!vorher) return;
    const benutzt = seite ? [seite, ...(vorher.benutzt ?? []).filter((p) => p !== seite)].slice(0, ZULETZT_VORGABEN.seiten) : vorher.benutzt;
    await this.speicher.schreiben(id, { ...vorher, seite, ...(benutzt ? { benutzt } : {}), zuletzt: this.uhr() }).catch(() => undefined);
  }

  async vergessen(id: string): Promise<void> {
    await this.speicher.entfernen(id).catch(() => undefined);
  }
}

export interface AblageSpeicher<G> {
  zuletzt: ZuletztListe;
  griffe: SchluesselSpeicher<G>;
  speicherbereiche: SchluesselSpeicher<SpeicherbereichEintrag>;
}

export function idbAblageSpeicher<G>(db = new Datenbank()): AblageSpeicher<G> {
  return {
    zuletzt: new ZuletztListe(idbSpeicher<ZuletztEintrag>(db, SPEICHER.zuletzt)),
    griffe: idbSpeicher<G>(db, SPEICHER.griffe),
    speicherbereiche: idbSpeicher<SpeicherbereichEintrag>(db, SPEICHER.speicherbereiche),
  };
}

export function arbeitsspeicherAblageSpeicher<G>(uhr?: () => number): AblageSpeicher<G> {
  return {
    zuletzt: new ZuletztListe(speicherImArbeitsspeicher<ZuletztEintrag>(), uhr),
    griffe: speicherImArbeitsspeicher<G>(),
    speicherbereiche: speicherImArbeitsspeicher<SpeicherbereichEintrag>(),
  };
}
