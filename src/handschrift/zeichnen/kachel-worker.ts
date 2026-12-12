/**
 * Kachel-Worker (Stufe 5): zeichnet fertige Striche in Kacheln auf einer OffscreenCanvas und gibt sie als
 * ImageBitmap zurück, damit ein großes Neuzeichnen (Öffnen, Zoom, Rückgängig) nie den Stift im Hauptfaden aufhält.
 * Die Wunschliste der Fläche ersetzt jeweils die vorige; gezeichnet wird eine Kachel je Aufgabe, damit neue
 * Nachrichten (ein neuer Strich, eine neue Liste) dazwischen ankommen.
 */
import { Kachelwerk } from './kachelwerk';
import type { AnWorker, KachelAuftrag, VonWorker } from './nachrichten';

interface WorkerUmgebung {
  postMessage(nachricht: VonWorker, transfer?: Transferable[]): void;
  onmessage: ((e: MessageEvent<AnWorker>) => void) | null;
}

const umgebung = self as unknown as WorkerUmgebung;
let werk: Kachelwerk | null = null;
let leinwand: OffscreenCanvas | null = null;
let ctx: OffscreenCanvasRenderingContext2D | null = null;
let liste: KachelAuftrag[] = [];
/** Stand, zu dem jede Kachel zuletzt gezeichnet wurde (eine neu angelegte Kachel hat einen neuen Schlüssel). */
const gemalt = new Map<string, number>();
let laeuft = false;

function senden(n: VonWorker, transfer: Transferable[] = []): void {
  umgebung.postMessage(n, transfer);
}

function weiter(): void {
  if (laeuft) return;
  laeuft = true;
  setTimeout(schritt, 0);
}

function schritt(): void {
  laeuft = false;
  let a = liste.shift();
  while (a && (gemalt.get(a.schluessel) ?? -1) >= a.noetig) a = liste.shift();
  if (!a || !werk || !leinwand || !ctx) return;
  werk.malen(ctx, a.stufe, a.ix, a.iy);
  gemalt.set(a.schluessel, a.stand);
  const bild = leinwand.transferToImageBitmap();
  senden({ art: 'kachel', schluessel: a.schluessel, stand: a.stand, bild }, [bild]);
  if (liste.length) weiter();
}

umgebung.onmessage = (e) => {
  const n = e.data;
  switch (n.art) {
    case 'start': {
      try {
        leinwand = new OffscreenCanvas(n.groesse, n.groesse);
        ctx = leinwand.getContext('2d');
        if (!ctx || typeof Path2D === 'undefined') throw new Error('ohne 2D');
        werk = new Kachelwerk((b, h) => new OffscreenCanvas(b, h), n.groesse, n.faktor);
        senden({ art: 'bereit' });
      } catch (f) {
        senden({ art: 'unfaehig', grund: f instanceof Error ? f.message : String(f) });
      }
      break;
    }
    case 'striche':
      werk?.aendern(n.hinzu, n.weg, n.alle);
      break;
    case 'farben':
      werk?.farben(n.farben);
      break;
    case 'blass':
      werk?.blassSetzen(n.ids);
      break;
    case 'heben':
      werk?.hebenSetzen(n.ids);
      break;
    case 'malen':
      liste = n.auftraege;
      if (liste.length) weiter();
      break;
  }
};
