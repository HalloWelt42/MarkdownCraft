/**
 * Umfang eines Ordners als ZIP: welche Dateien mitgehen und unter welchem Pfad sie im ZIP stehen. Reine
 * Logik ohne Ablage; der Kern liefert Auflistung, eigene Pfade des Ordners und die Verweise seiner Seiten.
 *
 * - Mit geht alles unter den eigenen Pfaden des Ordners: die Datei seiner Seite, der Unterseiten-Ordner und, bei einer
 *   Anhangregel mit `{seite}`, der Anhangordner der Seite. Ausgenommen ist alles, in dessen Pfad ein Teil mit Punkt
 *   beginnt (`.klartext/`, `.git/`, `.DS_Store`), wie im Seitenbaum.
 * - Dazu kommen die Dateien, auf die seine Seiten mit einem Pfad verweisen (Bilder, Handschrift-Notizen, Anhänge im
 *   gemeinsamen Anhangordner wie `assets/`), wo immer sie im Bereich liegen, solange sie selbst keine Textseiten sind.
 *   Aus einem gemeinsamen Anhangordner geht so nur mit, was die Seiten des Ordners brauchen. Eine solche Datei mit
 *   Punkt im Pfad bleibt draußen und steht mit Grund in `ausgelassen`, damit die Oberfläche sie nennt.
 * - Eine Datei mit Backslash in ihrem Pfad im ZIP bleibt draußen und steht mit Grund in `ausgelassen`: ZIP-Programme
 *   lesen ihn als Trenner zwischen Ordnern, die Datei käme unter einem anderen Pfad an.
 * - Wurzel des ZIP ist der tiefste Ordner, in dem alle mitgenommenen Dateien liegen, mindestens aber der Ordner, in dem
 *   der exportierte Ordner steht (beim ganzen Bereich seine Wurzel). Alle Pfade im ZIP sind relativ dazu, darum
 *   bleiben Links und Bildpfade zwischen den Dateien gültig, auch auf Dateien weiter oben im Bereich.
 */
import type { Eintrag, RelPfad } from '../ablage/schnittstelle';
import { elternPfad, gemeinsamerOrdner, istHandschrift, istSeitenDatei, istVerborgen, liegtIn } from './pfade';

export interface ExportDatei {
  /** Pfad im Bereich. */
  pfad: RelPfad;
  /** Pfad im ZIP, relativ zu seiner Wurzel. */
  imZip: string;
  /** Größe in Bytes nach der Auflistung, falls bekannt. */
  groesse?: number;
  /** Zuletzt geändert (ms seit 1970), falls bekannt. */
  geaendert?: number;
}

/** Warum eine Datei, die mitgehen sollte, nicht ins ZIP kommt. */
export type AuslassGrund = 'verborgen' | 'backslash';

export interface AusgelasseneDatei {
  /** Pfad im Bereich. */
  pfad: RelPfad;
  grund: AuslassGrund;
}

export interface ExportUmfang {
  /** Name des Ordners (für den Namen des ZIP). */
  name: string;
  /** Wurzel des ZIP im Bereich ("" = Wurzel des Bereichs). */
  wurzel: RelPfad;
  dateien: ExportDatei[];
  /** Summe der bekannten Größen. */
  bytes: number;
  /** Dateien, die mitgehen sollten, aber nicht ins ZIP kommen, mit Grund. */
  ausgelassen: AusgelasseneDatei[];
}

export interface UmfangQuellen {
  name: string;
  /** Ordner im Bereich, in dem der exportierte Ordner steht ("" = Wurzel des Bereichs); das ZIP beginnt hier oder höher. */
  ort: RelPfad;
  /** Eigene Pfade des Ordners (Dateien oder Ordner); "" steht für den ganzen Bereich. */
  teile: RelPfad[];
  /** Auflistung des Bereichs (rekursiv). */
  eintraege: readonly Eintrag[];
  /** Pfade im Bereich, auf die eine Seite mit einem Pfad verweist (ohne Wiki-Links und Adressen im Netz). */
  verweise: (seite: RelPfad) => RelPfad[];
}

/** Eine Textseite (Markdown, Text) geht nur als Seite eines Ordners mit, nie als Anhang einer anderen. */
function istTextseite(pfad: RelPfad): boolean {
  return istSeitenDatei(pfad) && !istHandschrift(pfad);
}

function imZip(pfad: RelPfad, wurzel: RelPfad): string {
  return wurzel === '' ? pfad : pfad.slice(wurzel.length + 1);
}

const nachPfad = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Tiefster Ordner, in dem `ort` und alle Dateien liegen. */
function wurzelFuer(ort: RelPfad, pfade: Iterable<RelPfad>): RelPfad {
  let wurzel = ort;
  for (const pfad of pfade) wurzel = gemeinsamerOrdner(wurzel, elternPfad(pfad));
  return wurzel;
}

export function umfangBestimmen(q: UmfangQuellen): ExportUmfang {
  const dateien = new Map<RelPfad, Eintrag>();
  for (const e of q.eintraege) dateien.set(e.pfad, e);
  const gewaehlt = new Map<RelPfad, Eintrag>();
  const ausgelassen = new Map<RelPfad, AuslassGrund>();
  for (const e of q.eintraege) {
    if (e.art === 'datei' && !istVerborgen(e.pfad) && q.teile.some((t) => liegtIn(e.pfad, t))) gewaehlt.set(e.pfad, e);
  }
  // Verweise der Seiten im Ordner; mitgenommene Dateien sind keine Textseiten und verweisen darum nicht weiter.
  for (const seite of [...gewaehlt.keys()].filter(istTextseite)) {
    for (const ziel of q.verweise(seite)) {
      const e = dateien.get(ziel);
      if (!e || e.art !== 'datei' || gewaehlt.has(ziel) || istTextseite(ziel)) continue;
      if (istVerborgen(ziel)) ausgelassen.set(ziel, 'verborgen');
      else gewaehlt.set(ziel, e);
    }
  }
  // Ein Backslash zählt nur in dem Teil des Pfads, der im ZIP steht. Fällt eine Datei weg, rückt die Wurzel höchstens
  // tiefer, die Pfade der übrigen werden dadurch nur kürzer und bleiben ohne Backslash.
  const vorher = wurzelFuer(q.ort, gewaehlt.keys());
  for (const pfad of [...gewaehlt.keys()]) {
    if (!imZip(pfad, vorher).includes('\\')) continue;
    gewaehlt.delete(pfad);
    ausgelassen.set(pfad, 'backslash');
  }
  const wurzel = wurzelFuer(q.ort, gewaehlt.keys());
  const liste = [...gewaehlt.values()]
    .map((e): ExportDatei => ({ pfad: e.pfad, imZip: imZip(e.pfad, wurzel), groesse: e.fassung?.groesse, geaendert: e.fassung?.geaendert }))
    .sort((a, b) => nachPfad(a.imZip, b.imZip));
  return {
    name: q.name,
    wurzel,
    dateien: liste,
    bytes: liste.reduce((summe, d) => summe + (d.groesse ?? 0), 0),
    ausgelassen: [...ausgelassen].map(([pfad, grund]) => ({ pfad, grund })).sort((a, b) => nachPfad(a.pfad, b.pfad)),
  };
}
