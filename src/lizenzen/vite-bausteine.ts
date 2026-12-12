/**
 * Vite-Plugin (nur beim Bau): welche npm-Pakete im ausgelieferten Bau stecken. Gezählt wird, was im
 * Ergebnis landet, nicht was package.json nennt: jedes Modul mit Code im Ergebnis (auch in den Workern), jedes
 * Stylesheet und jede Datei, die der Bau aus einem Paket mitliefert (Schriften, Sprachdateien, WebAssembly). Code,
 * den der Bündler selbst einsetzt (etwa die Ladehilfe für Module), zählt zu dessen Paket.
 *
 * Zwei Arbeitsweisen:
 * - Mit `ausgabe` schreibt der Bau die Pakete in diese Datei; so ermittelt `node tools/lizenzen.mjs oberflaeche` die
 *   Liste der App-Oberfläche (src/lizenzen/oberflaeche.json).
 * - Sonst prüft jeder Bau, dass jedes Paket mit genau dieser Fassung in der Liste steht, und bricht sonst ab. So
 *   kommt kein Paket ohne Lizenztext in die App; die Liste selbst entsteht nie im normalen Bau (der braucht weder
 *   Netz noch cargo).
 *
 * Läuft in Node. Die Node-Module werden über eine eigene schmale Schnittstelle angesprochen, weil das Projekt
 * keine Node-Typen einbindet.
 */
import type { Plugin } from 'vite';

/** Ein npm-Paket im Bau. */
export interface GebautesPaket {
  name: string;
  fassung: string;
  /** Ordner des Pakets relativ zur Wurzel des Projekts, mit `/`. */
  ordner: string;
}

/** Liste der App-Oberfläche, relativ zur Wurzel des Projekts. */
export const OBERFLAECHE_LISTE = 'src/lizenzen/oberflaeche.json';

interface DateiSystem {
  readFileSync(pfad: string, kodierung: 'utf-8'): string;
  writeFileSync(pfad: string, daten: string): void;
  existsSync(pfad: string): boolean;
}

interface PfadModul {
  join(...teile: string[]): string;
  relative(von: string, nach: string): string;
}

async function nodeModule(): Promise<{ fs: DateiSystem; pfad: PfadModul }> {
  const fsName = 'node:fs';
  const pfadName = 'node:path';
  const [fs, pfad] = await Promise.all([import(/* @vite-ignore */ fsName), import(/* @vite-ignore */ pfadName)]);
  return { fs: fs as DateiSystem, pfad: pfad as PfadModul };
}

/** Die genutzten Teile eines Ergebnisses von Rolldown. */
interface Ergebnis {
  type: 'chunk' | 'asset';
  fileName: string;
  modules?: Record<string, { renderedLength: number }>;
  originalFileNames?: readonly string[];
}

const STIL = /\.(css|scss|sass|less)$/;

export type Herkunft =
  | { art: 'paket'; ordner: string }
  | { art: 'eingesetzt'; name: string }
  | { art: 'eigen' }
  | { art: 'unbekannt' };

/**
 * Woher ein Modul oder eine mitgelieferte Datei stammt: aus einem Paket (Ordner bis zum Paket nach dem letzten
 * `node_modules`; verschachtelte Pakete zählen mit ihrer eigenen Fassung), vom Bündler eingesetzt (`\0vite/...`,
 * zählt zum Paket dieses Namens), eigener Code unter der Wurzel oder unbekannt (dann bricht der Bau ab).
 * @param kennung Modulkennung (absolut oder virtuell) oder Pfad relativ zur Wurzel
 */
export function herkunftVon(kennung: string, wurzel: string): Herkunft {
  let pfad = kennung.replace(/\\/g, '/').split('?')[0];
  if (pfad.startsWith('\0')) {
    pfad = pfad.slice(1);
    const eingesetzt = /^((?:@[^/]+\/)?[^/.]+)\//.exec(pfad);
    if (eingesetzt) return { art: 'eingesetzt', name: eingesetzt[1] };
  }
  if (!pfad.startsWith('/')) pfad = `${wurzel}/${pfad}`;
  const paket = /^(.*\/node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(pfad);
  if (paket) return { art: 'paket', ordner: paket[1] };
  return pfad.startsWith(`${wurzel}/`) ? { art: 'eigen' } : { art: 'unbekannt' };
}

/** Ob ein Modul etwas zum Ergebnis beiträgt: Code im Ergebnis oder ein Stylesheet (landet als eigene Datei). */
function traegtBei(kennung: string, laenge: number): boolean {
  return laenge > 0 || STIL.test(kennung.split('?')[0]);
}

export interface BausteinOptionen {
  /** Datei, in die der Bau die Pakete schreibt, statt sie gegen die Liste zu prüfen. */
  ausgabe?: string;
}

/**
 * Plugin für den Hauptbau und eines je Worker-Bau (`worker.plugins`); beide sammeln in dieselbe Menge, geprüft oder
 * geschrieben wird am Ende des Hauptbaus (die Worker sind dann gebaut).
 */
export function bausteineErfassen({ ausgabe }: BausteinOptionen = {}): { haupt: Plugin; worker: () => Plugin } {
  const ordner = new Set<string>();
  const eingesetzt = new Set<string>();
  const unbekannt = new Set<string>();
  let wurzel = '';

  const sammeln = (ergebnisse: Record<string, Ergebnis>) => {
    for (const e of Object.values(ergebnisse)) {
      const quellen = e.type === 'chunk'
        ? Object.entries(e.modules ?? {}).filter(([k, m]) => traegtBei(k, m.renderedLength)).map(([k]) => k)
        : [...(e.originalFileNames ?? [])];
      for (const k of quellen) {
        const herkunft = herkunftVon(k, wurzel);
        if (herkunft.art === 'paket') ordner.add(herkunft.ordner);
        else if (herkunft.art === 'eingesetzt') eingesetzt.add(herkunft.name);
        else if (herkunft.art === 'unbekannt') unbekannt.add(k);
      }
    }
  };

  async function pakete(): Promise<GebautesPaket[]> {
    const { fs, pfad } = await nodeModule();
    const lesen = (o: string): GebautesPaket => {
      const p = JSON.parse(fs.readFileSync(pfad.join(o, 'package.json'), 'utf-8')) as { name: string; version: string };
      return { name: p.name, fassung: p.version, ordner: pfad.relative(wurzel, o).replace(/\\/g, '/') };
    };
    const alle = new Map<string, GebautesPaket>();
    for (const o of ordner) {
      const p = lesen(o);
      alle.set(`${p.name}@${p.fassung}`, p);
    }
    for (const name of eingesetzt) {
      const o = pfad.join(wurzel, 'node_modules', name);
      if (!fs.existsSync(pfad.join(o, 'package.json'))) {
        unbekannt.add(`\0${name}/`);
        continue;
      }
      const p = lesen(o);
      alle.set(`${p.name}@${p.fassung}`, p);
    }
    return [...alle.values()].sort((a, b) => a.name.localeCompare(b.name) || a.fassung.localeCompare(b.fassung) || a.ordner.localeCompare(b.ordner));
  }

  const worker = (): Plugin => ({
    name: 'markdowncraft-bausteine-worker',
    apply: 'build',
    generateBundle(_optionen, ergebnisse) {
      sammeln(ergebnisse as unknown as Record<string, Ergebnis>);
    },
  });

  const haupt: Plugin = {
    name: 'markdowncraft-bausteine',
    apply: 'build',
    configResolved(konfiguration) {
      wurzel = konfiguration.root.replace(/\\/g, '/');
    },
    generateBundle(_optionen, ergebnisse) {
      sammeln(ergebnisse as unknown as Record<string, Ergebnis>);
    },
    // Geprüft wird am Ende des Baus, vor allem, was danach noch mit dem Ergebnis geschieht (Vorrat): Ein Abbruch hier
    // lässt die Meldung stehen, statt dass ein späterer Schritt über das fehlende Ergebnis stolpert.
    closeBundle: {
      order: 'pre',
      sequential: true,
      async handler() {
        if (unbekannt.size) this.error(`Module ohne erkennbares Paket im Bau: ${[...unbekannt].map((k) => k.replace(/\0/g, '\\0')).join(', ')}`);
        const gebaut = await pakete();
        const { fs, pfad } = await nodeModule();
        if (ausgabe) {
          fs.writeFileSync(ausgabe, `${JSON.stringify(gebaut, null, 1)}\n`);
          return;
        }
        const liste = JSON.parse(fs.readFileSync(pfad.join(wurzel, OBERFLAECHE_LISTE), 'utf-8')) as { bausteine: { name: string; fassung: string; enthaltenIn?: string }[] };
        const gelistet = new Set(liste.bausteine.filter((b) => !b.enthaltenIn).map((b) => `${b.name}@${b.fassung}`));
        const fehlend = gebaut.filter((p) => !gelistet.has(`${p.name}@${p.fassung}`)).map((p) => `${p.name}@${p.fassung}`);
        if (fehlend.length) this.error(`Lizenzliste ${OBERFLAECHE_LISTE} veraltet, es fehlen: ${fehlend.join(', ')} (node tools/lizenzen.mjs oberflaeche)`);
        const imBau = new Set(gebaut.map((p) => `${p.name}@${p.fassung}`));
        const ueberzaehlig = [...gelistet].filter((k) => !imBau.has(k));
        if (ueberzaehlig.length) this.warn(`Lizenzliste ${OBERFLAECHE_LISTE} nennt Pakete, die nicht im Bau stecken: ${ueberzaehlig.join(', ')}`);
      },
    },
  };
  return { haupt, worker };
}
