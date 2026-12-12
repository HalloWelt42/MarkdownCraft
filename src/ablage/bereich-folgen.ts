/**
 * Zählen für die Folgenvorschau beim Löschen eines Bereichs: einmal hier für alle Ablagen. Die Ablagen liefern
 * nur die Einträge und was nur sie wissen (Ort, Mitnahme, Stand).
 */
import type { Eintrag } from './schnittstelle';
import { istSeitenDatei } from '../kern/pfade';

export interface Umfang {
  seiten: number;
  /** Dateien, die keine Seiten sind (Anhänge, Bilder). */
  dateien: number;
  ordner: number;
  /** Bytes aller Dateien. */
  groesse: number;
}

export function umfangAus(eintraege: Eintrag[]): Umfang {
  const umfang: Umfang = { seiten: 0, dateien: 0, ordner: 0, groesse: 0 };
  for (const e of eintraege) {
    if (e.art === 'ordner') {
      umfang.ordner++;
      continue;
    }
    if (istSeitenDatei(e.name)) umfang.seiten++;
    else umfang.dateien++;
    umfang.groesse += e.fassung?.groesse ?? 0;
  }
  return umfang;
}

/**
 * Stand einer Liste von Einträgen für den Abgleich zwischen Vorschau und Löschen: Pfade, Arten und Fassungen, unabhängig
 * von der Reihenfolge. Gleiche Einträge geben denselben Stand, jede Änderung einen anderen.
 */
export function standAus(eintraege: Eintrag[]): string {
  const zeilen = eintraege
    .map((e) => `${e.art}\u0000${e.pfad}\u0000${e.fassung ? `${e.fassung.geaendert}:${e.fassung.groesse}` : ''}`)
    .sort();
  let streuwert = 0x811c9dc5;
  for (const zeile of zeilen) {
    for (let i = 0; i < zeile.length; i++) {
      streuwert ^= zeile.charCodeAt(i);
      streuwert = Math.imul(streuwert, 0x01000193) >>> 0;
    }
    streuwert = Math.imul(streuwert ^ 0x0a, 0x01000193) >>> 0;
  }
  return `${zeilen.length}-${streuwert.toString(16).padStart(8, '0')}`;
}
