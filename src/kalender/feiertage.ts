/**
 * Feiertage im Notizkalender, gerechnet statt nachgeschlagen: die bundesweiten und die der Länder nach
 * Landesrecht, dazu Tage, die man im Kalender erwartet, ohne dass sie frei sind (Heiligabend, Silvester, die Sonntage
 * zu Ostern und Pfingsten). Regional geltende Tage (etwa Mariä Himmelfahrt in Teilen Bayerns) stehen nur dort, wo sie
 * im ganzen Land gelten. Die Namen kommen aus den Texten (`T.kalender.feiertage`), hier stehen nur Kennungen.
 */
import { plus, tagAus, wochentag, type Tag } from './datum';

export const LAENDER = ['bund', 'BW', 'BY', 'BE', 'BB', 'HB', 'HH', 'HE', 'MV', 'NI', 'NW', 'RP', 'SL', 'SN', 'ST', 'SH', 'TH'] as const;
export type Land = (typeof LAENDER)[number];

export const FEIERTAGE = [
  'neujahr', 'dreikoenige', 'frauentag', 'karfreitag', 'ostersonntag', 'ostermontag', 'arbeit', 'himmelfahrt',
  'pfingstsonntag', 'pfingstmontag', 'fronleichnam', 'mariaHimmelfahrt', 'kindertag', 'einheit', 'reformation',
  'allerheiligen', 'busstag', 'heiligabend', 'weihnachten1', 'weihnachten2', 'silvester',
] as const;
export type FeiertagKennung = (typeof FEIERTAGE)[number];

export interface Feiertag {
  kennung: FeiertagKennung;
  /** Gesetzlicher Feiertag im gewählten Land (frei); sonst steht er nur leise im Kalender. */
  frei: boolean;
}

/** Ostersonntag nach der gaußschen Osterformel (gregorianisch). */
export function ostersonntag(jahr: number): Tag {
  const a = jahr % 19, b = Math.floor(jahr / 100), c = jahr % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const monat = Math.floor((h + l - 7 * m + 114) / 31);
  const tag = ((h + l - 7 * m + 114) % 31) + 1;
  return tagAus(jahr, monat, tag);
}

/** Buß- und Bettag: der Mittwoch vor dem 23. November. */
function busstag(jahr: number): Tag {
  let t = tagAus(jahr, 11, 22);
  while (wochentag(t) !== 2) t = plus(t, -1);
  return t;
}

/** Länder, in denen ein Tag gesetzlich frei ist; `true` heißt bundesweit, `false` nirgends. */
const FREI_IN: Record<FeiertagKennung, readonly Land[] | boolean> = {
  neujahr: true,
  dreikoenige: ['BW', 'BY', 'ST'],
  frauentag: ['BE', 'MV'],
  karfreitag: true,
  ostersonntag: ['BB'],
  ostermontag: true,
  arbeit: true,
  himmelfahrt: true,
  pfingstsonntag: ['BB'],
  pfingstmontag: true,
  fronleichnam: ['BW', 'BY', 'HE', 'NW', 'RP', 'SL'],
  mariaHimmelfahrt: ['SL'],
  kindertag: ['TH'],
  einheit: true,
  reformation: ['BB', 'HB', 'HH', 'MV', 'NI', 'SN', 'ST', 'SH', 'TH'],
  allerheiligen: ['BW', 'BY', 'NW', 'RP', 'SL'],
  busstag: ['SN'],
  heiligabend: false,
  weihnachten1: true,
  weihnachten2: true,
  silvester: false,
};

/** Tage, die auch ohne freien Tag im Kalender stehen (überall leise). */
const IMMER: ReadonlySet<FeiertagKennung> = new Set(['ostersonntag', 'pfingstsonntag', 'heiligabend', 'silvester']);

function datumDes(k: FeiertagKennung, jahr: number): Tag {
  const o = ostersonntag(jahr);
  switch (k) {
    case 'neujahr': return tagAus(jahr, 1, 1);
    case 'dreikoenige': return tagAus(jahr, 1, 6);
    case 'frauentag': return tagAus(jahr, 3, 8);
    case 'karfreitag': return plus(o, -2);
    case 'ostersonntag': return o;
    case 'ostermontag': return plus(o, 1);
    case 'arbeit': return tagAus(jahr, 5, 1);
    case 'himmelfahrt': return plus(o, 39);
    case 'pfingstsonntag': return plus(o, 49);
    case 'pfingstmontag': return plus(o, 50);
    case 'fronleichnam': return plus(o, 60);
    case 'mariaHimmelfahrt': return tagAus(jahr, 8, 15);
    case 'kindertag': return tagAus(jahr, 9, 20);
    case 'einheit': return tagAus(jahr, 10, 3);
    case 'reformation': return tagAus(jahr, 10, 31);
    case 'allerheiligen': return tagAus(jahr, 11, 1);
    case 'busstag': return busstag(jahr);
    case 'heiligabend': return tagAus(jahr, 12, 24);
    case 'weihnachten1': return tagAus(jahr, 12, 25);
    case 'weihnachten2': return tagAus(jahr, 12, 26);
    case 'silvester': return tagAus(jahr, 12, 31);
  }
}

function freiIn(k: FeiertagKennung, land: Land): boolean {
  const r = FREI_IN[k];
  return typeof r === 'boolean' ? r : land !== 'bund' && r.includes(land);
}

/** Feiertage eines Kalenderjahrs im Land `land`, nach Tag. */
export function feiertage(jahr: number, land: Land): Map<Tag, Feiertag> {
  const aus = new Map<Tag, Feiertag>();
  for (const k of FEIERTAGE) {
    const frei = freiIn(k, land);
    if (!frei && !IMMER.has(k)) continue;
    aus.set(datumDes(k, jahr), { kennung: k, frei });
  }
  return aus;
}

/** Feiertage aller Jahre, die ein Zeitraum berührt (etwa ein Schuljahr von August bis Juli). */
export function feiertageVon(von: Tag, bis: Tag, land: Land): Map<Tag, Feiertag> {
  const aus = new Map<Tag, Feiertag>();
  for (let j = +von.slice(0, 4); j <= +bis.slice(0, 4); j++) {
    for (const [t, f] of feiertage(j, land)) if (t >= von && t <= bis) aus.set(t, f);
  }
  return aus;
}

export function istLand(w: unknown): w is Land {
  return typeof w === 'string' && (LAENDER as readonly string[]).includes(w);
}
