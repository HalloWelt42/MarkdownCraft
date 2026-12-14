/**
 * Plan zum Einspielen einer Gesamtsicherung: Was kommt dazu, und wie heißt es dann? Nichts wird überschrieben
 * oder gelöscht. Gibt es einen Bereich oder ein Dokument mit derselben Kennung schon, kommt das Gesicherte als Kopie
 * mit neuer Kennung und einem Namen, der es von der vorhandenen Fassung unterscheidet.
 */
import { eindeutigerName } from '../kern/pfade';
import type { Manifest } from './format';

export interface Vorhanden {
  bereiche: { id: string; name: string }[];
  dokumente: { id: string; name: string }[];
}

export interface PlanEintrag {
  art: 'bereich' | 'dokument';
  /** Kennung in der Sicherung. */
  id: string;
  /** Name in der Sicherung. */
  name: string;
  /** Name nach dem Einspielen. */
  zielName: string;
  /** Neu oder als Kopie neben einem vorhandenen mit derselben Kennung. */
  status: 'neu' | 'kopie';
  dateien: number;
  bytes: number;
}

/**
 * Plan für alle Einträge der Sicherung; `zusatz` ist der Anhang am Namen einer Kopie (etwa "Sicherung 12.12.").
 * Namen von Kopien sind untereinander und gegen die vorhandenen eindeutig.
 */
export function einspielPlan(manifest: Manifest, vorhanden: Vorhanden, zusatz: string): PlanEintrag[] {
  const bereichIds = new Set(vorhanden.bereiche.map((b) => b.id));
  const dokumentIds = new Set(vorhanden.dokumente.map((d) => d.id));
  const bereichNamen = vorhanden.bereiche.map((b) => b.name);
  const dokumentNamen = vorhanden.dokumente.map((d) => d.name);
  const plan: PlanEintrag[] = [];
  for (const b of manifest.bereiche) {
    const kopie = bereichIds.has(b.id);
    const zielName = kopie ? eindeutigerName(`${b.name} (${zusatz})`, '', bereichNamen) : b.name;
    if (kopie) bereichNamen.push(zielName);
    plan.push({ art: 'bereich', id: b.id, name: b.name, zielName, status: kopie ? 'kopie' : 'neu', dateien: b.dateien, bytes: b.bytes });
  }
  for (const d of manifest.dokumente) {
    const kopie = dokumentIds.has(d.id);
    const punkt = d.name.lastIndexOf('.');
    const [stamm, endung] = punkt > 0 ? [d.name.slice(0, punkt), d.name.slice(punkt)] : [d.name, ''];
    const zielName = kopie ? eindeutigerName(`${stamm} (${zusatz})`, endung, dokumentNamen) : d.name;
    if (kopie) dokumentNamen.push(zielName);
    plan.push({ art: 'dokument', id: d.id, name: d.name, zielName, status: kopie ? 'kopie' : 'neu', dateien: 1, bytes: d.bytes });
  }
  return plan;
}
