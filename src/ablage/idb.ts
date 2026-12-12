/**
 * Schlanke Hülle um IndexedDB für die Ablage: Zuletzt-Liste, Ordner-Griffe, Speicherbereiche.
 * Weitere Datenbanken (etwa der Zwischenspeicher der Ablage "zentral") nennen ihre eigenen Speicher und Fassung; ihr
 * Name darf erst beim ersten Öffnen feststehen (je Adresse des Sync-Dienstes).
 */

export const DB_NAME = 'klartext-ablage';
export const DB_VERSION = 1;
export const SPEICHER = { zuletzt: 'zuletzt', griffe: 'griffe', speicherbereiche: 'speicherbereiche' } as const;
export type SpeicherName = string;

function anfrage<T>(a: IDBRequest<T>): Promise<T> {
  return new Promise((ok, fehler) => {
    a.onsuccess = () => ok(a.result);
    a.onerror = () => fehler(a.error);
  });
}

/**
 * Schreibt eine Transaktion mit ihrer einzigen Anfrage gleich fest, statt erst, wenn die laufende Aufgabe
 * endet und die Anfrage erledigt ist: Beim Verlassen der Seite (`pagehide`) kommt es dazu womöglich nicht mehr, und die
 * Änderung wäre verloren. Ohne `commit` (ältere Browser) schreibt die Transaktion wie bisher von selbst fest.
 */
function festschreiben(tx: IDBTransaction): void {
  if (typeof tx.commit === 'function') tx.commit();
}

/** Name einer Datenbank, fest oder erst beim Öffnen ermittelt (scheitert das, fragt das nächste Öffnen neu). */
export type DatenbankName = string | (() => Promise<string>);

export class Datenbank {
  private verbindung: Promise<IDBDatabase> | null = null;

  constructor(
    private readonly name: DatenbankName = DB_NAME,
    private readonly fabrik: () => IDBFactory = () => indexedDB,
    private readonly speicherNamen: readonly SpeicherName[] = Object.values(SPEICHER),
    private readonly fassung = DB_VERSION,
  ) {}

  /**
   * Öffnet die Datenbank in ihrer Fassung. Fassungen fügen nur Speicher hinzu, darum:
   * - Hat ein neuerer Bau sie schon höher gestellt (Rückweg auf einen älteren Bau), öffnet sie in der höheren Fassung,
   *   statt mit `VersionError` alle Daten unerreichbar zu machen.
   * - Will ein neuerer Bau in einem anderen Tab höher stellen, gibt dieser Tab seine Verbindung ab, statt ihn
   *   aufzuhalten; die nächste Anfrage öffnet neu (dann in der höheren Fassung).
   * - Scheitert das Öffnen (auch das Ermitteln des Namens), öffnet die nächste Anfrage neu.
   */
  private oeffnen(): Promise<IDBDatabase> {
    const name = this.name;
    this.verbindung ??= (typeof name === 'string' ? Promise.resolve(name) : name())
      .then((n) => this.oeffnenAls(n))
      .catch((f: unknown) => {
        this.verbindung = null;
        throw f;
      });
    return this.verbindung;
  }

  private oeffnenAls(name: string): Promise<IDBDatabase> {
    return new Promise<IDBDatabase>((ok, fehler) => {
      const verbunden = (db: IDBDatabase) => {
        db.onversionchange = () => {
          db.close();
          this.verbindung = null;
        };
        ok(db);
      };
      const a = this.fabrik().open(name, this.fassung);
      a.onupgradeneeded = () => {
        for (const speicher of this.speicherNamen) {
          if (!a.result.objectStoreNames.contains(speicher)) a.result.createObjectStore(speicher);
        }
      };
      a.onsuccess = () => verbunden(a.result);
      a.onerror = () => {
        if (a.error?.name !== 'VersionError') return fehler(a.error);
        const hoeher = this.fabrik().open(name);
        hoeher.onsuccess = () => verbunden(hoeher.result);
        hoeher.onerror = () => fehler(hoeher.error);
      };
    });
  }

  private async speicher(name: SpeicherName, modus: IDBTransactionMode): Promise<IDBObjectStore> {
    return (await this.oeffnen()).transaction(name, modus).objectStore(name);
  }

  async lesen<T>(name: SpeicherName, schluessel: string): Promise<T | undefined> {
    return anfrage((await this.speicher(name, 'readonly')).get(schluessel) as IDBRequest<T | undefined>);
  }

  async alle<T>(name: SpeicherName): Promise<T[]> {
    return anfrage((await this.speicher(name, 'readonly')).getAll() as IDBRequest<T[]>);
  }

  /** Zahl der Einträge, ohne sie zu lesen. */
  async anzahl(name: SpeicherName): Promise<number> {
    return anfrage((await this.speicher(name, 'readonly')).count());
  }

  async schreiben<T>(name: SpeicherName, schluessel: string, wert: T): Promise<void> {
    const speicher = await this.speicher(name, 'readwrite');
    const geschrieben = anfrage(speicher.put(wert, schluessel));
    festschreiben(speicher.transaction);
    await geschrieben;
  }

  /**
   * Schreibt und kehrt erst zurück, wenn die Transaktion festgeschrieben ist (`complete`, Haltbarkeit "strict").
   * Für Daten, die sonst nirgends liegen: Ein voller Speicher bricht oft erst beim Festschreiben ab, nach dem Erfolg
   * der einzelnen Anfrage.
   */
  async schreibenBestaetigt<T>(name: SpeicherName, schluessel: string, wert: T): Promise<void> {
    const tx = (await this.oeffnen()).transaction(name, 'readwrite', { durability: 'strict' });
    const fertig = new Promise<void>((ok, fehler) => {
      tx.oncomplete = () => ok();
      tx.onabort = () => fehler(tx.error ?? new Error('Transaktion abgebrochen'));
      tx.onerror = () => fehler(tx.error ?? new Error('Transaktion gescheitert'));
    });
    tx.objectStore(name).put(wert, schluessel);
    festschreiben(tx);
    await fertig;
  }

  async entfernen(name: SpeicherName, schluessel: string): Promise<void> {
    await anfrage((await this.speicher(name, 'readwrite')).delete(schluessel));
  }

  /**
   * Setzt einen Wert, wenn unter dem Schlüssel noch keiner steht, in einer Transaktion mit dem Lesen (zwei Tabs können
   * sich so nicht überholen). Liefert den Wert, der danach gilt.
   */
  einmalSetzen<T>(name: SpeicherName, schluessel: string, wert: T): Promise<T> {
    return this.aendern<T>(name, schluessel, (alt) => alt ?? wert);
  }

  /**
   * Liest den Wert und schreibt, was `neu` daraus macht, in einer Transaktion (zwei Tabs können sich so nicht
   * überholen); bleibt er derselbe, wird nichts geschrieben. Liefert den Wert, der danach gilt.
   */
  async aendern<T>(name: SpeicherName, schluessel: string, neu: (alt: T | undefined) => T): Promise<T> {
    const tx = (await this.oeffnen()).transaction(name, 'readwrite', { durability: 'strict' });
    const speicher = tx.objectStore(name);
    let gilt: T | undefined;
    const fertig = new Promise<void>((ok, fehler) => {
      tx.oncomplete = () => ok();
      tx.onabort = () => fehler(tx.error ?? new Error('Transaktion abgebrochen'));
      tx.onerror = () => fehler(tx.error ?? new Error('Transaktion gescheitert'));
    });
    const gelesen = speicher.get(schluessel);
    gelesen.onsuccess = () => {
      const alt = gelesen.result as T | undefined;
      gilt = neu(alt);
      if (gilt !== alt) speicher.put(gilt, schluessel);
    };
    await fertig;
    return gilt as T;
  }

  /** Gibt die Verbindung ab; die nächste Anfrage öffnet neu. */
  async schliessen(): Promise<void> {
    const offen = this.verbindung;
    this.verbindung = null;
    (await offen?.catch(() => null))?.close();
  }
}
