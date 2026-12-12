/// <reference types="vitest/config" />
import { existsSync } from 'node:fs';
import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { bausteineErfassen } from './src/lizenzen/vite-bausteine';
import { skizzenSchriften } from './src/integration/skizze/vite-schriften';
import { zeichnungAusliefern } from './src/integration/zeichnung/vite-zeichnung';
import { symboleEinbetten } from './src/oberflaeche/vite-symbole';
import { pdfSchriften } from './src/pdf/vite-schriften';
import { vorratAusliefern } from './src/vorrat/vite-vorrat';
import { webAusgabe } from './src/ausgabe/vite-web';
import { SONDER } from './src/oberflaeche/logik/adresse';
import { einstellungsTabs } from './src/ausgabe/schnittstelle';
import { AUSGABE as BASIC } from './src/ausgabe/basic';
import { version } from './package.json';

const umgebung = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
// npm-Pakete im Bau gegen die Lizenzliste prüfen; tools/lizenzen.mjs lässt sie stattdessen in eine Datei schreiben.
const bausteine = bausteineErfassen({ ausgabe: umgebung.MARKDOWNCRAFT_BAUSTEINE_AUSGABE });

// Zwei Ausgaben aus einer Oberfläche: MarkdownCraft Pro (Vorgabe: Web-App des Sync-Dienstes, App für den
// Mac) und MarkdownCraft Basic für GitHub Pages (`--mode web`, ohne Server unter WEB_BASIS). Was sich unterscheidet,
// steht in src/ausgabe/pro.ts bzw. basic.ts, eingebunden über den Alias $ausgabe.
const WEB_BASIS = '/MarkdownCraft/';
const ausgabeDatei = (mode: string) => new URL(`./src/ausgabe/${mode === 'web' ? 'basic' : 'pro'}.ts`, import.meta.url).pathname;
// Tabs der Einstellungen, die Basic zeigt; jede bekommt auf Pages eine feste Startseite.
const WEB_TABS = einstellungsTabs(BASIC.faehigkeiten);

/** Einstiege des Baus: Basic nur die App; Pro dazu den Prüfstand der Schrifterkennung, wo es ihn gibt. */
function eingaenge(mode: string): Record<string, string> {
  const pruefstand = mode !== 'web' && existsSync(decodeURIComponent(new URL('./pruefstand.html', import.meta.url).pathname));
  return pruefstand ? { haupt: 'index.html', pruefstand: 'pruefstand.html' } : { haupt: 'index.html' };
}

export default defineConfig(({ mode }) => ({
  // Schriften des Skizzen-Editors und die Zeichnungs-Anwendung ohne Netz mitliefern, das Symbol für den Home-Bildschirm
  // eingebettet, die Schriften des PDF-Satzes als TTF. Die Tauri-App (TAURI_ENV_*
  // setzt ihr Bau) bringt die Zeichnung als eigene Ressource mit, ihr Bau kopiert sie nicht noch einmal nach dist.
  // Vorrat und Service Worker für die Web-App ohne Heimnetz, nicht in der Desktop-App. Dazu die Prüfung,
  // dass jedes npm-Paket im Bau mit Lizenztext in der Lizenzliste steht.
  plugins: [
    svelte(),
    skizzenSchriften(),
    zeichnungAusliefern({ bauen: !umgebung.TAURI_ENV_PLATFORM }),
    symboleEinbetten(),
    pdfSchriften(),
    vorratAusliefern({ version, an: !umgebung.TAURI_ENV_PLATFORM }),
    ...(mode === 'web'
      ? [webAusgabe({
          basis: WEB_BASIS,
          adressen: [SONDER.einstellungen, ...WEB_TABS.map((t) => `${SONDER.einstellungen}/${t}`)],
          hilfe: { adresse: SONDER.hilfe, ordner: 'src/inhalte/hilfe' },
        })]
      : []),
    bausteine.haupt,
  ],
  base: mode === 'web' ? WEB_BASIS : '/',
  server: { host: '127.0.0.1', port: mode === 'web' ? 1474 : 1473, strictPort: true },
  // Der Satz-Worker lädt seine Teile als Module nach (Satzkern, Vorlage).
  worker: { format: 'es', plugins: () => [bausteine.worker()] },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 4000,
    outDir: mode === 'web' ? 'dist-web' : 'dist',
    // Der Prüfstand der Schrifterkennung gehört nur zu Pro.
    rollupOptions: { input: eingaenge(mode) },
  },
  resolve: {
    alias: { $ausgabe: ausgabeDatei(mode) },
    ...(umgebung.VITEST ? { conditions: ['browser'] } : {}),
  },
  // Laufzeitmessungen mit fester Schranke (tests/**/*.messung.ts) laufen nur im eigenen Messlauf `npm run messen`
  //: Unter Last sagt eine feste Zeit nichts über den Code, sie darf die Prüfung vor dem Ausrollen nicht sperren.
  // Die Prüfungen sehen eine deutsche Oberfläche (tests/sprache-einrichtung.ts).
  test: {
    environment: 'jsdom',
    include: umgebung.MARKDOWNCRAFT_MESSLAUF ? ['tests/**/*.messung.ts'] : ['tests/**/*.test.ts'],
    setupFiles: ['tests/sprache-einrichtung.ts'],
  },
}));
