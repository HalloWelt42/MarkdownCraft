/**
 * Umsetzung `typst-wasm` des PdfErzeugers: setzt im Browser, in einem eigenen Worker. Der Worker entsteht erst
 * beim Export (Satzkern und Schriften lädt er von der eigenen Auslieferung) und wird danach beendet; Abbrechen
 * beendet ihn sofort. Normen: der Kern im Browser schreibt eine (PDF/UA-1 mit Struktur).
 */
import type { Abdeckung, Rollentexte } from '../abdeckung';
import { abgebrochen, LadeFehler, type Norm, type PdfErgebnis, type PdfErzeuger, type PdfLauf } from '../erzeuger';
import type { Druckauftrag } from '../modell';
import { setzenMitErsatz, type Satzlauf, type Setzer } from '../satz';
import type { Satzdateien } from '../satzpaket';
import { schriftenFuer } from '../schriften';
import type { AnWorker, SchriftAdressen, VomWorker } from './typst-wasm-protokoll';

type Antwort = Exclude<VomWorker, { art: 'schritt' }>;

/** Setzer über einen Worker: Anfrage mit Nummer, Antwort mit derselben Nummer. */
class WorkerSetzer implements Setzer {
  private naechste = 0;

  constructor(
    private readonly worker: Worker,
    private readonly schriften: SchriftAdressen,
    private readonly zusatz: Uint8Array[],
  ) {}

  private fragen(anfrage: AnWorker, lauf: PdfLauf, uebertragen: Transferable[] = []): Promise<Antwort> {
    return new Promise((aufloesen, ablehnen) => {
      const ende = () => {
        this.worker.removeEventListener('message', hoeren);
        this.worker.removeEventListener('error', fehler);
        lauf.signal.removeEventListener('abort', abbruch);
      };
      const hoeren = (e: MessageEvent<VomWorker>) => {
        if (e.data.nummer !== anfrage.nummer) return;
        if (e.data.art === 'schritt') {
          lauf.fortschritt(e.data.schritt);
          return;
        }
        ende();
        aufloesen(e.data);
      };
      const fehler = (e: ErrorEvent) => {
        ende();
        ablehnen(new LadeFehler(e.message || 'Worker'));
      };
      const abbruch = () => {
        ende();
        ablehnen(abgebrochen());
      };
      this.worker.addEventListener('message', hoeren);
      this.worker.addEventListener('error', fehler);
      lauf.signal.addEventListener('abort', abbruch, { once: true });
      this.worker.postMessage(anfrage, uebertragen);
    });
  }

  async abdeckung(texte: Rollentexte, lauf: PdfLauf): Promise<Abdeckung> {
    const antwort = await this.fragen({ art: 'abdeckung', nummer: ++this.naechste, schriften: this.schriften, texte }, lauf);
    if (antwort.art === 'abdeckung') return antwort.abdeckung;
    throw new LadeFehler(antwort.art === 'ladefehler' ? antwort.meldung : '');
  }

  async setzen(dateien: Satzdateien, normen: readonly Norm[], lauf: PdfLauf): Promise<Satzlauf> {
    // Bytes werden kopiert, nicht übertragen: der Auftrag braucht sie für einen weiteren Lauf.
    const anfrage: AnWorker = {
      art: 'setzen',
      nummer: ++this.naechste,
      schriften: this.schriften,
      zusatz: this.zusatz,
      dateien: [...dateien],
      normen: [...normen],
    };
    const antwort = await this.fragen(anfrage, lauf);
    if (antwort.art === 'gesetzt') return { pdf: antwort.pdf, fehler: antwort.fehler };
    throw new LadeFehler(antwort.art === 'ladefehler' ? antwort.meldung : '');
  }
}

function absolut(adresse: string): string {
  return new URL(adresse, location.href).href;
}

export class TypstWasmErzeuger implements PdfErzeuger {
  readonly kennung = 'typst-wasm' as const;
  readonly normen: readonly Norm[] = ['ua-1'];

  /** `grenzeLesen`: Größengrenze aus den Einstellungen (Bytes). */
  constructor(private readonly grenzeLesen: () => number) {}

  async verfuegbar(): Promise<boolean> {
    return typeof Worker !== 'undefined' && typeof WebAssembly !== 'undefined';
  }

  grenze(): number | null {
    return this.grenzeLesen();
  }

  async erzeuge(auftrag: Druckauftrag, lauf: PdfLauf): Promise<PdfErgebnis> {
    if (lauf.signal.aborted) throw abgebrochen();
    const familien = schriftenFuer(auftrag.dokument.gestaltung.schriften);
    const schriften: SchriftAdressen = {
      text: familien.text.dateien.map(absolut),
      code: familien.code.dateien.map(absolut),
      ersatz: familien.ersatz.dateien.map(absolut),
    };
    const worker = new Worker(new URL('./typst-wasm.worker.ts', import.meta.url), { type: 'module' });
    try {
      return await setzenMitErsatz(auftrag, new WorkerSetzer(worker, schriften, auftrag.schriften), this.normen, lauf);
    } finally {
      worker.terminate();
    }
  }
}
