/**
 * Die Oberfläche der Malfläche als Daten: Bausteine, die vier Zonen, in denen sie stehen, und fertige
 * Arbeitsplätze. Namen der Bausteine stehen in den Texten unter `malerei.bausteine.<id>`.
 */
import { neueKennung } from '../handschrift/modell';

export const ZONEN = ['oben', 'links', 'rechts', 'unten'] as const;
export type Zone = (typeof ZONEN)[number];

export const BAUSTEIN_GRUPPEN = ['werkzeuge', 'konstruktion', 'finger', 'farbe', 'regler', 'ebenen', 'bearbeiten', 'ansicht', 'blatt', 'abstand'] as const;
export type BausteinGruppe = (typeof BAUSTEIN_GRUPPEN)[number];

/** Taste: tut etwas oder öffnet ein Feld. Regler und Streifen brauchen mehr Platz. Lücke dehnt sich aus. */
export type BausteinArt = 'taste' | 'regler' | 'streifen' | 'luecke' | 'trenner';

export interface Baustein {
  gruppe: BausteinGruppe;
  art: BausteinArt;
  /** Font-Awesome-Klasse. */
  symbol: string;
}

type MitArt<A extends BausteinArt> = Baustein & { art: A };
const taste = (gruppe: BausteinGruppe, symbol: string): MitArt<'taste'> => ({ gruppe, art: 'taste', symbol: `fa-solid ${symbol}` });
const regler = (symbol: string): MitArt<'regler'> => ({ gruppe: 'regler', art: 'regler', symbol: `fa-solid ${symbol}` });
const streifen = (gruppe: BausteinGruppe, symbol: string): MitArt<'streifen'> => ({ gruppe, art: 'streifen', symbol: `fa-solid ${symbol}` });

export const BAUSTEINE = {
  // Werkzeuge
  pinsel: taste('werkzeuge', 'fa-paintbrush'),
  wischen: taste('werkzeuge', 'fa-hand-point-up'),
  radieren: taste('werkzeuge', 'fa-eraser'),
  fuellen: taste('werkzeuge', 'fa-fill-drip'),
  pipette: taste('werkzeuge', 'fa-eye-dropper'),
  auswahl: taste('werkzeuge', 'fa-draw-polygon'),
  verschieben: taste('werkzeuge', 'fa-up-down-left-right'),
  hand: taste('werkzeuge', 'fa-hand'),
  studio: taste('werkzeuge', 'fa-sliders'),
  lieblinge: streifen('werkzeuge', 'fa-star'),
  // Konstruktion
  konstruktion: taste('konstruktion', 'fa-compass-drafting'),
  kWaehlen: taste('konstruktion', 'fa-arrow-pointer'),
  kLinie: taste('konstruktion', 'fa-slash'),
  kZug: taste('konstruktion', 'fa-share-nodes'),
  kRechteck: { gruppe: 'konstruktion', art: 'taste', symbol: 'fa-regular fa-square' },
  kKreis: { gruppe: 'konstruktion', art: 'taste', symbol: 'fa-regular fa-circle' },
  kEllipse: { gruppe: 'konstruktion', art: 'taste', symbol: 'fa-regular fa-circle mal-flach' },
  kVieleck: { gruppe: 'konstruktion', art: 'taste', symbol: 'fa-solid fa-draw-polygon' },
  kBogen: taste('konstruktion', 'fa-bezier-curve'),
  kKurve: taste('konstruktion', 'fa-signature'),
  kText: taste('konstruktion', 'fa-font'),
  kMass: taste('konstruktion', 'fa-ruler-horizontal'),
  kFuellen: taste('konstruktion', 'fa-fill'),
  einrasten: taste('konstruktion', 'fa-magnet'),
  objekt: taste('konstruktion', 'fa-pen-ruler'),
  schrift: taste('konstruktion', 'fa-text-height'),
  messen: taste('konstruktion', 'fa-ruler'),
  vorlagen: taste('konstruktion', 'fa-stamp'),
  // Finger
  finger: taste('finger', 'fa-hand-pointer'),
  fingerWischen: taste('finger', 'fa-hand-sparkles'),
  fingerMalen: taste('finger', 'fa-hand-dots'),
  // Farbe
  farbe: taste('farbe', 'fa-palette'),
  farbtausch: taste('farbe', 'fa-right-left'),
  mischpalette: taste('farbe', 'fa-droplet'),
  zuletzt: streifen('farbe', 'fa-clock-rotate-left'),
  palette: streifen('farbe', 'fa-swatchbook'),
  // Regler
  groesse: regler('fa-circle'),
  deckkraft: regler('fa-circle-half-stroke'),
  fluss: regler('fa-water'),
  glaettung: regler('fa-wave-square'),
  fingerGroesse: regler('fa-hand-pointer'),
  fingerStaerke: regler('fa-hand-sparkles'),
  farbton: regler('fa-rainbow'),
  // Ebenen
  ebenen: taste('ebenen', 'fa-layer-group'),
  ebeneNeu: taste('ebenen', 'fa-plus'),
  ebeneHoch: taste('ebenen', 'fa-angles-up'),
  ebeneRunter: taste('ebenen', 'fa-angles-down'),
  maske: taste('ebenen', 'fa-mask'),
  alphaSperre: taste('ebenen', 'fa-lock'),
  ebeneLeeren: taste('ebenen', 'fa-broom'),
  // Bearbeiten
  zurueck: taste('bearbeiten', 'fa-rotate-left'),
  vor: taste('bearbeiten', 'fa-rotate-right'),
  kopieren: taste('bearbeiten', 'fa-copy'),
  einfuegen: taste('bearbeiten', 'fa-paste'),
  auswahlWeg: taste('bearbeiten', 'fa-object-ungroup'),
  auswahlUmkehren: taste('bearbeiten', 'fa-circle-half-stroke'),
  anpassen: taste('bearbeiten', 'fa-wand-magic-sparkles'),
  bildEinfuegen: taste('bearbeiten', 'fa-image'),
  sammlung: taste('bearbeiten', 'fa-images'),
  // Ansicht
  ansicht: taste('ansicht', 'fa-magnifying-glass'),
  einpassen: taste('ansicht', 'fa-expand'),
  ansichtFest: taste('ansicht', 'fa-anchor'),
  zoomRein: taste('ansicht', 'fa-magnifying-glass-plus'),
  zoomRaus: taste('ansicht', 'fa-magnifying-glass-minus'),
  spiegeln: taste('ansicht', 'fa-left-right'),
  aufrecht: taste('ansicht', 'fa-compass'),
  allesAus: taste('ansicht', 'fa-eye-slash'),
  symmetrie: taste('ansicht', 'fa-snowflake'),
  raster: taste('ansicht', 'fa-border-all'),
  hilfslinien: taste('ansicht', 'fa-ruler-combined'),
  referenz: taste('ansicht', 'fa-image-portrait'),
  formHalten: taste('ansicht', 'fa-shapes'),
  // Blatt
  schliessen: taste('blatt', 'fa-chevron-left'),
  blatt: taste('blatt', 'fa-crop-simple'),
  bildname: taste('blatt', 'fa-tag'),
  ausgeben: taste('blatt', 'fa-arrow-up-from-bracket'),
  hilfe: taste('blatt', 'fa-circle-question'),
  schnellmenue: taste('blatt', 'fa-circle-dot'),
  arbeitsplatz: taste('blatt', 'fa-puzzle-piece'),
  // Abstand
  luecke: { gruppe: 'abstand', art: 'luecke', symbol: 'fa-solid fa-arrows-left-right' },
  trenner: { gruppe: 'abstand', art: 'trenner', symbol: 'fa-solid fa-grip-lines-vertical' },
} as const satisfies Record<string, Baustein>;

export type BausteinId = keyof typeof BAUSTEINE;
export const BAUSTEIN_IDS = Object.keys(BAUSTEINE) as BausteinId[];
export const istBaustein = (w: unknown): w is BausteinId => typeof w === 'string' && Object.hasOwn(BAUSTEINE, w);
/** Lücke und Trenner dürfen mehrfach stehen, alles andere einmal je Arbeitsplatz. */
export const mehrfach = (id: BausteinId): boolean => BAUSTEINE[id].gruppe === 'abstand';

/** Seite der Tasten in Pixeln, zugleich die Höhe der Zeilen in den Feldern. */
export const TASTENGROESSEN = { klein: 28, mittel: 34, gross: 44 } as const;
export type Tastengroesse = keyof typeof TASTENGROESSEN;

export type Zonen = Record<Zone, BausteinId[]>;
export interface Arbeitsplatz {
  id: string;
  /** Eigener Name; eingebaute Arbeitsplätze heißen nach den Texten. */
  name?: string;
  zonen: Zonen;
  tasten: Tastengroesse;
  /** Leisten blenden sich aus, solange gemalt wird. */
  ausblenden: boolean;
  /** Deckkraft der Leisten. */
  deckkraft: number;
}

const platz = (id: string, zonen: Partial<Zonen>, rest: Partial<Arbeitsplatz> = {}): Arbeitsplatz =>
  ({ id, zonen: { oben: [], links: [], rechts: [], unten: [], ...zonen }, tasten: 'mittel', ausblenden: true, deckkraft: 0.96, ...rest });

const STANDARD: Partial<Zonen> = {
  oben: ['schliessen', 'zurueck', 'vor', 'trenner', 'kopieren', 'einfuegen', 'bildEinfuegen', 'sammlung', 'vorlagen', 'anpassen', 'trenner', 'symmetrie', 'raster', 'referenz', 'luecke', 'ansicht', 'finger', 'studio', 'mischpalette', 'farbe', 'ebenen', 'maske', 'trenner', 'blatt', 'bildname', 'ausgeben', 'arbeitsplatz', 'hilfe'],
  links: ['pinsel', 'wischen', 'radieren', 'fuellen', 'pipette', 'auswahl', 'verschieben', 'kText', 'konstruktion', 'messen', 'trenner', 'groesse', 'deckkraft'],
};

export const ARBEITSPLAETZE: readonly Arbeitsplatz[] = [
  platz('standard', STANDARD),
  platz('minimal', { oben: ['schliessen', 'luecke', 'ansicht', 'arbeitsplatz', 'hilfe'], unten: ['luecke', 'zurueck', 'pinsel', 'wischen', 'radieren', 'farbe', 'ebenen', 'luecke'] }),
  platz('skizze', {
    oben: ['schliessen', 'zurueck', 'vor', 'luecke', 'spiegeln', 'raster', 'ebenen', 'ansicht', 'arbeitsplatz', 'hilfe'],
    unten: ['luecke', 'lieblinge', 'radieren', 'trenner', 'groesse', 'trenner', 'zuletzt', 'farbe', 'luecke'],
  }),
  platz('malen', {
    oben: ['schliessen', 'zurueck', 'vor', 'trenner', 'lieblinge', 'luecke', 'anpassen', 'symmetrie', 'referenz', 'trenner', 'ansicht', 'finger', 'studio', 'mischpalette', 'ebenen', 'trenner', 'ausgeben', 'arbeitsplatz', 'hilfe'],
    links: ['pinsel', 'wischen', 'radieren', 'fuellen', 'pipette', 'auswahl', 'verschieben', 'trenner', 'groesse', 'deckkraft'],
    rechts: ['farbe', 'farbtausch', 'palette'],
  }),
  platz('linkshand', { oben: [...(STANDARD.oben ?? [])], rechts: [...(STANDARD.links ?? [])] }),
  // Zum Konstruieren: Formen links, Maße und Einrasten in Sicht. Die Leiste unten zeigt die Zahlen dazu.
  platz('konstruktion', {
    oben: ['schliessen', 'zurueck', 'vor', 'trenner', 'kopieren', 'einfuegen', 'vorlagen', 'luecke', 'pinsel', 'radieren', 'trenner', 'ansicht', 'ansichtFest', 'raster', 'einrasten', 'objekt', 'ebenen', 'maske', 'farbe', 'ausgeben', 'arbeitsplatz', 'hilfe'],
    links: ['kWaehlen', 'kLinie', 'kZug', 'kRechteck', 'kKreis', 'kEllipse', 'kVieleck', 'kBogen', 'kKurve', 'kText', 'trenner', 'kMass', 'messen', 'kFuellen'],
  }, { ausblenden: false }),
  // Für Maus und Tastatur: alle Werkzeuge in Sicht, nichts tritt beim Malen zurück. Farbe und Ebenen docken rechts an.
  platz('rechner', {
    oben: ['schliessen', 'zurueck', 'vor', 'trenner', 'groesse', 'deckkraft', 'glaettung', 'trenner', 'lieblinge', 'luecke', 'bildEinfuegen', 'sammlung', 'vorlagen', 'anpassen', 'symmetrie', 'raster', 'referenz', 'spiegeln', 'trenner', 'ansicht', 'einpassen', 'ansichtFest', 'blatt', 'bildname', 'ausgeben', 'arbeitsplatz', 'hilfe'],
    links: ['pinsel', 'wischen', 'radieren', 'fuellen', 'pipette', 'trenner', 'auswahl', 'verschieben', 'hand', 'trenner', 'kText', 'konstruktion', 'messen', 'trenner', 'studio', 'mischpalette', 'farbe', 'farbtausch', 'ebenen', 'maske'],
  }, { tasten: 'klein', ausblenden: false, deckkraft: 1 }),
  platz('alles', {
    oben: ['schliessen', 'zurueck', 'vor', 'trenner', 'kopieren', 'einfuegen', 'auswahlWeg', 'auswahlUmkehren', 'anpassen', 'bildEinfuegen', 'sammlung', 'luecke', 'symmetrie', 'raster', 'referenz', 'spiegeln', 'ansicht', 'einpassen', 'ansichtFest', 'trenner', 'blatt', 'bildname', 'ausgeben', 'arbeitsplatz', 'hilfe'],
    links: ['pinsel', 'wischen', 'radieren', 'fuellen', 'auswahl', 'verschieben', 'pipette', 'kText', 'konstruktion', 'trenner', 'groesse', 'deckkraft'],
    rechts: ['farbe', 'farbtausch', 'mischpalette', 'ebenen', 'ebeneNeu', 'alphaSperre', 'trenner', 'finger', 'fingerWischen', 'studio'],
    unten: ['luecke', 'lieblinge', 'trenner', 'glaettung', 'trenner', 'zuletzt', 'luecke'],
  }, { tasten: 'klein' }),
];

/** Tasten, die im Schnellmenü stehen können: alles außer Reglern, Streifen und Abständen. */
export const SCHNELL_MOEGLICH = BAUSTEIN_IDS.filter((id) => BAUSTEINE[id].art === 'taste' && id !== 'schnellmenue');
export const SCHNELL_PLAETZE = 8;
export const SCHNELL_VORGABE: BausteinId[] = ['pinsel', 'farbtausch', 'wischen', 'ebeneNeu', 'radieren', 'spiegeln', 'pipette', 'einpassen'];

/** Eine Zonenliste ohne Unbekanntes und Doppeltes. */
function zonenLesen(roh: unknown): Zonen {
  const o = (roh && typeof roh === 'object' ? roh : {}) as Record<string, unknown>;
  const gesehen = new Set<BausteinId>();
  const lesen = (w: unknown) => (Array.isArray(w) ? w : []).filter((id): id is BausteinId => {
    if (!istBaustein(id) || (!mehrfach(id) && gesehen.has(id))) return false;
    gesehen.add(id);
    return true;
  });
  return { oben: lesen(o.oben), links: lesen(o.links), rechts: lesen(o.rechts), unten: lesen(o.unten) };
}

export function arbeitsplatzLesen(roh: unknown): Arbeitsplatz | null {
  if (!roh || typeof roh !== 'object') return null;
  const o = roh as Record<string, unknown>;
  if (typeof o.id !== 'string' || !o.id) return null;
  return {
    id: o.id,
    ...(typeof o.name === 'string' && o.name.trim() ? { name: o.name.trim().slice(0, 60) } : {}),
    zonen: zonenLesen(o.zonen),
    tasten: typeof o.tasten === 'string' && Object.hasOwn(TASTENGROESSEN, o.tasten) ? (o.tasten as Tastengroesse) : 'mittel',
    ausblenden: o.ausblenden !== false,
    deckkraft: typeof o.deckkraft === 'number' && Number.isFinite(o.deckkraft) ? Math.min(1, Math.max(0.3, o.deckkraft)) : 0.96,
  };
}

/** Wie ein eingebauter, aber mit den Änderungen des Nutzers, sonst wie mitgeliefert. */
export function arbeitsplatzFinden(id: string, eigene: readonly Arbeitsplatz[]): Arbeitsplatz {
  return eigene.find((a) => a.id === id) ?? ARBEITSPLAETZE.find((a) => a.id === id) ?? ARBEITSPLAETZE[0];
}
export const istMitgeliefert = (id: string): boolean => ARBEITSPLAETZE.some((a) => a.id === id);

export const arbeitsplatzKopie = (a: Arbeitsplatz, name: string): Arbeitsplatz => ({ ...structuredClone(a), id: neueKennung('platz'), name });

/**
 * Setzt `id` in `zone` an die Stelle `index`. Steht der Baustein schon irgendwo (`von`), zieht er um. Ohne den
 * Baustein `arbeitsplatz` käme niemand mehr zum Anordnen zurück, darum lässt er sich nur verschieben, nicht entfernen.
 */
export function bausteinSetzen(a: Arbeitsplatz, id: BausteinId, zone: Zone, index: number, von?: { zone: Zone; index: number }): Arbeitsplatz {
  const zonen = structuredClone(a.zonen);
  let ziel = index;
  let alt = von;
  if (!alt && !mehrfach(id)) for (const z of ZONEN) if (zonen[z].includes(id)) alt = { zone: z, index: zonen[z].indexOf(id) };
  if (alt) {
    zonen[alt.zone].splice(alt.index, 1);
    if (alt.zone === zone && alt.index < index) ziel--;
  }
  zonen[zone].splice(Math.max(0, Math.min(ziel, zonen[zone].length)), 0, id);
  return { ...a, zonen };
}

export const entfernbar = (id: BausteinId): boolean => id !== 'arbeitsplatz' && id !== 'schliessen';

export function bausteinEntfernen(a: Arbeitsplatz, zone: Zone, index: number): Arbeitsplatz {
  const id = a.zonen[zone][index];
  if (!id || !entfernbar(id)) return a;
  const zonen = structuredClone(a.zonen);
  zonen[zone].splice(index, 1);
  return { ...a, zonen };
}
