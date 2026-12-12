/**
 * Hilfen für die Tests der Ablage "zentral": echter Sync-Dienst lokal (Ordner-Speicher "nas" in einem temporären
 * Ordner, freier Port; wahlweise statt dessen der Speicher "cloud" als Attrappe im Dienst) und ein Netz zum
 * Abschalten je "Gerät".
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const DIENST_ORDNER = decodeURIComponent(new URL('../dienst', import.meta.url).pathname);
const PYTHON = join(DIENST_ORDNER, '.venv/bin/python');
/** Startet den Dienst mit der Cloud-Attrappe aus dienst/tests (nur im Arbeitsspeicher des Prozesses). */
const MIT_ATTRAPPE = decodeURIComponent(new URL('../tools/pruefen/dienst_mit_attrappe.py', import.meta.url).pathname);

export interface DienstOptionen {
  /** Speicher "cloud" als Attrappe statt des Ordner-Speichers "nas". */
  cloudAttrappe?: boolean;
  /** Weitere Einstellungen des Dienstes (`MARKDOWNCRAFT_...`), etwa eine kleine Größengrenze je Datei. */
  umgebung?: Record<string, string>;
}

export interface LaufenderDienst {
  schnittstelle: string;
  /** Ordner des Speichers "nas": je Bereich ein Unterordner. */
  nasOrdner: string;
  beenden(): Promise<void>;
}

function freierPort(): Promise<number> {
  return new Promise((ok, fehler) => {
    const server = createServer();
    server.unref();
    server.on('error', fehler);
    server.listen(0, '127.0.0.1', () => {
      const adresse = server.address();
      const port = typeof adresse === 'object' && adresse ? adresse.port : 0;
      server.close(() => ok(port));
    });
  });
}

export async function dienstStarten(o: DienstOptionen = {}): Promise<LaufenderDienst> {
  const ordner = mkdtempSync(join(tmpdir(), 'klartext-sync-'));
  const nasOrdner = join(ordner, 'nas');
  mkdirSync(nasOrdner);
  const port = await freierPort();
  const prozess: ChildProcess = spawn(PYTHON, o.cloudAttrappe ? [MIT_ATTRAPPE] : ['-m', 'markdowncraft_sync'], {
    cwd: ordner,
    // Eigene Umgebung ohne geerbte MARKDOWNCRAFT_-Werte; .env liest der Dienst nur aus seinem (leeren) Arbeitsordner.
    env: {
      PYTHONPATH: DIENST_ORDNER,
      MARKDOWNCRAFT_ADRESSE: '127.0.0.1',
      MARKDOWNCRAFT_PORT: String(port),
      MARKDOWNCRAFT_NAS_ORDNER: nasOrdner,
      MARKDOWNCRAFT_NAS_MUSS_EINGEHAENGT_SEIN: 'false',
      MARKDOWNCRAFT_NAS_ABFRAGE_S: '0.2',
      MARKDOWNCRAFT_DATEN_ORDNER: join(ordner, 'daten'),
      MARKDOWNCRAFT_HERZSCHLAG_S: '1',
      MARKDOWNCRAFT_ZUSTAND_MERKEN_S: '0',
      MARKDOWNCRAFT_ABSCHALTEN_S: '0',
      ...o.umgebung,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let ausgabe = '';
  prozess.stdout?.on('data', (d: unknown) => (ausgabe += String(d)));
  prozess.stderr?.on('data', (d: unknown) => (ausgabe += String(d)));
  const schnittstelle = `http://127.0.0.1:${port}/api/v1`;
  const beenden = async () => {
    if (prozess.exitCode === null) {
      const ende = new Promise<void>((ok) => prozess.once('exit', () => ok()));
      prozess.kill('SIGTERM');
      await Promise.race([ende, new Promise((ok) => setTimeout(ok, 3000))]);
      if (prozess.exitCode === null) prozess.kill('SIGKILL');
    }
    rmSync(ordner, { recursive: true, force: true });
  };
  const bis = Date.now() + 20_000;
  for (;;) {
    if (prozess.exitCode !== null) {
      await beenden();
      throw new Error(`Sync-Dienst beendet sich beim Start:\n${ausgabe}`);
    }
    try {
      const r = await fetch(`${schnittstelle}/zustand`);
      if (r.ok) break;
    } catch {
      /* noch nicht bereit */
    }
    if (Date.now() > bis) {
      await beenden();
      throw new Error(`Sync-Dienst nicht bereit:\n${ausgabe}`);
    }
    await new Promise((ok) => setTimeout(ok, 100));
  }
  return { schnittstelle, nasOrdner, beenden };
}

/** Netz eines Geräts: abschalten bricht laufende Anfragen und Ereignisströme ab, neue scheitern sofort. */
export class Netz {
  an = true;
  /** Wird vor jeder Anfrage abgewartet (etwa um ein Senden zu verzögern). */
  vorAnfrage: ((adresse: string, init?: RequestInit) => Promise<void>) | null = null;
  private readonly laufend = new Set<AbortController>();

  readonly abrufen: typeof fetch = async (eingabe, init) => {
    if (!this.an) throw new TypeError('Netz aus');
    if (this.vorAnfrage) await this.vorAnfrage(String(eingabe), init);
    const abbruch = new AbortController();
    init?.signal?.addEventListener('abort', () => abbruch.abort());
    this.laufend.add(abbruch);
    // Abbrechen trifft auch den Rumpf: ein Ereignisstrom reißt ab, sobald das Netz ausgeht.
    return fetch(eingabe, { ...init, signal: abbruch.signal });
  };

  aus(): void {
    this.an = false;
    for (const a of this.laufend) a.abort();
    this.laufend.clear();
  }

  ein(): void {
    this.an = true;
  }
}

export async function warteBis(bedingung: () => boolean | Promise<boolean>, zeitMs = 10_000, schritt = 50): Promise<number> {
  const anfang = Date.now();
  for (;;) {
    if (await bedingung()) return Date.now() - anfang;
    if (Date.now() - anfang > zeitMs) throw new Error(`Bedingung nicht binnen ${zeitMs} ms erfüllt`);
    await new Promise((ok) => setTimeout(ok, schritt));
  }
}

/**
 * Jede Transaktion, die in `speicher` der IndexedDB-Datenbank `db` schreibt, bricht ab, nachdem die einzelne Anfrage
 * gelungen ist: so, wie ein voller Speicher oft erst beim Festschreiben scheitert. Auch eine Transaktion, die sofort
 * festschreiben soll (`commit`), endet so: Der Browser schreibt nach der Anfrage fest und bricht dabei ab;
 * die Nachbildung lässt sie dafür offen, bis die Anfrage gelungen ist. Liefert die Rücknahme.
 */
export function festschreibenScheitert(db: string, speicher: string): () => void {
  const put = IDBObjectStore.prototype.put;
  const commit = IDBTransaction.prototype.commit;
  const betroffen = (tx: IDBTransaction) => tx.db.name === db && tx.objectStoreNames.contains(speicher);
  IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...args: Parameters<IDBObjectStore['put']>) {
    const anfrage = put.apply(this, args);
    if (this.transaction.db.name === db && this.name === speicher) anfrage.addEventListener('success', () => this.transaction.abort());
    return anfrage;
  };
  IDBTransaction.prototype.commit = function (this: IDBTransaction) {
    if (!betroffen(this)) commit.call(this);
  };
  return () => {
    IDBObjectStore.prototype.put = put;
    IDBTransaction.prototype.commit = commit;
  };
}
