/**
 * Vite-Plugin: Schriften für den PDF-Satz, die es nur als WOFF2 gibt, als TTF mitliefern (der Satz liest kein
 * WOFF2). Ein Import `pfad/schrift.woff2?ttf` liefert die Adresse der entpackten TTF: beim Bau als eigene Datei
 * unter `assets/`, im Dev-Server unter `/@pdf-schriften/`. Entpackt wird im Bau, nie im Browser.
 *
 * Läuft in Node; die Node-Module werden über eine schmale eigene Schnittstelle angesprochen, weil das Projekt
 * keine Node-Typen einbindet.
 */
import type { Plugin } from 'vite';

interface DateiSystem {
  readFileSync(pfad: string): Uint8Array;
}

type Entpacker = (daten: Uint8Array) => Promise<Uint8Array>;

const ENDUNG = '.woff2?ttf';
const DEV_PFAD = '/@pdf-schriften/';

async function werkzeuge(): Promise<{ fs: DateiSystem; entpacken: Entpacker }> {
  const fsName = 'node:fs';
  const woffName = 'woff2-encoder';
  const [fs, woff] = await Promise.all([import(/* @vite-ignore */ fsName), import(/* @vite-ignore */ woffName)]);
  return { fs: fs as DateiSystem, entpacken: (woff as { decompress: Entpacker }).decompress };
}

function ttfName(pfad: string): string {
  return pfad.slice(pfad.lastIndexOf('/') + 1).replace(/\.woff2$/, '.ttf');
}

export function pdfSchriften(): Plugin {
  let bauen = false;
  const entpackt = new Map<string, Uint8Array>();

  async function ttf(pfad: string): Promise<Uint8Array> {
    const vorhanden = entpackt.get(pfad);
    if (vorhanden) return vorhanden;
    const { fs, entpacken } = await werkzeuge();
    const daten = await entpacken(fs.readFileSync(pfad));
    entpackt.set(pfad, daten);
    return daten;
  }

  return {
    name: 'markdowncraft-pdf-schriften',
    // Vor dem Umgang mit Dateien von Vite, das WOFF2 sonst unverändert ausliefert.
    enforce: 'pre',
    configResolved(konfiguration) {
      bauen = konfiguration.command === 'build';
    },
    configureServer(server) {
      server.middlewares.use(DEV_PFAD, (roheAnfrage, roheAntwort, weiter) => {
        const name = decodeURIComponent(((roheAnfrage as { url?: string }).url ?? '').split('?')[0]).replace(/^\/+/, '');
        const quelle = [...entpackt.keys()].find((pfad) => ttfName(pfad) === name);
        if (!quelle) {
          weiter();
          return;
        }
        const antwort = roheAntwort as unknown as { statusCode: number; setHeader(n: string, w: string): void; end(d: Uint8Array): void };
        void ttf(quelle).then((daten) => {
          antwort.statusCode = 200;
          antwort.setHeader('Content-Type', 'font/ttf');
          antwort.end(daten);
        });
      });
    },
    async load(id) {
      if (!id.endsWith(ENDUNG)) return null;
      const pfad = id.slice(0, -'?ttf'.length);
      const daten = await ttf(pfad);
      if (!bauen) return `export default ${JSON.stringify(DEV_PFAD + ttfName(pfad))};`;
      const kennung = this.emitFile({ type: 'asset', name: ttfName(pfad), source: daten });
      return `export default import.meta.ROLLUP_FILE_URL_${kennung};`;
    },
  };
}
