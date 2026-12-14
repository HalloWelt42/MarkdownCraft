/**
 * ZIP lesen: für Gesamtsicherung und Import. Ein ZIP kommt von außen, darum entpackt es nur Einträge, die
 * der Aufrufer annimmt (`annehmen`, dort werden Namen und Pfade geprüft), und hält Grenzen ein: Ein ZIP, das sich beim
 * Entpacken aufbläht, wird abgelehnt, bevor es den Speicher füllt.
 */
import { unzip, type UnzipFileInfo } from 'fflate';

export const ZIP_LESEN_GRENZEN = {
  /** Höchstens so viele Einträge nimmt MarkdownCraft aus einem ZIP. */
  eintraege: 20_000,
  /** Höchstens so viele Bytes entpackt zusammen (die Einträge liegen danach im Speicher des Browsers). */
  entpacktBytes: 1536 * 1024 * 1024,
} as const;

/** Mehr Einträge oder Bytes, als MarkdownCraft aus einem ZIP nimmt. */
export class ZipZuGrossZumLesen extends Error {
  constructor() {
    super('ZIP zu groß');
    this.name = 'ZipZuGrossZumLesen';
  }
}

/** Kein lesbares ZIP (kaputt, verschlüsselt oder gar keins). */
export class ZipUnlesbar extends Error {
  constructor(grund?: string) {
    super(grund ?? 'ZIP unlesbar');
    this.name = 'ZipUnlesbar';
  }
}

export interface ZipInhalt {
  dateien: Map<string, Uint8Array>;
  /** Einträge, die `annehmen` abgelehnt hat (Namen wie im ZIP). */
  abgelehnt: string[];
}

/**
 * Entpackt die angenommenen Einträge. Ordnereinträge (Name endet auf `/`) zählen nicht. Wirft `ZipZuGrossZumLesen`
 * oder `ZipUnlesbar`.
 */
export function zipLesen(
  daten: Uint8Array,
  annehmen: (name: string) => boolean,
  grenzen: { eintraege: number; entpacktBytes: number } = ZIP_LESEN_GRENZEN,
): Promise<ZipInhalt> {
  return new Promise((fertig, fehler) => {
    const abgelehnt: string[] = [];
    let anzahl = 0;
    let bytes = 0;
    let zuGross = false;
    const filter = (info: UnzipFileInfo): boolean => {
      if (zuGross || info.name.endsWith('/')) return false;
      if (!annehmen(info.name)) {
        if (abgelehnt.length < grenzen.eintraege) abgelehnt.push(info.name);
        return false;
      }
      anzahl += 1;
      bytes += info.originalSize;
      if (anzahl > grenzen.eintraege || bytes > grenzen.entpacktBytes) {
        zuGross = true;
        return false;
      }
      return true;
    };
    try {
      unzip(daten, { filter }, (f, ergebnis) => {
        if (zuGross) fehler(new ZipZuGrossZumLesen());
        else if (f) fehler(new ZipUnlesbar(f.message));
        else fertig({ dateien: new Map(Object.entries(ergebnis)), abgelehnt });
      });
    } catch (f) {
      fehler(zuGross ? new ZipZuGrossZumLesen() : new ZipUnlesbar(f instanceof Error ? f.message : undefined));
    }
  });
}
