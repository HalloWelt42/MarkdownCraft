/**
 * Vorrat ohne Netz: welche gebauten Dateien in welches Paket gehören, Grenzen und Fristen, Namen der
 * Zwischenspeicher und die Nachrichten zwischen Seite und Service Worker. Einzige Stelle für diese Regeln; der Bau
 * (`vite-vorrat.ts`), der Worker (`dienst/`) und die Seite (`anschluss.svelte.ts`) lesen sie von hier.
 *
 * Ein Paket ist eine Liste `{pfad, sha256, bytes}` aus dem Bau. Arten:
 * - `pflicht`: kommt bei der Installation vollständig in den Vorrat; fehlt eine Datei oder weicht ihre Prüfsumme ab,
 *   scheitert die Installation und die vorige Fassung bleibt.
 * - `nachgeladen`: kommt nach der Installation im Hintergrund dazu (Satzkern für PDF, 30 MB WebAssembly).
 * - `laufzeit`: kommt beim ersten Gebrauch in den Vorrat (Rest der Zeichnung, CJK-Schrift der Skizze).
 * Abgelegt wird in jedem Fall nur, was die Prüfsumme der Liste trägt; so landet nie eine Anmeldeseite oder eine
 * halb übertragene Datei im Vorrat.
 */
import { ZEICHNUNG_ORDNER } from '../integration/zeichnung/ort';
import { ZEICHNUNG_KERN } from '../integration/zeichnung/vorrat-kern';
import { SCHRIFT_ORDNER } from '../integration/skizze/schriftpfad';
import { BILDER_WURZEL, MALBUCH_BILDER } from '../oberflaeche/hilfe/bilder';

export type PaketArt = 'pflicht' | 'nachgeladen' | 'laufzeit';

export interface PaketRegel {
  name: string;
  art: PaketArt;
  /** Pfade relativ zur Wurzel der App, ohne führenden Schrägstrich. */
  muster: readonly RegExp[];
  ohne?: readonly RegExp[];
}

export interface PaketDatei {
  pfad: string;
  sha256: string;
  bytes: number;
}

export interface PaketListe {
  name: string;
  art: PaketArt;
  dateien: PaketDatei[];
}

/** Was der Worker über ein Paket weiß, ohne die Liste geladen zu haben (steht in `sw.js`). */
export interface PaketVerweis {
  name: string;
  art: PaketArt;
  /** Pfad der Liste, etwa `vorrat/huelle.1a2b3c4d.json`. */
  liste: string;
  /** Prüfsumme der Liste selbst. */
  sha256: string;
  dateien: number;
  bytes: number;
}

const genau = (pfade: readonly string[], ordner: string) =>
  pfade.map((p) => new RegExp(`^${`${ordner}/${p}`.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`));

const hilfe = BILDER_WURZEL.replace(/^\/+/, '');

/** Pakete in der Reihenfolge der Zuordnung: Die erste passende Regel gewinnt. */
export const PAKETE: readonly PaketRegel[] = [
  {
    // PDF-Satz im Browser: WebAssembly, Schriften als TTF, Anzeige des Ergebnisses, Sprachdateien für die
    // Alternativtexte der Formeln (Grundregeln, Deutsch, Englisch als Rückfall) und der Wandler für Schriften aus
    // Zeichnungen. Die Schriften im TTF-Format braucht nur der Satz; KaTeX liefert TTF nur als Altformat, das kein
    // heutiger Browser lädt. Dazu die Lizenzliste der Rust-Bausteine im WebAssembly (src/lizenzen/rust-satzkern.json,
    //): Die Ansicht "Lizenzen" lädt sie überall, ohne Netz ist sie da, sobald der Satzkern da ist.
    name: 'satzkern',
    art: 'nachgeladen',
    muster: [
      /^assets\/[^/]+\.wasm$/,
      /^assets\/rust-satzkern-[^/]+\.js$/,
      /^assets\/pdf\.worker[^/]*\.m?js$/,
      /^assets\/[^/]+\.ttf$/,
      /^assets\/(base|de|en)-[^/]+\.json$/,
      /^assets\/decompress-[^/]+\.js$/,
    ],
    ohne: [/^assets\/KaTeX_/],
  },
  // Lizenzliste der Rust-Bausteine der App für den Rechner (src/lizenzen/rust.json): braucht nur die App, im Browser
  // nur, falls jemand sie dort öffnet. Die Listen der App-Oberfläche und des Sync-Dienstes (oberflaeche-*.js,
  // dienst-*.js) gehören zur Hülle, damit die Ansicht "Lizenzen" ohne Netz geht.
  { name: 'lizenzen-app', art: 'laufzeit', muster: [/^assets\/rust-[^/]+\.js$/] },
  {
    name: 'huelle',
    art: 'pflicht',
    muster: [
      /^index\.html$/,
      /^assets\//,
      /^site\.webmanifest$/,
      /^oeffentlich\/seite\.js$/,
      /^(favicon[^/]*|apple-touch-icon\.png|icon-(?!mac-)[^/]+\.png|symbol[^/]*\.svg)$/,
    ],
    // Altformate von Schriften (jeder heutige Browser nimmt WOFF2), Prüfstand und Bauhilfen.
    ohne: [/\.woff$/, /\.ttf$/, /^assets\/pruefstand[-.]/, /^assets\/manifest-/, /\.map$/],
  },
  { name: 'hilfe', art: 'pflicht', muster: [new RegExp(`^${hilfe}/`)] },
  // Hunderte Bilder: jedes kommt dazu, sobald sein Kapitel offen war. Die Texte gehören zur Hülle.
  { name: 'malbuch', art: 'laufzeit', muster: [new RegExp(`^${MALBUCH_BILDER}/`)] },
  { name: 'skizze-cjk', art: 'laufzeit', muster: [new RegExp(`^${SCHRIFT_ORDNER}/fonts/Xiaolai/`)] },
  { name: 'skizze', art: 'pflicht', muster: [new RegExp(`^${SCHRIFT_ORDNER}/`)] },
  { name: 'zeichnung', art: 'pflicht', muster: genau(ZEICHNUNG_KERN, ZEICHNUNG_ORDNER) },
  { name: 'zeichnung-rest', art: 'laufzeit', muster: [new RegExp(`^${ZEICHNUNG_ORDNER}/`)] },
];

/** Paket eines gebauten Pfads; null, wenn er in keinen Vorrat gehört. */
export function paketVon(pfad: string, pakete: readonly PaketRegel[] = PAKETE): PaketRegel | null {
  for (const p of pakete) {
    if (p.ohne?.some((r) => r.test(pfad))) continue;
    if (p.muster.some((r) => r.test(pfad))) return p;
  }
  return null;
}

/** Ordnet die Dateien des Baus den Paketen zu; Pakete ohne Datei fehlen. */
export function paketeBilden(dateien: readonly PaketDatei[], pakete: readonly PaketRegel[] = PAKETE): PaketListe[] {
  const listen = new Map<string, PaketListe>();
  for (const d of [...dateien].sort((a, b) => a.pfad.localeCompare(b.pfad))) {
    const regel = paketVon(d.pfad, pakete);
    if (!regel) continue;
    let liste = listen.get(regel.name);
    if (!liste) listen.set(regel.name, (liste = { name: regel.name, art: regel.art, dateien: [] }));
    liste.dateien.push(d);
  }
  return pakete.map((p) => listen.get(p.name)).filter((l): l is PaketListe => !!l);
}

/**
 * Pfad einer Anfrage im Vorrat: ohne führenden Schrägstrich, entschlüsselt, ein Ordner steht für seine `index.html`
 * (die Zeichnung wird als `/zeichnung/?...` eingebettet). Null für Pfade, die aus der Wurzel führen.
 */
export function vorratPfad(pathname: string): string | null {
  let pfad: string;
  try {
    pfad = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  pfad = pfad.replace(/^\/+/, '');
  if (pfad.split('/').some((t) => t === '..' || t === '.')) return null;
  return pfad === '' || pfad.endsWith('/') ? `${pfad}index.html` : pfad;
}

// ---- Bau ----

/** Ordner der Paketlisten im Bau (`dist/vorrat/<paket>.<prüfsumme>.json`). */
export const VORRAT_ORDNER = 'vorrat';
export const WORKER_DATEI = 'sw.js';

/** Fassung des Baus: Version der App und die ersten Zeichen der Prüfsumme über alle Paketlisten. */
export function fassungAus(version: string, gesamtSumme: string): string {
  return `${version}-${gesamtSumme.slice(0, 10)}`;
}

// ---- Zur Laufzeit ----

export const VORRAT_VORGABEN = {
  /** So lange wartet ein Seitenaufruf auf das Netz, bevor die App aus dem Vorrat kommt. */
  seitenFristMs: 3_000,
  /** Gleichzeitige Abrufe beim Einlagern. */
  gleichzeitig: 6,
  /** In diesem Fenster nach dem Start lädt eine neue Fassung von selbst (wenn nichts dagegen spricht). */
  startfensterMs: 10_000,
  /** Abstand der Suche nach einer neuen Fassung bei sichtbarem Fenster. */
  pruefTaktMs: 60_000,
  /** Nach der letzten Eingabe gilt die Seite erst nach dieser Zeit als ruhig. */
  eingabeRuheMs: 5_000,
  /** War der Speicher beim Einrichten einer Fassung voll, versucht der Worker sie erst nach dieser Pause wieder. */
  kontingentPauseMs: 60 * 60_000,
} as const;

/** Grenzen, die Einstellungen sind (Einstellungen, Tab Speichern, "Ohne Netz"). */
export const OHNE_NETZ_VORGABEN = {
  /** So viele zuletzt geöffnete zentrale Bereiche hält das Gerät mit allen Texten vor. */
  bereiche: 3,
  /** Höchstens so viele Bytes Text je Bereich. */
  texteBytes: 50 * 1024 * 1024,
  /** Höchstens so viele Bytes Bilder und andere Dateien im Spiegel (nach dem ersten Ansehen). */
  bilderBytes: 200 * 1024 * 1024,
} as const;

export const ZWISCHENSPEICHER = {
  /** Vorrat einer Fassung; die vorige bleibt bis zum nächsten Wechsel für offene ältere Tabs. */
  vorratVorsilbe: 'klartext-vorrat-',
  /** Konfiguration der Auslieferung (ohne Prüfsumme, nur nach Prüfung des Inhalts). */
  laufzeit: 'klartext-laufzeit',
  /** Bilder und andere Dateien der zentralen Bereiche, nach dem ersten Ansehen. */
  spiegel: 'klartext-spiegel',
  /** Buchseiten aus BücherFreunde, die schon einmal zu sehen waren; der Worker fasst sie nicht an. */
  buchseiten: 'markdowncraft-buchseiten',
  /** Merkzettel des Workers (aktive und vorige Fassung, Grenzen). */
  meta: 'klartext-meta',
} as const;

export const vorratName = (fassung: string) => `${ZWISCHENSPEICHER.vorratVorsilbe}${fassung}`;

export { KOPF, type SpiegelGrund } from './kopf';

// ---- Nachrichten zwischen Seite und Worker ----

export interface PaketStand {
  art: PaketArt;
  /** Vollständig im Vorrat. */
  fertig: boolean;
  dateien: number;
  bytes: number;
}

export interface WorkerStand {
  fassung: string;
  /** Einstiegsskript der Seite dieser Fassung (an ihm erkennt eine Seite, ob sie schon diese Fassung ist). */
  einstieg: string;
  pakete: Record<string, PaketStand>;
}

export type AnWorker =
  | { art: 'stand' }
  | { art: 'uebernehmen' }
  | { art: 'nachladen' }
  | { art: 'grenzen'; spiegelBytes: number };

export type VomWorker =
  | { art: 'stand'; stand: WorkerStand }
  | { art: 'paket'; name: string; fertig: boolean; fehler?: string };
