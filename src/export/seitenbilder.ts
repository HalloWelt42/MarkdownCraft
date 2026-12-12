/**
 * Seiten als PNG: Bilder aus dem fertigen PDF, gezeichnet von der PDF-Anzeige (`pdf/vorschau.ts`). Eine
 * Seite ergibt ein PNG, mehrere ein ZIP mit nummerierten PNGs. Die Auflösung in dpi kommt aus den Einstellungen; jedes
 * PNG trägt sie (Abschnitt `pHYs`), damit andere Programme es in der Größe des Papiers einsetzen.
 */
import { mitAufloesung, pixelMasse, seitenbildNamen } from './png';
import { ZipSchreiber } from './zip';

/** Was die Bilder aus dem PDF brauchen (Teil der PDF-Anzeige). */
export interface SeitenQuelle {
  readonly seiten: number;
  /** Maße einer Seite (ab 1) in Punkt. */
  masse(nummer: number): Promise<{ breite: number; hoehe: number }>;
  /** Zeichnet eine Seite (ab 1) genau `breite` mal `hoehe` Pixel groß als PNG. */
  alsPng(nummer: number, breite: number, hoehe: number): Promise<Uint8Array>;
}

export interface Seitenbilder {
  datei: File;
  seiten: number;
  /** Pixel der ersten Seite. */
  breite: number;
  hoehe: number;
}

export interface BilderLauf {
  signal: AbortSignal;
  fortschritt(fertig: number, gesamt: number): void;
}

function abbruch(): DOMException {
  return new DOMException('abgebrochen', 'AbortError');
}

/** Zeichnet alle Seiten bei `dpi`: eine Seite als PNG-Datei, mehrere als ZIP `stamm.zip`. */
export async function seitenbilderErstellen(quelle: SeitenQuelle, stamm: string, dpi: number, lauf: BilderLauf): Promise<Seitenbilder> {
  if (quelle.seiten < 1) throw new Error('PDF ohne Seiten');
  const namen = seitenbildNamen(stamm, quelle.seiten);
  const zip = namen.length > 1 ? new ZipSchreiber() : null;
  let erstes: { breite: number; hoehe: number } | null = null;
  let einzeln: Uint8Array | null = null;
  lauf.fortschritt(0, namen.length);
  for (const [i, name] of namen.entries()) {
    if (lauf.signal.aborted) throw abbruch();
    const pt = await quelle.masse(i + 1);
    const px = pixelMasse(pt.breite, pt.hoehe, dpi);
    erstes ??= px;
    const png = mitAufloesung(await quelle.alsPng(i + 1, px.breite, px.hoehe), dpi);
    if (zip) await zip.hinzufuegen({ name, daten: png }, lauf.signal);
    else einzeln = png;
    lauf.fortschritt(i + 1, namen.length);
  }
  if (lauf.signal.aborted) throw abbruch();
  const datei = zip
    ? new File([zip.abschliessen()], `${stamm}.zip`, { type: 'application/zip' })
    : new File([(einzeln ?? new Uint8Array()) as BlobPart], namen[0], { type: 'image/png' });
  return { datei, seiten: namen.length, breite: erstes?.breite ?? 0, hoehe: erstes?.hoehe ?? 0 };
}
