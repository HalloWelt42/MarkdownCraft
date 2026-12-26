/**
 * Bestand der Übersicht aus dem Seitenbaum des offenen Bereichs: alle Dokumente (Markdown, Text,
 * Handschrift samt Heften, Scanmappen, gemalte Bilder) und die Mappen. Eine Mappe ist ein Ordner auf oberster Ebene; ihre Unterordner
 * sind Register. Die Sammelordner `Handschrift/`, `Scans/` und `Malerei/` sind keine Mappen: Was dort liegt, gilt als "Ohne Mappe".
 * Ohne DOM; Zeiten kommen über `geaendert`.
 */
import type { Knoten } from '../kern/vertrag';
import { dokumentArt, HANDSCHRIFT_ORDNER, KALENDER_ORDNER, MALEREI_ORDNER, SCAN_ORDNER } from '../kern/pfade';

export type DokArt = 'markdown' | 'text' | 'handschrift' | 'scan' | 'malerei' | 'kalender';

export interface Dok {
  /** Kennung des Knotens im Baum. */
  id: string;
  titel: string;
  art: DokArt;
  /** Wie es öffnet: als Seite (Datei), als Heft oder als Scanmappe (Ordner). */
  oeffnen: { wie: 'seite' | 'heft' | 'scan' | 'malerei' | 'kalender'; pfad: string };
  /** Ordner der Mappe, in der es liegt; fehlt: ohne Mappe. */
  mappe?: string;
  /** Name des Registers (Unterordner der Mappe), in dem es liegt. */
  register?: string;
  /** Letzte Änderung in ms; fehlt, wenn unbekannt. */
  geaendert?: number;
  /** Handschrift: welche Datei die Vorschau zeigt (beim Heft das Deckblatt seiner ersten Seite). */
  vorschau?: { datei: string; art: 'blatt' | 'deckblatt' };
  /** Zahl der Seiten, wo sie aus dem Baum hervorgeht (Heft); fehlt bei einer Seite oder wenn unbekannt. */
  seiten?: number;
}

export interface MappeEintrag {
  /** Ordner der Mappe im Bereich. */
  pfad: string;
  /** Kennung ihres Knotens im Baum (Ort für Neues darin). */
  id: string;
  titel: string;
  /** Unterordner, in der Reihenfolge des Baums. */
  register: { titel: string; id: string }[];
}

export interface Bestand {
  dokumente: Dok[];
  mappen: MappeEintrag[];
}

const SAMMELORDNER = new Set([HANDSCHRIFT_ORDNER, SCAN_ORDNER, KALENDER_ORDNER, MALEREI_ORDNER]);

/**
 * Im Baum ist ein Ordner eine Seite mit `ordner` (ohne `datei`, oder mit `index.md` bzw. `Ordner.md` als ihrem Text).
 * Hefte und Scanmappen sind Ordner, zählen aber als ein Dokument.
 */
function istBehaelter(k: Knoten): boolean {
  return !!k.ordner && !k.heft && !k.mappe && !k.kalender && !k.malerei && k.art === 'seite';
}

/** Ein Knoten als Dokument, oder null, wenn er keinen eigenen Inhalt hat (reiner Ordner, fremde Datei). */
function alsDok(k: Knoten): Omit<Dok, 'mappe' | 'register' | 'geaendert'> | null {
  if (k.mappe && k.ordner) return { id: k.id, titel: k.titel, art: 'scan', oeffnen: { wie: 'scan', pfad: k.ordner } };
  if (k.malerei && k.ordner) return { id: k.id, titel: k.titel, art: 'malerei', oeffnen: { wie: 'malerei', pfad: k.ordner } };
  if (k.kalender && k.ordner) return { id: k.id, titel: k.titel, art: 'kalender', oeffnen: { wie: 'kalender', pfad: k.ordner } };
  if (k.heft && k.ordner) {
    const blaetter = k.kinder.filter((x) => x.datei);
    const erste = blaetter[0]?.datei;
    return {
      id: k.id, titel: k.titel, art: 'handschrift', oeffnen: { wie: 'heft', pfad: k.ordner }, seiten: blaetter.length,
      ...(erste ? { vorschau: { datei: erste, art: 'deckblatt' as const } } : {}),
    };
  }
  if (k.art === 'seite' && k.datei) {
    const art = dokumentArt(k.datei);
    return { id: k.id, titel: k.titel, art, oeffnen: { wie: 'seite', pfad: k.datei }, ...(art === 'handschrift' ? { vorschau: { datei: k.datei, art: 'blatt' as const } } : {}) };
  }
  return null;
}

/** Bestand aus dem Baum; `geaendert` liefert die Zeit einer Datei oder eines Ordners. */
export function bestandBilden(baum: readonly Knoten[], geaendert: (pfad: string) => number | undefined): Bestand {
  const dokumente: Dok[] = [];
  const mappen: MappeEintrag[] = [];
  const aufnehmen = (k: Knoten, mappe?: MappeEintrag, register?: string): void => {
    const d = alsDok(k);
    if (!d) return;
    const zeit = geaendert(d.oeffnen.pfad);
    dokumente.push({ ...d, ...(mappe ? { mappe: mappe.pfad } : {}), ...(register ? { register } : {}), ...(zeit !== undefined ? { geaendert: zeit } : {}) });
  };
  /** Alles unter einem Knoten (samt ihm) in Mappe und Register. */
  const tief = (k: Knoten, mappe?: MappeEintrag, register?: string): void => {
    aufnehmen(k, mappe, register);
    if (k.heft || k.mappe || k.kalender || k.malerei) return;
    for (const kind of k.kinder) tief(kind, mappe, register);
  };
  for (const k of baum) {
    if (!istBehaelter(k)) {
      tief(k);
      continue;
    }
    // Die Sammelordner bleiben ohne Mappe; jeder andere Ordner oben ist eine Mappe.
    if (SAMMELORDNER.has(k.ordner as string)) {
      for (const kind of k.kinder) tief(kind);
      continue;
    }
    const mappe: MappeEintrag = { pfad: k.ordner as string, id: k.id, titel: k.titel, register: [] };
    mappen.push(mappe);
    aufnehmen(k, mappe);
    // Ein Ordner gleich in der Mappe ist ein Register; was tiefer liegt, gehört zu ihm.
    for (const kind of k.kinder) {
      if (istBehaelter(kind)) {
        mappe.register.push({ titel: kind.titel, id: kind.id });
        tief(kind, mappe, kind.titel);
      } else tief(kind, mappe);
    }
  }
  return { dokumente, mappen };
}

/** Neueste zuerst; ohne Zeit ans Ende, dann nach Titel. */
export function nachZeit(a: Dok, b: Dok): number {
  return (b.geaendert ?? -1) - (a.geaendert ?? -1) || a.titel.localeCompare(b.titel, 'de');
}

/** Treffer der Suche: alle Wörter im Titel, Groß- und Kleinschreibung egal. */
export function passt(d: Dok, suche: string): boolean {
  const woerter = suche.toLocaleLowerCase('de').split(/\s+/).filter(Boolean);
  const titel = d.titel.toLocaleLowerCase('de');
  return woerter.every((w) => titel.includes(w));
}

export type ZeitGruppe = 'heute' | 'gestern' | 'woche' | 'monat' | 'aelter' | 'unbekannt';

/** Gruppe für die Liste nach Zeit, bezogen auf `jetzt`. */
export function zeitGruppe(zeit: number | undefined, jetzt: number): ZeitGruppe {
  if (zeit === undefined) return 'unbekannt';
  const heute = new Date(jetzt);
  heute.setHours(0, 0, 0, 0);
  const t = heute.getTime();
  const TAG = 86_400_000;
  if (zeit >= t) return 'heute';
  if (zeit >= t - TAG) return 'gestern';
  if (zeit >= t - 6 * TAG) return 'woche';
  if (zeit >= t - 30 * TAG) return 'monat';
  return 'aelter';
}
