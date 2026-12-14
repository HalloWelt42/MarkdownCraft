/**
 * Doppelseiten des Notizkalenders: Ihre Folge ergibt sich allein aus dem Aufbau in `kalender.json`, wie in
 * einem gedruckten Kalender. Jede Doppelseite hat einen festen Schlüssel aus ihrem Inhalt (etwa `woche-2027-01-04` für
 * die Woche ab Montag, dem 4. Januar). Er ist der Name ihrer Handschrift im Ordner: Ändert sich der Aufbau, bleibt das
 * Geschriebene bei seiner Woche.
 *
 * Folge: Jahresübersicht, dann je Monat die Monatsseite, die Gewohnheiten und die Wochen (oder Tage), am Ende die
 * Notizseiten. Eine Woche gehört zum Monat ihres Donnerstags (wie die Kalenderwoche).
 */
import { HANDSCHRIFT_ENDUNG } from '../kern/pfade';
import { monatVon, montagDer, plus, type Monat, type Tag } from './datum';
import { monateVon, zeitraum, type KalenderAngaben } from './angaben';

export const DOPPELSEITEN_ARTEN = ['jahr', 'monat', 'gewohnheiten', 'woche', 'tage', 'notizen'] as const;
export type DoppelseitenArt = (typeof DOPPELSEITEN_ARTEN)[number];

export interface Doppelseite {
  schluessel: string;
  art: DoppelseitenArt;
  /** Monat der Seite (Monat, Gewohnheiten, Woche, Tage). */
  monat?: Monat;
  /** Woche: ihr Montag. Tage: der Tag der linken Seite (rechts der nächste). */
  tag?: Tag;
  /** Notizen: Nummer der Doppelseite (ab 1). */
  nummer?: number;
  /** Seitenzahlen links und rechts. */
  seiten: [number, number];
}

type Aufbau = Pick<KalenderAngaben, 'jahr' | 'beginn' | 'aufbau' | 'jahresuebersicht' | 'monatsseiten' | 'gewohnheiten' | 'notizseiten'>;

/** Alle Doppelseiten in ihrer Folge. */
export function doppelseiten(k: Aufbau): Doppelseite[] {
  const { von, bis } = zeitraum(k);
  const monate = monateVon(k);
  const roh: Omit<Doppelseite, 'seiten'>[] = [];
  const imZeitraum = (m: Monat) => (m < monatVon(von) ? monate[0] : m > monatVon(bis) ? monate[monate.length - 1] : m);

  // Wochen und Tage nach Monat, damit sie hinter der Monatsseite stehen.
  const wochenJe = new Map<Monat, Tag[]>();
  if (k.aufbau === 'woche') {
    for (let mo = montagDer(von); mo <= bis; mo = plus(mo, 7)) {
      const m = imZeitraum(monatVon(plus(mo, 3)));
      wochenJe.set(m, [...(wochenJe.get(m) ?? []), mo]);
    }
  }
  const tageJe = new Map<Monat, Tag[]>();
  if (k.aufbau === 'tag') {
    for (let t = von; t <= bis; t = plus(t, 2)) tageJe.set(monatVon(t), [...(tageJe.get(monatVon(t)) ?? []), t]);
  }

  if (k.jahresuebersicht || k.aufbau === 'jahr') roh.push({ schluessel: 'jahr', art: 'jahr' });
  if (k.aufbau !== 'jahr') {
    for (const m of monate) {
      if (k.monatsseiten || k.aufbau === 'monat') roh.push({ schluessel: `monat-${m}`, art: 'monat', monat: m });
      if (k.gewohnheiten) roh.push({ schluessel: `gewohnheiten-${m}`, art: 'gewohnheiten', monat: m });
      for (const t of wochenJe.get(m) ?? []) roh.push({ schluessel: `woche-${t}`, art: 'woche', monat: m, tag: t });
      for (const t of tageJe.get(m) ?? []) roh.push({ schluessel: `tage-${t}`, art: 'tage', monat: m, tag: t });
    }
  }
  for (let n = 1; n <= Math.floor(k.notizseiten / 2); n++) roh.push({ schluessel: `notizen-${String(n).padStart(2, '0')}`, art: 'notizen', nummer: n });
  return roh.map((d, i) => ({ ...d, seiten: [2 * i + 1, 2 * i + 2] }));
}

/** Dateiname der Handschrift einer Doppelseite. */
export function seitenDatei(schluessel: string): string {
  return `${schluessel}${HANDSCHRIFT_ENDUNG}`;
}

/** Schlüssel aus einem Dateinamen; kein Schlüssel, wenn die Datei keine Doppelseite ist. */
export function schluesselAus(datei: string): string | undefined {
  const name = datei.split('/').pop() ?? '';
  if (!name.toLowerCase().endsWith(HANDSCHRIFT_ENDUNG)) return undefined;
  const s = name.slice(0, -HANDSCHRIFT_ENDUNG.length);
  return /^(jahr|monat-\d{4}-\d{2}|gewohnheiten-\d{4}-\d{2}|woche-\d{4}-\d{2}-\d{2}|tage-\d{4}-\d{2}-\d{2}|notizen-\d{2,})$/.test(s) ? s : undefined;
}

/** Doppelseite, auf der der Tag `t` steht (Woche, Tage oder Monat, je nach Aufbau); außerhalb: die erste oder letzte. */
export function doppelseiteFuer(seiten: readonly Doppelseite[], t: Tag): Doppelseite | undefined {
  const tage = seiten.filter((d) => d.art === 'woche' || d.art === 'tage');
  if (tage.length) {
    const breite = tage[0].art === 'woche' ? 6 : 1;
    const treffer = tage.find((d) => d.tag! <= t && t <= plus(d.tag!, breite));
    if (treffer) return treffer;
    return t < tage[0].tag! ? tage[0] : tage[tage.length - 1];
  }
  const monat = seiten.find((d) => d.art === 'monat' && d.monat === monatVon(t));
  return monat ?? seiten.find((d) => d.art === 'monat') ?? seiten[0];
}

/** Doppelseite eines Monats für die Laschen: die Monatsseite, sonst die erste Seite des Monats. */
export function doppelseiteDesMonats(seiten: readonly Doppelseite[], m: Monat): Doppelseite | undefined {
  return seiten.find((d) => d.monat === m);
}
