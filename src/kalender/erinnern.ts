/**
 * Erinnerungen des Notizkalenders: Welche getippten Einträge jetzt dran sind. "Am Morgen" erinnert ab
 * `MORGEN` am Tag des Eintrags bis zu seinem Ende, "Eine Stunde vorher" ab einer Stunde vor der Uhrzeit bis zum Beginn.
 * Jedes Vorkommen (Eintrag und Tag) hat eine eigene Kennung, damit es genau einmal erinnert.
 */
import { faelltAuf, type Eintrag, type KalenderAngaben } from './angaben';
import { heute, type Tag } from './datum';

/** Uhrzeit der Erinnerung "Am Morgen". */
export const MORGEN = '08:00';

export interface Faellig {
  /** Eintrag und Tag: genau einmal erinnern. */
  kennung: string;
  id: string;
  eintrag: Eintrag;
  tag: Tag;
}

function zeitpunkt(t: Tag, uhr: string): number {
  const [j, mo, d] = t.split('-').map(Number);
  const [h, mi] = uhr.split(':').map(Number);
  return new Date(j, mo - 1, d, h, mi).getTime();
}

/** Zeitraum der Erinnerung an diesem Tag (Millisekunden), oder null, wenn der Eintrag hier nicht erinnert. */
export function erinnerungsfenster(e: Eintrag, t: Tag): { ab: number; bis: number } | null {
  if (!e.erinnern || !faelltAuf(e, t)) return null;
  const tagesende = zeitpunkt(t, '23:59') + 59_999;
  if (e.erinnern === 'stunde') {
    if (!e.von) return null;
    const beginn = zeitpunkt(t, e.von);
    return { ab: beginn - 60 * 60_000, bis: beginn };
  }
  const beginn = e.von ? zeitpunkt(t, e.von) : tagesende;
  const ab = zeitpunkt(t, MORGEN);
  return { ab: Math.min(ab, beginn), bis: beginn };
}

/** Einträge von heute, die jetzt erinnern und es noch nicht getan haben. */
export function faellig(k: Pick<KalenderAngaben, 'eintraege'>, jetzt: Date, schon: ReadonlySet<string>): Faellig[] {
  const t = heute(jetzt);
  const ms = jetzt.getTime();
  const aus: Faellig[] = [];
  for (const [id, e] of Object.entries(k.eintraege)) {
    const f = erinnerungsfenster(e, t);
    const kennung = `${id}@${t}`;
    if (f && f.ab <= ms && ms < f.bis && !schon.has(kennung)) aus.push({ kennung, id, eintrag: e, tag: t });
  }
  return aus.sort((a, b) => (a.eintrag.von ?? '').localeCompare(b.eintrag.von ?? ''));
}
