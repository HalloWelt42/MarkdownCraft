/**
 * Die Erzeuger dieser Oberfläche in der Reihenfolge der Regel (`pdf/wahl.ts`): Plattform erkennen, Umsetzungen mit
 * ihren Anschlüssen bauen (App, Sync-Dienst, Browser). Einziger Ort, der Erzeuger anlegt.
 */
import { anbindungen } from '../../kern/anbindungen.svelte';
import { einstellungen } from '../../kern/einstellungen.svelte';
import { ermittleUmgebung } from '../../kern/umgebung';
import type { ErzeugerKennung, PdfErzeuger } from '../../pdf/erzeuger';
import { TypstDienstErzeuger } from '../../pdf/erzeuger/typst-dienst';
import { TypstTauriErzeuger, type AppSatz } from '../../pdf/erzeuger/typst-tauri';
import { TypstWasmErzeuger } from '../../pdf/erzeuger/typst-wasm';
import { reihenfolge, type Plattform } from '../../pdf/wahl';
import { beruehrungsgeraet } from '../dienste/ausgabe';

/** Die Plattform dieser Oberfläche. */
export function plattform(): Plattform {
  if (ermittleUmgebung() === 'tauri') return 'app';
  return beruehrungsgeraet() ? 'mobil' : 'rechner';
}

/** Satz in der App: Befehl `pdf_setzen` mit dem Paket roh im Rumpf. */
const appSatz: AppSatz = async (paket) => (await import('@tauri-apps/api/core')).invoke('pdf_setzen', paket);

function erzeugerFuer(kennung: ErzeugerKennung): PdfErzeuger {
  switch (kennung) {
    case 'typst-tauri':
      return new TypstTauriErzeuger(plattform() === 'app' ? appSatz : null);
    case 'typst-dienst':
      return new TypstDienstErzeuger(anbindungen.pdfSatz());
    case 'typst-wasm':
      return new TypstWasmErzeuger(() => einstellungen.pdfBrowserGrenze);
  }
}

/** Die Erzeuger in der Reihenfolge, in der sie versucht werden. */
export function erzeugerListe(): PdfErzeuger[] {
  return reihenfolge(plattform(), einstellungen.pdfSatzort).map(erzeugerFuer);
}

/** Kann der Sync-Dienst hier PDF setzen, sobald er erreichbar ist (eingerichtet, Teil der Regel)? */
export function dienstVorgesehen(): boolean {
  return reihenfolge(plattform(), 'automatisch').includes('typst-dienst') && !!anbindungen.nach('pdfsatz')?.eingerichtet;
}
