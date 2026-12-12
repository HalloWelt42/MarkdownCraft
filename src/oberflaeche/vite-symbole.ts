/**
 * Vite-Plugin (nur beim Bau): bettet das Symbol für den Home-Bildschirm als `data:`-Adresse ein.
 *
 * iPhone und iPad holen das Symbol beim Anlegen auf dem Home-Bildschirm über eine Adresse nicht zuverlässig und setzen
 * dann einen Buchstaben ein, obwohl die Adresse ein gültiges Bild liefert (im Protokoll des Proxys nachgesehen). Steht
 * das Bild als `data:`-Adresse in der Seite und im Manifest, zeigen sie es; BücherFreunde löst es genauso.
 * Eingebettet werden `apple-touch-icon` in jeder HTML-Seite und die Symbole mit `purpose: any` in jedem Manifest. Die
 * Quellen bleiben die PNG in `public/` (tools/symbole.py); im Dev-Server bleibt alles bei den Adressen.
 *
 * Läuft in Node. Die Node-Module werden über eine eigene schmale Schnittstelle angesprochen, weil das Projekt
 * keine Node-Typen einbindet.
 */
import type { Plugin } from 'vite';

/** Liest ein Bild aus `public/` (Name ohne führenden Schrägstrich und ohne Fassungskennung) als Base64. */
export type SymbolLeser = (name: string) => string;

interface Manifest {
  icons?: { src?: string; purpose?: string }[];
  [feld: string]: unknown;
}

const APPLE_SYMBOL = /(<link\b[^>]*\brel="apple-touch-icon"[^>]*\bhref=")(\/[^"?]+\.png)(?:\?[^"]*)?(")/g;

/** Name im öffentlichen Ordner; `basis` ist der Unterpfad der App (`/` oder etwa `/MarkdownCraft/`), den Vite davorsetzt. */
function dateiName(adresse: string, basis = '/'): string {
  const pfad = adresse.split('?')[0];
  return (pfad.startsWith(basis) ? pfad.slice(basis.length) : pfad).replace(/^\/+/, '');
}

function datenAdresse(name: string, lesen: SymbolLeser): string {
  return `data:image/png;base64,${lesen(name)}`;
}

/** Ersetzt die Adresse jedes `apple-touch-icon` durch das eingebettete Bild. */
export function symboleInHtml(html: string, lesen: SymbolLeser, basis = '/'): string {
  return html.replace(APPLE_SYMBOL, (_, vorne: string, adresse: string, hinten: string) => `${vorne}${datenAdresse(dateiName(adresse, basis), lesen)}${hinten}`);
}

/** Bettet die Symbole mit `purpose: any` (oder ohne Angabe) eines Manifests ein; maskierbare bleiben Adressen. */
export function symboleInManifest(text: string, lesen: SymbolLeser, basis = '/'): string {
  const manifest = JSON.parse(text) as Manifest;
  for (const symbol of manifest.icons ?? []) {
    const zweck = symbol.purpose ?? 'any';
    if (!symbol.src || symbol.src.startsWith('data:') || !zweck.split(/\s+/).includes('any')) continue;
    symbol.src = datenAdresse(dateiName(symbol.src, basis), lesen);
  }
  return JSON.stringify(manifest);
}

interface DateiSystem {
  readFileSync(pfad: string): { toString(kodierung: 'base64'): string };
  readFileSync(pfad: string, kodierung: 'utf-8'): string;
  writeFileSync(pfad: string, inhalt: string): void;
  readdirSync(pfad: string, optionen: { recursive: true }): string[];
}

interface PfadModul {
  join(...teile: string[]): string;
}

async function nodeModule(): Promise<{ fs: DateiSystem; pfad: PfadModul }> {
  const fsName = 'node:fs';
  const pfadName = 'node:path';
  const [fs, pfad] = await Promise.all([import(/* @vite-ignore */ fsName), import(/* @vite-ignore */ pfadName)]);
  return { fs: fs as DateiSystem, pfad: pfad as PfadModul };
}

export function symboleEinbetten(): Plugin {
  let oeffentlich = '';
  let basis = '/';
  let module: Awaited<ReturnType<typeof nodeModule>> | null = null;
  const lesen: SymbolLeser = (name) => {
    if (!module) throw new Error('symbole-einbetten: Node-Module fehlen');
    return module.fs.readFileSync(module.pfad.join(oeffentlich, name)).toString('base64');
  };
  return {
    name: 'symbole-einbetten',
    apply: 'build',
    async configResolved(konfiguration) {
      oeffentlich = konfiguration.publicDir;
      basis = konfiguration.base;
      module = await nodeModule();
    },
    transformIndexHtml: (html) => symboleInHtml(html, lesen, basis),
    // Nach dem Schreiben: Manifeste aus public/ (kopiert) und aus dem Bau (Prüfstand, mit Prüfsumme im Namen)
    writeBundle(optionen) {
      if (!module || !optionen.dir) return;
      const { fs, pfad } = module;
      for (const datei of fs.readdirSync(optionen.dir, { recursive: true })) {
        if (!String(datei).endsWith('.webmanifest')) continue;
        const ziel = pfad.join(optionen.dir, String(datei));
        fs.writeFileSync(ziel, symboleInManifest(fs.readFileSync(ziel, 'utf-8'), lesen, basis));
      }
    },
  };
}
