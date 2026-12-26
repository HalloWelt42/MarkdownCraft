/**
 * Stapel oder Heft des offenen Blatts für den PDF-Export: welche Blätter "Ganzer Stapel" und "Ganzes Heft"
 * umfassen, in der Reihenfolge, in der die Schreibseite blättert. Leicht, damit der Dialog es ohne den Satz kennt.
 */
import type { RelPfad } from '../../ablage/schnittstelle';
import { dokumente } from '../../kern/dokument.svelte';
import { stapelUmgebung } from '../handschrift/dienst';
import { hefte } from '../handschrift/hefte.svelte';

/** Nur das offene Blatt oder alle Blätter seines Stapels oder alle Seiten seines Hefts. */
export type HandschriftUmfang = 'blatt' | 'reihe';

/** Stapel oder Heft des offenen Blatts: Art, Titel und Dateien in Blätterfolge. */
export interface Reihe {
  art: 'stapel' | 'heft';
  titel: string;
  dateien: { datei: RelPfad; titel: string }[];
}

/** Stapel oder Heft, in dem das offene Blatt liegt; null bei einem losen Blatt. */
export function reiheDesOffenenBlatts(): Reihe | null {
  const dok = dokumente.zustand.aktuell;
  if (dok?.art !== 'handschrift' || !dok.pfad) return null;
  const heft = hefte.umgebung(dok.pfad);
  if (heft) return { art: 'heft', titel: heft.heft.titel, dateien: heft.seiten.map((b) => ({ datei: b.datei, titel: heft.heft.titel })) };
  const stapel = stapelUmgebung(dok.pfad);
  if (stapel) return { art: 'stapel', titel: stapel.stapel.titel, dateien: stapel.stapel.blaetter.map((b) => ({ datei: b.datei, titel: b.titel })) };
  return null;
}
