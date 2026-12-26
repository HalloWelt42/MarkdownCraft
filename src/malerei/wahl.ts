/** Gespeicherte Wahl der Malerei: Werkzeuge, Finger, Gesten, Farben, eigene Pinsel, Paletten und Arbeitsplätze. */
import type { BildZweck } from '../kern/bildsammlung';
import { AUSWAHL_ARTEN, type AuswahlArt } from './auswahl';
import { arbeitsplatzLesen, istBaustein, SCHNELL_PLAETZE, SCHNELL_VORGABE, type Arbeitsplatz, type BausteinId } from './arbeitsplatz';
import { FOLGEN, type Folgen } from './hilfslinien';
import { kachelnLesen, MUSTER_ARTEN, MUSTER_GRENZEN, MUSTER_VORGABE, type Kachel, type MusterArt, type MusterWahl } from './muster';
import { FINGER_ROLLEN, type FingerRolle } from './eingabe/gesten';
import { hexNormal } from './farbe/umrechnen';
import { paletteLesen, PALETTEN, type Palette } from './farbe/paletten';
import { hatFarbe, pinselLesen, wertPruefen, type Pinsel } from './pinsel/modell';
import { LAENGEN_SCHRITTE, WINKEL_SCHRITTE, type FangWahl } from './konstruktion/einrasten';
import { GRENZEN, PFEILE, STRICHARTEN, type Pfeil, type Strichart } from './konstruktion/modell';
import { MALEREI } from './vorgaben';

/** Was eine Fingergeste auslösen kann: jeder Baustein mit Taste oder nichts. */
export type GestenZiel = BausteinId | 'nichts';
export const GESTEN = ['zwei', 'drei', 'vier', 'lang'] as const;
export type Geste = (typeof GESTEN)[number];

/** Werkzeuge mit eigenem Pinsel. */
export const PINSEL_ROLLEN = ['pinsel', 'wischen', 'radieren'] as const;
export type PinselRolle = (typeof PINSEL_ROLLEN)[number];
/** Das Werkzeug, zu dem ein Pinsel nach seiner Wirkung gehört. */
export const rolleVon = (p: Pick<Pinsel, 'wirkung'>): PinselRolle => (hatFarbe(p) ? 'pinsel' : p.wirkung === 'radieren' ? 'radieren' : 'wischen');

/** Felder, die sich über der Malfläche öffnen. */
export const FELDER = ['pinsel', 'studio', 'farbe', 'mischpalette', 'ebenen', 'anpassen', 'finger', 'symmetrie', 'raster', 'objekt', 'schrift', 'maske', 'vorlagen', 'sammlung', 'referenz', 'blatt', 'ausgeben', 'arbeitsplatz', 'ansicht'] as const;
export type FeldId = (typeof FELDER)[number];
/** Ein angeheftetes Feld mit seinem Ort, als Anteil der freien Fläche: So passt er nach dem Drehen des Geräts. */
export interface FestesFeld {
  id: FeldId;
  x: number;
  y: number;
  /** Am Rand angedockt stehen Felder untereinander statt frei. */
  rand?: 'links' | 'rechts';
  /** Zugeklappt bis auf den Kopf. */
  zu?: boolean;
}

export const DOCK_BREITE = { min: 220, max: 480 } as const;

/** Was das Mausrad tut; `auto` unterscheidet Rad (zoomt) und Trackpad (verschiebt). */
export const RAD_ARTEN = ['auto', 'zoomen', 'schieben'] as const;
export type RadArt = (typeof RAD_ARTEN)[number];
/** Arbeitsplatz, solange niemand gewählt hat: Das Studio nimmt den passenden zum Gerät. */
export const PLATZ_AUTO = 'auto';

/** Werkzeuge der Konstruktion. */
export const KONSTRUKTION_WERKZEUGE = ['waehlen', 'linie', 'zug', 'rechteck', 'kreis', 'ellipse', 'vieleck', 'bogen', 'kurve', 'text', 'mass', 'fuellen'] as const;
export type KonstruktionWerkzeug = (typeof KONSTRUKTION_WERKZEUGE)[number];
/** Womit neue Objekte entstehen. */
export interface KonstruktionWahl {
  werkzeug: KonstruktionWerkzeug;
  staerke: number;
  strich: Strichart;
  pfeil: Pfeil;
  /** Neue Formen gleich mit der Zweitfarbe füllen. */
  gefuellt: boolean;
  ecken: number;
  /** Für neue Texte. */
  schrift: string;
  fang: FangWahl;
}

export interface PinselStand {
  groesse: number;
  deckkraft: number;
  /** Nur wenn am Regler verstellt, sonst wie im Pinsel. */
  fluss?: number;
  glaettung?: number;
}

export interface MalereiWahl {
  /** Gewählter Pinsel je Werkzeug des Stifts. */
  stift: Record<PinselRolle, string>;
  /** Der Finger hat seine eigenen Pinsel, unabhängig vom Stift. */
  finger: {
    rolle: FingerRolle;
    wischen: string;
    malen: string;
    radieren: string;
    groesse: number;
    staerke: number;
    /** Verwischen nimmt auch Farbe der Ebenen darunter auf. */
    unten: boolean;
  };
  /** Größe und Deckkraft, wie zuletzt je Pinsel eingestellt. */
  staende: Record<string, PinselStand>;
  eigenePinsel: Pinsel[];
  lieblinge: string[];
  farbe: string;
  zweitfarbe: string;
  zuletzt: string[];
  palette: string;
  eigenePaletten: Palette[];
  arbeitsplatz: string;
  eigenePlaetze: Arbeitsplatz[];
  schnell: BausteinId[];
  gesten: Record<Geste, GestenZiel>;
  /** Doppeltippen mit dem Stift wechselt zum Radierer und zurück. */
  doppelTippen: boolean;
  /** Strich halten macht eine saubere Form daraus. */
  formHalten: boolean;
  /** Das Blatt lässt sich mit zwei Fingern drehen. */
  drehen: boolean;
  /** Druckempfinden: unter 1 früh, über 1 erst bei festem Druck. */
  druck: number;
  blatt: { breite: number; hoehe: number };
  felder: FestesFeld[];
  /** Breite eines Rands mit angedockten Feldern. */
  dockBreite: number;
  auswahl: AuswahlArt;
  /** Die Maus meldet keinen Druck; `druck` leitet ihn aus dem Tempo ab. */
  maus: { rad: RadArt; druck: boolean };
  konstruktion: KonstruktionWahl;
  hilfslinien: { zeigen: boolean; gesperrt: boolean; folgen: Folgen };
  /** Das Blatt bleibt liegen: Trackpad, Mausrad und Finger bewegen es nicht mehr. */
  ansichtFest: boolean;
  muster: MusterWahl;
  eigeneMuster: Kachel[];
  /** Bildarchiv: zuletzt offene fremde Sammlung (leer heißt alle), was ein Tipp tut und wie Hineingelegtes gilt. */
  sammlung: { offen: string; zweck: BildZweck; eigenes: boolean };
  /** Beim Verlassen eines Bilds ohne eigenen Namen nach einem fragen. */
  nameFragen: boolean;
}

export const MALEREI_VORGABE: MalereiWahl = {
  stift: { pinsel: 'rundpinsel', wischen: 'wischer', radieren: 'radierhart' },
  finger: { rolle: 'bewegen', wischen: 'finger', malen: 'rundpinsel', radieren: 'radierweich', groesse: 70, staerke: 0.8, unten: false },
  staende: {},
  eigenePinsel: [],
  lieblinge: ['bleistift', 'feder', 'rundpinsel', 'oel', 'aquarell', 'kreide', 'airbrush'],
  farbe: '#2440a0',
  zweitfarbe: '#f39a12',
  zuletzt: [],
  palette: PALETTEN[0].id,
  eigenePaletten: [],
  arbeitsplatz: PLATZ_AUTO,
  eigenePlaetze: [],
  schnell: [...SCHNELL_VORGABE],
  gesten: { zwei: 'zurueck', drei: 'vor', vier: 'allesAus', lang: 'pipette' },
  doppelTippen: true,
  formHalten: true,
  drehen: true,
  druck: 1,
  blatt: { breite: MALEREI.blatt.breite, hoehe: MALEREI.blatt.hoehe },
  felder: [],
  dockBreite: 280,
  auswahl: 'lasso',
  maus: { rad: 'auto', druck: false },
  konstruktion: { werkzeug: 'linie', staerke: 4, strich: 'voll', pfeil: 'keiner', gefuellt: false, ecken: 6, schrift: 'barlow', fang: { an: true, punkte: true, linien: true, raster: true, winkel: true, hilfslinien: true, schritt: 15, laenge: 0 } },
  hilfslinien: { zeigen: true, gesperrt: false, folgen: 'hilfslinien' },
  muster: { ...MUSTER_VORGABE },
  eigeneMuster: [],
  sammlung: { offen: '', zweck: 'einsetzen', eigenes: true },
  ansichtFest: false,
  nameFragen: true,
};

/** Listen mit Eigenem, das sich wegnehmen lässt. */
export type EigeneListe = 'eigenePinsel' | 'eigenePaletten' | 'eigenePlaetze';

/**
 * Nimmt Eigenes sofort weg und liefert den Rückweg. Der legt es wieder an seine Stelle und lässt stehen, was
 * inzwischen dazukam. Eine veränderte Fassung von Mitgeliefertem liegt unter dessen Kennung, dort gilt danach das Original.
 */
export function eigenesWeg(wahl: MalereiWahl, art: EigeneListe, id: string): () => void {
  const alle = wahl[art] as { id: string }[];
  const stelle = alle.findIndex((x) => x.id === id);
  if (stelle < 0) return () => {};
  const [weg] = alle.splice(stelle, 1);
  return () => {
    const jetzt = wahl[art] as { id: string }[];
    const i = jetzt.findIndex((x) => x.id === id);
    jetzt.splice(i < 0 ? Math.min(stelle, jetzt.length) : i, i < 0 ? 0 : 1, weg);
  };
}

/** Wie `eigenesWeg`, dazu alles, was am Pinsel hängt: Stand der Regler, Platz bei den Lieblingen, Wahl im Werkzeug. */
export function pinselWeg(wahl: MalereiWahl, id: string, mitgeliefert: boolean): () => void {
  const zurueck = eigenesWeg(wahl, 'eigenePinsel', id);
  const stand = wahl.staende[id];
  delete wahl.staende[id];
  const liebling = mitgeliefert ? -1 : wahl.lieblinge.indexOf(id);
  if (liebling >= 0) wahl.lieblinge.splice(liebling, 1);
  const rollen = mitgeliefert ? [] : PINSEL_ROLLEN.filter((r) => wahl.stift[r] === id);
  for (const r of rollen) wahl.stift[r] = MALEREI_VORGABE.stift[r];
  return () => {
    zurueck();
    if (stand) wahl.staende[id] = stand;
    if (liebling >= 0 && !wahl.lieblinge.includes(id)) wahl.lieblinge.splice(liebling, 0, id);
    // Wer inzwischen einen anderen Pinsel genommen hat, behält ihn.
    for (const r of rollen) if (wahl.stift[r] === MALEREI_VORGABE.stift[r]) wahl.stift[r] = id;
  };
}

/** Grenzen, damit die Einstellungen im Speicher des Browsers klein bleiben. */
export const HOECHSTENS = { pinsel: 80, paletten: 40, plaetze: 20, lieblinge: 24, staende: 200 } as const;

const objekt = (w: unknown): Record<string, unknown> => (w && typeof w === 'object' && !Array.isArray(w) ? (w as Record<string, unknown>) : {});
const text = (w: unknown, vorgabe: string) => (typeof w === 'string' && w ? w : vorgabe);
const schalter = (w: unknown, vorgabe: boolean) => (typeof w === 'boolean' ? w : vorgabe);
const zahl = (w: unknown, vorgabe: number, min: number, max: number) => (typeof w === 'number' && Number.isFinite(w) ? Math.min(max, Math.max(min, w)) : vorgabe);
const liste = <T>(w: unknown, lesen: (x: unknown) => T | null, hoechstens: number): T[] =>
  (Array.isArray(w) ? w : []).map(lesen).filter((x): x is T => x !== null).slice(0, hoechstens);
const anteil = (w: unknown) => zahl(w, 0.5, 0, 1);
function feldLesen(w: unknown): FestesFeld | null {
  const o = objekt(w);
  return (FELDER as readonly unknown[]).includes(o.id) ? { id: o.id as FeldId, x: anteil(o.x), y: anteil(o.y), ...(o.rand === 'links' || o.rand === 'rechts' ? { rand: o.rand } : {}), ...(o.zu === true ? { zu: true } : {}) } : null;
}
const alsText = (x: unknown) => (typeof x === 'string' && x ? x : null);

function konstruktionLesen(w: unknown): KonstruktionWahl {
  const o = objekt(w);
  const v = MALEREI_VORGABE.konstruktion;
  const eins = <T>(x: unknown, werte: readonly T[], vorgabe: T): T => ((werte as readonly unknown[]).includes(x) ? (x as T) : vorgabe);
  const f = objekt(o.fang);
  return {
    werkzeug: eins(o.werkzeug, KONSTRUKTION_WERKZEUGE, v.werkzeug),
    staerke: zahl(o.staerke, v.staerke, 0.5, 200),
    strich: eins(o.strich, STRICHARTEN, v.strich),
    pfeil: eins(o.pfeil, PFEILE, v.pfeil),
    gefuellt: schalter(o.gefuellt, v.gefuellt),
    ecken: Math.round(zahl(o.ecken, v.ecken, GRENZEN.ecken.min, GRENZEN.ecken.max)),
    schrift: text(o.schrift, v.schrift),
    fang: {
      an: schalter(f.an, v.fang.an), punkte: schalter(f.punkte, v.fang.punkte), linien: schalter(f.linien, v.fang.linien), raster: schalter(f.raster, v.fang.raster), winkel: schalter(f.winkel, v.fang.winkel), hilfslinien: schalter(f.hilfslinien, v.fang.hilfslinien),
      schritt: eins<number>(f.schritt, WINKEL_SCHRITTE, v.fang.schritt),
      laenge: eins<number>(f.laenge, LAENGEN_SCHRITTE, v.fang.laenge),
    },
  };
}

function musterLesen(w: unknown): MusterWahl {
  const o = objekt(w);
  const { abstand, anteil: a } = MUSTER_GRENZEN;
  return {
    art: (MUSTER_ARTEN as readonly unknown[]).includes(o.art) ? (o.art as MusterArt) : MUSTER_VORGABE.art,
    abstand: zahl(o.abstand, MUSTER_VORGABE.abstand, abstand.min, abstand.max),
    anteil: zahl(o.anteil, MUSTER_VORGABE.anteil, a.min, a.max),
    winkel: zahl(o.winkel, MUSTER_VORGABE.winkel, 0, 180),
    ...(typeof o.kachel === 'string' ? { kachel: o.kachel } : {}),
  };
}

/** Gespeicherte Wahl über den Vorgaben, jede Angabe geprüft. */
export function malereiWahlLesen(gelesen: unknown): MalereiWahl {
  const o = objekt(gelesen);
  const v = structuredClone(MALEREI_VORGABE);
  const stift = objekt(o.stift);
  const finger = objekt(o.finger);
  const gesten = objekt(o.gesten);
  const blatt = objekt(o.blatt);
  const maus = objekt(o.maus);
  const hilfen = objekt(o.hilfslinien);
  const sammlung = objekt(o.sammlung);
  const ziel = (w: unknown, vorgabe: GestenZiel): GestenZiel => (w === 'nichts' || istBaustein(w) ? w : vorgabe);
  const schnell = liste(o.schnell, (x) => (istBaustein(x) ? x : null), SCHNELL_PLAETZE);
  const staende = Object.entries(objekt(o.staende)).slice(-HOECHSTENS.staende).map(([id, s]) => {
    const p = objekt(s);
    const stand: PinselStand = { groesse: wertPruefen('groesse', p.groesse), deckkraft: wertPruefen('deckkraft', p.deckkraft) };
    for (const n of ['fluss', 'glaettung'] as const) if (typeof p[n] === 'number') stand[n] = wertPruefen(n, p[n]);
    return [id, stand] as const;
  });
  return {
    stift: { pinsel: text(stift.pinsel, v.stift.pinsel), wischen: text(stift.wischen, v.stift.wischen), radieren: text(stift.radieren, v.stift.radieren) },
    finger: {
      rolle: (FINGER_ROLLEN as readonly unknown[]).includes(finger.rolle) ? (finger.rolle as FingerRolle) : v.finger.rolle,
      wischen: text(finger.wischen, v.finger.wischen),
      malen: text(finger.malen, v.finger.malen),
      radieren: text(finger.radieren, v.finger.radieren),
      groesse: zahl(finger.groesse, v.finger.groesse, 1, 600),
      staerke: zahl(finger.staerke, v.finger.staerke, 0.01, 1),
      unten: schalter(finger.unten, v.finger.unten),
    },
    staende: Object.fromEntries(staende),
    eigenePinsel: liste(o.eigenePinsel, pinselLesen, HOECHSTENS.pinsel),
    lieblinge: Array.isArray(o.lieblinge) ? [...new Set(liste(o.lieblinge, alsText, HOECHSTENS.lieblinge))] : v.lieblinge,
    farbe: hexNormal(o.farbe) ?? v.farbe,
    zweitfarbe: hexNormal(o.zweitfarbe) ?? v.zweitfarbe,
    zuletzt: liste(o.zuletzt, hexNormal, MALEREI.farben.zuletzt),
    palette: text(o.palette, v.palette),
    eigenePaletten: liste(o.eigenePaletten, paletteLesen, HOECHSTENS.paletten),
    arbeitsplatz: text(o.arbeitsplatz, v.arbeitsplatz),
    eigenePlaetze: liste(o.eigenePlaetze, arbeitsplatzLesen, HOECHSTENS.plaetze),
    schnell: schnell.length === SCHNELL_PLAETZE ? schnell : v.schnell,
    gesten: { zwei: ziel(gesten.zwei, v.gesten.zwei), drei: ziel(gesten.drei, v.gesten.drei), vier: ziel(gesten.vier, v.gesten.vier), lang: ziel(gesten.lang, v.gesten.lang) },
    doppelTippen: schalter(o.doppelTippen, v.doppelTippen),
    formHalten: schalter(o.formHalten, v.formHalten),
    drehen: schalter(o.drehen, v.drehen),
    druck: zahl(o.druck, v.druck, 0.3, 3),
    blatt: {
      breite: Math.round(zahl(blatt.breite, v.blatt.breite, MALEREI.blatt.min, MALEREI.blatt.max)),
      hoehe: Math.round(zahl(blatt.hoehe, v.blatt.hoehe, MALEREI.blatt.min, MALEREI.blatt.max)),
    },
    felder: liste(o.felder, feldLesen, FELDER.length).filter((f, i, alle) => alle.findIndex((g) => g.id === f.id) === i),
    dockBreite: Math.round(zahl(o.dockBreite, v.dockBreite, DOCK_BREITE.min, DOCK_BREITE.max)),
    auswahl: (AUSWAHL_ARTEN as readonly unknown[]).includes(o.auswahl) ? (o.auswahl as AuswahlArt) : v.auswahl,
    maus: { rad: (RAD_ARTEN as readonly unknown[]).includes(maus.rad) ? (maus.rad as RadArt) : v.maus.rad, druck: schalter(maus.druck, v.maus.druck) },
    konstruktion: konstruktionLesen(o.konstruktion),
    muster: musterLesen(o.muster),
    eigeneMuster: kachelnLesen(o.eigeneMuster),
    ansichtFest: schalter(o.ansichtFest, v.ansichtFest),
    nameFragen: schalter(o.nameFragen, v.nameFragen),
    sammlung: {
      offen: typeof sammlung.offen === 'string' ? sammlung.offen.slice(0, 80) : v.sammlung.offen,
      zweck: sammlung.zweck === 'ansehen' ? 'ansehen' : 'einsetzen', eigenes: schalter(sammlung.eigenes, v.sammlung.eigenes),
    },
    hilfslinien: {
      zeigen: schalter(hilfen.zeigen, v.hilfslinien.zeigen), gesperrt: schalter(hilfen.gesperrt, v.hilfslinien.gesperrt),
      folgen: (FOLGEN as readonly unknown[]).includes(hilfen.folgen) ? (hilfen.folgen as Folgen) : v.hilfslinien.folgen,
    },
  };
}
