/**
 * Vite-Plugin: Paketlisten für den Vorrat ohne Netz und der Service Worker. Läuft nach dem Schreiben des
 * ganzen Baus (`closeBundle`), wenn auch Zeichnung, Skizzen-Schriften, Symbole und die öffentlichen Dateien liegen:
 * - je Paket `dist/vorrat/<paket>.<prüfsumme>.json` mit `{pfad, sha256, bytes}` je Datei (Regeln in `regeln.ts`);
 * - `dist/sw.js` aus `dienst/sw.ts`, mit Fassung, Einstiegsskript der Seite und den Verweisen auf die Listen. Jede
 *   Änderung am Bau ändert die Listen und damit die Bytes von `sw.js`; so erkennt der Browser die neue Fassung.
 * - die Dateien der nachgeladenen Pakete (Satzkern, 30 MB WebAssembly) zusätzlich vorgepackt als `.br` und `.gz`; die
 *   Auslieferung schickt sie so, wie der Browser es versteht (`precompressed` in `deploy/Caddyfile`).
 * Nur im Bau der Web-App; die Desktop-App bringt alles selbst mit.
 *
 * Läuft in Node; die Node-Module werden über eine schmale eigene Schnittstelle angesprochen, weil das Projekt keine
 * Node-Typen einbindet.
 */
import type { Plugin } from 'vite';
import { fassungAus, paketeBilden, VORRAT_ORDNER, WORKER_DATEI, type PaketDatei, type PaketVerweis } from './regeln';

interface DateiSystem {
  readdirSync(pfad: string, optionen: { withFileTypes: true }): { name: string; isDirectory(): boolean; isFile(): boolean }[];
  readFileSync(pfad: string, kodierung?: string): Uint8Array & string;
  writeFileSync(pfad: string, daten: string | Uint8Array): void;
  mkdirSync(pfad: string, optionen: { recursive: true }): void;
  rmSync(pfad: string, optionen: { recursive: true; force: true }): void;
  existsSync(pfad: string): boolean;
}

interface PfadModul {
  join(...teile: string[]): string;
  resolve(...teile: string[]): string;
  relative(von: string, nach: string): string;
  sep: string;
}

interface Packer {
  brotliCompressSync(daten: Uint8Array, o: { params: Record<number, number> }): Uint8Array;
  gzipSync(daten: Uint8Array, o: { level: number }): Uint8Array;
  constants: { BROTLI_PARAM_QUALITY: number; BROTLI_PARAM_SIZE_HINT: number };
}

interface Kryptomodul {
  createHash(art: 'sha256'): { update(daten: Uint8Array | string): { digest(art: 'hex'): string } };
}

interface Buendler {
  build(o: {
    input: string;
    platform: 'browser';
    logLevel: 'silent' | 'warn';
    output: { file: string; format: 'iife'; banner: string; minify: boolean };
  }): Promise<unknown>;
}

async function nodeModule(): Promise<{ fs: DateiSystem; pfad: PfadModul; krypto: Kryptomodul; buendler: Buendler; packer: Packer }> {
  const namen = ['node:fs', 'node:path', 'node:crypto', 'rolldown', 'node:zlib'];
  const [fs, pfad, krypto, buendler, packer] = await Promise.all(namen.map((n) => import(/* @vite-ignore */ n)));
  return { fs: fs as DateiSystem, pfad: pfad as PfadModul, krypto: krypto as Kryptomodul, buendler: buendler as Buendler, packer: packer as Packer };
}

/** Vorgepackte Fassungen einer Datei neben ihr (Brotli Stufe 9 und gzip), wie sie die Auslieferung schickt. */
function vorpacken(fs: DateiSystem, packer: Packer, datei: string): void {
  const daten = fs.readFileSync(datei);
  const q = packer.constants;
  fs.writeFileSync(`${datei}.br`, packer.brotliCompressSync(daten, { params: { [q.BROTLI_PARAM_QUALITY]: 9, [q.BROTLI_PARAM_SIZE_HINT]: daten.length } }));
  fs.writeFileSync(`${datei}.gz`, packer.gzipSync(daten, { level: 9 }));
}

/** Alle Dateien unter `wurzel` mit Pfad relativ zu ihr (POSIX), ohne die Ausgaben dieses Plugins. */
function dateienSammeln(fs: DateiSystem, pfad: PfadModul, krypto: Kryptomodul, wurzel: string): PaketDatei[] {
  const liste: PaketDatei[] = [];
  const gehen = (ordner: string) => {
    for (const e of fs.readdirSync(ordner, { withFileTypes: true })) {
      const voll = pfad.join(ordner, e.name);
      if (e.isDirectory()) gehen(voll);
      else if (e.isFile()) {
        const relativ = pfad.relative(wurzel, voll).split(pfad.sep).join('/');
        if (relativ === WORKER_DATEI || relativ.startsWith(`${VORRAT_ORDNER}/`) || /\.(br|gz)$/.test(relativ)) continue;
        const daten = fs.readFileSync(voll);
        liste.push({ pfad: relativ, sha256: krypto.createHash('sha256').update(daten).digest('hex'), bytes: daten.length });
      }
    }
  };
  gehen(wurzel);
  return liste;
}

/** Einstiegsskript der Seite aus der gebauten `index.html`, etwa `/assets/haupt-AbC123.js`. */
export function einstiegAus(html: string): string {
  const treffer = /<script\b[^>]*\btype="module"[^>]*\bsrc="([^"]+)"/.exec(html) ?? /<script\b[^>]*\bsrc="([^"]+)"[^>]*\btype="module"/.exec(html);
  return treffer?.[1] ?? '';
}

export interface VorratOptionen {
  /** Version der App (package.json). */
  version: string;
  /** Aus, etwa im Bau der Desktop-App. */
  an?: boolean;
}

export function vorratAusliefern(o: VorratOptionen): Plugin {
  let ausgabe = 'dist';
  let wurzel = '.';
  return {
    name: 'klartext-vorrat',
    apply: 'build',
    configResolved(k) {
      wurzel = k.root;
      ausgabe = k.build.outDir;
    },
    closeBundle: {
      order: 'post',
      sequential: true,
      async handler() {
        if (o.an === false) return;
        const { fs, pfad, krypto, buendler, packer } = await nodeModule();
        const ziel = pfad.resolve(wurzel, ausgabe);
        // Ohne Startseite ist der Bau vorher gescheitert; der Fehler kommt von dort, nicht von hier.
        if (!fs.existsSync(pfad.join(ziel, 'index.html'))) return;
        const summe = (text: string) => krypto.createHash('sha256').update(text).digest('hex');
        const listen = paketeBilden(dateienSammeln(fs, pfad, krypto, ziel));
        const ordner = pfad.join(ziel, VORRAT_ORDNER);
        fs.rmSync(ordner, { recursive: true, force: true });
        fs.mkdirSync(ordner, { recursive: true });
        const verweise: PaketVerweis[] = listen.map((l) => {
          const text = JSON.stringify(l);
          const sha256 = summe(text);
          const liste = `${VORRAT_ORDNER}/${l.name}.${sha256.slice(0, 12)}.json`;
          fs.writeFileSync(pfad.join(ziel, liste), text);
          return { name: l.name, art: l.art, liste, sha256, dateien: l.dateien.length, bytes: l.dateien.reduce((s, d) => s + d.bytes, 0) };
        });
        for (const l of listen.filter((x) => x.art === 'nachgeladen')) for (const d of l.dateien) vorpacken(fs, packer, pfad.join(ziel, d.pfad));
        const fassung = fassungAus(o.version, summe(verweise.map((v) => v.sha256).join('\n')));
        const einstieg = einstiegAus(fs.readFileSync(pfad.join(ziel, 'index.html'), 'utf-8'));
        if (!einstieg) this.warn('Kein Einstiegsskript in index.html gefunden; eine frisch geladene Seite lädt nach dem Fassungswechsel einmal neu.');
        const banner = [
          `const __FASSUNG__ = ${JSON.stringify(fassung)};`,
          `const __EINSTIEG__ = ${JSON.stringify(einstieg)};`,
          `const __PAKETE__ = ${JSON.stringify(verweise)};`,
        ].join('\n');
        await buendler.build({
          input: pfad.join(wurzel, 'src', 'vorrat', 'dienst', 'sw.ts'),
          platform: 'browser',
          logLevel: 'warn',
          output: { file: pfad.join(ziel, WORKER_DATEI), format: 'iife', banner, minify: true },
        });
        const mb = (b: number) => `${(b / 1024 / 1024).toFixed(1)} MB`;
        this.info?.(`Vorrat ${fassung}: ${verweise.map((v) => `${v.name} ${v.dateien} Dateien ${mb(v.bytes)}`).join(', ')}`);
      },
    },
  };
}
