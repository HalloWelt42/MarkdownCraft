#!/usr/bin/env node
/**
 * Lizenzlisten aller Bausteine, die MarkdownCraft ausliefert, je Gruppe eine Liste in
 * src/lizenzen/ (Format in tools/lizenzen/liste.mjs, gelesen von der Ansicht "Lizenzen"):
 *
 *   oberflaeche  App-Oberfläche (Web-App und die Oberfläche der Desktop-App): jedes npm-Paket, das im Bau steckt
 *                (tools/lizenzen/npm.mjs), die mitgelieferte Zeichnung mit ihren Bausteinen
 *                (tools/lizenzen/zeichnung.mjs) und die Schriften, die Pakete ohne eigene Lizenzangabe mitbringen
 *                (tools/lizenzen/schriften.mjs) -> oberflaeche.json
 *   satzkern     PDF-Satz im Browser: die Rust-Bausteine im WASM von typst-ts-web-compiler. Sein npm-Paket nennt seine
 *                Bausteine nicht; maßgeblich ist der Arbeitsbereich von typst.ts zum Tag der Fassung aus package.json
 *                mit seiner Cargo.lock und den Merkmalen aus dem Bauskript des Pakets. Gegenprobe: jeder Crate, dessen
 *                Quellpfad im ausgelieferten WASM steht, muss in der Liste stehen -> rust-satzkern.json
 *   desktop      Desktop-App: die Rust-Bausteine von src-tauri (macOS auf Apple-Chips) -> rust.json
 *   dienst       Sync-Dienst: die Python-Pakete aus dienst/requirements.lock (tools/lizenzen/python.mjs)
 *                -> dienst.json, dazu dienst/LIZENZEN.txt für das Image
 *
 * Zu den Rust-Listen gehört die Rust-Standardbibliothek der Toolchain, die das Programm gebaut hat, und die
 * Bausteine, die sie mitbringt (tools/lizenzen/standardbibliothek.mjs; in der Liste mit `ausToolchain`).
 * src-tauri/build.rs schreibt aus den Rust-Listen bei jedem Bau die Dateien im Paket der App.
 *
 * Lizenztexte: Kette in tools/lizenzen/texte.mjs. Bausteine unter Lizenzen, die den Quelltext verlangen (MPL, LGPL,
 * EPL, GPL), nennen, wo genau diese Fassung liegt (`quelltext`). Scheitert, wenn ein Baustein ohne deckenden
 * Lizenztext bliebe oder eine Gegenprobe etwas findet; dann wird nichts geschrieben.
 *
 * Aufruf nach jeder Änderung an Abhängigkeiten (package-lock.json, src-tauri/Cargo.lock, der Fassung von typst.ts, der
 * Rust-Toolchain, der Zeichnung, dienst/requirements.lock): `node tools/lizenzen.mjs [gruppe ...]` (ohne Angabe alle;
 * braucht für die Rust-Gruppen cargo und beim ersten Lauf Netz; Abrufe liegen unter node_modules/.cache). Der normale
 * Bau prüft nur, dass die App-Oberfläche kein Paket enthält, das in der Liste fehlt (src/lizenzen/vite-bausteine.ts).
 * tests/lizenzen.test.ts prüft die Listen gegen Cargo.lock, package.json, das WASM und die Sperrdatei des Dienstes.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { bausteineErmitteln, lizenztexteFinden, quelltextAdresse } from './lizenzen/cargo.mjs';
import { arbeitskopieZumTag } from './lizenzen/git.mjs';
import { listeBauen, nachName, zusammenfassen } from './lizenzen/liste.mjs';
import { npmEintrag, paketeImBau } from './lizenzen/npm.mjs';
import { dienstBausteine, dienstTextdatei } from './lizenzen/python.mjs';
import { schriftenInPaketen } from './lizenzen/schriften.mjs';
import * as std from './lizenzen/standardbibliothek.mjs';
import { gedeckt, quelltextNoetig } from './lizenzen/texte.mjs';
import { cratesImWasm, standardbibliothekImWasm } from './lizenzen/wasm-pfade.mjs';
import { zeichnungBausteine } from './lizenzen/zeichnung.mjs';

const WURZEL = join(import.meta.dirname, '..');
const SATZKERN = join(WURZEL, 'node_modules/@myriaddreamin/typst-ts-web-compiler');
const GRUPPEN = ['oberflaeche', 'satzkern', 'desktop', 'dienst'];
const fehler = [];

const gewaehlt = process.argv.slice(2);
const unbekannt = gewaehlt.filter((g) => !GRUPPEN.includes(g));
if (unbekannt.length) {
  console.error(`Unbekannte Gruppe ${unbekannt.join(', ')}; möglich: ${GRUPPEN.join(', ')}`);
  process.exit(2);
}
const gruppen = gewaehlt.length ? GRUPPEN.filter((g) => gewaehlt.includes(g)) : GRUPPEN;

/** @returns {import('./lizenzen/liste.mjs').Eintrag} Eintrag eines Crates aus `cargo metadata`. */
function crateEintrag(paket, ausToolchain = false) {
  const { texte, fehlt } = lizenztexteFinden(paket);
  const lizenz = paket.license ?? 'siehe Lizenztext';
  return { name: paket.name, fassung: paket.version, lizenz, texte, fehlt, ...(quelltextNoetig(paket.license) && { quelltext: quelltextAdresse(paket) }), ...(ausToolchain && { ausToolchain }) };
}

/** @returns {import('./lizenzen/liste.mjs').Eintrag} Eintrag der Standardbibliothek; ihre Texte müssen die Lizenz decken. */
function standardbibliothekEintrag(fassung, texte) {
  const fehlt = gedeckt(std.LIZENZ, texte.map((t) => t.inhalt)) ? null : `Texte decken ${std.LIZENZ} nicht`;
  return { name: std.NAME, fassung, lizenz: std.LIZENZ, texte, fehlt, ausToolchain: true };
}

let toolchainAmOrt;
/** Toolchain dieses Rechners (baut die Desktop-App; src-tauri/build.rs warnt, wenn sie sich ändert). */
const toolchain = () => (toolchainAmOrt ??= std.toolchainAmOrt(join(WURZEL, 'src-tauri')));

/** Liste je Gruppe: Dateiname in src/lizenzen und Inhalt; dazu weitere Dateien (Pfad relativ zur Wurzel). */
const BAUEN = {
  async oberflaeche() {
    const pakete = paketeImBau(WURZEL);
    const eintraege = zusammenfassen([
      ...pakete.map((p) => npmEintrag(join(WURZEL, p.ordner))),
      ...(await schriftenInPaketen(WURZEL, pakete)),
      ...zeichnungBausteine(WURZEL),
    ]).sort(nachName);
    const zeichnung = eintraege.find((e) => e.name === 'drawio');
    const liste = listeBauen(eintraege, {
      bezeichnung: 'App-Oberfläche',
      plattform: 'web',
      herkunft: `Pakete im Bau der Web-App (package-lock.json), Zeichnung ${zeichnung?.fassung ?? ''}`,
    }, fehler);
    return { datei: 'oberflaeche.json', liste };
  },

  satzkern() {
    const satzkernPaket = JSON.parse(readFileSync(join(SATZKERN, 'package.json'), 'utf-8'));
    const bauskript = satzkernPaket.scripts?.build ?? '';
    const merkmale = /--features\s+([\w,-]+)/.exec(bauskript)?.[1].split(',') ?? [];
    const ohneVorgabe = bauskript.includes('--no-default-features');
    if (!/wasm-pack build/.test(bauskript)) throw new Error(`Bauskript von typst-ts-web-compiler unbekannt: "${bauskript}"`);
    const typstTs = arbeitskopieZumTag(satzkernPaket.repository.url, `v${satzkernPaket.version}`, 'typst.ts');
    const satzkern = bausteineErmitteln({ ordner: typstTs.ordner, paket: satzkernPaket.name.split('/').pop(), ziel: 'wasm32-unknown-unknown', merkmale, ohneVorgabe });
    const wasmDatei = join(SATZKERN, 'pkg/typst_ts_web_compiler_bg.wasm');
    const wasmStd = standardbibliothekImWasm(wasmDatei);
    if (wasmStd.commits.size !== 1) throw new Error(`Das WASM nennt ${wasmStd.commits.size} Toolchains statt einer: ${[...wasmStd.commits].join(', ')}`);
    const [wasmCommit] = wasmStd.commits;
    const wasmFassung = std.fassungZumCommit(wasmCommit);
    const wasmStdTexte = wasmCommit === toolchain().commit ? std.texteDerToolchain(toolchain()) : std.texteImRustRepository(wasmCommit);
    // Was die Standardbibliothek mitbringt und nicht ohnehin aus der Cargo.lock von typst.ts kommt
    const imArbeitsbereich = new Set(satzkern.map((p) => `${p.name}-${p.version}`));
    const mitgebracht = std.mitgebrachteBausteine([...wasmStd.bausteine].filter((k) => !imArbeitsbereich.has(k)));
    const liste = listeBauen(
      [standardbibliothekEintrag(wasmFassung, wasmStdTexte), ...mitgebracht.map((p) => crateEintrag(p, true)), ...satzkern.map((p) => crateEintrag(p))],
      {
        bezeichnung: `PDF-Satz im Browser (typst-ts-web-compiler ${satzkernPaket.version})`,
        plattform: 'wasm32-unknown-unknown',
        herkunft: `typst.ts v${satzkernPaket.version} (Commit ${typstTs.commit.slice(0, 7)}), Cargo.lock, Merkmale ${merkmale.join(', ') || 'Vorgabe'}${ohneVorgabe ? ' (ohne vorgegebene Merkmale)' : ''}, Toolchain Rust ${wasmFassung} (Commit ${wasmCommit.slice(0, 7)})`,
      },
      fehler,
    );
    const gelistet = new Set(liste.bausteine.map((c) => `${c.name}-${c.fassung}`));
    for (const k of [...cratesImWasm(wasmDatei), ...wasmStd.bausteine]) if (!gelistet.has(k)) fehler.push(`PDF-Satz im Browser: ${k} steht im WASM, fehlt aber in der Liste`);
    return { datei: 'rust-satzkern.json', liste };
  },

  desktop() {
    const app = bausteineErmitteln({ ordner: join(WURZEL, 'src-tauri'), paket: 'markdowncraft', ziel: 'aarch64-apple-darwin' });
    const liste = listeBauen([standardbibliothekEintrag(toolchain().fassung, std.texteDerToolchain(toolchain())), ...app.map((p) => crateEintrag(p))], {
      bezeichnung: 'Desktop-App MarkdownCraft',
      plattform: 'aarch64-apple-darwin',
      herkunft: `src-tauri/Cargo.lock, Toolchain Rust ${toolchain().fassung} (Commit ${toolchain().commit.slice(0, 7)})`,
    }, fehler);
    return { datei: 'rust.json', liste };
  },

  async dienst() {
    const { eintraege, kopf } = await dienstBausteine(WURZEL);
    const liste = listeBauen(zusammenfassen(eintraege).sort(nachName), kopf, fehler);
    return { datei: 'dienst.json', liste, weitere: { 'dienst/LIZENZEN.txt': dienstTextdatei(liste) } };
  },
};

const ergebnisse = [];
for (const g of gruppen) ergebnisse.push(await BAUEN[g]());
if (fehler.length) {
  console.error(`Lizenzliste unvollständig, nichts geschrieben:\n  ${fehler.join('\n  ')}`);
  process.exit(1);
}
for (const { datei, liste, weitere = {} } of ergebnisse) {
  writeFileSync(join(WURZEL, 'src/lizenzen', datei), `${JSON.stringify(liste)}\n`);
  for (const [pfad, inhalt] of Object.entries(weitere)) writeFileSync(join(WURZEL, pfad), inhalt);
  console.log(`${liste.bezeichnung}: ${liste.bausteine.length} Bausteine, ${liste.texte.length} verschiedene Texte`);
}
