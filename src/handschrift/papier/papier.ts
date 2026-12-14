/**
 * Papier eines Blatts: Vorlage, Papiersorte, Oberfläche und die Werte, die vom Vorschlag der Vorlage
 * abweichen. Dazu das Lesen aus der Datei (auch die vier Papierarten vor) und was die Datei für ältere
 * Fassungen von MarkdownCraft zusätzlich trägt.
 */
import { VORGABEN } from '../vorgaben';
import {
  MM, PAPIERSORTEN, STRUKTUREN, VORLAGE_VORGABE, VORLAGEN, mm, vorlageVon, werteVon, wertPruefen, zeilenRasterVon,
  type PapierWerte, type Struktur, type VorlagenArt, type ZeilenRaster,
} from './katalog';

export interface Papier {
  /** Kennung der Vorlage aus `VORLAGEN`. */
  vorlage: string;
  /** Kennung der Papiersorte; "app" folgt dem Farbschema. */
  sorte: string;
  struktur: Struktur;
  /** Nur was vom Vorschlag der Vorlage abweicht. */
  werte: Partial<PapierWerte>;
}

export const PAPIER_VORGABE: Papier = { vorlage: VORLAGE_VORGABE, sorte: 'app', struktur: 'glatt', werte: {} };

/** Neues Papier einer Vorlage, ohne Abweichungen, Sorte und Oberfläche wie bisher. */
export function papierMitVorlage(p: Papier, vorlage: string): Papier {
  return { ...p, vorlage, werte: {} };
}

/** Abweichungen ohne Werte, die der Vorlage gleichen, und ohne Unbekanntes: Zwei gleiche Papiere sind gleich geschrieben. */
export function papierNormal(p: Papier): Papier {
  const vorlage = vorlageVon(p.vorlage);
  const vorschlag = werteVon(vorlage);
  const werte: Partial<PapierWerte> = {};
  for (const id of vorlage.regler) {
    const wert = wertPruefen(id, p.werte[id]);
    if (wert !== undefined && wert !== vorschlag[id]) (werte as Record<string, unknown>)[id] = wert;
  }
  const sorte = PAPIERSORTEN.some((s) => s.id === p.sorte) ? p.sorte : PAPIER_VORGABE.sorte;
  const struktur = STRUKTUREN.includes(p.struktur) ? p.struktur : PAPIER_VORGABE.struktur;
  return { vorlage: vorlage.id, sorte, struktur, werte };
}

export function gleichesPapier(a: Papier, b: Papier): boolean {
  return JSON.stringify(papierNormal(a)) === JSON.stringify(papierNormal(b));
}

export function papierWerte(p: Papier): PapierWerte {
  return werteVon(vorlageVon(p.vorlage), p.werte);
}

/** Zeilenraster in Blattpixeln (erste Linie, Zeilenhöhe): Lineal beim Abschreiben, Einfügen, Sprung zur Stelle. */
export function zeilenRaster(p: Papier): ZeilenRaster {
  const vorlage = vorlageVon(p.vorlage);
  return zeilenRasterVon(vorlage, werteVon(vorlage, p.werte));
}

// ---------- Datei ----------

/** Die vier Papierarten vor; ältere Fassungen von MarkdownCraft lesen nur sie. */
type AlteArt = 'blanko' | 'liniert' | 'kariert' | 'punktiert';

const ALTE_ART: Partial<Record<VorlagenArt, AlteArt>> = {
  liniert: 'liniert', lineatur: 'liniert', schoen: 'liniert', cornell: 'liniert', aufgaben: 'liniert', besprechung: 'liniert',
  zweispaltig: 'liniert', raster: 'kariert', millimeter: 'kariert', punkte: 'punktiert', isopunkte: 'punktiert', mindmap: 'punktiert',
};

/** Papier im Kopf der Datei: die neuen Angaben und, für ältere Fassungen, Art und Zeilenhöhe wie vor. */
export function papierFuerDatei(p: Papier): Record<string, unknown> {
  const n = papierNormal(p);
  const vorlage = vorlageVon(n.vorlage);
  const art = ALTE_ART[vorlage.art] ?? 'blanko';
  const raster = zeilenRasterVon(vorlage, werteVon(vorlage, n.werte));
  return {
    art,
    zeilenhoehe: Math.round(raster.hoehe * 100) / 100,
    vorlage: n.vorlage,
    ...(n.sorte !== PAPIER_VORGABE.sorte ? { sorte: n.sorte } : {}),
    ...(n.struktur !== PAPIER_VORGABE.struktur ? { struktur: n.struktur } : {}),
    ...(Object.keys(n.werte).length ? { werte: n.werte } : {}),
  };
}

function zahlAus(wert: unknown): number | null {
  const n = typeof wert === 'string' ? Number(wert) : wert;
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : null;
}

/** Papier aus dem Kopf einer Datei: mit Vorlage wie geschrieben, sonst aus Art und Zeilenhöhe vor. */
export function papierAusDatei(roh: unknown): Papier {
  const p = (roh && typeof roh === 'object' ? roh : {}) as Record<string, unknown>;
  if (typeof p.vorlage === 'string' && VORLAGEN.some((v) => v.id === p.vorlage)) {
    const werte = p.werte && typeof p.werte === 'object' ? (p.werte as Partial<PapierWerte>) : {};
    return papierNormal({ vorlage: p.vorlage, sorte: String(p.sorte ?? PAPIER_VORGABE.sorte), struktur: p.struktur as Struktur, werte });
  }
  const g = VORGABEN.blatt.grenzen.zeilenhoehe;
  const zh = Math.min(g.max, Math.max(g.min, zahlAus(p.zeilenhoehe) ?? VORGABEN.blatt.zeilenhoehe));
  const anders = zh !== VORGABEN.blatt.zeilenhoehe;
  const alt = { ...PAPIER_VORGABE };
  switch (p.art) {
    case 'blanko':
      return { ...alt, vorlage: 'blanko' };
    case 'kariert':
      return papierNormal({ ...alt, vorlage: 'kariert', werte: anders ? { abstand: mm(zh / 2) } : {} });
    case 'punktiert':
      return papierNormal({ ...alt, vorlage: 'punkte', werte: anders ? { abstand: mm(zh / 2) } : {} });
    default:
      return papierNormal({ ...alt, vorlage: 'liniert', werte: anders ? { abstand: mm(zh) } : {} });
  }
}

/** Blattpixel der Zeilenhöhe eines Papiers mit Raster (für Grenzen und Tests). */
export const zeilenPx = (abstandMm: number): number => abstandMm * MM;
