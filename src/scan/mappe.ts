/**
 * Scanmappe (docs/FORMAT.md, Abschnitt Scanmappe): reine Daten und Regeln ohne Ablage.
 *
 * Eine Scanmappe ist ein Ordner mit der Datei `mappe.json` und je Seite einer Bilddatei (JPEG, PNG oder WebP). Die
 * Nummer einer Seite ist ihre Stelle in `seiten`; Dateinamen tragen eine Kennung statt einer Zahl, so benennt Löschen
 * und Umordnen nichts um, und die Nummern rücken von selbst nach. Je Seite steht in `herkunft`, woher sie kam. Der Titel
 * ist der Name des Ordners (wie beim Heft der Handschrift).
 *
 * Der gelesene Text einer Seite (Stufe E, `text.ts`) steht unter `texte` je Dateiname. Er bleibt, wenn die Seite in den
 * Papierkorb geht: Kommt sie zurück, ist ihr Text wieder da.
 *
 * Nichts geht verloren: Ein Bild im Ordner, das `mappe.json` nicht nennt (von außen, von einem anderen Gerät), steht
 * hinten an; ein Name ohne Datei bleibt beim Schreiben an seiner Stelle, bis die Datei da ist. Unbekannte Angaben
 * bleiben erhalten.
 */
import { neueKennung, symbolAus } from '../handschrift/modell';
import { SCAN_BILD_ENDUNGEN } from '../kern/pfade';
import { angabenZusammenfuehren } from '../kern/reihen';
import { ablageLesen, ablageSchreiben, type AblageWahl } from './ablage';
import type { BildFormat } from './qualitaet';
import { seitenTextLesen, seitenTextSchreiben, type SeitenText } from './text';

/** Woher eine Seite kam. */
export const HERKUENFTE = ['kamera', 'datei', 'scanner', 'ordner'] as const;
export type Herkunft = (typeof HERKUENFTE)[number];

export interface MappeAngaben {
  fassung: 1;
  /** Symbol vor dem Titel der Mappe; ohne Symbol fehlt die Angabe. */
  symbol?: string;
  /** Dateinamen der Seiten in ihrer Reihenfolge (ohne Ordner). */
  seiten: string[];
  /** Herkunft je Seitenname; fehlt sie, ist sie unbekannt (etwa ein Bild von außen). */
  herkunft: Record<string, Herkunft>;
  /** Ablageordner, aus dem die Mappe neue Dateien übernimmt (Stufe C); ohne Ablage fehlt die Angabe. */
  ablage?: AblageWahl;
  /** Gelesener Text je Seitenname (Stufe E). */
  texte: Record<string, SeitenText>;
  /** Einträge unter `texte`, die MarkdownCraft nicht lesen kann: bleiben unverändert erhalten. */
  texteFremd: Record<string, unknown>;
  /** Angaben, die MarkdownCraft nicht kennt: bleiben beim Schreiben erhalten. */
  fremd: Record<string, unknown>;
}

export function mappeNeu(seiten: string[] = []): MappeAngaben {
  return { fassung: 1, seiten, herkunft: {}, texte: {}, texteFremd: {}, fremd: {} };
}

const ENDUNG_JE_FORMAT: Record<BildFormat, string> = { jpeg: '.jpg', png: '.png', webp: '.webp' };

/** Dateiname einer neuen Seite im Format `format`: Kennung statt Nummer. */
export function neuerBildName(format: BildFormat): string {
  return `${neueKennung('scan')}${ENDUNG_JE_FORMAT[format]}`;
}

/** Ist der Name ein Bild, das als Seite zählt? Nur schlichte Dateinamen, nie Pfade. */
export function istScanBild(name: unknown): name is string {
  if (typeof name !== 'string' || name.includes('/') || name.includes('\\')) return false;
  const klein = name.toLowerCase();
  return SCAN_BILD_ENDUNGEN.some((e) => klein.endsWith(e) && klein.length > e.length);
}

// ---------- Lesen und Schreiben ----------

const BEKANNT = new Set(['fassung', 'symbol', 'seiten', 'herkunft', 'ablage', 'texte']);

export type MappeLesen = { ok: true; mappe: MappeAngaben } | { ok: false };

/** Liest `mappe.json`; doppelte Seiten zählen einmal, unbekannte Herkünfte entfallen. */
export function mappeLesen(text: string): MappeLesen {
  let roh: unknown;
  try {
    roh = JSON.parse(text);
  } catch {
    return { ok: false };
  }
  if (!roh || typeof roh !== 'object' || Array.isArray(roh)) return { ok: false };
  const o = roh as Record<string, unknown>;
  const seiten = Array.isArray(o.seiten) ? [...new Set(o.seiten.filter(istScanBild))] : [];
  const herkunft: Record<string, Herkunft> = {};
  if (o.herkunft && typeof o.herkunft === 'object' && !Array.isArray(o.herkunft)) {
    for (const [name, wert] of Object.entries(o.herkunft as Record<string, unknown>)) {
      if (istScanBild(name) && HERKUENFTE.includes(wert as Herkunft)) herkunft[name] = wert as Herkunft;
    }
  }
  const symbol = symbolAus(o.symbol);
  const ablage = ablageLesen(o.ablage);
  const texte: Record<string, SeitenText> = {};
  const texteFremd: Record<string, unknown> = {};
  if (o.texte && typeof o.texte === 'object' && !Array.isArray(o.texte)) {
    for (const [name, wert] of Object.entries(o.texte as Record<string, unknown>)) {
      const t = istScanBild(name) ? seitenTextLesen(wert) : null;
      if (t) texte[name] = t;
      else texteFremd[name] = wert;
    }
  }
  // Eine Ablage, die MarkdownCraft nicht lesen kann, bleibt unverändert erhalten.
  const fremd = Object.fromEntries(Object.entries(o).filter(([k]) => !BEKANNT.has(k) || (k === 'ablage' && !ablage)));
  return { ok: true, mappe: { fassung: 1, ...(symbol ? { symbol } : {}), seiten, herkunft, ...(ablage ? { ablage } : {}), texte, texteFremd, fremd } };
}

/** `mappe.json` als Text: eingerückt, eine Seite je Zeile. Herkunft nur für genannte Seiten. */
export function mappeSchreiben(m: MappeAngaben): string {
  const herkunft = Object.fromEntries(m.seiten.filter((n) => m.herkunft[n]).map((n) => [n, m.herkunft[n]]));
  const ablage = m.ablage ? { ablage: ablageSchreiben(m.ablage) } : {};
  const eintraege = { ...m.texteFremd, ...Object.fromEntries(Object.entries(m.texte).map(([n, t]) => [n, seitenTextSchreiben(t)])) };
  const texte = Object.keys(eintraege).length ? { texte: eintraege } : {};
  const aus = { fassung: 1, ...(m.symbol ? { symbol: m.symbol } : {}), seiten: m.seiten, herkunft, ...ablage, ...texte, ...m.fremd };
  return `${JSON.stringify(aus, null, 2)}\n`;
}

/** Drei-Wege-Zusammenführung zweier Geräte: je Angabe, Seiten als Reihe, Herkunft und Text je Seite. */
export function mappeZusammenfuehren(basis: string, eigen: string, fremd: string): string | null {
  return angabenZusammenfuehren(basis, eigen, fremd, ['herkunft', 'texte']);
}

// ---------- Reihenfolge ----------

const gleich = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/**
 * Wirksame Reihenfolge aus `mappe.json` und den Bildern, die es im Ordner wirklich gibt (`vorhanden`, nach Namen
 * sortiert): zuerst die genannten in ihrer Reihenfolge, dann die nicht genannten.
 */
export function seitenOrdnen(m: Pick<MappeAngaben, 'seiten'> | null, vorhanden: readonly string[]): string[] {
  const da = new Map(vorhanden.map((n) => [n.toLowerCase(), n]));
  const genannt: string[] = [];
  for (const n of m?.seiten ?? []) {
    const echt = da.get(n.toLowerCase());
    if (echt && !genannt.includes(echt)) genannt.push(echt);
  }
  return [...genannt, ...vorhanden.filter((n) => !genannt.includes(n))];
}

/** Alle genannten Namen (auch solche ohne Datei, ihre Stelle bleibt) und dahinter die noch nicht genannten. */
function volleReihe(m: Pick<MappeAngaben, 'seiten'>, ordnung: readonly string[]): string[] {
  return [...m.seiten, ...ordnung.filter((n) => !m.seiten.some((g) => gleich(g, n)))];
}

/**
 * Neue Seiten `namen` an Stelle `index` (0 vorn) der wirksamen Reihenfolge `ordnung`, in ihrer Reihenfolge; ohne
 * `index` ans Ende. Jede bekommt ihre Herkunft.
 */
export function seitenEinfuegen(
  m: MappeAngaben, ordnung: readonly string[], namen: readonly string[], herkunft: Herkunft, index?: number,
): MappeAngaben {
  const seiten = volleReihe(m, ordnung).filter((n) => !namen.some((x) => gleich(x, n)));
  const wirksam = ordnung.filter((n) => !namen.some((x) => gleich(x, n)));
  const davor = index !== undefined && index > 0 && index <= wirksam.length ? wirksam[index - 1] : undefined;
  const stelle = index === undefined ? seiten.length : index <= 0 ? 0 : davor ? seiten.findIndex((n) => gleich(n, davor)) + 1 : seiten.length;
  seiten.splice(stelle, 0, ...namen);
  return { ...m, seiten, herkunft: { ...m.herkunft, ...Object.fromEntries(namen.map((n) => [n, herkunft])) } };
}

/** Ohne die Seiten `namen`; ihre Herkunft entfällt, ihr Text bleibt (für das Zurückholen aus dem Papierkorb). */
export function ohneSeiten(m: MappeAngaben, ordnung: readonly string[], namen: readonly string[]): MappeAngaben {
  const weg = (n: string) => namen.some((x) => gleich(x, n));
  const herkunft = Object.fromEntries(Object.entries(m.herkunft).filter(([n]) => !weg(n)));
  return { ...m, seiten: volleReihe(m, ordnung).filter((n) => !weg(n)), herkunft };
}

/** Seite `alt` heißt jetzt `neu` (anderes Format nach dem Umrechnen): gleiche Stelle, gleiche Herkunft. */
export function seiteUmbenennen(m: MappeAngaben, ordnung: readonly string[], alt: string, neu: string): MappeAngaben {
  return seitenUmbenennen(m, ordnung, [[alt, neu]]);
}

/** Mehrere Seiten umbenennen, je `[alt, neu]`: jede behält Stelle, Herkunft und Text. */
export function seitenUmbenennen(m: MappeAngaben, ordnung: readonly string[], paare: readonly (readonly [string, string])[]): MappeAngaben {
  const neuVon = (n: string) => paare.find(([alt]) => gleich(alt, n))?.[1];
  const seiten = volleReihe(m, ordnung).map((n) => neuVon(n) ?? n);
  const herkunft = { ...m.herkunft };
  const texte = { ...m.texte };
  for (const [alt, neu] of paare) {
    if (herkunft[alt]) herkunft[neu] = herkunft[alt];
    delete herkunft[alt];
    if (texte[alt]) texte[neu] = texte[alt];
    delete texte[alt];
  }
  return { ...m, seiten, herkunft, texte };
}

/** Text der Seite `name` setzen (Stufe E). */
export function seitenTextSetzen(m: MappeAngaben, name: string, text: SeitenText): MappeAngaben {
  return { ...m, texte: { ...m.texte, [name]: text } };
}
