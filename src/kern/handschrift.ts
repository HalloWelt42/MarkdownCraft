/**
 * Bereich Handschrift (Stufe 3) als Sicht auf den Seitenbaum, ohne Zugriff auf die Ablage (reine Funktionen).
 * Ablage nach docs/FORMAT.md, Abschnitt Handschrift:
 *
 * - Der Ordner `Handschrift/` des Bereichs ist der Bereich Handschrift.
 * - Ein loses Blatt ist eine Handschrift-Notiz direkt darin (`Handschrift/<Titel>.handschrift.svg`).
 * - Ein Stapel ist ein Ordner direkt darin ohne eigene Seite (`Handschrift/<Stapel>/`); seine Blätter sind die
 *   Handschrift-Notizen in diesem Ordner. Anderes im Ordner (Textseiten, Unterordner) gehört nicht zum Stapel und bleibt
 *   im Seitenbaum, wie es ist.
 * - Ein Heft (Stufe 4) ist ein Ordner direkt darin mit `heft.json`; seine Seiten sind die Handschrift-Notizen in diesem
 *   Ordner, ihre Reihenfolge steht in `heft.json` (`handschrift/heft.ts`, `heftSeitenOrdnen`).
 * - Die Reihenfolge ist die des Seitenbaums, also die gemerkte aus `.klartext/reihenfolge.json` oder natürlich sortiert.
 *
 * Die Hülle zeigt daraus die Übersicht (`oberflaeche/handschrift/`) und blättert in einem Stapel oder Heft.
 */
import type { RelPfad } from '../ablage/schnittstelle';
import type { Knoten } from './vertrag';
import { dateiName, elternPfad, HANDSCHRIFT_ORDNER, istHandschrift, natuerlich } from './pfade';
import { seitenOrdnen, type HeftAngaben } from '../handschrift/heft';

export interface BlattEintrag {
  art: 'blatt';
  /** Kennung im Seitenbaum (Pfad der Datei). */
  id: string;
  datei: RelPfad;
  titel: string;
}

export interface StapelEintrag {
  art: 'stapel';
  /** Kennung im Seitenbaum (Pfad des Ordners). */
  id: string;
  ordner: RelPfad;
  titel: string;
  blaetter: BlattEintrag[];
}

export interface HeftEintrag {
  art: 'heft';
  /** Kennung im Seitenbaum (Pfad des Ordners). */
  id: string;
  ordner: RelPfad;
  titel: string;
  /** Seitendateien in der Reihenfolge des Seitenbaums; die Reihenfolge des Hefts gibt `heftSeitenOrdnen`. */
  seiten: BlattEintrag[];
}

export type BereichEintrag = BlattEintrag | StapelEintrag | HeftEintrag;

/** Sortierungen der Übersicht; "eigene" ist die gemerkte Reihenfolge des Seitenbaums. */
export const SORTIERUNGEN = ['eigene', 'zuletzt', 'name', 'art'] as const;
export type Sortierung = (typeof SORTIERUNGEN)[number];

export function istSortierung(wert: unknown): wert is Sortierung {
  return typeof wert === 'string' && (SORTIERUNGEN as readonly string[]).includes(wert);
}

/**
 * Sortierung, die eine Übersicht wirklich zeigt: Im Stapel gibt es nur Blätter, "art" ordnet dort nichts und gilt als
 * die eigene Reihenfolge (dann lässt sich dort auch umordnen).
 */
export function wirksameSortierung(sorte: Sortierung, imStapel: boolean): Sortierung {
  return imStapel && sorte === 'art' ? 'eigene' : sorte;
}

/** Knoten des Ordners `Handschrift/` (als Ordner ohne Datei oder als Seite mit Unterordner). */
export function handschriftWurzel(baum: readonly Knoten[]): Knoten | undefined {
  return baum.find((k) => k.ordner === HANDSCHRIFT_ORDNER);
}

function blattVon(k: Knoten): BlattEintrag | null {
  return k.datei && istHandschrift(k.datei) ? { art: 'blatt', id: k.id, datei: k.datei, titel: k.titel } : null;
}

/** Ein Stapel ist ein Ordner direkt in `Handschrift/` ohne eigene Seite und ohne `heft.json`. */
export function istStapelKnoten(k: Knoten): boolean {
  return k.art === 'seite' && !k.datei && !k.heft && !!k.ordner && elternPfad(k.ordner) === HANDSCHRIFT_ORDNER;
}

/** Ein Heft ist ein Ordner mit `heft.json` (der Seitenbaum markiert ihn); in der Übersicht nur direkt in `Handschrift/`. */
export function istHeftKnoten(k: Knoten | undefined): boolean {
  return !!k && k.art === 'seite' && !k.datei && !!k.heft && !!k.ordner;
}

/** Der Ordner `Handschrift/` ohne eigene Seite ist der Bereich Handschrift. */
export function istHandschriftBereich(k: Knoten): boolean {
  return k.ordner === HANDSCHRIFT_ORDNER && !k.datei;
}

/**
 * Der Bereich Handschrift, Stapel und Hefte stehen im Baum wie Seiten ohne Text, sind aber keine: Sie öffnen ihre
 * eigene Ansicht, nie eine leere Textseite `Ordner.md`.
 */
export function istHandschriftOrdner(k: Knoten): boolean {
  return istHandschriftBereich(k) || istStapelKnoten(k) || istHeftKnoten(k);
}

function heftVon(k: Knoten): HeftEintrag {
  const seiten = k.kinder.map(blattVon).filter((b): b is BlattEintrag => b !== null);
  return { art: 'heft', id: k.id, ordner: k.ordner as RelPfad, titel: k.titel, seiten };
}

/** Das Heft im Ordner `ordner` (überall im Bereich, etwa nach Verschieben im Baum). */
export function heftImOrdner(baum: readonly Knoten[], ordner: RelPfad): HeftEintrag | undefined {
  const k = knotenSuchen(baum, ordner);
  return k && istHeftKnoten(k) ? heftVon(k) : undefined;
}

function knotenSuchen(baum: readonly Knoten[], id: string): Knoten | undefined {
  for (const k of baum) {
    if (k.id === id || k.ordner === id) return k;
    const ordner = k.ordner ?? k.id;
    if (id.startsWith(`${ordner}/`)) return knotenSuchen(k.kinder, id);
  }
  return undefined;
}

/** Seiten des Hefts in seiner Reihenfolge (`heft.json`, nicht genannte hinten; `handschrift/heft.ts`). */
export function heftSeitenOrdnen(heft: HeftEintrag, angaben: Pick<HeftAngaben, 'seiten'> | null): BlattEintrag[] {
  const nachName = new Map(heft.seiten.map((b) => [dateiName(b.datei), b]));
  return seitenOrdnen(angaben, heft.seiten.map((b) => dateiName(b.datei))).map((n) => nachName.get(n)).filter((b): b is BlattEintrag => !!b);
}

/** Liegt die Datei als Seite in einem Heft: das Heft (die Stelle ergibt erst die Reihenfolge aus `heft.json`). */
export function heftVonSeite(baum: readonly Knoten[], datei: RelPfad): HeftEintrag | undefined {
  if (!istHandschrift(datei)) return undefined;
  const heft = heftImOrdner(baum, elternPfad(datei));
  return heft?.seiten.some((b) => b.datei === datei) ? heft : undefined;
}

function stapelVon(k: Knoten): StapelEintrag {
  const blaetter = k.kinder.map(blattVon).filter((b): b is BlattEintrag => b !== null);
  return { art: 'stapel', id: k.id, ordner: k.ordner as RelPfad, titel: k.titel, blaetter };
}

/** Lose Blätter, Stapel und Hefte in der Reihenfolge des Seitenbaums. */
export function bereichEintraege(baum: readonly Knoten[]): BereichEintrag[] {
  const wurzel = handschriftWurzel(baum);
  if (!wurzel) return [];
  const liste: BereichEintrag[] = [];
  for (const k of wurzel.kinder) {
    const blatt = blattVon(k);
    if (blatt) liste.push(blatt);
    else if (istStapelKnoten(k)) liste.push(stapelVon(k));
    else if (istHeftKnoten(k) && elternPfad(k.id) === HANDSCHRIFT_ORDNER) liste.push(heftVon(k));
  }
  return liste;
}

/** Der Stapel im Ordner `ordner` (etwa `Handschrift/Ideen`). */
export function stapelImOrdner(baum: readonly Knoten[], ordner: RelPfad): StapelEintrag | undefined {
  return bereichEintraege(baum).find((e): e is StapelEintrag => e.art === 'stapel' && e.ordner === ordner);
}

/** Liegt die Datei als Blatt in einem Stapel: der Stapel und ihre Stelle darin. */
export function stapelVonBlatt(baum: readonly Knoten[], datei: RelPfad): { stapel: StapelEintrag; index: number } | undefined {
  const stapel = stapelImOrdner(baum, elternPfad(datei));
  if (!stapel) return undefined;
  const index = stapel.blaetter.findIndex((b) => b.datei === datei);
  return index < 0 ? undefined : { stapel, index };
}

/** Ist die Datei ein loses Blatt (direkt in `Handschrift/`)? */
export function istLosesBlatt(datei: RelPfad): boolean {
  return istHandschrift(datei) && elternPfad(datei) === HANDSCHRIFT_ORDNER;
}

/** Wann ein Eintrag zuletzt geändert wurde: ein Blatt mit seiner Datei, Stapel und Heft mit ihrem jüngsten Blatt. */
export function geaendertVon(e: BereichEintrag, geaendert: (pfad: RelPfad) => number | undefined): number | undefined {
  if (e.art === 'blatt') return geaendert(e.datei);
  const zeiten = (e.art === 'stapel' ? e.blaetter : e.seiten).map((b) => geaendert(b.datei)).filter((z): z is number => z !== undefined);
  return zeiten.length ? Math.max(...zeiten) : undefined;
}

const ART_FOLGE: Record<BereichEintrag['art'], number> = { stapel: 0, heft: 1, blatt: 2 };

/**
 * Sortierte Kopie. "eigene" behält die Reihenfolge des Seitenbaums, "zuletzt" das Neueste zuerst (ohne Zeit ans Ende),
 * "name" natürlich, "art" Stapel, dann Hefte, dann Blätter und darin nach Name.
 */
export function sortieren<T extends BereichEintrag>(liste: readonly T[], sorte: Sortierung, geaendert: (pfad: RelPfad) => number | undefined): T[] {
  const kopie = [...liste];
  const name = (a: T, b: T) => natuerlich.compare(a.titel, b.titel);
  if (sorte === 'name') kopie.sort(name);
  else if (sorte === 'art') kopie.sort((a, b) => ART_FOLGE[a.art] - ART_FOLGE[b.art] || name(a, b));
  else if (sorte === 'zuletzt') {
    const zeit = new Map(kopie.map((e) => [e.id, geaendertVon(e, geaendert) ?? Number.NEGATIVE_INFINITY]));
    kopie.sort((a, b) => (zeit.get(b.id) ?? 0) - (zeit.get(a.id) ?? 0) || name(a, b));
  }
  return kopie;
}
