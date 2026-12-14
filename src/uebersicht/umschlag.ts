/**
 * Gestaltung einer Mappe der Übersicht. Eine Mappe ist ein Ordner im Bereich; wie sie im Regal steht
 * (Zweck, Farbe, Umschlag, Symbol, Regalbrett, Etikett, Papier für neue Handschrift, Archiv), steht in `umschlag.json`
 * im Ordner selbst und wandert so mit den Daten. Ein Ordner ohne diese Datei ist eine schlichte graue Mappe. Ohne DOM.
 */
import { papierAusDatei, type Papier } from '../handschrift/papier/papier';

export const UMSCHLAG_DATEI = 'umschlag.json';

export const ZWECKE = ['frei', 'schule', 'projekt', 'haushalt', 'sammlung'] as const;
export type Zweck = (typeof ZWECKE)[number];

export const ZWECK_SYMBOL: Record<Zweck, string> = {
  frei: 'fa-regular fa-folder',
  schule: 'fa-solid fa-graduation-cap',
  projekt: 'fa-solid fa-diagram-project',
  haushalt: 'fa-solid fa-house-chimney',
  sammlung: 'fa-solid fa-box-archive',
};

/** Farben der Umschläge: Kennung und Farbwert (auf hellem wie dunklem Grund gleich, wie echte Mappen). */
export const MAPPEN_FARBEN = [
  ['blau', '#2f6fd6'], ['rot', '#d6453d'], ['gelb', '#e2b21e'], ['gruen', '#3c9a5f'],
  ['orange', '#e57a2e'], ['lila', '#8a56c8'], ['tuerkis', '#1f9aa8'], ['rosa', '#d9638f'],
  ['braun', '#9a6a43'], ['grau', '#6f7782'], ['nacht', '#2d3e66'], ['oliv', '#7f8f3a'],
] as const;
export type MappenFarbe = (typeof MAPPEN_FARBEN)[number][0];

export const UMSCHLAEGE = ['glatt', 'karton', 'leinen', 'kariert', 'liniert', 'klar'] as const;
export type UmschlagArt = (typeof UMSCHLAEGE)[number];

export const MAPPEN_SYMBOLE = [
  'fa-solid fa-square-root-variable', 'fa-solid fa-book', 'fa-solid fa-language', 'fa-solid fa-leaf', 'fa-solid fa-landmark',
  'fa-solid fa-atom', 'fa-solid fa-music', 'fa-solid fa-palette', 'fa-solid fa-flask', 'fa-solid fa-earth-europe',
  'fa-solid fa-seedling', 'fa-solid fa-house-chimney', 'fa-solid fa-briefcase', 'fa-solid fa-utensils', 'fa-solid fa-heart-pulse',
  'fa-solid fa-car', 'fa-solid fa-plane', 'fa-solid fa-code', 'fa-solid fa-star', 'fa-regular fa-folder',
] as const;

export interface Umschlag {
  zweck: Zweck;
  /** Eine der `MAPPEN_FARBEN` oder ein eigener Farbwert `#rrggbb`. */
  farbe: string;
  umschlag: UmschlagArt;
  symbol: string;
  /** Regalbrett, auf dem die Mappe steht (etwa "Schule 2026/27"); leer: "Mappen". */
  regal: string;
  /** Zeilen auf dem Etikett unter dem Namen (bei Schule: Klasse, Lehrerin oder Lehrer). */
  etikett: string[];
  /** Papier neuer Handschrift in dieser Mappe; fehlt: das Papier der Einstellungen. */
  papier?: Papier;
  /** Im Archiv: steht nicht mehr im Regal, nur unter "Archiv". */
  archiv?: boolean;
}

/** Eine Mappe ohne eigene Gestaltung. */
export const UMSCHLAG_VORGABE: Umschlag = { zweck: 'frei', farbe: 'grau', umschlag: 'glatt', symbol: 'fa-regular fa-folder', regal: '', etikett: [] };

/** Farbwert eines Umschlags; Unbekanntes wird grau. */
export function farbWert(farbe: string): string {
  if (/^#[0-9a-f]{6}$/i.test(farbe)) return farbe;
  return (MAPPEN_FARBEN.find(([id]) => id === farbe) ?? MAPPEN_FARBEN[9])[1];
}

function text(w: unknown, laenge = 80): string | undefined {
  return typeof w === 'string' ? w.trim().slice(0, laenge) : undefined;
}

/** `umschlag.json` lesen; was fehlt oder unlesbar ist, gilt als Vorgabe. */
export function umschlagLesen(roh: string): Umschlag {
  let g: Record<string, unknown> = {};
  try {
    const j: unknown = JSON.parse(roh);
    if (j && typeof j === 'object' && !Array.isArray(j)) g = j as Record<string, unknown>;
  } catch {
    return { ...UMSCHLAG_VORGABE, etikett: [] };
  }
  const zweck = ZWECKE.includes(g.zweck as Zweck) ? (g.zweck as Zweck) : UMSCHLAG_VORGABE.zweck;
  const farbe = text(g.farbe, 7);
  const umschlag = UMSCHLAEGE.includes(g.umschlag as UmschlagArt) ? (g.umschlag as UmschlagArt) : UMSCHLAG_VORGABE.umschlag;
  const symbol = text(g.symbol, 60);
  const etikett = Array.isArray(g.etikett) ? g.etikett.map((e) => text(e)).filter((e): e is string => !!e).slice(0, 3) : [];
  return {
    zweck,
    farbe: farbe && (MAPPEN_FARBEN.some(([id]) => id === farbe) || /^#[0-9a-f]{6}$/i.test(farbe)) ? farbe : UMSCHLAG_VORGABE.farbe,
    umschlag,
    symbol: symbol && /^fa-(solid|regular) fa-[a-z0-9-]+$/.test(symbol) ? symbol : ZWECK_SYMBOL[zweck],
    regal: text(g.regal) ?? '',
    etikett,
    ...(g.papier !== undefined ? { papier: papierAusDatei(g.papier) } : {}),
    ...(g.archiv === true ? { archiv: true } : {}),
  };
}

/** `umschlag.json` schreiben: lesbar eingerückt, mit Zeilenende. */
export function umschlagSchreiben(u: Umschlag): string {
  const aus: Record<string, unknown> = { zweck: u.zweck, farbe: u.farbe, umschlag: u.umschlag, symbol: u.symbol, regal: u.regal, etikett: u.etikett };
  if (u.papier) aus.papier = u.papier;
  if (u.archiv) aus.archiv = true;
  return `${JSON.stringify(aus, null, 2)}\n`;
}
