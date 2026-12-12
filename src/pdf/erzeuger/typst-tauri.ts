/**
 * Umsetzung `typst-tauri` des PdfErzeugers: setzt in der Desktop-App mit dem Satzkern als Rust-Crate
 * (`src-tauri/src/pdf_satz.rs`), mit derselben Vorlage und denselben Schriften wie im Browser, aber mit beiden Normen
 * in einem Lauf und ohne Grenze für große Seiten. Der Aufruf der App kommt von außen (Oberfläche), damit diese
 * Schicht nichts von Tauri wissen muss.
 */
import { abgebrochen, type Norm, type PdfErgebnis, type PdfErzeuger, type PdfLauf } from '../erzeuger';
import type { Druckauftrag } from '../modell';
import { satzlaufLesen } from '../paketformat';
import { setzenMitErsatz } from '../satz';
import { PaketSetzer, schriftBytes } from './paket-setzer';

/** Schickt ein Satzpaket an die App (Befehl `pdf_setzen`) und liefert ihre rohe Antwort. */
export type AppSatz = (paket: Uint8Array) => Promise<ArrayBuffer | Uint8Array | number[]>;

export class TypstTauriErzeuger implements PdfErzeuger {
  readonly kennung = 'typst-tauri' as const;
  readonly normen: readonly Norm[] = ['ua-1', 'a-2a'];

  /** `app`: der Aufruf der App, null außerhalb der App. */
  constructor(private readonly app: AppSatz | null) {}

  async verfuegbar(): Promise<boolean> {
    return this.app !== null;
  }

  grenze(): number | null {
    return null;
  }

  async erzeuge(auftrag: Druckauftrag, lauf: PdfLauf): Promise<PdfErgebnis> {
    const app = this.app;
    if (!app) throw new Error('nur in der App');
    if (lauf.signal.aborted) throw abgebrochen();
    lauf.fortschritt('laden');
    const schriften = await schriftBytes(auftrag);
    // Der Satz in der App lässt sich nicht anhalten; ein Abbruch verwirft sein Ergebnis.
    const transport = async (paket: Uint8Array, l: PdfLauf) => {
      const antwort = await Promise.race([
        app(paket),
        new Promise<never>((_, ablehnen) => l.signal.addEventListener('abort', () => ablehnen(abgebrochen()), { once: true })),
      ]);
      return satzlaufLesen(antwort);
    };
    return setzenMitErsatz(auftrag, new PaketSetzer(transport, schriften, auftrag.schriften), this.normen, lauf);
  }
}
