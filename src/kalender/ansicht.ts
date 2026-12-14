/**
 * Was die Ansicht des Notizkalenders aus Angaben und offener Doppelseite ableitet, ohne DOM: den Tag, auf
 * den sich die Seite bezieht (für Heute, Ansichtswechsel und neue Einträge), die Ansicht (Jahr, Monat, Woche) und die
 * Daten, die das Papier zeichnet (Feiertage, markierte Tage, Geburtstage des Monats).
 */
import { eintraegeAm, tageMitEintraegen, zeitraum, type KalenderAngaben } from './angaben';
import type { BildDaten, KalenderWorte } from './bild';
import { abstand, heute as heuteVon, plus, tageImMonat, teile, type Monat, type Tag } from './datum';
import { feiertageVon, type Feiertag } from './feiertage';
import { doppelseiteDesMonats, doppelseiteFuer, type Doppelseite } from './seiten';

export const ANSICHTEN = ['jahr', 'monat', 'woche'] as const;
export type Ansicht = (typeof ANSICHTEN)[number];

/** Zu welcher Ansicht eine Doppelseite gehört (Tagesseiten zählen als Woche, Notizen und Gewohnheiten als keine). */
export function ansichtVon(d: Doppelseite): Ansicht | null {
  if (d.art === 'jahr') return 'jahr';
  if (d.art === 'monat') return 'monat';
  if (d.art === 'woche' || d.art === 'tage') return 'woche';
  return null;
}

/** Tag, auf den sich eine Doppelseite bezieht; liegt heute auf ihr, ist es heute. */
export function bezugstag(d: Doppelseite, k: Pick<KalenderAngaben, 'jahr' | 'beginn'>, heute: Tag): Tag {
  const { von, bis } = zeitraum(k);
  const drin = (t: Tag) => t >= von && t <= bis;
  if (d.art === 'woche' && d.tag) return heute >= d.tag && heute <= plus(d.tag, 6) ? heute : d.tag;
  if (d.art === 'tage' && d.tag) return heute === plus(d.tag, 1) ? heute : d.tag;
  if ((d.art === 'monat' || d.art === 'gewohnheiten') && d.monat) return heute.slice(0, 7) === d.monat ? heute : `${d.monat}-01`;
  return drin(heute) ? heute : von;
}

/** Doppelseite einer Ansicht für den Tag `tag` (Woche: die mit dem Tag; fehlt die Ansicht im Aufbau, null). */
export function doppelseiteFuerAnsicht(seiten: readonly Doppelseite[], ansicht: Ansicht, tag: Tag): Doppelseite | null {
  if (ansicht === 'jahr') return seiten.find((d) => d.art === 'jahr') ?? null;
  if (ansicht === 'monat') return doppelseiteDesMonats(seiten, tag.slice(0, 7) as Monat) ?? null;
  return doppelseiteFuer(seiten, tag) ?? null;
}

/** Hat der Aufbau des Kalenders diese Ansicht? */
export function hatAnsicht(seiten: readonly Doppelseite[], ansicht: Ansicht): boolean {
  return seiten.some((d) => ansichtVon(d) === ansicht);
}

/** Geburtstage eines Monats mit ihrem Tag in diesem Jahr, nach Tag sortiert. */
export function geburtstageIm(k: KalenderAngaben, monat: Monat): { tag: Tag; text: string }[] {
  const { jahr, monat: m } = teile(`${monat}-01`);
  const aus: { tag: Tag; text: string }[] = [];
  for (let t = 1; t <= tageImMonat(jahr, m); t++) {
    const tag = `${monat}-${String(t).padStart(2, '0')}`;
    for (const { e } of eintraegeAm(k, tag)) if (e.art === 'geburtstag') aus.push({ tag, text: e.text });
  }
  return aus;
}

/** Feiertage je Kalender, einmal gerechnet. */
const feiertagsCache = new WeakMap<KalenderAngaben, Map<Tag, Feiertag>>();

export function feiertageDes(k: KalenderAngaben): Map<Tag, Feiertag> {
  let f = feiertagsCache.get(k);
  if (!f) {
    const { von, bis } = zeitraum(k);
    f = feiertageVon(von, bis, k.land);
    feiertagsCache.set(k, f);
  }
  return f;
}

/** Was das Papier einer Doppelseite braucht. */
export function bildDaten(k: KalenderAngaben, worte: KalenderWorte, jetzt: Date = new Date()): BildDaten {
  const { von, bis } = zeitraum(k);
  return {
    worte,
    feiertage: feiertageDes(k),
    heute: heuteVon(jetzt),
    markiert: tageMitEintraegen(k, von, bis),
    geburtstage: (monat) => geburtstageIm(k, monat),
  };
}

/** Liegt der Tag im Zeitraum des Kalenders? */
export function imKalender(k: Pick<KalenderAngaben, 'jahr' | 'beginn'>, t: Tag): boolean {
  const { von, bis } = zeitraum(k);
  return abstand(von, t) >= 0 && abstand(t, bis) >= 0;
}
