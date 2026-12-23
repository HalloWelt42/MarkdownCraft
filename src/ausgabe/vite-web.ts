/**
 * Vite-Plugin für MarkdownCraft Basic (`vite --mode web`): Die App liegt auf GitHub Pages unter einem
 * Unterpfad (`basis`, etwa `/MarkdownCraft/`).
 * - `<base href>` der Startseite zeigt auf die Basis; relative Adressen (Zeichnung, Skizzen-Schriften, Hilfe-Bilder)
 *   gelten damit ab dort.
 * - Das Manifest nennt Basis, Start und Symbole unter der Basis (beim Entwickeln ausgeliefert, beim Bau geschrieben).
 * - `404.html` ist eine Kopie der Startseite: Pages gibt jede unbekannte Adresse an die App. Feste Adressen (Hilfe,
 *   Einstellungen) bekommen eine eigene Startseite, damit Pages dort mit 200 antwortet.
 * - Liegen die Bausteine für öffentliche Seiten in `public/` (Teilen und Fußzeile, der Ablauf für GitHub Pages legt sie
 *   vor dem Bau dazu), lädt die Startseite sie; dazu die Angaben für die Vorschau beim Teilen.
 * Läuft vor dem Vorrat ohne Netz (`vite-vorrat.ts`), damit dessen Prüfsummen das fertige Manifest sehen.
 *
 * Läuft in Node; die Node-Module werden über eine schmale eigene Schnittstelle angesprochen, weil das Projekt keine
 * Node-Typen einbindet.
 */
import type { HtmlTagDescriptor, Plugin } from 'vite';

interface DateiSystem {
  readFileSync(pfad: string, kodierung: 'utf-8'): string;
  writeFileSync(pfad: string, daten: string): void;
  mkdirSync(pfad: string, optionen: { recursive: true }): void;
  copyFileSync(von: string, nach: string): void;
  readdirSync(pfad: string): string[];
  existsSync(pfad: string): boolean;
}

interface PfadModul {
  join(...teile: string[]): string;
  resolve(...teile: string[]): string;
}

export interface WebOptionen {
  /** Unterpfad der App mit Schrägstrich vorn und hinten, etwa `/MarkdownCraft/`. */
  basis: string;
  /** Feste Adressen relativ zur Basis, die eine eigene Startseite bekommen (etwa `~einstellungen/editor`). */
  adressen: readonly string[];
  /** Hilfe: Präfix der Adressen (`~hilfe`) und Ordner der Seiten; je Seite `<präfix>/<datei>`. */
  hilfe: { adresse: string; ordner: string };
}

interface Symbol {
  src: string;
}

/** Manifest der Ausgabe Basic: Kennung, Start und Symbole unter der Basis; eingebettete Symbole (`data:`) bleiben. */
export function webManifest(roh: string, basis: string): string {
  const m = JSON.parse(roh) as { icons?: Symbol[] };
  const unter = (pfad: string) => (/^(data:|https?:)/.test(pfad) || pfad.startsWith(basis) ? pfad : `${basis}${pfad.replace(/^\/+/, '')}`);
  return `${JSON.stringify({ ...m, id: basis, start_url: basis, scope: basis, icons: (m.icons ?? []).map((i) => ({ ...i, src: unter(i.src) })) }, null, 2)}\n`;
}

/** Startseite mit `<base href>` auf die Basis. */
export function webStartseite(html: string, basis: string): string {
  return html.replace(/<base href="\/"\s*\/?>/, `<base href="${basis}" />`);
}

/** Bausteine für öffentliche Seiten, relativ zur Wurzel der App (auch im Vorrat ohne Netz, `vorrat/regeln.ts`). */
export const BAUSTEINE_DATEI = 'oeffentlich/seite.js';

/**
 * Lädt die Bausteine unter der Basis und nennt Titel und Adresse für die Vorschau beim Teilen. Das Skript steht am Ende
 * der Seite: Das Einstiegsskript der App bleibt das erste (`vorrat/vite-vorrat.ts`, `einstiegAus`).
 */
export function bausteineTags(basis: string, titel: string): HtmlTagDescriptor[] {
  const projekt = basis.replaceAll('/', '');
  const angabe = (property: string, content: string): HtmlTagDescriptor => ({ tag: 'meta', attrs: { property, content }, injectTo: 'head' });
  return [
    angabe('og:type', 'website'),
    angabe('og:title', titel),
    angabe('og:url', `https://hallowelt42.github.io${basis}`),
    { tag: 'script', attrs: { type: 'module', src: `${basis}${BAUSTEINE_DATEI}?projekt=${projekt}&name=${projekt}` }, injectTo: 'body' },
  ];
}

export function webAusgabe(o: WebOptionen): Plugin {
  let wurzel = '.';
  let ausgabe = 'dist';
  let oeffentlich = 'public';
  const module = async () => {
    const [fs, pfad] = await Promise.all(['node:fs', 'node:path'].map((n) => import(/* @vite-ignore */ n)));
    return { fs: fs as DateiSystem, pfad: pfad as PfadModul };
  };
  return {
    name: 'markdowncraft-web',
    configResolved(k) {
      wurzel = k.root;
      ausgabe = k.build.outDir;
      oeffentlich = k.publicDir;
    },
    transformIndexHtml: {
      order: 'post',
      async handler(html) {
        const { fs, pfad } = await module();
        const titel = /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? '';
        const tags = fs.existsSync(pfad.join(oeffentlich, BAUSTEINE_DATEI)) ? bausteineTags(o.basis, titel) : [];
        return { html: webStartseite(html, o.basis), tags };
      },
    },
    configureServer(server) {
      server.middlewares.use(async (anfrage, antwort, weiter) => {
        if (((anfrage as { url?: string }).url ?? '').split('?')[0] !== `${o.basis}site.webmanifest`) return weiter();
        const { fs, pfad } = await module();
        antwort.setHeader('Content-Type', 'application/manifest+json');
        antwort.end(webManifest(fs.readFileSync(pfad.join(oeffentlich, 'site.webmanifest'), 'utf-8'), o.basis));
      });
    },
    closeBundle: {
      order: 'pre',
      sequential: true,
      async handler() {
        const { fs, pfad } = await module();
        const ziel = pfad.resolve(wurzel, ausgabe);
        // Ohne Startseite ist der Bau gescheitert; der Fehler kommt von dort, nicht von hier.
        if (!fs.existsSync(pfad.join(ziel, 'index.html'))) return;
        // Das Manifest im Bau (aus public/, Symbole schon eingebettet, vite-symbole.ts) unter die Basis stellen.
        const manifest = pfad.join(ziel, 'site.webmanifest');
        fs.writeFileSync(manifest, webManifest(fs.readFileSync(manifest, 'utf-8'), o.basis));
        const start = pfad.join(ziel, 'index.html');
        fs.copyFileSync(start, pfad.join(ziel, '404.html'));
        // Hilfeseiten, die nur Pro gelten (`ausgabe: pro` im Vorspann, oberflaeche/hilfe/logik.ts), bekommen keine.
        const hilfe = pfad.resolve(wurzel, o.hilfe.ordner);
        const seiten = fs.readdirSync(hilfe)
          .filter((n) => n.endsWith('.md') && !/^ausgabe:\s*pro\s*$/m.test(fs.readFileSync(pfad.join(hilfe, n), 'utf-8').split(/^---$/m)[1] ?? ''))
          .map((n) => `${o.hilfe.adresse}/${n.slice(0, -3)}`);
        for (const adresse of [...o.adressen, o.hilfe.adresse, ...seiten]) {
          fs.mkdirSync(pfad.join(ziel, adresse), { recursive: true });
          fs.copyFileSync(start, pfad.join(ziel, adresse, 'index.html'));
        }
      },
    },
  };
}
