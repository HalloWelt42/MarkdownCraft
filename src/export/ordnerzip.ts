/**
 * Ordner als ZIP: liest die Dateien eines Umfangs (`kern/exportumfang.ts`) über die Ablage und schreibt sie
 * unter ihren Pfaden im ZIP hinein. Die Ablage ist für jeden Speicherort dieselbe Schnittstelle (Ordner im Browser,
 * Speicher im Browser, Sync-Dienst, App); ohne Netz liest sie, was im Gerät liegt. Eine Datei, die sich nicht lesen
 * lässt, bricht nicht ab: Sie fehlt im ZIP und steht im Ergebnis, damit die Oberfläche sie nennt. Lässt sich keine
 * Datei lesen, entsteht kein (leeres) ZIP.
 *
 * Gelesen wird ein paar Dateien voraus, geschrieben streng der Reihe nach; Fortschritt nach jeder Datei, ein Abbruch
 * greift zwischen den Dateien und in großen Dateien zwischen den Stücken.
 */
import type { Arbeitsbereich, FehlerArt } from '../ablage/schnittstelle';
import { KEINE_VERBINDUNG } from '../ablage/zentral-dienst';
import type { ExportDatei, ExportUmfang } from '../kern/exportumfang';
import { passtInZip, ZipSchreiber, ZipZuGross } from './zip';

/** Grenzen des Ablaufs; keine Nutzereinstellung, aber an einem Ort. */
export const ORDNER_ZIP_GRENZEN = {
  /** So viele Dateien liest der Ablauf voraus, während er schreibt. */
  vorauslesen: 4,
} as const;

export interface ZipStand {
  /** Geschriebene oder übersprungene Dateien. */
  fertig: number;
  gesamt: number;
  /** Gelesene Bytes bisher. */
  bytes: number;
}

export interface ZipLauf {
  signal: AbortSignal;
  fortschritt(stand: ZipStand): void;
}

export interface FehlendeDatei {
  datei: ExportDatei;
  art: FehlerArt;
  /** Ließ sich nicht lesen, weil die Verbindung zum Sync-Dienst fehlt und das Gerät die Datei nicht hat. */
  ohneNetz: boolean;
}

export interface OrdnerZip {
  /** Das ZIP; null, wenn sich keine Datei lesen ließ (ein leeres ZIP hilft niemandem). */
  zip: Blob | null;
  /** Dateien im ZIP. */
  dateien: number;
  /** Dateien des Umfangs, die sich nicht lesen ließen. */
  fehlend: FehlendeDatei[];
}

type Gelesen = { ok: true; daten: Uint8Array } | { ok: false; art: FehlerArt; ohneNetz: boolean };

function abbruch(): DOMException {
  return new DOMException('abgebrochen', 'AbortError');
}

/** Erstellt das ZIP; wirft `ZipZuGross` vorab, wenn der Umfang nicht in ein ZIP passt, und `AbortError` beim Abbruch. */
export async function ordnerZipErstellen(bereich: Pick<Arbeitsbereich, 'leseBinaer'>, umfang: ExportUmfang, lauf: ZipLauf): Promise<OrdnerZip> {
  if (!passtInZip(umfang.dateien.length, umfang.bytes)) throw new ZipZuGross();
  const schreiber = new ZipSchreiber();
  const liste = umfang.dateien;
  const fehlend: FehlendeDatei[] = [];
  const stand: ZipStand = { fertig: 0, gesamt: liste.length, bytes: 0 };
  const lesen = (d: ExportDatei): Promise<Gelesen> =>
    bereich.leseBinaer(d.pfad).then(
      (r) => (r.ok ? { ok: true, daten: r.wert.daten } : { ok: false, art: r.fehler.art, ohneNetz: r.fehler.ursache === KEINE_VERBINDUNG }),
      () => ({ ok: false, art: 'unbekannt', ohneNetz: false }),
    );
  const unterwegs: Promise<Gelesen>[] = [];
  let naechste = 0;
  const nachlegen = () => {
    while (naechste < liste.length && unterwegs.length < ORDNER_ZIP_GRENZEN.vorauslesen) unterwegs.push(lesen(liste[naechste++]));
  };
  lauf.fortschritt({ ...stand });
  for (const datei of liste) {
    if (lauf.signal.aborted) throw abbruch();
    nachlegen();
    const gelesen = await unterwegs.shift()!;
    if (lauf.signal.aborted) throw abbruch();
    if (gelesen.ok) {
      await schreiber.hinzufuegen({ name: datei.imZip, daten: gelesen.daten, geaendert: datei.geaendert }, lauf.signal);
      stand.bytes += gelesen.daten.length;
    } else fehlend.push({ datei, art: gelesen.art, ohneNetz: gelesen.ohneNetz });
    stand.fertig += 1;
    lauf.fortschritt({ ...stand });
  }
  const dateien = liste.length - fehlend.length;
  return { zip: dateien > 0 ? schreiber.abschliessen() : null, dateien, fehlend };
}
