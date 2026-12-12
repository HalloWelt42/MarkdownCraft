/**
 * Rust-Standardbibliothek: std, core, alloc und compiler_builtins stecken in jedem Rust-Programm, dazu
 * Bausteine, die die Standardbibliothek selbst mitbringt (im WASM etwa dlmalloc und hashbrown, in der App addr2line,
 * gimli und andere). Sie stehen in keiner Cargo.lock, kommen mit der Toolchain und brauchen ihre Hinweise ebenso.
 *
 * Woher die Texte kommen, je nachdem, welche Toolchain das Programm gebaut hat:
 * - die Toolchain auf diesem Rechner (die App): ihre Hinweisdatei `share/doc/rust/COPYRIGHT-library.html`, die das
 *   Rust-Projekt für genau diesen Zweck mit jeder Fassung ausliefert (Bibliothek und alle Bausteine von außen),
 * - eine andere (der Satzkern im Browser, gebaut von typst.ts): COPYRIGHT, LICENSE-APACHE, LICENSE-MIT und die
 *   Lizenz von compiler_builtins aus dem Repository des Rust-Projekts zum Commit der Toolchain; die mitgebrachten
 *   Bausteine nennt das Programm selbst mit seinen Quellpfaden (`/rust/deps/<Name>-<Fassung>/`), sie kommen als
 *   eigene Crates über `cargo metadata` in die Liste.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { repositoryStand, ZWISCHENSPEICHER } from './git.mjs';

export const RUST_REPOSITORY = 'https://github.com/rust-lang/rust';
export const NAME = 'Rust-Standardbibliothek';
export const LIZENZ = 'Apache-2.0 OR MIT';

/** Fassung und Commit des `rustc`, mit dem in `ordner` gebaut wird (rust-toolchain-Dateien gelten mit). */
export function toolchainAmOrt(ordner) {
  const v = execFileSync('rustc', ['-vV'], { cwd: ordner, stdio: ['ignore', 'pipe', 'inherit'] }).toString('utf-8');
  const fassung = /^release: (\S+)$/m.exec(v)?.[1];
  const commit = /^commit-hash: ([0-9a-f]{40})$/m.exec(v)?.[1];
  if (!fassung || !commit) throw new Error(`rustc -vV in ${ordner} nennt Fassung oder Commit nicht`);
  const sysroot = execFileSync('rustc', ['--print', 'sysroot'], { cwd: ordner, stdio: ['ignore', 'pipe', 'inherit'] }).toString('utf-8').trim();
  return { fassung, commit, sysroot };
}

/** Fassung (Tag) des Rust-Projekts zu einem Commit; gemerkt im Zwischenspeicher. */
export function fassungZumCommit(commit) {
  const datei = join(ZWISCHENSPEICHER, 'rust-fassungen.json');
  const bekannt = existsSync(datei) ? JSON.parse(readFileSync(datei, 'utf-8')) : {};
  if (!bekannt[commit]) {
    const tags = execFileSync('git', ['ls-remote', '--tags', RUST_REPOSITORY], { maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }).toString('utf-8');
    const tag = new RegExp(`^${commit}\\trefs/tags/(\\d+\\.\\d+\\.\\d+)(\\^\\{\\})?$`, 'm').exec(tags)?.[1];
    if (!tag) throw new Error(`Zum Commit ${commit} gibt es keine Fassung des Rust-Projekts`);
    bekannt[commit] = tag;
    mkdirSync(ZWISCHENSPEICHER, { recursive: true });
    writeFileSync(datei, `${JSON.stringify(bekannt, null, 2)}\n`);
  }
  return bekannt[commit];
}

/** Text aus der HTML-Hinweisdatei der Toolchain (Absätze und vorformatierte Texte bleiben). */
export function htmlAlsText(html) {
  const zeichen = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  return html
    .replace(/<(head|style|script)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_, ziel, inhalt) => (inhalt.trim() === ziel || ziel.startsWith('#') ? inhalt : `${inhalt} (${ziel})`))
    .replace(/<(br|\/p|\/h\d|\/li|\/div|\/pre|\/summary|\/details|\/tr)\b[^>]*>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '- ')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (ganz, z) => {
      if (z[0] !== '#') return zeichen[z.toLowerCase()] ?? ganz;
      return String.fromCodePoint(z[1] === 'x' || z[1] === 'X' ? Number.parseInt(z.slice(2), 16) : Number(z.slice(1)));
    })
    .split('\n')
    .map((zeile) => zeile.trimEnd())
    .join('\n')
    .replace(/^[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Texte aus der Hinweisdatei der Toolchain auf diesem Rechner. */
export function texteDerToolchain({ fassung, sysroot }) {
  const datei = join(sysroot, 'share/doc/rust/COPYRIGHT-library.html');
  if (!existsSync(datei)) throw new Error(`${datei} fehlt (Bestandteil rustc der Toolchain ${fassung})`);
  return [{ kopf: `COPYRIGHT-library.html (Toolchain Rust ${fassung})`, inhalt: htmlAlsText(readFileSync(datei, 'utf-8')) }];
}

/** Texte aus dem Repository des Rust-Projekts zum Commit der Toolchain. */
export function texteImRustRepository(commit) {
  const stand = repositoryStand(RUST_REPOSITORY, commit);
  if (!stand) throw new Error(`${RUST_REPOSITORY} zum Commit ${commit} nicht abrufbar`);
  const pfade = ['COPYRIGHT', 'LICENSE-APACHE', 'LICENSE-MIT'];
  const builtins = stand.dateien('library/compiler-builtins').find((d) => /^licen[cs]e/i.test(d));
  if (builtins) pfade.push(`library/compiler-builtins/${builtins}`);
  return pfade.map((pfad) => ({ kopf: `${pfad} (${stand.adresse}, Stand ${commit.slice(0, 7)})`, inhalt: stand.lesen(pfad) }));
}

/**
 * Pakete aus `cargo metadata` zu Kennungen `<Name>-<Fassung>` (Bausteine, die die Standardbibliothek mitbringt):
 * ein Hilfspaket im Zwischenspeicher hängt von genau diesen Fassungen ab.
 */
export function mitgebrachteBausteine(kennungen) {
  const liste = [...kennungen].sort();
  if (!liste.length) return [];
  const teile = liste.map((k) => {
    const t = /^(.+)-(\d+\.\d+\.\d+.*)$/.exec(k);
    if (!t) throw new Error(`Baustein der Standardbibliothek nicht lesbar: ${k}`);
    return { name: t[1], fassung: t[2] };
  });
  const ordner = join(ZWISCHENSPEICHER, 'std-bausteine', createHash('sha256').update(liste.join('\n')).digest('hex').slice(0, 16));
  if (!existsSync(join(ordner, 'Cargo.toml'))) {
    mkdirSync(ordner, { recursive: true });
    writeFileSync(join(ordner, 'lib.rs'), '');
    const abh = teile.map((t, i) => `b${i} = { package = "${t.name}", version = "=${t.fassung}", default-features = false }`);
    writeFileSync(join(ordner, 'Cargo.toml'), ['[package]', 'name = "std-bausteine"', 'version = "0.0.0"', 'edition = "2021"', '', '[lib]', 'path = "lib.rs"', '', '[dependencies]', ...abh, ''].join('\n'));
  }
  const metadaten = JSON.parse(execFileSync('cargo', ['metadata', '--format-version', '1'], { cwd: ordner, maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'inherit'] }).toString('utf-8'));
  return teile.map((t) => {
    const p = metadaten.packages.find((q) => q.name === t.name && q.version === t.fassung && q.source?.startsWith('registry+'));
    if (!p) throw new Error(`cargo metadata kennt ${t.name} ${t.fassung} nicht`);
    return p;
  });
}
