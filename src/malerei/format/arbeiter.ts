/** Worker: Pixel des Malkerns in PNG und zurück, damit das Malen dabei nicht stockt. */
import { geloest, pngLesen, pngSchreiben, vormultipliziert, type Pixelbild } from './png';

export type Auftrag =
  | { nr: number; art: 'schreiben'; daten: Uint8Array; breite: number; hoehe: number }
  | { nr: number; art: 'lesen'; datei: Uint8Array };
export type Antwort = { nr: number; datei: Uint8Array } | { nr: number; bild: Pixelbild | null } | { nr: number; fehler: string };

self.onmessage = async (e: MessageEvent<Auftrag>) => {
  const a = e.data;
  const senden = (x: Antwort, mit: ArrayBufferLike[] = []) => (self as unknown as Worker).postMessage(x, mit as Transferable[]);
  try {
    if (a.art === 'schreiben') {
      const datei = await pngSchreiben(geloest(a.daten), a.breite, a.hoehe);
      senden({ nr: a.nr, datei }, [datei.buffer]);
    } else {
      const bild = await pngLesen(a.datei);
      if (bild) bild.daten = vormultipliziert(bild.daten);
      senden({ nr: a.nr, bild }, bild ? [bild.daten.buffer] : []);
    }
  } catch (f) {
    senden({ nr: a.nr, fehler: String(f) });
  }
};
