/**
 * Setzer über ein Satzpaket: für die Orte außerhalb des Browsers, die App (`typst-tauri`) und den
 * Sync-Dienst (`typst-dienst`). Die Schriften lädt die Oberfläche von der eigenen Auslieferung und schickt sie mit,
 * damit jeder Ort mit genau denselben Schriften setzt; die Zeichenabdeckung prüft sie hier, vor dem Versand.
 */
import { abdeckungPruefen, zeichentabelle, type Abdeckung, type Rollentexte, type Zeichentabelle } from '../abdeckung';
import { abgebrochen, LadeFehler, type Norm, type PdfLauf } from '../erzeuger';
import type { Druckauftrag } from '../modell';
import { paketBauen } from '../paketformat';
import type { Satzlauf, Setzer } from '../satz';
import type { Satzdateien } from '../satzpaket';
import { schriftenFuer } from '../schriften';

/** Bringt ein Paket an den Ort des Satzes und liefert dessen Ergebnis. */
export type PaketTransport = (paket: Uint8Array, lauf: PdfLauf) => Promise<Satzlauf>;

/** Schriften eines Satzes nach Rolle, als Bytes; die erste je Rolle ist der normale Schnitt. */
export interface SchriftBytes {
  text: Uint8Array[];
  code: Uint8Array[];
  ersatz: Uint8Array[];
}

const geladen = new Map<string, Promise<Uint8Array>>();

/** Lädt eine Schrift der eigenen Auslieferung (einmal je Sitzung). */
export function schriftHolen(adresse: string): Promise<Uint8Array> {
  let daten = geladen.get(adresse);
  if (!daten) {
    daten = fetch(adresse).then(async (antwort) => {
      if (!antwort.ok) throw new LadeFehler(`${antwort.status} ${adresse}`);
      return new Uint8Array(await antwort.arrayBuffer());
    });
    geladen.set(adresse, daten);
    daten.catch(() => geladen.delete(adresse));
  }
  return daten;
}

/** Die Schriften eines Auftrags nach Rolle, aus den Familien seiner Gestaltung. */
export async function schriftBytes(auftrag: Druckauftrag, holen: (adresse: string) => Promise<Uint8Array> = schriftHolen): Promise<SchriftBytes> {
  const familien = schriftenFuer(auftrag.dokument.gestaltung.schriften);
  const laden = (dateien: string[]) => Promise.all(dateien.map(holen));
  const [text, code, ersatz] = await Promise.all([laden(familien.text.dateien), laden(familien.code.dateien), laden(familien.ersatz.dateien)]);
  return { text, code, ersatz };
}

function tabelle(daten: Uint8Array | undefined): Zeichentabelle {
  return (daten && zeichentabelle(daten)) || (() => false);
}

/** Alle Schriften einmal: die eigenen nach Rolle (Familien können sich Rollen teilen), dann die aus Grafiken. */
function alleSchriften(schriften: SchriftBytes, zusatz: readonly Uint8Array[]): Uint8Array[] {
  return [...new Set([...schriften.text, ...schriften.code, ...schriften.ersatz, ...zusatz])];
}

export class PaketSetzer implements Setzer {
  private readonly alle: Uint8Array[];

  constructor(
    private readonly transport: PaketTransport,
    private readonly schriften: SchriftBytes,
    zusatz: readonly Uint8Array[],
  ) {
    this.alle = alleSchriften(schriften, zusatz);
  }

  async abdeckung(texte: Rollentexte): Promise<Abdeckung> {
    const { text, code, ersatz } = this.schriften;
    return abdeckungPruefen(texte, { text: tabelle(text[0]), code: tabelle(code[0]), ersatz: tabelle(ersatz[0]) });
  }

  async setzen(dateien: Satzdateien, normen: readonly Norm[], lauf: PdfLauf): Promise<Satzlauf> {
    if (lauf.signal.aborted) throw abgebrochen();
    lauf.fortschritt('setzen');
    return this.transport(paketBauen(dateien, this.alle, normen), lauf);
  }
}
