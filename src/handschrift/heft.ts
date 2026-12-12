/**
 * Heft mit festen Seiten (Stufe 4; docs/FORMAT.md, Abschnitt Handschrift): reine Daten und Regeln ohne Ablage.
 *
 * Ein Heft ist ein Ordner mit der Datei `heft.json` und je Seite einer `.handschrift.svg` mit fester Größe. `heft.json`
 * hält Seitenformat, Ausrichtung, Papier für neue Seiten und die Reihenfolge der Seiten (Dateinamen). Der Titel des
 * Hefts ist der Name seines Ordners (wie beim Stapel), damit Umbenennen, Verschieben und Links eine Wahrheit haben.
 *
 * Nichts geht verloren: Eine Seitendatei, die `heft.json` nicht nennt (von einem anderen Gerät, von außen), steht hinten
 * an; ein Name ohne Datei zählt nicht als Seite, bleibt aber beim Schreiben an seiner Stelle, bis die Datei wieder da
 * ist. Unbekannte Angaben bleiben erhalten.
 */
import { neuesBlatt, neueKennung, symbolAus, type Blatt, type Papier } from './modell';
import { HANDSCHRIFT_ENDUNG } from '../kern/pfade';
import { jsonObjekt, namenAus, reiheZusammenfuehren } from '../kern/reihen';
import { LAGEN, PAPIERARTEN, SEITENFORMATE, VORGABEN, type Lage, type PapierArt, type SeitenFormat } from './vorgaben';

const H = VORGABEN.heft;

export interface HeftAngaben {
  fassung: 1;
  format: SeitenFormat;
  lage: Lage;
  /** Papier neuer Seiten; jede Seite trägt ihr eigenes Papier in ihrer Datei und lässt sich einzeln ändern. */
  papier: Papier;
  /** Symbol vor dem Titel des Hefts; ohne Symbol fehlt die Angabe. */
  symbol?: string;
  /** Dateinamen der Seiten in ihrer Reihenfolge (ohne Ordner). */
  seiten: string[];
  /** Angaben, die MarkdownCraft nicht kennt (neuere Fassung, anderes Programm): bleiben beim Schreiben erhalten. */
  fremd: Record<string, unknown>;
}

/** Was beim Anlegen gewählt wird. */
export interface HeftWahl {
  format: SeitenFormat;
  lage: Lage;
  papier: PapierArt;
}

export const HEFT_VORGABE: HeftWahl = { format: H.format, lage: H.lage, papier: H.papier };

/** Quadratisch gibt es keine Lage (hoch und quer sind gleich). */
export function hatLage(format: SeitenFormat): boolean {
  const f = SEITENFORMATE.find((x) => x.id === format);
  return !!f && f.breiteMm !== f.hoeheMm;
}

/** Größe einer Seite in Blattpixeln (ganzzahlig). */
export function seitenMass(format: SeitenFormat, lage: Lage): { breite: number; hoehe: number } {
  const f = SEITENFORMATE.find((x) => x.id === format) ?? SEITENFORMATE[0];
  const kurz = Math.round(Math.min(f.breiteMm, f.hoeheMm) * H.pixelJeMm);
  const lang = Math.round(Math.max(f.breiteMm, f.hoeheMm) * H.pixelJeMm);
  return lage === 'quer' ? { breite: lang, hoehe: kurz } : { breite: kurz, hoehe: lang };
}

export function heftNeu(wahl: HeftWahl, seiten: string[] = []): HeftAngaben {
  return {
    fassung: 1,
    format: wahl.format,
    lage: hatLage(wahl.format) ? wahl.lage : 'hoch',
    papier: { art: wahl.papier, zeilenhoehe: VORGABEN.blatt.zeilenhoehe },
    seiten,
    fremd: {},
  };
}

/** Leere feste Seite im Format des Hefts, mit dem Papier neuer Seiten. */
export function seiteNeu(h: Pick<HeftAngaben, 'format' | 'lage' | 'papier'>): Blatt {
  const b = neuesBlatt(h.papier);
  const mass = seitenMass(h.format, h.lage);
  b.breite = mass.breite;
  b.hoehe = mass.hoehe;
  b.fest = true;
  return b;
}

/** Dateiname einer neuen Seite: eine Kennung statt einer Nummer, damit Umordnen keine Datei umbenennt. */
export function neuerSeitenName(): string {
  return `${neueKennung('seite')}${HANDSCHRIFT_ENDUNG}`;
}

// ---------- Lesen und Schreiben ----------

const BEKANNT = new Set(['fassung', 'format', 'lage', 'papier', 'symbol', 'seiten']);

function istFormat(w: unknown): w is SeitenFormat {
  return SEITENFORMATE.some((f) => f.id === w);
}

function papierAus(roh: unknown): Papier {
  const p = (roh && typeof roh === 'object' ? roh : {}) as Record<string, unknown>;
  const art = PAPIERARTEN.includes(p.art as PapierArt) ? (p.art as PapierArt) : H.papier;
  const zh = typeof p.zeilenhoehe === 'number' && Number.isFinite(p.zeilenhoehe) ? p.zeilenhoehe : VORGABEN.blatt.zeilenhoehe;
  const grenze = VORGABEN.blatt.grenzen.zeilenhoehe;
  return { art, zeilenhoehe: Math.min(grenze.max, Math.max(grenze.min, zh)) };
}

/** Name einer Seite in `seiten`: schlicht ein Dateiname dieses Ordners, nie ein Pfad. */
function istSeitenName(n: unknown): n is string {
  return typeof n === 'string' && n.toLowerCase().endsWith(HANDSCHRIFT_ENDUNG) && !n.includes('/') && !n.includes('\\') && n.length > HANDSCHRIFT_ENDUNG.length;
}

export type HeftLesen = { ok: true; heft: HeftAngaben } | { ok: false };

/** Liest `heft.json`; fehlende oder unbekannte Werte werden zur Vorgabe, doppelte Seiten zählen einmal. */
export function heftLesen(text: string): HeftLesen {
  let roh: unknown;
  try {
    roh = JSON.parse(text);
  } catch {
    return { ok: false };
  }
  if (!roh || typeof roh !== 'object' || Array.isArray(roh)) return { ok: false };
  const o = roh as Record<string, unknown>;
  const format = istFormat(o.format) ? o.format : H.format;
  const lage = LAGEN.includes(o.lage as Lage) && hatLage(format) ? (o.lage as Lage) : 'hoch';
  const seiten = Array.isArray(o.seiten) ? [...new Set(o.seiten.filter(istSeitenName))] : [];
  const fremd = Object.fromEntries(Object.entries(o).filter(([k]) => !BEKANNT.has(k)));
  const symbol = symbolAus(o.symbol);
  return { ok: true, heft: { fassung: 1, format, lage, papier: papierAus(o.papier), ...(symbol ? { symbol } : {}), seiten, fremd } };
}

/**
 * Setzt `symbol` in `heft.json`, null nimmt es heraus. Nur diese Angabe ändert sich: Alle anderen bleiben mit
 * ihrem Wert und an ihrer Stelle, auch unbekannte und solche, die MarkdownCraft beim Lesen zur Vorgabe machte (etwa ein
 * Format einer neueren Fassung). Ein neues Symbol steht vor `seiten` wie bei `heftSchreiben`, Setzen und Entfernen
 * ergeben also wieder denselben Text. Null, wenn sich die Datei nicht als JSON-Objekt lesen lässt.
 */
export function heftSymbolSetzen(text: string, symbol: string | null): string | null {
  let roh: unknown;
  try {
    roh = JSON.parse(text);
  } catch {
    return null;
  }
  if (!roh || typeof roh !== 'object' || Array.isArray(roh)) return null;
  const alt = roh as Record<string, unknown>;
  if (symbol ? alt.symbol === symbol : !Object.hasOwn(alt, 'symbol')) return text;
  const neu: Record<string, unknown> = {};
  for (const [schluessel, wert] of Object.entries(alt)) {
    if (schluessel === 'seiten' && symbol && !Object.hasOwn(alt, 'symbol')) neu.symbol = symbol;
    if (schluessel === 'symbol') {
      if (symbol) neu.symbol = symbol;
    } else neu[schluessel] = wert;
  }
  if (symbol && !Object.hasOwn(neu, 'symbol')) neu.symbol = symbol;
  return `${JSON.stringify(neu, null, 2)}\n`;
}

/** `heft.json` als Text: eingerückt, eine Seite je Zeile (der Sync-Dienst führt so zeilenweise zusammen). */
export function heftSchreiben(h: HeftAngaben): string {
  const papier = { art: h.papier.art, zeilenhoehe: h.papier.zeilenhoehe };
  const aus = { fassung: 1, format: h.format, lage: h.lage, papier, ...(h.symbol ? { symbol: h.symbol } : {}), seiten: h.seiten, ...h.fremd };
  return `${JSON.stringify(aus, null, 2)}\n`;
}

// ---------- Reihenfolge ----------

/**
 * Reihenfolge der Seiten aus `heft.json` und den Seitendateien, die es im Ordner wirklich gibt (`vorhanden`, in der
 * Reihenfolge des Seitenbaums): zuerst die genannten in ihrer Reihenfolge, dann die nicht genannten.
 */
export function seitenOrdnen(h: Pick<HeftAngaben, 'seiten'> | null, vorhanden: readonly string[]): string[] {
  const da = new Map(vorhanden.map((n) => [n.toLowerCase(), n]));
  const genannt: string[] = [];
  for (const n of h?.seiten ?? []) {
    const echt = da.get(n.toLowerCase());
    if (echt && !genannt.includes(echt)) genannt.push(echt);
  }
  return [...genannt, ...vorhanden.filter((n) => !genannt.includes(n))];
}

const gleich = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/**
 * Ganze Reihenfolge für `heft.json`: alle genannten Namen, auch solche, deren Datei gerade fehlt (noch nicht vom anderen
 * Gerät angekommen, von außen weggenommen), damit ihre Stelle bleibt, bis die Datei wieder da ist; dahinter die Seiten
 * der wirksamen Reihenfolge `ordnung`, die `heft.json` noch nicht nennt.
 */
function volleReihe(h: Pick<HeftAngaben, 'seiten'>, ordnung: readonly string[]): string[] {
  return [...h.seiten, ...ordnung.filter((n) => !h.seiten.some((g) => gleich(g, n)))];
}

/**
 * Seite `name` an Stelle `index` (0 vorn) der wirksamen Reihenfolge `ordnung`: eine neue Seite einfügen oder eine
 * vorhandene verschieben. Geschrieben wird die ganze Reihenfolge, auch bisher nicht genannte Seiten und Namen, deren
 * Datei gerade fehlt.
 */
export function seiteAnStelle(h: HeftAngaben, ordnung: readonly string[], name: string, index: number): HeftAngaben {
  const wirksam = ordnung.filter((n) => !gleich(n, name));
  const seiten = volleReihe(h, ordnung).filter((n) => !gleich(n, name));
  // Vorn ganz nach vorn, hinten ganz ans Ende, sonst direkt hinter die Seite davor (fehlende Namen bleiben bei ihr).
  const davor = index > 0 && index < wirksam.length ? wirksam[index - 1] : undefined;
  const stelle = index <= 0 ? 0 : davor ? seiten.findIndex((n) => gleich(n, davor)) + 1 : seiten.length;
  seiten.splice(stelle, 0, name);
  return { ...h, seiten };
}

export function ohneSeite(h: HeftAngaben, ordnung: readonly string[], name: string): HeftAngaben {
  return { ...h, seiten: volleReihe(h, ordnung).filter((n) => !gleich(n, name)) };
}

// ---------- Zusammenführen (Stufe 7) ----------

/**
 * Drei-Wege-Zusammenführung von `heft.json` (Stufe 7): `basis` zuletzt gemeinsam, `eigen` dieses Gerät, `fremd` jetzt
 * beim Speicher. Jede Angabe für sich: Was dieses Gerät geändert hat, gilt, sonst die Datei; unbekannte Angaben bleiben
 * mit ihrem Wert. Die Seiten führt `reiheZusammenfuehren` zusammen, so gehen Einfügen, Umstellen und Papierkorb beider
 * Geräte nicht verloren und das Ergebnis ist immer gültiges JSON (Zeile für Zeile wäre es das nicht sicher). Null, wenn
 * ein Stand kein JSON-Objekt ist.
 */
export function heftZusammenfuehren(basis: string, eigen: string, fremd: string): string | null {
  const b = jsonObjekt(basis);
  const e = jsonObjekt(eigen);
  const f = jsonObjekt(fremd);
  if (!b || !e || !f) return null;
  const hier = (s: string) => Object.hasOwn(e, s) !== Object.hasOwn(b, s) || JSON.stringify(e[s]) !== JSON.stringify(b[s]);
  // Reihenfolge der Angaben wie in der Datei; was nur dieses Gerät hat, vor die Angabe, die bei ihm folgt.
  const reihe = Object.keys(f);
  const eigeneReihe = Object.keys(e);
  eigeneReihe.forEach((s, i) => {
    if (reihe.includes(s)) return;
    const danach = eigeneReihe.slice(i + 1).find((x) => reihe.includes(x));
    reihe.splice(danach === undefined ? reihe.length : reihe.indexOf(danach), 0, s);
  });
  const aus: Record<string, unknown> = {};
  for (const s of reihe) {
    if (s === 'seiten') {
      aus.seiten = reiheZusammenfuehren(namenAus(b.seiten), namenAus(e.seiten), namenAus(f.seiten));
      continue;
    }
    const quelle = hier(s) ? e : f;
    if (Object.hasOwn(quelle, s)) aus[s] = quelle[s];
  }
  return `${JSON.stringify(aus, null, 2)}\n`;
}

/** Seitennummer aus einem Anker; die Regel steht bei den Links (`kern/links.ts`), für Heft und Blatt dieselbe. */
export { seiteAusAnker } from '../kern/links';
