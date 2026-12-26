/** Zugang zum PNG-Worker (`arbeiter.ts`): vormultiplizierte Pixel hinein und heraus. */
import type { Antwort, Auftrag } from './arbeiter';
import type { Pixelbild } from './png';

type OhneNr<T> = T extends unknown ? Omit<T, 'nr'> : never;

export class Packer {
  private readonly worker = new Worker(new URL('./arbeiter.ts', import.meta.url), { type: 'module' });
  private nr = 0;
  private readonly wartend = new Map<number, { gut: (a: Antwort) => void; schlecht: (f: Error) => void }>();

  constructor() {
    this.worker.onmessage = (e: MessageEvent<Antwort>) => {
      const w = this.wartend.get(e.data.nr);
      this.wartend.delete(e.data.nr);
      if ('fehler' in e.data) w?.schlecht(new Error(e.data.fehler));
      else w?.gut(e.data);
    };
    this.worker.onerror = (e) => {
      for (const w of this.wartend.values()) w.schlecht(new Error(e.message));
      this.wartend.clear();
    };
  }

  private fragen(auftrag: OhneNr<Auftrag>, mit: ArrayBufferLike[]): Promise<Antwort> {
    const nr = ++this.nr;
    return new Promise((gut, schlecht) => {
      this.wartend.set(nr, { gut, schlecht });
      this.worker.postMessage({ ...auftrag, nr }, mit as Transferable[]);
    });
  }

  /** Vormultiplizierte Pixel als PNG; `daten` gehört danach dem Worker. */
  async schreiben(daten: Uint8Array, breite: number, hoehe: number): Promise<Uint8Array> {
    const a = await this.fragen({ art: 'schreiben', daten, breite, hoehe }, [daten.buffer]);
    if (!('datei' in a)) throw new Error('png');
    return a.datei;
  }

  /** PNG als vormultiplizierte Pixel; null, wenn es eine andere Art PNG ist. */
  async lesen(datei: Uint8Array): Promise<Pixelbild | null> {
    const a = await this.fragen({ art: 'lesen', datei }, []);
    return 'bild' in a ? a.bild : null;
  }

  beenden(): void {
    this.worker.terminate();
    for (const w of this.wartend.values()) w.schlecht(new Error('beendet'));
    this.wartend.clear();
  }
}
