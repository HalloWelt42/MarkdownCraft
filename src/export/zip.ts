/**
 * ZIP schreiben: der einzige Ort, der das ZIP-Paket kennt. Einträge kommen nacheinander hinzu; Text und
 * andere packbare Dateien werden gepackt, Formate, die schon gepackt sind (Bilder, PDF, Ton, Video, Archive), stehen
 * unverändert darin. Große Dateien gehen in Stücken hinein, dazwischen kommt die Oberfläche zum Zug und ein Abbruch
 * greift. Namen stehen in UTF-8 (mit dem Kennzeichen dafür), so bleiben Umlaute in Dateinamen erhalten.
 *
 * Das gepackte ZIP sammelt sich nicht als lauter Stücke im Speicher des Skripts: Sind einige MB beisammen, wandern sie
 * in einen Blob. Blobs verwaltet der Browser selbst und kann sie auf die Platte auslagern, und das fertige ZIP ist ein
 * Blob aus diesen Blobs, ohne Kopie.
 */
import { Zip, ZipDeflate, ZipPassThrough, type ZipInputFile } from 'fflate';

/** Grenzen des Schreibens; keine Nutzereinstellung, aber an einem Ort. */
export const ZIP_GRENZEN = {
  /** So viele Bytes einer Datei packt das ZIP am Stück, bevor die Oberfläche wieder zum Zug kommt. */
  stueckBytes: 1024 * 1024,
  /** Stufe des Packens (1 schnell bis 9 klein); 6 ist das übliche Mittel. */
  stufe: 6,
  /** Zeitstempel im ZIP gehen nur von 1980 bis 2099 (Format der Einträge). */
  frueheste: Date.UTC(1980, 0, 2),
  spaeteste: Date.UTC(2099, 11, 30),
  /** Das Paket schreibt das klassische ZIP ohne ZIP64: höchstens so viele Einträge und so viele Bytes im Ganzen. */
  eintraege: 65_535,
  bytes: 0xffff_ffff,
  /** Sind so viele gepackte Bytes beisammen, fasst der Schreiber sie zu einem Blob zusammen. */
  blobBytes: 16 * 1024 * 1024,
} as const;

/** Was in ein ZIP passt und wann Stücke zum Blob werden (Vorgabe aus `ZIP_GRENZEN`; Tests setzen kleinere). */
export interface ZipGrenzen {
  eintraege: number;
  bytes: number;
  blobBytes: number;
}

/** Mehr, als ein ZIP ohne ZIP64 fassen kann; das ZIP wäre kaputt, darum entsteht es nicht. */
export class ZipZuGross extends Error {
  constructor() {
    super('zu groß für ein ZIP');
    this.name = 'ZipZuGross';
  }
}

/**
 * Bytes, die ein Eintrag höchstens im ZIP belegt: Kopf und Verzeichniseintrag mit Namen, Datenbeschreibung, die Daten
 * selbst und was Packen bei Daten, die sich nicht packen lassen, im schlimmsten Fall dazulegt.
 */
function hoechstens(nameBytes: number, datenBytes: number): number {
  return 30 + 46 + 16 + 2 * nameBytes + datenBytes + Math.ceil(datenBytes / 1000) + 8;
}

/** Passen so viele Dateien mit zusammen so vielen Bytes in ein ZIP? Vorab, bevor etwas gelesen wird. */
export function passtInZip(dateien: number, bytes: number, grenzen: Pick<ZipGrenzen, 'eintraege' | 'bytes'> = ZIP_GRENZEN): boolean {
  return dateien <= grenzen.eintraege && hoechstens(0, bytes) + dateien * hoechstens(255, 0) <= grenzen.bytes;
}

/** Endungen von Formaten, die selbst schon gepackt sind; Packen brächte nur Rechenzeit. */
const GEPACKT = new Set([
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'heic', 'heif', 'jxl',
  'pdf', 'zip', 'gz', 'tgz', 'bz2', 'xz', '7z', 'rar', 'zst',
  'mp3', 'm4a', 'aac', 'ogg', 'oga', 'opus', 'flac',
  'mp4', 'm4v', 'mov', 'webm', 'mkv', 'avi',
  'woff', 'woff2', 'docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp', 'epub',
]);

/** Ist die Datei nach ihrer Endung schon gepackt? Dann steht sie unverändert im ZIP. */
export function schonGepackt(name: string): boolean {
  const punkt = name.lastIndexOf('.');
  return punkt > name.lastIndexOf('/') && GEPACKT.has(name.slice(punkt + 1).toLowerCase());
}

export interface ZipEintrag {
  /** Pfad im ZIP, relativ, mit `/`. */
  name: string;
  daten: Uint8Array;
  /** Zuletzt geändert (ms seit 1970); ohne Angabe der Zeitpunkt des Schreibens. */
  geaendert?: number;
}

/** Ein Abbruch über das Signal; dieselbe Art wie bei `fetch`, damit Aufrufer ihn gleich erkennen. */
function abbruch(): DOMException {
  return new DOMException('abgebrochen', 'AbortError');
}

const weiter = () => new Promise<void>((fertig) => setTimeout(fertig, 0));

/** Schreibt ein ZIP als Blob; `abschliessen` liefert es als Datei-Inhalt. */
export class ZipSchreiber {
  /** Schon zusammengefasste Teile des ZIP. */
  private readonly blobs: Blob[] = [];
  /** Gepackte Stücke seit dem letzten Blob. */
  private stuecke: Uint8Array[] = [];
  private gesammelt = 0;
  private fehler: Error | null = null;
  private anzahl = 0;
  private belegt = 0;
  private readonly grenzen: ZipGrenzen;

  constructor(grenzen: Partial<ZipGrenzen> = {}) {
    this.grenzen = { ...ZIP_GRENZEN, ...grenzen };
  }

  private readonly zip = new Zip((f, daten, letztes) => {
    if (f) {
      this.fehler = f;
      return;
    }
    this.stuecke.push(daten);
    this.gesammelt += daten.length;
    if (letztes || this.gesammelt >= this.grenzen.blobBytes) this.zusammenfassen();
  });

  private zusammenfassen(): void {
    if (this.stuecke.length === 0) return;
    this.blobs.push(new Blob(this.stuecke as BlobPart[]));
    this.stuecke = [];
    this.gesammelt = 0;
  }

  /** Bytes, die noch als Stücke im Speicher des Skripts liegen statt in einem Blob. */
  get gehalten(): number {
    return this.gesammelt;
  }

  /** Fügt einen Eintrag hinzu; wirft `AbortError`, sobald `signal` abbricht, und `ZipZuGross`, wenn er nicht mehr passt. */
  async hinzufuegen(eintrag: ZipEintrag, signal?: AbortSignal): Promise<void> {
    if (signal?.aborted) throw abbruch();
    const zuwachs = hoechstens(new TextEncoder().encode(eintrag.name).length, eintrag.daten.length);
    if (this.anzahl + 1 > this.grenzen.eintraege || this.belegt + zuwachs > this.grenzen.bytes) throw new ZipZuGross();
    this.anzahl += 1;
    this.belegt += zuwachs;
    const datei: ZipInputFile & { push(stueck: Uint8Array, letztes?: boolean): void } = schonGepackt(eintrag.name)
      ? new ZipPassThrough(eintrag.name)
      : new ZipDeflate(eintrag.name, { level: ZIP_GRENZEN.stufe });
    datei.mtime = Math.min(ZIP_GRENZEN.spaeteste, Math.max(ZIP_GRENZEN.frueheste, eintrag.geaendert ?? Date.now()));
    this.zip.add(datei);
    const { daten } = eintrag;
    if (daten.length === 0) datei.push(daten, true);
    for (let ab = 0; ab < daten.length; ab += ZIP_GRENZEN.stueckBytes) {
      const ende = Math.min(daten.length, ab + ZIP_GRENZEN.stueckBytes);
      datei.push(daten.subarray(ab, ende), ende === daten.length);
      if (ende < daten.length) {
        await weiter();
        // Mitten in einer Datei abgebrochen: Das halbe ZIP wird ohnehin verworfen.
        if (signal?.aborted) throw abbruch();
      }
    }
    if (this.fehler) throw this.fehler;
  }

  /** Schließt das Verzeichnis am Ende des ZIP und liefert das ganze ZIP. */
  abschliessen(): Blob {
    this.zip.end();
    if (this.fehler) throw this.fehler;
    this.zusammenfassen();
    return new Blob(this.blobs, { type: 'application/zip' });
  }
}
