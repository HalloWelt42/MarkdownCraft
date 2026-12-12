/**
 * Attrappe eines Dateisystems im Arbeitsspeicher mit der Form von FileSystemDirectoryHandle.
 * Für Tests von Ablage und Kern; Uhr läuft bei jedem Schreiben weiter, damit Fassungen sich unterscheiden.
 */
import type { DateiGriff, OrdnerGriff, SchreibStrom } from '../src/ablage/griffe';

export interface AttrappenOptionen {
  /** Wie macOS und Windows: Groß- und Kleinschreibung zählt beim Finden nicht. */
  grossKleinEgal?: boolean;
  /** Griffe bieten `move()` an. */
  mitMove?: boolean;
  berechtigung?: PermissionState;
}

export class Uhr {
  constructor(public jetzt = 1_000_000) {}
  tick = (): number => (this.jetzt += 1000);
}

function fehler(name: string): Error {
  const f = new Error(name);
  f.name = name;
  return f;
}

abstract class Knoten {
  constructor(
    public name: string,
    public eltern: AttrappenOrdner | null,
    protected readonly o: AttrappenOptionen,
    protected readonly uhr: Uhr,
  ) {}
  berechtigung(): PermissionState {
    return this.o.berechtigung ?? 'granted';
  }
  async isSameEntry(anderer: unknown): Promise<boolean> {
    return anderer === this;
  }
  async queryPermission(): Promise<PermissionState> {
    return this.berechtigung();
  }
  async requestPermission(): Promise<PermissionState> {
    return this.o.berechtigung === 'denied' ? 'denied' : 'granted';
  }
}

export class AttrappenDatei extends Knoten implements DateiGriff {
  readonly kind = 'file' as const;
  inhalt: Uint8Array = new Uint8Array();
  geaendert: number;
  /** Zählt Schreibvorgänge (Prüfung: Öffnen schreibt nie). */
  schreibvorgaenge = 0;

  constructor(name: string, eltern: AttrappenOrdner, o: AttrappenOptionen, uhr: Uhr) {
    super(name, eltern, o, uhr);
    this.geaendert = uhr.tick();
    if (o.mitMove) this.move = (ziel, neuerName) => this.verschieben(ziel as AttrappenOrdner, neuerName);
  }

  move?: (ziel: OrdnerGriff, neuerName: string) => Promise<void>;

  async getFile(): Promise<File> {
    return new File([this.inhalt as Uint8Array<ArrayBuffer>], this.name, { lastModified: this.geaendert });
  }

  async createWritable(): Promise<SchreibStrom> {
    const teile: Uint8Array[] = [];
    return {
      write: async (daten) => {
        if (typeof daten === 'string') teile.push(new TextEncoder().encode(daten));
        else if (daten instanceof Blob) teile.push(new Uint8Array(await daten.arrayBuffer()));
        else if (daten instanceof ArrayBuffer) teile.push(new Uint8Array(daten));
        else teile.push(new Uint8Array(daten.buffer, daten.byteOffset, daten.byteLength));
      },
      close: async () => {
        const gesamt = new Uint8Array(teile.reduce((n, t) => n + t.length, 0));
        let pos = 0;
        for (const t of teile) {
          gesamt.set(t, pos);
          pos += t.length;
        }
        this.setzen(gesamt);
      },
      abort: async () => undefined,
    };
  }

  setzen(daten: Uint8Array): void {
    this.inhalt = daten;
    this.geaendert = this.uhr.tick();
    this.schreibvorgaenge++;
  }

  private async verschieben(ziel: AttrappenOrdner, neuerName: string): Promise<void> {
    this.eltern?.kinder.delete(this.eltern.schluessel(this.name));
    this.name = neuerName;
    this.eltern = ziel;
    ziel.kinder.set(ziel.schluessel(neuerName), this);
  }
}

export class AttrappenOrdner extends Knoten implements OrdnerGriff {
  readonly kind = 'directory' as const;
  readonly kinder = new Map<string, AttrappenDatei | AttrappenOrdner>();

  constructor(name: string, eltern: AttrappenOrdner | null, o: AttrappenOptionen, uhr: Uhr) {
    super(name, eltern, o, uhr);
  }

  schluessel(name: string): string {
    return this.o.grossKleinEgal ? name.toLowerCase() : name;
  }

  async getFileHandle(name: string, optionen?: { create?: boolean }): Promise<AttrappenDatei> {
    if (this.berechtigung() !== 'granted') throw fehler('NotAllowedError');
    const vorhanden = this.kinder.get(this.schluessel(name));
    if (vorhanden instanceof AttrappenDatei) return vorhanden;
    if (vorhanden) throw fehler('TypeMismatchError');
    if (!optionen?.create) throw fehler('NotFoundError');
    const datei = new AttrappenDatei(name, this, this.o, this.uhr);
    this.kinder.set(this.schluessel(name), datei);
    return datei;
  }

  async getDirectoryHandle(name: string, optionen?: { create?: boolean }): Promise<AttrappenOrdner> {
    if (this.berechtigung() !== 'granted') throw fehler('NotAllowedError');
    const vorhanden = this.kinder.get(this.schluessel(name));
    if (vorhanden instanceof AttrappenOrdner) return vorhanden;
    if (vorhanden) throw fehler('TypeMismatchError');
    if (!optionen?.create) throw fehler('NotFoundError');
    const ordner = new AttrappenOrdner(name, this, this.o, this.uhr);
    this.kinder.set(this.schluessel(name), ordner);
    return ordner;
  }

  async removeEntry(name: string, optionen?: { recursive?: boolean }): Promise<void> {
    const vorhanden = this.kinder.get(this.schluessel(name));
    if (!vorhanden) throw fehler('NotFoundError');
    if (vorhanden instanceof AttrappenOrdner && vorhanden.kinder.size > 0 && !optionen?.recursive) throw fehler('InvalidModificationError');
    this.kinder.delete(this.schluessel(name));
  }

  async *entries(): AsyncIterable<[string, AttrappenDatei | AttrappenOrdner]> {
    for (const kind of [...this.kinder.values()]) yield [kind.name, kind];
  }
}

/** Baut ein Dateisystem aus einer Liste "pfad -> Inhalt"; Pfade mit "/" am Ende sind leere Ordner. */
export function attrappe(dateien: Record<string, string>, o: AttrappenOptionen = {}, uhr = new Uhr()) {
  const wurzel = new AttrappenOrdner('Wurzel', null, o, uhr);
  const fs = {
    wurzel,
    uhr,
    async schreiben(pfad: string, text: string) {
      const teile = pfad.split('/');
      let ordner = wurzel;
      for (const t of teile.slice(0, -1)) ordner = await ordner.getDirectoryHandle(t, { create: true });
      const datei = await ordner.getFileHandle(teile[teile.length - 1], { create: true });
      datei.setzen(new TextEncoder().encode(text));
    },
    async ordner(pfad: string) {
      let ordner = wurzel;
      for (const t of pfad.split('/').filter(Boolean)) ordner = await ordner.getDirectoryHandle(t, { create: true });
      return ordner;
    },
    finden(pfad: string): AttrappenDatei | AttrappenOrdner | undefined {
      let knoten: AttrappenDatei | AttrappenOrdner | undefined = wurzel;
      for (const t of pfad.split('/').filter(Boolean)) {
        if (!(knoten instanceof AttrappenOrdner)) return undefined;
        knoten = knoten.kinder.get(knoten.schluessel(t));
      }
      return knoten;
    },
    lesen(pfad: string): string | undefined {
      const k = fs.finden(pfad);
      return k instanceof AttrappenDatei ? new TextDecoder('utf-8', { ignoreBOM: true }).decode(k.inhalt) : undefined;
    },
    entfernen(pfad: string) {
      const k = fs.finden(pfad);
      k?.eltern?.kinder.delete(k.eltern.schluessel(k.name));
    },
    /** Alle Pfade (Dateien), sortiert. */
    pfade(): string[] {
      const liste: string[] = [];
      const gehe = (o: AttrappenOrdner, vor: string) => {
        for (const k of o.kinder.values()) {
          const p = vor ? `${vor}/${k.name}` : k.name;
          if (k instanceof AttrappenOrdner) {
            if (k.kinder.size === 0) liste.push(`${p}/`);
            gehe(k, p);
          } else liste.push(p);
        }
      };
      gehe(wurzel, '');
      return liste.sort();
    },
  };
  return {
    ...fs,
    async bereit() {
      for (const [pfad, text] of Object.entries(dateien)) {
        if (pfad.endsWith('/')) await fs.ordner(pfad);
        else await fs.schreiben(pfad, text);
      }
      return this;
    },
  };
}

export type Attrappe = Awaited<ReturnType<ReturnType<typeof attrappe>['bereit']>>;

export const adressenAttrappe = () => {
  let n = 0;
  const offen = new Set<string>();
  return {
    offen,
    erstellen: () => {
      const a = `blob:test/${++n}`;
      offen.add(a);
      return a;
    },
    freigeben: (a: string) => void offen.delete(a),
  };
};
