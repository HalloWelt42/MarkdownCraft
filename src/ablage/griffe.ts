/**
 * Schlanke Sicht auf die Datei-Griffe des Browsers (File System Access und OPFS).
 * Nur was die Ablage nutzt; echte `FileSystemDirectoryHandle` erfüllen diese Form, Testattrappen ebenso.
 */

export interface SchreibStrom {
  write(daten: Blob | BufferSource | string): Promise<void>;
  close(): Promise<void>;
  abort(grund?: unknown): Promise<void>;
}

export interface GriffBasis {
  readonly kind: 'file' | 'directory';
  readonly name: string;
  isSameEntry?(anderer: GriffBasis): Promise<boolean>;
  /** Nur Chromium (und nicht überall für Ordner); per Funktionsprüfung nutzen. */
  move?(ziel: OrdnerGriff, neuerName: string): Promise<void>;
  queryPermission?(optionen: { mode: 'read' | 'readwrite' }): Promise<PermissionState>;
  requestPermission?(optionen: { mode: 'read' | 'readwrite' }): Promise<PermissionState>;
}

export interface DateiGriff extends GriffBasis {
  readonly kind: 'file';
  getFile(): Promise<File>;
  createWritable(optionen?: { keepExistingData?: boolean }): Promise<SchreibStrom>;
}

export interface OrdnerGriff extends GriffBasis {
  readonly kind: 'directory';
  getFileHandle(name: string, optionen?: { create?: boolean }): Promise<DateiGriff>;
  getDirectoryHandle(name: string, optionen?: { create?: boolean }): Promise<OrdnerGriff>;
  removeEntry(name: string, optionen?: { recursive?: boolean }): Promise<void>;
  entries(): AsyncIterable<[string, DateiGriff | OrdnerGriff]>;
}

export type Griff = DateiGriff | OrdnerGriff;

/** Beobachter-Ereignis nach whatwg/fs (FileSystemObserver, experimentell). */
export interface BeobachterEintrag {
  type: 'appeared' | 'disappeared' | 'modified' | 'moved' | 'unknown' | 'errored';
  relativePathComponents: string[];
  relativePathMovedFrom?: string[] | null;
}

export interface DateiBeobachter {
  observe(griff: OrdnerGriff, optionen?: { recursive?: boolean }): Promise<void>;
  disconnect(): void;
}

export type DateiBeobachterBauer = new (rueckruf: (eintraege: BeobachterEintrag[]) => void) => DateiBeobachter;

/** FileSystemObserver, falls der Browser ihn anbietet. */
export function beobachterBauer(): DateiBeobachterBauer | undefined {
  const g = globalThis as unknown as { FileSystemObserver?: DateiBeobachterBauer };
  return typeof g.FileSystemObserver === 'function' ? g.FileSystemObserver : undefined;
}
