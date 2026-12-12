/**
 * Umsetzung `typst-dienst` des PdfErzeugers: setzt im Sync-Dienst (Anbindung `pdfsatz`,
 * `dienst/markdowncraft_sync/anbindungen/pdfsatz.py`), mit derselben Vorlage und denselben Schriften wie im Browser und
 * beiden Normen in einem Lauf. Für große Seiten und für iPad und iPhone, deren Browser wenig Speicher hat. Der Weg
 * zum Dienst kommt von außen: im Browser direkt, in der App über ihr Schema und die Rust-Seite.
 */
import { abgebrochen, type Norm, type PdfErgebnis, type PdfErzeuger, type PdfLauf } from '../erzeuger';
import type { Druckauftrag } from '../modell';
import type { Satzlauf } from '../satz';
import { setzenMitErsatz } from '../satz';
import { PaketSetzer, schriftBytes } from './paket-setzer';

/** Was der Erzeuger vom Dienst braucht: ob er gerade setzen kann, und der Satz eines Pakets. */
export interface DienstSatz {
  bereit(): Promise<boolean>;
  setzen(paket: Uint8Array, signal: AbortSignal): Promise<Satzlauf>;
}

export class TypstDienstErzeuger implements PdfErzeuger {
  readonly kennung = 'typst-dienst' as const;
  readonly normen: readonly Norm[] = ['ua-1', 'a-2a'];

  constructor(private readonly dienst: DienstSatz) {}

  verfuegbar(): Promise<boolean> {
    return this.dienst.bereit();
  }

  grenze(): number | null {
    return null;
  }

  async erzeuge(auftrag: Druckauftrag, lauf: PdfLauf): Promise<PdfErgebnis> {
    if (lauf.signal.aborted) throw abgebrochen();
    lauf.fortschritt('laden');
    const schriften = await schriftBytes(auftrag);
    const transport = (paket: Uint8Array, l: PdfLauf) => this.dienst.setzen(paket, l.signal);
    return setzenMitErsatz(auftrag, new PaketSetzer(transport, schriften, auftrag.schriften), this.normen, lauf);
  }
}
