/**
 * Vite-Plugin: liefert die Schriften des Skizzen-Editors ohne Netz mit. Beim Bau landen sie unter
 * `dist/<SCHRIFT_ORDNER>/fonts/`, im Dev-Server werden sie unter demselben Pfad ausgeliefert.
 *
 * Läuft in Node. Die Node-Module werden über eine eigene schmale Schnittstelle angesprochen, weil das Projekt
 * keine Node-Typen einbindet.
 */
import type { Plugin } from 'vite';
import { SCHRIFT_ORDNER } from './schriftpfad';

interface DateiSystem {
  readdirSync(pfad: string, optionen: { withFileTypes: true }): { name: string; isDirectory(): boolean }[];
  readFileSync(pfad: string): Uint8Array;
  existsSync(pfad: string): boolean;
  statSync(pfad: string): { isFile(): boolean };
}

interface PfadModul {
  join(...teile: string[]): string;
  resolve(...teile: string[]): string;
  normalize(pfad: string): string;
  sep: string;
}

/** Die genutzten Teile von Anfrage und Antwort des Dev-Servers (Node-Typen sind nicht eingebunden). */
interface Anfrage {
  url?: string;
}

interface Antwort {
  statusCode: number;
  setHeader(name: string, wert: string): void;
  end(daten?: Uint8Array): void;
}

const QUELLE = ['node_modules', '@excalidraw', 'excalidraw', 'dist', 'prod', 'fonts'];
const ZIEL = `${SCHRIFT_ORDNER}/fonts`;

const TYPEN: Record<string, string> = { woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', otf: 'font/otf', css: 'text/css' };

async function nodeModule(): Promise<{ fs: DateiSystem; pfad: PfadModul }> {
  const fsName = 'node:fs';
  const pfadName = 'node:path';
  const [fs, pfad] = await Promise.all([import(/* @vite-ignore */ fsName), import(/* @vite-ignore */ pfadName)]);
  return { fs: fs as DateiSystem, pfad: pfad as PfadModul };
}

function alleDateien(fs: DateiSystem, pfad: PfadModul, ordner: string, relativ = ''): string[] {
  return fs.readdirSync(pfad.join(ordner, relativ), { withFileTypes: true }).flatMap((eintrag) => {
    const teil = relativ ? `${relativ}/${eintrag.name}` : eintrag.name;
    return eintrag.isDirectory() ? alleDateien(fs, pfad, ordner, teil) : [teil];
  });
}

function typVon(datei: string): string {
  return TYPEN[datei.slice(datei.lastIndexOf('.') + 1).toLowerCase()] ?? 'application/octet-stream';
}

export function skizzenSchriften(): Plugin {
  let quelle = '';
  return {
    name: 'markdowncraft-skizzen-schriften',
    async configResolved(konfiguration) {
      const { pfad } = await nodeModule();
      quelle = pfad.resolve(konfiguration.root, ...QUELLE);
    },
    async configureServer(server) {
      const { fs, pfad } = await nodeModule();
      server.middlewares.use(`/${ZIEL}`, (roheAnfrage, roheAntwort, weiter) => {
        const anfrage = roheAnfrage as unknown as Anfrage;
        const antwort = roheAntwort as unknown as Antwort;
        const relativ = decodeURIComponent((anfrage.url ?? '').split('?')[0]).replace(/^\/+/, '');
        const datei = pfad.normalize(pfad.join(quelle, relativ));
        if (!datei.startsWith(quelle + pfad.sep) || !fs.existsSync(datei) || !fs.statSync(datei).isFile()) {
          weiter();
          return;
        }
        antwort.statusCode = 200;
        antwort.setHeader('Content-Type', typVon(datei));
        antwort.setHeader('Cache-Control', 'max-age=86400');
        antwort.end(fs.readFileSync(datei));
      });
    },
    async generateBundle() {
      const { fs, pfad } = await nodeModule();
      if (!fs.existsSync(quelle)) {
        this.warn(`Schriften des Skizzen-Editors fehlen unter ${quelle}; Skizzen nutzen dann Ersatzschriften.`);
        return;
      }
      for (const datei of alleDateien(fs, pfad, quelle)) {
        // Mit Herkunft, damit die Lizenzliste die Schriften dem Paket zuordnet (src/lizenzen/vite-bausteine.ts).
        const herkunft = pfad.join(quelle, datei);
        this.emitFile({ type: 'asset', fileName: `${ZIEL}/${datei}`, originalFileName: herkunft, source: fs.readFileSync(herkunft) });
      }
    },
  };
}
