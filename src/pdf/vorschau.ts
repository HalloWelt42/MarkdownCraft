/**
 * Vorschau des fertigen PDF (Recherche 13, 5.6, Weg 1): die Vorschau ist das PDF selbst, gezeichnet mit pdf.js.
 * pdf.js wird erst für die Vorschau geladen und von der eigenen Auslieferung bezogen (Worker als eigene Datei);
 * Zeichentabellen, Standardschriften und Dekoder holt es nicht, das PDF bettet alle Schriften ein. Dieselbe Anzeige
 * zeichnet die Seiten für den Export als PNG (`export/seitenbilder.ts`) und PDF aus dem Ablageordner einer
 * Scanmappe als JPEG-Seiten.
 */
import arbeiter from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import type { SeitenQuelle } from '../export/seitenbilder';

type PdfJs = typeof import('pdfjs-dist/legacy/build/pdf.mjs');
type PdfDokument = Awaited<ReturnType<PdfJs['getDocument']>['promise']>;

let modul: Promise<PdfJs> | null = null;

function pdfJsLaden(): Promise<PdfJs> {
  modul ??= import('pdfjs-dist/legacy/build/pdf.mjs').then((m) => {
    m.GlobalWorkerOptions.workerSrc = arbeiter;
    return m;
  });
  modul.catch(() => {
    modul = null;
  });
  return modul;
}

export interface PdfVorschau extends SeitenQuelle {
  readonly seiten: number;
  /** Zeichnet eine Seite (ab 1) in `leinwand`, `breite` CSS-Pixel breit, scharf für die Pixeldichte des Geräts. */
  zeichnen(nummer: number, leinwand: HTMLCanvasElement, breite: number): Promise<void>;
  /** Eine Seite als JPEG in genau diesen Pixelmaßen, Güte 0 bis 1 (Seiten einer Scanmappe aus einem PDF). */
  alsJpeg(nummer: number, breite: number, hoehe: number, guete: number): Promise<Uint8Array>;
  /** Seitenverhältnis Höhe zu Breite einer Seite (für Platzhalter vor dem Zeichnen). */
  verhaeltnis(nummer: number): Promise<number>;
  freigeben(): void;
}

export async function vorschauOeffnen(pdf: Uint8Array): Promise<PdfVorschau> {
  const pdfjs = await pdfJsLaden();
  // pdf.js übernimmt die Bytes in seinen Worker; die Kopie lässt das Ergebnis zum Herunterladen unberührt.
  const laden = pdfjs.getDocument({ data: pdf.slice(), useWasm: false, enableXfa: false });
  const dokument: PdfDokument = await laden.promise;

  async function alsBild(nummer: number, breite: number, hoehe: number, typ: string, guete?: number): Promise<Uint8Array> {
    const seite = await dokument.getPage(nummer);
    const einfach = seite.getViewport({ scale: 1 });
    const leinwand = document.createElement('canvas');
    leinwand.width = breite;
    leinwand.height = hoehe;
    try {
      // Weiß hinterlegt (Vorgabe von pdf.js): Die Seiten des PDF sind durchsichtig, das Bild soll aussehen wie Papier.
      await seite.render({ canvas: leinwand, viewport: seite.getViewport({ scale: breite / einfach.width }) }).promise;
      const blob = await new Promise<Blob | null>((fertig) => leinwand.toBlob(fertig, typ, guete));
      if (!blob) throw new Error(`${typ} ließ sich nicht schreiben`);
      return new Uint8Array(await blob.arrayBuffer());
    } finally {
      seite.cleanup();
      // Große Flächen gleich freigeben, nicht erst, wenn der Speicher aufräumt.
      leinwand.width = 0;
      leinwand.height = 0;
    }
  }

  return {
    seiten: dokument.numPages,
    async verhaeltnis(nummer) {
      const seite = await dokument.getPage(nummer);
      const ansicht = seite.getViewport({ scale: 1 });
      return ansicht.height / ansicht.width;
    },
    async masse(nummer) {
      const ansicht = (await dokument.getPage(nummer)).getViewport({ scale: 1 });
      return { breite: ansicht.width, hoehe: ansicht.height };
    },
    alsPng(nummer, breite, hoehe) {
      return alsBild(nummer, breite, hoehe, 'image/png');
    },
    alsJpeg(nummer, breite, hoehe, guete) {
      return alsBild(nummer, breite, hoehe, 'image/jpeg', guete);
    },
    async zeichnen(nummer, leinwand, breite) {
      const seite = await dokument.getPage(nummer);
      const einfach = seite.getViewport({ scale: 1 });
      const dichte = Math.min(3, window.devicePixelRatio || 1);
      const ansicht = seite.getViewport({ scale: (breite / einfach.width) * dichte });
      leinwand.width = Math.round(ansicht.width);
      leinwand.height = Math.round(ansicht.height);
      await seite.render({ canvas: leinwand, viewport: ansicht }).promise;
      seite.cleanup();
    },
    freigeben() {
      void laden.destroy();
    },
  };
}
