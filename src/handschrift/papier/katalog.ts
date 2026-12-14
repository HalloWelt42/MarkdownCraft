/**
 * Papiervorlagen (Entwurf Papier 02): Vorlagen, Papiersorten, Linienfarben, Oberflächen und die Regler mit
 * ihren Grenzen. Reine Daten ohne Wortlaut; die Namen stehen im Katalog der Hülle (`T.papier`).
 *
 * Maße in Millimetern der Seite: A5 ist 148 mm breit und 800 Blattpixel (`MM`), so gilt ein Maß auf jedem Format und im
 * PDF gleich. Die Zeilen der Schreibvorlagen sind höher als auf einem Block, weil man mit dem Stift auf Glas größer
 * schreibt: "Liniert" hat die Zeilenhöhe, die die Schreibseite hatte (72 Blattpixel, rund 13,3 mm), die
 * übrigen stehen im selben Verhältnis wie im Entwurf.
 */
import { VORGABEN } from '../vorgaben';

/** Blattpixel je Millimeter der Seite. */
export const MM = VORGABEN.heft.pixelJeMm;
/** Blattpixel in Millimeter, auf Hundertstel. */
export const mm = (px: number): number => Math.round((px / MM) * 100) / 100;

// ---------- Papiersorten ----------

export type Modus = 'hell' | 'dunkel';

export interface PapierSorte {
  id: string;
  /** Grund und passende Linie je Modus; `null` heißt: die Farben des Farbschemas der App. */
  hell: readonly [string, string] | null;
  dunkel: readonly [string, string] | null;
  /** Oberfläche, die zur Sorte gehört, wenn keine andere gewählt ist. */
  struktur?: Struktur;
}

/** "Wie die App" zuerst: Grund und Linien folgen dem Farbschema; so sieht ein Blatt aus wie vor. */
export const PAPIERSORTEN: readonly PapierSorte[] = [
  { id: 'app', hell: null, dunkel: null },
  { id: 'weiss', hell: ['#ffffff', '#aebfdd'], dunkel: ['#1d2025', '#46536a'] },
  { id: 'creme', hell: ['#fffaf0', '#c4d1e8'], dunkel: ['#24221e', '#4b4a44'] },
  { id: 'elfenbein', hell: ['#f7efdc', '#d2c3a1'], dunkel: ['#2a261f', '#574e3e'] },
  { id: 'umwelt', hell: ['#e7e5de', '#b6b3aa'], dunkel: ['#2a2a28', '#4d4c48'], struktur: 'rau' },
  { id: 'gelb', hell: ['#fff3b6', '#d6c36a'], dunkel: ['#38331c', '#6a6034'] },
  { id: 'mint', hell: ['#e5f4eb', '#a5cbb4'], dunkel: ['#1d2b24', '#3d5a4a'] },
  { id: 'himmel', hell: ['#e7effa', '#a6bee2'], dunkel: ['#1b2430', '#3b4f6b'] },
  { id: 'rose', hell: ['#fbebee', '#ddb0ba'], dunkel: ['#2f2226', '#62444c'] },
  { id: 'pergament', hell: ['#efdfba', '#c5a873'], dunkel: ['#352c1c', '#6a5636'], struktur: 'fein' },
  { id: 'kraft', hell: ['#c7a378', '#96714a'], dunkel: ['#3a2e22', '#6e5840'], struktur: 'fein' },
  { id: 'tafel', hell: ['#2b4236', 'rgba(255,255,255,.3)'], dunkel: ['#1f3128', 'rgba(255,255,255,.24)'] },
  { id: 'blaupause', hell: ['#1f4f8f', 'rgba(255,255,255,.4)'], dunkel: ['#173b6b', 'rgba(255,255,255,.32)'] },
  { id: 'schwarz', hell: ['#161616', '#404040'], dunkel: ['#0f0f0f', '#343434'] },
];

/** Linienfarben: "Passend" nimmt die Linie der Sorte, die übrigen gelten auf jedem Papier. */
export const LINIENTOENE: readonly { id: string; hell?: string; dunkel?: string }[] = [
  { id: 'passend' },
  { id: 'blau', hell: '#9cb4de', dunkel: '#4b6693' },
  { id: 'grau', hell: '#c0c5cd', dunkel: '#4a505a' },
  { id: 'gruen', hell: '#9ccdaf', dunkel: '#3e6550' },
  { id: 'orange', hell: '#f0b07a', dunkel: '#7d5533' },
  { id: 'rot', hell: '#e9a3a3', dunkel: '#7a4545' },
  { id: 'violett', hell: '#bcaee3', dunkel: '#56497e' },
];

export const STRUKTUREN = ['glatt', 'fein', 'rau'] as const;
export type Struktur = (typeof STRUKTUREN)[number];

// ---------- Regler ----------

export interface ZahlRegler { art: 'zahl'; min: number; max: number; schritt: number; einheit: 'mm' | 'prozent' | 'grad' | 'uhr' | 'linien' | 'stueck'; ohneBeiNull?: boolean }
export interface WahlRegler { art: 'wahl'; wahl: readonly string[] }
export interface SchalterRegler { art: 'schalter' }
export interface TonRegler { art: 'ton' }
export type Regler = ZahlRegler | WahlRegler | SchalterRegler | TonRegler;

const zahlR = (min: number, max: number, schritt: number, einheit: ZahlRegler['einheit'], ohneBeiNull = false): ZahlRegler =>
  ({ art: 'zahl', min, max, schritt, einheit, ...(ohneBeiNull ? { ohneBeiNull } : {}) });

export const REGLER = {
  abstand: zahlR(3, 34, 0.5, 'mm'),
  kopf: zahlR(0, 60, 1, 'mm'),
  randLinks: zahlR(0, 40, 1, 'mm', true),
  randRechts: zahlR(0, 40, 1, 'mm', true),
  haupt: zahlR(0, 10, 1, 'linien', true),
  anteil: zahlR(25, 50, 1, 'prozent'),
  luecke: zahlR(0, 20, 0.5, 'mm'),
  neigung: zahlR(45, 90, 1, 'grad'),
  schraeg: zahlR(3, 20, 0.5, 'mm'),
  teilung: zahlR(3, 45, 1, 'grad'),
  horizont: zahlR(15, 85, 1, 'prozent'),
  spalte: zahlR(20, 70, 1, 'mm'),
  zusammen: zahlR(20, 80, 1, 'mm'),
  von: zahlR(0, 12, 1, 'uhr'),
  bis: zahlR(14, 24, 1, 'uhr'),
  linie: zahlR(1.5, 4.5, 0.1, 'mm'),
  spalten: zahlR(1, 3, 1, 'stueck'),
  reihen: zahlR(1, 5, 1, 'stueck'),
  staerke: zahlR(0.05, 0.8, 0.05, 'mm'),
  deckkraft: zahlR(15, 100, 5, 'prozent'),
  stil: { art: 'wahl', wahl: ['voll', 'strich', 'punkt'] },
  seiten: { art: 'wahl', wahl: ['16:9', '4:3', '1:1'] },
  fluchtpunkte: { art: 'wahl', wahl: ['1', '2'] },
  ton: { art: 'ton' },
  band: { art: 'schalter' },
  datum: { art: 'schalter' },
  lochung: { art: 'schalter' },
} as const satisfies Record<string, Regler>;

export type ReglerId = keyof typeof REGLER;
export type Wert = number | string | boolean;

/** Alle Werte einer Vorlage, aufgelöst; Werte ohne Regler (`kopflinie`, `text`, `form`) legt nur die Vorlage fest. */
export interface PapierWerte {
  abstand: number; kopf: number; randLinks: number; randRechts: number; haupt: number; anteil: number; luecke: number;
  neigung: number; schraeg: number; teilung: number; horizont: number; spalte: number; zusammen: number; von: number;
  bis: number; linie: number; spalten: number; reihen: number; staerke: number; deckkraft: number;
  stil: string; seiten: string; fluchtpunkte: string; ton: string; band: boolean; datum: boolean; lochung: boolean;
  kopflinie: boolean; text: boolean; form: string;
}

/** Werte, die keine Vorlage anders setzt. */
const GRUND: PapierWerte = {
  abstand: mm(VORGABEN.blatt.zeilenhoehe), kopf: 0, randLinks: 0, randRechts: 0, haupt: 0, anteil: 34, luecke: 6,
  neigung: 75, schraeg: 6, teilung: 15, horizont: 40, spalte: 45, zusammen: 40, von: 7, bis: 21, linie: 2, spalten: 2,
  reihen: 3, staerke: 0.25, deckkraft: 100, stil: 'voll', seiten: '16:9', fluchtpunkte: '1', ton: 'passend', band: false,
  datum: false, lochung: false, kopflinie: false, text: false, form: 'telefon',
};

// ---------- Vorlagen ----------

/** Wie eine Vorlage gezeichnet wird; mehrere Vorlagen teilen eine Art und unterscheiden sich in den Werten. */
export const ARTEN = [
  'blanko', 'liniert', 'lineatur', 'schoen', 'raster', 'millimeter', 'punkte', 'iso', 'isopunkte', 'waben', 'polar',
  'flucht', 'cornell', 'aufgaben', 'tag', 'woche', 'besprechung', 'zweispaltig', 'storyboard', 'comic', 'geraete',
  'mindmap', 'noten', 'tab', 'akkorde',
] as const;
export type VorlagenArt = (typeof ARTEN)[number];

export const GRUPPEN = ['schreiben', 'rechnen', 'planen', 'gestalten', 'musik'] as const;
export type Gruppe = (typeof GRUPPEN)[number];

export interface Vorlage {
  id: string;
  gruppe: Gruppe;
  art: VorlagenArt;
  werte: Partial<PapierWerte>;
  regler: readonly ReglerId[];
}

const LINIEN: readonly ReglerId[] = ['ton', 'staerke', 'deckkraft', 'stil'];
const ZEILEN: readonly ReglerId[] = ['abstand', 'kopf', 'randLinks', 'randRechts', ...LINIEN, 'lochung'];
const LINEATUR: readonly ReglerId[] = ['abstand', 'anteil', 'luecke', 'band', 'kopf', 'randLinks', ...LINIEN, 'lochung'];
const SCHOEN: readonly ReglerId[] = ['abstand', 'anteil', 'luecke', 'neigung', 'schraeg', 'kopf', ...LINIEN];
const RASTER: readonly ReglerId[] = ['abstand', 'haupt', 'randLinks', 'kopf', ...LINIEN, 'lochung'];
const PUNKTE: readonly ReglerId[] = ['abstand', 'kopf', 'ton', 'staerke', 'deckkraft', 'lochung'];

/** Zeilenhöhe von "Liniert" (wie bisher) und der Faktor, mit dem die Zeilenmaße des Entwurfs (8 mm) umgerechnet sind. */
const Z = mm(VORGABEN.blatt.zeilenhoehe);
const zeile = (entwurfMm: number): number => Math.round(((entwurfMm * Z) / 8) * 2) / 2;
const KOPF = mm(VORGABEN.blatt.linienOben);
/** Kästchen wie bisher: halbe Zeilenhöhe. */
const KAESTCHEN = mm(VORGABEN.blatt.zeilenhoehe / 2);

const v = (id: string, gruppe: Gruppe, art: VorlagenArt, werte: Partial<PapierWerte>, regler: readonly ReglerId[]): Vorlage =>
  ({ id, gruppe, art, werte, regler });

export const VORLAGEN: readonly Vorlage[] = [
  v('blanko', 'schreiben', 'blanko', {}, ['lochung']),
  v('liniert', 'schreiben', 'liniert', { abstand: Z, kopf: KOPF }, ZEILEN),
  v('engzeilig', 'schreiben', 'liniert', { abstand: zeile(6), kopf: 12, staerke: 0.2 }, ZEILEN),
  v('weitzeilig', 'schreiben', 'liniert', { abstand: zeile(10), kopf: KOPF }, ZEILEN),
  v('schulheft', 'schreiben', 'liniert', { abstand: zeile(9), kopf: KOPF, randLinks: 20, randRechts: 12 }, ZEILEN),
  v('college', 'schreiben', 'liniert', { abstand: zeile(7), kopf: 24, randLinks: 22, kopflinie: true }, ZEILEN),
  v('brief', 'schreiben', 'liniert', { abstand: zeile(9), kopf: 48, randLinks: 20, randRechts: 15, datum: true, stil: 'punkt' }, [...ZEILEN, 'datum']),
  v('lineatur1', 'schreiben', 'lineatur', { abstand: zeile(16), anteil: 34, luecke: 8, band: true, kopf: 12 }, LINEATUR),
  v('lineatur2', 'schreiben', 'lineatur', { abstand: zeile(12), anteil: 34, luecke: 6, band: true, kopf: 12 }, LINEATUR),
  v('lineatur3', 'schreiben', 'lineatur', { abstand: zeile(9), anteil: 40, luecke: 5, kopf: 12 }, LINEATUR),
  v('schoenschrift', 'schreiben', 'schoen', { abstand: zeile(12), anteil: 36, luecke: 6, neigung: 75, schraeg: 6, kopf: 10 }, SCHOEN),
  v('kalligrafie', 'schreiben', 'schoen', { abstand: zeile(18), anteil: 28, luecke: 8, neigung: 55, schraeg: 8, kopf: 10, ton: 'grau' }, SCHOEN),

  v('kariert', 'rechnen', 'raster', { abstand: KAESTCHEN }, RASTER),
  v('kariertfein', 'rechnen', 'raster', { abstand: 5 }, RASTER),
  v('rechenheft', 'rechnen', 'raster', { abstand: KAESTCHEN, randLinks: 20 }, RASTER),
  v('ingenieur', 'rechnen', 'raster', { abstand: 5, haupt: 5, ton: 'gruen', staerke: 0.2 }, RASTER),
  v('millimeter', 'rechnen', 'millimeter', { haupt: 10, ton: 'orange', staerke: 0.2 }, ['haupt', ...LINIEN]),
  v('punkte', 'rechnen', 'punkte', { abstand: KAESTCHEN, staerke: 0.3 }, PUNKTE),
  v('punktefein', 'rechnen', 'punkte', { abstand: 4, staerke: 0.2 }, PUNKTE),
  v('iso', 'rechnen', 'iso', { abstand: 6, staerke: 0.2 }, ['abstand', ...LINIEN]),
  v('isopunkte', 'rechnen', 'isopunkte', { abstand: 6, staerke: 0.3 }, ['abstand', 'ton', 'staerke', 'deckkraft']),
  v('waben', 'rechnen', 'waben', { abstand: 8, staerke: 0.2 }, ['abstand', ...LINIEN]),
  v('polar', 'rechnen', 'polar', { abstand: 8, teilung: 15, staerke: 0.2 }, ['abstand', 'teilung', ...LINIEN]),
  v('flucht1', 'rechnen', 'flucht', { fluchtpunkte: '1', teilung: 6, horizont: 40, staerke: 0.15 }, ['fluchtpunkte', 'teilung', 'horizont', ...LINIEN]),
  v('flucht2', 'rechnen', 'flucht', { fluchtpunkte: '2', teilung: 5, horizont: 45, staerke: 0.15 }, ['fluchtpunkte', 'teilung', 'horizont', ...LINIEN]),

  v('cornell', 'planen', 'cornell', { abstand: Z, kopf: 20, spalte: 45, zusammen: 40 }, ['abstand', 'kopf', 'spalte', 'zusammen', ...LINIEN]),
  v('aufgaben', 'planen', 'aufgaben', { abstand: zeile(9), kopf: 20 }, ['abstand', 'kopf', ...LINIEN]),
  v('tag', 'planen', 'tag', { von: 7, bis: 21, kopf: 22 }, ['von', 'bis', 'kopf', ...LINIEN]),
  v('woche', 'planen', 'woche', { abstand: zeile(7), kopf: 12 }, ['abstand', 'kopf', ...LINIEN]),
  v('besprechung', 'planen', 'besprechung', { abstand: Z }, ['abstand', ...LINIEN]),
  v('zweispaltig', 'planen', 'zweispaltig', { abstand: Z, kopf: 18 }, ['abstand', 'kopf', ...LINIEN]),

  v('storyboard', 'gestalten', 'storyboard', { spalten: 2, reihen: 3, seiten: '16:9', staerke: 0.3 }, ['spalten', 'reihen', 'seiten', ...LINIEN]),
  v('comic', 'gestalten', 'comic', { luecke: 4, staerke: 0.45 }, ['luecke', ...LINIEN]),
  v('telefon', 'gestalten', 'geraete', { form: 'telefon', staerke: 0.35 }, LINIEN),
  v('tablet', 'gestalten', 'geraete', { form: 'tablet', staerke: 0.35 }, LINIEN),
  v('mindmap', 'gestalten', 'mindmap', { abstand: 6, staerke: 0.3 }, ['abstand', ...LINIEN]),

  v('noten', 'musik', 'noten', { linie: 2.5, abstand: 20, kopf: 15, staerke: 0.2, ton: 'grau' }, ['linie', 'abstand', 'kopf', ...LINIEN]),
  v('lied', 'musik', 'noten', { linie: 2.2, abstand: 30, kopf: 15, text: true, staerke: 0.2, ton: 'grau' }, ['linie', 'abstand', 'kopf', ...LINIEN]),
  v('tabulatur', 'musik', 'tab', { linie: 3, abstand: 30, kopf: 15, staerke: 0.2, ton: 'grau' }, ['linie', 'abstand', 'kopf', ...LINIEN]),
  v('akkorde', 'musik', 'akkorde', { staerke: 0.25, ton: 'grau' }, LINIEN),
];

export const VORLAGE_VORGABE = 'liniert';

export function vorlageVon(id: string): Vorlage {
  return VORLAGEN.find((x) => x.id === id) ?? (VORLAGEN.find((x) => x.id === VORLAGE_VORGABE) as Vorlage);
}

/** Werte einer Vorlage mit Abweichungen, jede Zahl in ihren Grenzen, jede Wahl aus ihrer Liste. */
export function werteVon(vorlage: Vorlage, abweichung: Partial<PapierWerte> = {}): PapierWerte {
  const w = { ...GRUND, ...vorlage.werte } as PapierWerte;
  for (const [schluessel, wert] of Object.entries(abweichung) as [keyof PapierWerte, Wert][]) {
    const gilt = wertPruefen(schluessel, wert);
    if (gilt !== undefined) (w as unknown as Record<string, Wert>)[schluessel] = gilt;
  }
  return w;
}

/** Ein Wert aus einer Datei oder Einstellung, geprüft: `undefined`, wenn er nicht passt. */
export function wertPruefen(schluessel: string, wert: unknown): Wert | undefined {
  const r = (REGLER as Record<string, Regler>)[schluessel];
  if (!r) return undefined;
  if (r.art === 'zahl') {
    const n = typeof wert === 'string' ? Number(wert) : wert;
    return typeof n === 'number' && Number.isFinite(n) ? Math.min(r.max, Math.max(r.min, n)) : undefined;
  }
  if (r.art === 'wahl') return typeof wert === 'string' && r.wahl.includes(wert) ? wert : undefined;
  if (r.art === 'schalter') return typeof wert === 'boolean' ? wert : undefined;
  return typeof wert === 'string' && LINIENTOENE.some((t) => t.id === wert) ? wert : undefined;
}

/**
 * Gliederung nach Gebrauch (Fassung 02): Favoriten zuerst und vorbelegt, dann oft Genutztes, dann Weiteres, Spezielles
 * am Ende. Jede Vorlage steht in genau einer Stufe; als Favorit erscheint sie zusätzlich oben.
 */
export const FAVORITEN_VORGABE: readonly string[] = ['liniert', 'blanko', 'kariert'];
export const STUFEN: readonly { id: 'oft' | 'weitere' | 'speziell'; vorlagen: readonly string[] }[] = [
  { id: 'oft', vorlagen: ['liniert', 'blanko', 'kariert', 'schulheft', 'punkte', 'engzeilig', 'weitzeilig', 'kariertfein', 'college', 'rechenheft'] },
  { id: 'weitere', vorlagen: ['cornell', 'aufgaben', 'zweispaltig', 'tag', 'woche', 'besprechung', 'brief', 'lineatur1', 'lineatur2', 'lineatur3', 'millimeter', 'ingenieur', 'punktefein'] },
  { id: 'speziell', vorlagen: ['schoenschrift', 'kalligrafie', 'iso', 'isopunkte', 'waben', 'polar', 'flucht1', 'flucht2', 'storyboard', 'comic', 'telefon', 'tablet', 'mindmap', 'noten', 'lied', 'tabulatur', 'akkorde'] },
];

/** Vorlagen mit gleich hohen Schreibzeilen ab dem Kopf: Daran richten sich Lineal, Einfügen und Sprung zur Stelle. */
const MIT_ZEILENRASTER = new Set<VorlagenArt>(['liniert', 'cornell', 'aufgaben', 'zweispaltig']);
/** Vorlagen mit Kästchen oder Punkten im Abstand `abstand`, ab dem Kopf. */
const MIT_KAESTCHEN = new Set<VorlagenArt>(['raster', 'punkte']);

/**
 * Vorlagen, die als ein durchgehendes Muster über alle Seiten eines Blatts laufen (wie bis jedes Papier):
 * Linien, Kästchen und Punkte liegen auf Seite 2 dort, wo sie auf einem endlosen Blatt lägen, also unter schon
 * geschriebener Schrift. Die übrigen Vorlagen gliedern eine Seite (Spalten, Felder, Tage) und stehen auf jeder Seite neu.
 */
const FORTLAUFEND = new Set<VorlagenArt>(['blanko', 'liniert', 'lineatur', 'schoen', 'raster', 'millimeter', 'punkte', 'iso', 'isopunkte', 'waben']);

export function fortlaufend(vorlage: Vorlage): boolean {
  return FORTLAUFEND.has(vorlage.art);
}

export interface ZeilenRaster {
  /** Oberkante der ersten Linie, ab dem Blatt oben (fortlaufend) oder ab jeder Seite oben. */
  erste: number;
  hoehe: number;
  /** Das Raster beginnt auf jeder Seite neu. */
  jeSeite: boolean;
}

/** Zeilenraster in Blattpixeln. Ohne eigenes Raster gilt die Zeilenhöhe von "Liniert", ab dem oberen Rand. */
export function zeilenRasterVon(vorlage: Vorlage, w: PapierWerte): ZeilenRaster {
  const jeSeite = !fortlaufend(vorlage);
  if (MIT_ZEILENRASTER.has(vorlage.art)) return { erste: w.kopf * MM, hoehe: w.abstand * MM, jeSeite };
  if (MIT_KAESTCHEN.has(vorlage.art)) return { erste: w.kopf * MM, hoehe: w.abstand * MM * 2, jeSeite };
  return { erste: 0, hoehe: VORGABEN.blatt.zeilenhoehe, jeSeite };
}
