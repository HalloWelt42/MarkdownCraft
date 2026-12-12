// @vitest-environment node
/**
 * Lizenzen: Jede Liste deckt mit ihren Texten die Lizenz jedes Bausteins, nennt bei
 * Lizenzen, die es verlangen, wo der Quelltext liegt, und passt zu ihrer Quelle: die App-Oberfläche zu den installierten
 * Paketen (ohne Pakete, die nur der Entwicklung dienen), die Rust-Listen zu Cargo.lock und dem WASM, der Sync-Dienst zu
 * seiner Sperrdatei (sonst `node tools/lizenzen.mjs`).
 */
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GRUPPEN, bausteineFiltern, listeLaden, type Lizenzliste } from '../src/lizenzen/bausteine';
import { herkunftVon } from '../src/lizenzen/vite-bausteine';
import { gedeckt, lizenzAusdruck, quelltextNoetig } from '../tools/lizenzen/texte.mjs';
import { lizenztexteFinden } from '../tools/lizenzen/cargo.mjs';
import { zusammenfassen } from '../tools/lizenzen/liste.mjs';
import { dienstTextdatei, gesperrtePakete } from '../tools/lizenzen/python.mjs';
import { htmlAlsText } from '../tools/lizenzen/standardbibliothek.mjs';
import { cratesImWasm, standardbibliothekImWasm } from '../tools/lizenzen/wasm-pfade.mjs';

const PAKET = JSON.parse(readFileSync('package.json', 'utf-8')) as { dependencies: Record<string, string>; devDependencies: Record<string, string> };
const SPERRE = JSON.parse(readFileSync('package-lock.json', 'utf-8')) as { packages: Record<string, { version?: string; dev?: boolean }> };
const SATZKERN = 'node_modules/@myriaddreamin/typst-ts-web-compiler';
/** Pakete, die nur der Entwicklung dienen, deren Ladehilfen der Bündler aber in den Bau einsetzt. */
const EINGESETZT = ['vite', 'rolldown'];

function sperrdatei(): Map<string, Set<string>> {
  const fassungen = new Map<string, Set<string>>();
  for (const block of readFileSync('src-tauri/Cargo.lock', 'utf-8').split('[[package]]').slice(1)) {
    const name = /name = "([^"]+)"/.exec(block)?.[1];
    const fassung = /version = "([^"]+)"/.exec(block)?.[1];
    if (name && fassung) fassungen.set(name, (fassungen.get(name) ?? new Set()).add(fassung));
  }
  return fassungen;
}

const alleListen = () => Promise.all(GRUPPEN.map(listeLaden));
/**
 * Standardtexte der Ausnahmen (WITH), wie die Listen sie aus der SPDX-Liste mitbringen: Die Tests laufen ohne Netz,
 * die Ausnahmeliste holt nur das Werkzeug. Geprüft wird so, dass jede Ausnahme mit ihrem Standardtext dasteht; eine
 * Ausnahme, die keine Liste so mitbringt, gilt hier als ungedeckt (dann diese Prüfung um ihren Text erweitern).
 */
const ausnahmenDerListen = (listen: Lizenzliste[]) => (kennung: string) => {
  const kopf = `${kennung}, Standardtext der Ausnahme aus der `;
  const text = listen.flatMap((l) => l.texte).find((t) => t.startsWith(kopf));
  return text ? { kennung, text: text.slice(text.indexOf('\n\n') + 2), herkunft: '' } : null;
};
const texteVon = (liste: Lizenzliste, name: string) => {
  const b = liste.bausteine.find((x) => x.name === name);
  if (!b) throw new Error(`${name} fehlt in ${liste.bezeichnung}`);
  return b.texte.map((t) => liste.texte[t]).join('\n');
};

describe('Lizenzlisten aller Gruppen', () => {
  it('liefert für jeden Baustein Texte, die seine Lizenz decken', async () => {
    const listen = await alleListen();
    const ausnahmen = ausnahmenDerListen(listen);
    for (const liste of listen) {
      expect(liste.bausteine.length, liste.bezeichnung).toBeGreaterThan(20);
      const ohne = liste.bausteine.filter((b) => !b.texte.length || b.texte.some((t) => !liste.texte[t]));
      expect(ohne.map((b) => `${b.name} ${b.fassung}`), liste.bezeichnung).toEqual([]);
      const ungedeckt = liste.bausteine.filter((b) => b.lizenz !== 'siehe Lizenztext' && !gedeckt(b.lizenz, b.texte.map((t) => liste.texte[t]), ausnahmen));
      expect(ungedeckt.map((b) => `${b.name} ${b.fassung} ${b.lizenz}`), liste.bezeichnung).toEqual([]);
    }
  });

  it('nennt bei Lizenzen, die es verlangen, wo der Quelltext genau dieser Fassung liegt', async () => {
    for (const liste of await alleListen()) {
      for (const b of liste.bausteine.filter((x) => x.lizenz !== 'siehe Lizenztext')) {
        if (quelltextNoetig(b.lizenz)) expect(b.quelltext, `${liste.bezeichnung}: ${b.name}`).toMatch(/^https:\/\//);
        else expect(b.quelltext, `${liste.bezeichnung}: ${b.name}`).toBeUndefined();
      }
    }
    const desktop = await listeLaden('desktop');
    for (const name of ['cssparser', 'selectors', 'option-ext']) {
      const b = desktop.bausteine.find((x) => x.name === name)!;
      expect(b.quelltext).toBe(`https://crates.io/crates/${name}/${b.fassung}`);
    }
    expect((await listeLaden('satzkern')).bausteine.find((b) => b.name === 'option-ext')?.quelltext).toMatch(/^https:\/\/crates\.io\/crates\/option-ext\//);
  });

  it('hat je Liste eindeutige Einträge und findet über Name, Lizenz und Herkunft', async () => {
    for (const liste of await alleListen()) {
      const kennungen = liste.bausteine.map((b) => `${b.name}|${b.fassung}|${b.lizenz}|${b.enthaltenIn ?? ''}`);
      expect(new Set(kennungen).size, liste.bezeichnung).toBe(kennungen.length);
    }
    const oberflaeche = await listeLaden('oberflaeche');
    expect(bausteineFiltern(oberflaeche, 'KATEX').some((b) => b.name === 'katex')).toBe(true);
    expect(bausteineFiltern(oberflaeche, 'epl-2.0').length).toBeGreaterThan(0);
    expect(bausteineFiltern(oberflaeche, 'Zeichnung').every((b) => b.enthaltenIn?.includes('Zeichnung'))).toBe(true);
    expect(bausteineFiltern(oberflaeche, '  ')).toHaveLength(oberflaeche.bausteine.length);
  });
});

describe('App-Oberfläche', () => {
  it('nennt die Pakete aus dem Bau in der installierten Fassung, ohne reine Entwicklungspakete', async () => {
    const liste = await listeLaden('oberflaeche');
    const npm = liste.bausteine.filter((b) => !b.enthaltenIn);
    const installiert = new Map<string, Set<string>>();
    const nurEntwicklung = new Set<string>();
    for (const [pfad, p] of Object.entries(SPERRE.packages)) {
      const name = pfad.replace(/^.*node_modules\//, '');
      if (!pfad.includes('node_modules/') || !p.version) continue;
      installiert.set(name, (installiert.get(name) ?? new Set()).add(p.version));
      if (p.dev) nurEntwicklung.add(`${name}@${p.version}`);
    }
    for (const b of npm) {
      expect(installiert.get(b.name)?.has(b.fassung), `${b.name} ${b.fassung}`).toBe(true);
      if (!EINGESETZT.includes(b.name)) expect(nurEntwicklung.has(`${b.name}@${b.fassung}`), `${b.name} dient nur der Entwicklung`).toBe(false);
    }
    for (const name of ['@codemirror/view', '@tiptap/core', 'mermaid', 'katex', 'svelte', 'pdfjs-dist', 'speech-rule-engine', '@myriaddreamin/typst.ts', '@fontsource/barlow', '@expo-google-fonts/barlow', '@fortawesome/fontawesome-free', '@excalidraw/excalidraw']) {
      expect(npm.some((b) => b.name === name && b.fassung === PAKET.dependencies[name]), name).toBe(true);
    }
    for (const name of Object.keys(PAKET.devDependencies).filter((n) => !EINGESETZT.includes(n))) expect(npm.some((b) => b.name === name), name).toBe(false);
  });

  it('bringt bei Font Awesome die Texte für Symbole, Schrift und Code mit', async () => {
    const liste = await listeLaden('oberflaeche');
    const fa = liste.bausteine.find((b) => b.name === '@fortawesome/fontawesome-free')!;
    const texte = fa.texte.map((t) => liste.texte[t]);
    for (const l of ['CC-BY-4.0', 'OFL-1.1', 'MIT']) expect(gedeckt(l, texte), l).toBe(true);
  });

  it('nennt die Zeichnung mit ihren Abhängigkeiten und Bündeln', async () => {
    const liste = await listeLaden('oberflaeche');
    const zeichnung = liste.bausteine.filter((b) => b.enthaltenIn === 'Zeichnung');
    // Was die App ohnehin in derselben Fassung mitbringt (roughjs, perfect-freehand), steht einmal ohne Herkunft.
    const namen = liste.bausteine.filter((b) => !b.enthaltenIn || b.enthaltenIn === 'Zeichnung').map((b) => b.name);
    for (const name of ['drawio', 'jquery', 'jszip', 'pako', 'dompurify', 'mathjax', 'roughjs', 'perfect-freehand', 'crypto-js', 'spin.js', 'libavoid (Adaptagrams)']) expect(namen, name).toContain(name);
    expect(texteVon({ ...liste, bausteine: zeichnung }, 'drawio')).toMatch(/Apache License\s+Version 2\.0/);
    expect(liste.herkunft).toContain(`Zeichnung ${zeichnung.find((b) => b.name === 'drawio')!.fassung}`);
  });

  it('nennt die Schriften der Skizze mit dem Urheber aus der Schrift', async () => {
    const liste = await listeLaden('oberflaeche');
    const schriften = liste.bausteine.filter((b) => b.enthaltenIn?.startsWith('@excalidraw/excalidraw '));
    expect(schriften.map((b) => b.name)).toEqual(expect.arrayContaining(['Virgil', 'Excalifont', 'Nunito', 'Xiaolai SC']));
    expect(texteVon({ ...liste, bausteine: schriften }, 'Nunito')).toContain('The Nunito Project Authors');
  });

  it('bringt bei Liberation Sans den Text der Schriftausnahme und die Schrift dieser Fassung als Quelle mit', async () => {
    const liste = await listeLaden('oberflaeche');
    const liberation = liste.bausteine.find((b) => b.name === 'Liberation Sans')!;
    const excalidraw = liste.bausteine.find((b) => b.name === '@excalidraw/excalidraw')!;
    expect(liberation.lizenz).toBe('GPL-2.0-only WITH Font-exception-2.0');
    expect(texteVon(liste, 'Liberation Sans')).toContain('As a special exception, if you create a document which uses this font');
    expect(liberation.quelltext).toBe(`https://github.com/excalidraw/excalidraw/tree/v${excalidraw.fassung}/packages/excalidraw/fonts/Liberation`);
  });
});

describe('Zuordnung der Module im Bau zu Paketen', () => {
  const wurzel = '/projekt';
  it('erkennt Pakete, verschachtelte Pakete, eingesetzten Code und eigenen Code', () => {
    expect(herkunftVon('/projekt/node_modules/katex/dist/katex.mjs', wurzel)).toEqual({ art: 'paket', ordner: '/projekt/node_modules/katex' });
    expect(herkunftVon('/projekt/node_modules/@a/b/node_modules/@c/d/x.js?url', wurzel)).toEqual({ art: 'paket', ordner: '/projekt/node_modules/@a/b/node_modules/@c/d' });
    expect(herkunftVon('node_modules/@fontsource/barlow/files/x.woff2', wurzel)).toEqual({ art: 'paket', ordner: '/projekt/node_modules/@fontsource/barlow' });
    expect(herkunftVon('\0vite/preload-helper.js', wurzel)).toEqual({ art: 'eingesetzt', name: 'vite' });
    expect(herkunftVon('/projekt/src/main.ts', wurzel)).toEqual({ art: 'eigen' });
    expect(herkunftVon('/anderswo/x.js', wurzel)).toEqual({ art: 'unbekannt' });
  });
});

describe('Sync-Dienst', () => {
  it('nennt jedes Paket der Sperrdatei in genau dieser Fassung, passend zu requirements.txt', async () => {
    const liste = await listeLaden('dienst');
    const gesperrt = gesperrtePakete('.');
    const norm = (n: string) => n.toLowerCase().replace(/[-_.]+/g, '-');
    const fest = readFileSync('dienst/requirements.txt', 'utf-8').split('\n').map((z) => /^([\w.-]+)==(\S+)/.exec(z)).filter((m) => m !== null);
    for (const [, name, fassung] of fest) expect(gesperrt.find((p) => norm(p.name) === norm(name))?.fassung, name).toBe(fassung);
    // Pakete aus einem Archiv (appkern aus einem festen Commit): dieselbe Adresse in beiden Dateien
    const archive = readFileSync('dienst/requirements.txt', 'utf-8').split('\n').map((z) => /^([\w.-]+)\s*@\s*(\S+)/.exec(z)).filter((m) => m !== null);
    expect(archive.length).toBeGreaterThan(0);
    for (const [, name, adresse] of archive) expect(gesperrt.find((p) => norm(p.name) === norm(name))?.adresse, name).toBe(adresse);
    for (const p of gesperrt) {
      const b = liste.bausteine.find((x) => !x.enthaltenIn && norm(x.name) === norm(p.name));
      expect(b, p.name).toBeDefined();
      if (p.fassung) expect(b!.fassung, p.name).toBe(p.fassung);
    }
    expect(liste.bausteine.filter((b) => b.enthaltenIn?.includes('typst 0.15.2')).length).toBeGreaterThan(100);
  });

  it('liegt als Textfassung im Dienst, gleich der Liste', async () => {
    expect(readFileSync('dienst/LIZENZEN.txt', 'utf-8')).toBe(dienstTextdatei(await listeLaden('dienst')));
    expect(readFileSync('dienst/Dockerfile', 'utf-8')).toMatch(/COPY requirements\.lock LIZENZEN\.txt/);
  });
});

describe('Rust-Bausteine', () => {
  it('passen bei der Desktop-App zu Cargo.lock und nennen den Satzkern mit Text', async () => {
    const rust = await listeLaden('desktop');
    const gesperrt = sperrdatei();
    for (const c of rust.bausteine.filter((k) => !k.ausToolchain)) expect(gesperrt.get(c.name)?.has(c.fassung), `${c.name} ${c.fassung}`).toBe(true);
    const typst = rust.bausteine.find((c) => c.name === 'typst');
    expect(typst?.fassung).toBe('0.15.1');
    expect(rust.texte[typst!.texte[0]]).toMatch(/Apache License\s+Version 2\.0/);
    expect(texteVon(rust, 'typst-assets')).toContain('Licenses for third party components');
    // Gegenprobe: jeder Crate der Sperrdatei mit "typst" im Namen steht in der Liste.
    for (const [name, fassungen] of gesperrt) if (name.startsWith('typst')) for (const f of fassungen) expect(rust.bausteine.some((c) => c.name === name && c.fassung === f), name).toBe(true);
    for (const name of ['alloc-stdlib', 'objc2', 'objc2-encode', 'objc2-foundation', 'block2']) {
      expect(texteVon(rust, name), name).toMatch(/Permission is hereby granted|Redistribution and use in source and binary forms/);
    }
  });

  it('nennen im PDF-Satz im Browser die Fassung aus package.json und jeden Crate, der im WASM steht', async () => {
    const wasm = await listeLaden('satzkern');
    const fassung = PAKET.dependencies['@myriaddreamin/typst-ts-web-compiler'];
    expect(wasm.bezeichnung).toContain(`typst-ts-web-compiler ${fassung}`);
    expect(wasm.herkunft).toContain(`typst.ts v${fassung}`);
    expect(wasm.plattform).toBe('wasm32-unknown-unknown');
    const gelistet = new Set(wasm.bausteine.map((c) => `${c.name}-${c.fassung}`));
    const imWasm = [...cratesImWasm(`${SATZKERN}/pkg/typst_ts_web_compiler_bg.wasm`)];
    expect(imWasm.length).toBeGreaterThan(100);
    expect(imWasm.filter((k) => !gelistet.has(k))).toEqual([]);
    // Auch was die Standardbibliothek mitbringt (/rust/deps/, etwa dlmalloc), steht in der Liste.
    const { bausteine } = standardbibliothekImWasm(`${SATZKERN}/pkg/typst_ts_web_compiler_bg.wasm`);
    expect(bausteine.size).toBeGreaterThan(0);
    expect([...bausteine].filter((k) => !gelistet.has(k))).toEqual([]);
    expect(wasm.bausteine.find((c) => c.name === 'typst')!.fassung).toBe('0.15.1');
    expect(texteVon(wasm, 'typst')).toMatch(/Apache License\s+Version 2\.0/);
    expect(texteVon(wasm, 'typst-assets')).toContain('Licenses for third party components');
  });
});

describe('Rust-Standardbibliothek', () => {
  // std, core, alloc und compiler_builtins stecken in jedem Rust-Programm, stehen aber in keiner Cargo.lock.
  it('steht in beiden Listen mit Apache-2.0 und MIT', async () => {
    for (const liste of [await listeLaden('desktop'), await listeLaden('satzkern')]) {
      const std = liste.bausteine.find((c) => c.name === 'Rust-Standardbibliothek');
      expect(std?.ausToolchain, liste.bezeichnung).toBe(true);
      expect(std?.lizenz).toBe('Apache-2.0 OR MIT');
      const texte = std!.texte.map((t) => liste.texte[t]).join('\n');
      expect(texte, liste.bezeichnung).toMatch(/Apache License\s+Version 2\.0/);
      expect(texte, liste.bezeichnung).toContain('Permission is hereby granted');
      expect(liste.herkunft).toContain(`Toolchain Rust ${std!.fassung}`);
    }
  });

  it('nennt im Satzkern die Toolchain, die das WASM gebaut hat, und ihre Lizenz von compiler_builtins', async () => {
    const wasm = await listeLaden('satzkern');
    const { commits } = standardbibliothekImWasm(`${SATZKERN}/pkg/typst_ts_web_compiler_bg.wasm`);
    expect(commits.size).toBe(1);
    expect(wasm.herkunft).toContain(`(Commit ${[...commits][0].slice(0, 7)})`);
    const std = wasm.bausteine.find((c) => c.name === 'Rust-Standardbibliothek')!;
    expect(std.texte.map((t) => wasm.texte[t].split('\n')[0]).join('\n')).toContain('library/compiler-builtins/');
    for (const name of ['dlmalloc', 'hashbrown']) expect(wasm.bausteine.some((c) => c.name === name && c.ausToolchain), name).toBe(true);
  });

  it('liest die Hinweisdatei der Toolchain als Text', () => {
    const html = '<html><head><title>x</title></head><body><h2 id="a">Kurz</h2><p>Unter <a href="http://x.org/MIT">MIT</a> &amp; mehr, <a href="#a">oben</a>.</p><pre>Authors: A &#60;a@b&#62; &#34;B&#34;</pre></body></html>';
    expect(htmlAlsText(html)).toBe('Kurz\nUnter MIT (http://x.org/MIT) & mehr, oben.\nAuthors: A <a@b> "B"');
  });
});

describe('Lizenztexte eines Rust-Bausteins finden', () => {
  /** Ein Crate aus dem Register in einem leeren Ordner, mit den angegebenen Dateien. */
  function crate(lizenz: string | null, dateien: Record<string, string> = {}) {
    const ordner = mkdtempSync(join(tmpdir(), 'markdowncraft-lizenz-'));
    mkdirSync(join(ordner, 'src'), { recursive: true });
    for (const [name, inhalt] of Object.entries(dateien)) writeFileSync(join(ordner, name), inhalt);
    return {
      name: 'probe',
      version: '1.0.0',
      license: lizenz,
      license_file: null,
      authors: ['Erika Muster <erika@example.org>'],
      repository: null,
      source: 'registry+https://github.com/rust-lang/crates.io-index',
      manifest_path: join(ordner, 'Cargo.toml'),
    };
  }

  it('liest Lizenzausdrücke mit OR, AND, WITH, Klammern und der alten Schreibweise', () => {
    expect(lizenzAusdruck('MIT')).toEqual({ art: 'lizenz', kennung: 'MIT' });
    expect(lizenzAusdruck('MIT/Apache-2.0')).toEqual({ art: 'oder', teile: [{ art: 'lizenz', kennung: 'MIT' }, { art: 'lizenz', kennung: 'Apache-2.0' }] });
    expect(lizenzAusdruck('(MIT OR Apache-2.0) AND Unicode-3.0')).toEqual({
      art: 'und',
      teile: [{ art: 'oder', teile: [{ art: 'lizenz', kennung: 'MIT' }, { art: 'lizenz', kennung: 'Apache-2.0' }] }, { art: 'lizenz', kennung: 'Unicode-3.0' }],
    });
    expect(lizenzAusdruck('Apache-2.0 WITH LLVM-exception OR MIT')).toEqual({
      art: 'oder',
      teile: [{ art: 'lizenz', kennung: 'Apache-2.0', ausnahme: 'LLVM-exception' }, { art: 'lizenz', kennung: 'MIT' }],
    });
    expect(() => lizenzAusdruck('(MIT OR')).toThrow();
    expect(() => lizenzAusdruck('GPL-2.0-only WITH')).toThrow(/Ausnahme/);
  });

  it('verlangt bei WITH auch den Text der Ausnahme und schlägt sie nur nach, wenn keine andere Wahl gedeckt ist', () => {
    const gpl = lizenztexteFinden(crate('GPL-2.0-only')).texte[0].inhalt;
    const mit = lizenztexteFinden(crate('MIT')).texte[0].inhalt;
    const ausnahme = { kennung: 'Font-exception-2.0', text: 'As a special exception, if you create a document which uses this font, the font does not cover the document.', herkunft: 'Probe' };
    const nachschlagen = (k: string) => (k.toLowerCase() === 'font-exception-2.0' ? ausnahme : null);
    expect(gedeckt('GPL-2.0-only WITH Font-exception-2.0', [gpl], nachschlagen)).toBe(false);
    expect(gedeckt('GPL-2.0-only WITH Font-exception-2.0', [gpl, ausnahme.text], nachschlagen)).toBe(true);
    expect(gedeckt('GPL-2.0-only WITH Unbekannte-Ausnahme', [gpl, ausnahme.text], nachschlagen)).toBe(false);
    const nie = () => {
      throw new Error('Ausnahme nachgeschlagen, obwohl MIT schon gedeckt ist');
    };
    expect(gedeckt('Apache-2.0 WITH LLVM-exception OR MIT', [mit], nie)).toBe(true);
  });

  it('ergänzt bei fehlender Datei den Standardtext mit den Urhebern', () => {
    const { texte, fehlt } = lizenztexteFinden(crate('MIT'));
    expect(fehlt).toBeNull();
    expect(texte).toHaveLength(1);
    expect(texte[0].kopf).toContain('Standardtext der SPDX-Lizenzliste');
    expect(texte[0].kopf).toContain('Urheber laut Cargo.toml: Erika Muster');
    expect(texte[0].inhalt).toContain('Permission is hereby granted');
  });

  it('ergänzt, wenn die mitgebrachte Datei die Lizenz nur nennt', () => {
    const { texte } = lizenztexteFinden(crate('BSD-3-Clause', { 'LICENSE.md': 'Dieses Crate steht unter der BSD-3-Clause-Lizenz.' }));
    expect(texte.map((t) => t.kopf)).toEqual(['LICENSE.md', expect.stringContaining('BSD-3-Clause, Standardtext')]);
  });

  it('nimmt bei OR die mitgebrachte Wahl und ergänzt nichts', () => {
    const apache = lizenztexteFinden(crate('Apache-2.0')).texte[0].inhalt;
    const { texte } = lizenztexteFinden(crate('MIT OR Apache-2.0', { 'LICENSE-APACHE': apache }));
    expect(texte.map((t) => t.kopf)).toEqual(['LICENSE-APACHE']);
  });

  it('meldet einen Baustein, dessen Lizenz sich nicht belegen lässt', () => {
    expect(lizenztexteFinden(crate('LicenseRef-Eigen')).fehlt).toMatch(/kein Text/);
    expect(lizenztexteFinden(crate(null)).fehlt).toMatch(/weder Lizenzkennung noch Lizenzdatei/);
    expect(lizenztexteFinden(crate('LicenseRef-Eigen', { LICENSE: 'Eigene Bedingungen' })).fehlt).toBeNull();
  });
});

describe('Einträge zusammenfassen', () => {
  const eintrag = (enthaltenIn?: string, inhalt = 'Text') => ({ name: 'serde', fassung: '1.0.0', lizenz: 'MIT', texte: [{ kopf: 'LICENSE', inhalt }], fehlt: null, ...(enthaltenIn && { enthaltenIn }) });
  it('nennt alle Pakete, in denen derselbe Baustein steckt, und jeden Text einmal', () => {
    const [e] = zusammenfassen([eintrag('typst 0.15.2'), eintrag('pydantic_core 2.50.5', 'Anderer Text'), eintrag('typst 0.15.2')]);
    expect(e.enthaltenIn).toBe('pydantic_core 2.50.5, typst 0.15.2');
    expect(e.texte.map((t: { inhalt: string }) => t.inhalt)).toEqual(['Text', 'Anderer Text']);
  });
  it('lässt die Herkunft weg, wenn der Baustein auch für sich steht', () => {
    const [e] = zusammenfassen([eintrag('typst 0.15.2'), eintrag()]);
    expect(e.enthaltenIn).toBeUndefined();
  });
});

describe('Quelltext-Pflicht', () => {
  it('erkennt Lizenzen mit Copyleft auch als Wahl', () => {
    expect(quelltextNoetig('MPL-2.0')).toBe(true);
    expect(quelltextNoetig('(MPL-2.0 OR Apache-2.0)')).toBe(true);
    expect(quelltextNoetig('GPL-2.0-only WITH Font-exception-2.0')).toBe(true);
    expect(quelltextNoetig('MIT OR Apache-2.0')).toBe(false);
    expect(quelltextNoetig(null)).toBe(false);
  });
});
