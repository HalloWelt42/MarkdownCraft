/**
 * Vite-Plugin: liefert die mitgelieferte Zeichnungs-Anwendung ohne Netz aus. Im Dev-Server unter
 * `/<ZEICHNUNG_ORDNER>/` direkt aus `vendor/<ZEICHNUNG_ORDNER>/`, beim Bau als Kopie nach `dist/<ZEICHNUNG_ORDNER>/`.
 * Fehlt die Anwendung (noch nicht mit `tools/zeichnung-holen.sh` geholt), warnt der Bau; Zeichnungen öffnen sich dann nicht.
 * Mit `bauen: false` entfällt die Kopie (Tauri-App: dort kommt die Anwendung als Ressource über ein eigenes Schema).
 *
 * Läuft in Node. Die Node-Module werden über eine eigene schmale Schnittstelle angesprochen, weil das Projekt
 * keine Node-Typen einbindet.
 */
import type { Plugin } from 'vite';
import { ZEICHNUNG_ORDNER, ZEICHNUNG_VENDOR } from './ort';

export interface DateiSystem {
  readFileSync(pfad: string): Uint8Array;
  existsSync(pfad: string): boolean;
  statSync(pfad: string): { isFile(): boolean; isDirectory(): boolean };
  cpSync(quelle: string, ziel: string, optionen: { recursive: true; dereference: true }): void;
}

export interface PfadModul {
  join(...teile: string[]): string;
  resolve(...teile: string[]): string;
  normalize(pfad: string): string;
  sep: string;
}

/** Die genutzten Teile von Anfrage und Antwort des Dev-Servers (Node-Typen sind nicht eingebunden). */
interface Anfrage {
  url?: string;
  originalUrl?: string;
}

interface Antwort {
  statusCode: number;
  setHeader(name: string, wert: string): void;
  end(daten?: Uint8Array): void;
}

/** Dateiarten der Anwendung; Unbekanntes geht als Binärdaten. */
export const ZEICHNUNG_TYPEN: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  json: 'application/json',
  txt: 'text/plain; charset=utf-8',
  xml: 'application/xml',
  svg: 'image/svg+xml',
  png: 'image/png',
  gif: 'image/gif',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  ico: 'image/x-icon',
  ttf: 'font/ttf',
  woff: 'font/woff',
  woff2: 'font/woff2',
  wasm: 'application/wasm',
};

export function zeichnungTyp(datei: string): string {
  return ZEICHNUNG_TYPEN[datei.slice(datei.lastIndexOf('.') + 1).toLowerCase()] ?? 'application/octet-stream';
}

async function nodeModule(): Promise<{ fs: DateiSystem; pfad: PfadModul }> {
  const fsName = 'node:fs';
  const pfadName = 'node:path';
  const [fs, pfad] = await Promise.all([import(/* @vite-ignore */ fsName), import(/* @vite-ignore */ pfadName)]);
  return { fs: fs as DateiSystem, pfad: pfad as PfadModul };
}

/** Datei zu einem Anfragepfad innerhalb von `quelle`; Ordner liefern ihre `index.html`. Außerhalb oder fehlend: null. */
export function zeichnungDatei(fs: DateiSystem, pfad: PfadModul, quelle: string, anfragePfad: string): string | null {
  let relativ: string;
  try {
    relativ = decodeURIComponent(anfragePfad.split('?')[0].split('#')[0]).replace(/^\/+/, '');
  } catch {
    return null;
  }
  let datei = pfad.normalize(pfad.join(quelle, relativ));
  if (datei !== quelle && !datei.startsWith(quelle + pfad.sep)) return null;
  if (fs.existsSync(datei) && fs.statSync(datei).isDirectory()) datei = pfad.join(datei, 'index.html');
  return fs.existsSync(datei) && fs.statSync(datei).isFile() ? datei : null;
}

export interface ZeichnungsOptionen {
  /** Beim Bau nach `dist/<ZEICHNUNG_ORDNER>/` kopieren (Vorgabe: ja). */
  bauen?: boolean;
}

export function zeichnungAusliefern({ bauen = true }: ZeichnungsOptionen = {}): Plugin {
  let quelle = '';
  let ausgabe = '';
  return {
    name: 'markdowncraft-zeichnung',
    // Die Anwendung hat tausende Dateien, die sich nie während der Arbeit ändern.
    config: () => ({ server: { watch: { ignored: [`**/${ZEICHNUNG_VENDOR.join('/')}/**`] } } }),
    async configResolved(konfiguration) {
      const { pfad } = await nodeModule();
      quelle = pfad.resolve(konfiguration.root, ...ZEICHNUNG_VENDOR);
      ausgabe = pfad.resolve(konfiguration.root, konfiguration.build.outDir);
    },
    async configureServer(server) {
      const { fs, pfad } = await nodeModule();
      server.middlewares.use(`/${ZEICHNUNG_ORDNER}`, (roheAnfrage, roheAntwort, weiter) => {
        const anfrage = roheAnfrage as unknown as Anfrage;
        const antwort = roheAntwort as unknown as Antwort;
        const ganz = (anfrage.originalUrl ?? '').split('?')[0];
        // Ohne Schrägstrich am Ende lösen die relativen Adressen der Anwendung falsch auf.
        if (ganz === `/${ZEICHNUNG_ORDNER}`) {
          antwort.statusCode = 301;
          antwort.setHeader('Location', `/${ZEICHNUNG_ORDNER}/${(anfrage.originalUrl ?? '').slice(ganz.length)}`);
          antwort.end();
          return;
        }
        const datei = zeichnungDatei(fs, pfad, quelle, anfrage.url ?? '');
        if (!datei) {
          weiter();
          return;
        }
        antwort.statusCode = 200;
        antwort.setHeader('Content-Type', zeichnungTyp(datei));
        antwort.setHeader('Cache-Control', 'no-cache');
        antwort.end(fs.readFileSync(datei));
      });
    },
    async writeBundle(optionen) {
      if (!bauen) return;
      const { fs, pfad } = await nodeModule();
      if (!fs.existsSync(pfad.join(quelle, 'index.html'))) {
        this.warn(`Zeichnungs-Anwendung fehlt unter ${quelle} (tools/zeichnung-holen.sh holt sie); Zeichnungen öffnen sich dann nicht.`);
        return;
      }
      fs.cpSync(quelle, pfad.join(optionen.dir ?? ausgabe, ZEICHNUNG_ORDNER), { recursive: true, dereference: true });
    },
  };
}
