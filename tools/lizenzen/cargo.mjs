/**
 * Welche Rust-Bausteine in einem Bau stecken: `cargo tree` löst die Abhängigkeiten so auf, wie der Bau
 * eines einzelnen Pakets sie braucht (Merkmale, Zielplattform, nur normale Abhängigkeiten, Prozedurmakros
 * eingeschlossen, weil ihr erzeugter Code im Ergebnis steckt); `cargo metadata` liefert dazu Ort, Lizenz, Urheber
 * und Repository je Baustein. `cargo metadata` allein reicht nicht: in einem Arbeitsbereich mit mehreren Paketen
 * vereinigt es die Merkmale aller Pakete und nennt damit Bausteine, die im Bau des einen Pakets fehlen.
 * Dazu die Lizenztexte je Crate (Kette in texte.mjs) und wo sein Quelltext liegt.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { ZWISCHENSPEICHER, repositoryAdresse, repositoryStand, texteImStand } from './git.mjs';
import { lizenzdateien, quelltextNoetig, texteFinden } from './texte.mjs';

const PUFFER = 256 * 1024 * 1024;

/**
 * @typedef {object} Auftrag
 * @property {string} ordner Ordner mit Cargo.toml und Cargo.lock
 * @property {string} paket Name des Pakets, dessen Bau zählt
 * @property {string} ziel Zielplattform (target triple)
 * @property {string[]} [merkmale] Merkmale (features) des Pakets
 * @property {boolean} [ohneVorgabe] ohne die vorgegebenen Merkmale (--no-default-features)
 */

/**
 * Die Pakete aus `cargo metadata`, die im Bau von `auftrag.paket` stecken, ohne das Paket selbst.
 * @param {Auftrag} auftrag
 */
export function bausteineErmitteln({ ordner, paket, ziel, merkmale = [], ohneVorgabe = false }) {
  const baum = ['tree', '--locked', '-p', paket, '--target', ziel, '-e', 'normal', '--prefix', 'none', '-f', '{p}'];
  if (ohneVorgabe) baum.push('--no-default-features');
  if (merkmale.length) baum.push('--features', merkmale.join(','));
  const imBau = new Set();
  for (const zeile of cargo(ordner, baum).split('\n')) {
    const treffer = /^(\S+) v(\S+)/.exec(zeile);
    if (treffer && treffer[1] !== paket) imBau.add(`${treffer[1]}@${treffer[2]}`);
  }

  const metadaten = JSON.parse(cargo(ordner, ['metadata', '--format-version', '1', '--locked']));
  const jeKennung = new Map();
  for (const p of metadaten.packages) {
    const kennung = `${p.name}@${p.version}`;
    if (!imBau.has(kennung)) continue;
    if (jeKennung.has(kennung)) throw new Error(`${kennung} kommt in ${ordner} aus mehreren Quellen, die Zuordnung ist nicht eindeutig`);
    jeKennung.set(kennung, p);
  }
  const fehlend = [...imBau].filter((k) => !jeKennung.has(k));
  if (fehlend.length) throw new Error(`cargo metadata kennt nicht: ${fehlend.join(', ')}`);
  return [...jeKennung.values()].sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
}

function cargo(ordner, argumente) {
  return execFileSync('cargo', argumente, { cwd: ordner, maxBuffer: PUFFER, stdio: ['ignore', 'pipe', 'inherit'] }).toString('utf-8');
}

// ---------------------------------------------------------------------------------------------------------------
// Lizenztexte eines Crates (Kette siehe texte.mjs)

/** Ebenen vom Ordner des Crates bis zur Wurzel seines Repositorys (nur bei Crates aus Git oder einem Pfad). */
function ebenen(paket) {
  const ordner = dirname(paket.manifest_path);
  if (paket.source?.startsWith('registry+')) return [ordner];
  const liste = [ordner];
  for (let o = ordner; !existsSync(join(o, '.git')) && dirname(o) !== o; ) {
    o = dirname(o);
    liste.push(o);
  }
  return liste;
}

/** 1. Lizenzdateien beim Crate (nächste Ebene mit Dateien), dazu eine in Cargo.toml genannte Lizenzdatei. */
function texteBeimCrate(paket) {
  const ordner = dirname(paket.manifest_path);
  /** @type {import('./texte.mjs').Text[]} */
  const texte = [];
  const gelesen = new Set();
  const lesen = (pfad, kopf) => {
    gelesen.add(pfad);
    texte.push({ kopf, inhalt: readFileSync(pfad, 'utf-8') });
  };
  const alle = ebenen(paket);
  for (const ebene of alle) {
    const dateien = lizenzdateien(ebene);
    if (!dateien.length) continue;
    const wurzel = alle.at(-1);
    for (const d of dateien) lesen(join(ebene, d), ebene === ordner ? d : `${relative(wurzel, join(ebene, d))} (${herkunft(paket, wurzel)})`);
    break;
  }
  const genannt = paket.license_file ? join(ordner, paket.license_file) : null;
  if (genannt && existsSync(genannt) && !gelesen.has(genannt)) lesen(genannt, paket.license_file);
  return texte;
}

/** Stand einer Arbeitskopie (kurzer Commit) oder null, wenn sie keine Git-Angaben hat. */
function standDerArbeitskopie(wurzel) {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: wurzel, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return null;
  }
}

/** Repository und Stand einer Arbeitskopie, aus der ein Crate aus Git oder einem Pfad kommt. */
function herkunft(paket, wurzel) {
  const stand = standDerArbeitskopie(wurzel);
  return `${gitQuelle(paket) ?? 'Wurzel des Repositorys'}${stand ? `, Stand ${stand.slice(0, 7)}` : ''}`;
}

/** Bei Crates aus Git zählt die Quelle (etwa ein Fork), nicht das in Cargo.toml genannte Repository. */
function gitQuelle(paket) {
  const quelle = paket.source?.startsWith('git+') ? paket.source.slice(4).split(/[?#]/)[0] : paket.repository;
  return quelle ? repositoryAdresse(quelle) : null;
}

/** 2. Lizenzdateien im Repository zum Commit der Veröffentlichung. */
function texteImRepository(paket) {
  const vcs = join(dirname(paket.manifest_path), '.cargo_vcs_info.json');
  if (!paket.repository || !existsSync(vcs)) return [];
  const { git, path_in_vcs: pfadImRepo = '' } = JSON.parse(readFileSync(vcs, 'utf-8'));
  if (!git?.sha1) return [];
  return texteImStand(repositoryStand(paket.repository, git.sha1), pfadImRepo);
}

/**
 * Texte, die die Lizenz des Crates decken, und wenn das nicht gelingt, der Grund.
 * @returns {{ texte: import('./texte.mjs').Text[], fehlt: string | null }}
 */
export function lizenztexteFinden(paket) {
  return texteFinden({
    lizenz: paket.license,
    beimBaustein: () => texteBeimCrate(paket),
    imRepository: () => texteImRepository(paket),
    urheber: (paket.authors ?? []).map((a) => a.replace(/\s*<[^>]*>/, '').trim()).filter(Boolean),
    urheberQuelle: 'Cargo.toml',
  });
}

/**
 * Wo der Quelltext genau dieser Fassung liegt: crates.io für Crates aus dem Register, sonst das Repository zum Stand.
 */
export function quelltextAdresse(paket) {
  if (paket.source?.startsWith('registry+')) return `https://crates.io/crates/${paket.name}/${paket.version}`;
  const commit = paket.source?.startsWith('git+') ? paket.source.split('#')[1] : standDerArbeitskopie(ebenen(paket).at(-1));
  const quelle = gitQuelle(paket);
  return quelle && commit ? `${quelle}/tree/${commit}` : quelle;
}

// ---------------------------------------------------------------------------------------------------------------
// Crates ohne eigenen Bau (etwa in fertigen Python-Rädern, deren SBOM sie nennt)

const REGISTER = 'registry+https://github.com/rust-lang/crates.io-index';

/**
 * Ordner eines Crates in genau dieser Fassung: aus dem Register-Speicher von cargo auf diesem Rechner, sonst von
 * crates.io in den Zwischenspeicher geholt (derselbe Inhalt, das veröffentlichte Paket).
 */
export function crateOrdner(name, fassung) {
  const lokal = join(homedir(), '.cargo/registry/src');
  if (existsSync(lokal)) {
    for (const index of readdirSync(lokal).sort()) {
      const ordner = join(lokal, index, `${name}-${fassung}`);
      if (existsSync(join(ordner, 'Cargo.toml'))) return ordner;
    }
  }
  const ziel = join(ZWISCHENSPEICHER, 'crates');
  const ordner = join(ziel, `${name}-${fassung}`);
  if (!existsSync(join(ordner, 'Cargo.toml'))) {
    mkdirSync(ziel, { recursive: true });
    const datei = join(ziel, `${name}-${fassung}.crate`);
    execFileSync('curl', ['-sSfL', '-o', datei, `https://static.crates.io/crates/${name}/${name}-${fassung}.crate`]);
    execFileSync('tar', ['-xzf', datei, '-C', ziel]);
  }
  return ordner;
}

/**
 * Eintrag eines Crates aus dem Register, beschrieben von außen (Name, Fassung, Lizenz, Urheber, Repository).
 * @returns {import('./liste.mjs').Eintrag}
 */
export function crateEintragAusRegister({ name, fassung, lizenz, urheber = [], repository = null }, enthaltenIn) {
  const paket = { name, version: fassung, license: lizenz, license_file: null, authors: urheber, repository, source: REGISTER, manifest_path: join(crateOrdner(name, fassung), 'Cargo.toml') };
  const { texte, fehlt } = lizenztexteFinden(paket);
  return { name, fassung, lizenz: lizenz ?? 'siehe Lizenztext', texte, fehlt, ...(quelltextNoetig(lizenz) && { quelltext: quelltextAdresse(paket) }), ...(enthaltenIn && { enthaltenIn }) };
}
