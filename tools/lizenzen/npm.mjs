/**
 * npm-Pakete für das Lizenzwerkzeug: welche Pakete im Bau der Web-App stecken (der Bau selbst sagt es,
 * src/lizenzen/vite-bausteine.ts), ihre Angaben aus package.json und ihre Lizenztexte (Kette in texte.mjs: Dateien im
 * Paket, sonst das Repository zum Stand der Veröffentlichung, sonst der Standardtext mit den Urhebern aus
 * package.json). Pakete, die nicht in node_modules liegen (Abhängigkeiten der Zeichnung), kommen in genau der
 * Fassung aus dem npm-Register in den Zwischenspeicher.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ZWISCHENSPEICHER, repositoryStand, repositoryStandVor, repositoryStandZumTag, texteImStand } from './git.mjs';
import { lizenzdateien, quelltextNoetig, texteFinden } from './texte.mjs';

/**
 * Pakete im Bau der Web-App: baut einmal in einen Ordner im Zwischenspeicher und lässt das Plugin die Pakete
 * schreiben, statt sie gegen die Liste zu prüfen.
 * @returns {{ name: string, fassung: string, ordner: string }[]}
 */
export function paketeImBau(wurzel) {
  const bau = join(ZWISCHENSPEICHER, 'bau');
  const ausgabe = join(ZWISCHENSPEICHER, 'pakete-im-bau.json');
  rmSync(ausgabe, { force: true });
  const env = { ...process.env, MARKDOWNCRAFT_BAUSTEINE_AUSGABE: ausgabe };
  delete env.TAURI_ENV_PLATFORM;
  execFileSync(join(wurzel, 'node_modules/.bin/vite'), ['build', '--outDir', bau, '--emptyOutDir', '--logLevel', 'error'], {
    cwd: wurzel,
    env,
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  return JSON.parse(readFileSync(ausgabe, 'utf-8'));
}

/** Adresse eines Repositorys aus den Schreibweisen von package.json (`github:a/b`, `a/b`, `git+ssh://...`). */
export function repositoryUrl(angabe) {
  let url = typeof angabe === 'string' ? angabe : angabe?.url;
  if (!url) return null;
  url = url.trim();
  const kurz = /^(github|gitlab|bitbucket):(.+)$/.exec(url);
  if (kurz) return `https://${kurz[1]}.${kurz[1] === 'bitbucket' ? 'org' : 'com'}/${kurz[2]}`;
  if (/^[\w.-]+\/[\w.-]+$/.test(url)) return `https://github.com/${url}`;
  return url
    .replace(/^git\+/, '')
    .replace(/^ssh:\/\/git@/, 'https://')
    .replace(/^git@([^:]+):/, 'https://$1/')
    .replace(/^git:\/\//, 'https://');
}

const personName = (p) => (typeof p === 'string' ? p.replace(/\s*[<(].*$/, '').trim() : (p?.name ?? '').trim());

/** Lizenzausdruck aus package.json: `license`, das alte `licenses` (mehrere zur Wahl) oder null. */
function lizenzAusPaket(paket) {
  const l = paket.license ?? paket.licenses;
  if (typeof l === 'string') return /^SEE LICEN[CS]E IN /i.test(l) ? null : l.trim();
  if (Array.isArray(l)) return l.map((x) => (typeof x === 'string' ? x : x.type)).filter(Boolean).join(' OR ') || null;
  return l?.type ?? null;
}

/**
 * Angabe des npm-Registers zu einer Fassung (`npm view`), etwa der Commit, aus dem sie veröffentlicht wurde
 * (`gitHead`; das installierte package.json trägt ihn oft nicht); null, wenn das Register keine kennt. Die Antwort
 * liegt im Zwischenspeicher.
 */
function ausRegister(name, fassung, feld) {
  const datei = join(ZWISCHENSPEICHER, `npm-${feld.toLowerCase()}`, `${name.replace('/', '+')}@${fassung}.json`);
  if (!existsSync(datei)) {
    let wert = null;
    try {
      const aus = execFileSync('npm', ['view', `${name}@${fassung}`, feld, '--json'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
      wert = aus ? JSON.parse(aus) : null;
    } catch {
      return null; // ohne Netz nicht merken, beim nächsten Lauf erneut fragen
    }
    mkdirSync(join(datei, '..'), { recursive: true });
    writeFileSync(datei, `${JSON.stringify(wert)}\n`);
  }
  return JSON.parse(readFileSync(datei, 'utf-8'));
}

/** Zeitpunkt der Veröffentlichung einer Fassung laut npm-Register; null, wenn unbekannt. */
function veroeffentlicht(name, fassung) {
  const zeiten = ausRegister(name, fassung, 'time');
  return typeof zeiten?.[fassung] === 'string' ? zeiten[fassung] : null;
}

/**
 * Lizenztexte im Repository zum Stand der Veröffentlichung: `gitHead`, sonst Tag der Fassung, sonst der letzte Commit
 * vor der Veröffentlichung (Monorepos ohne Tags je Paket).
 */
function texteImRepository(paket) {
  const url = repositoryUrl(paket.repository);
  if (!url) return [];
  const gitHead = paket.gitHead ?? ausRegister(paket.name, paket.version, 'gitHead');
  const vorher = () => {
    const zeitpunkt = veroeffentlicht(paket.name, paket.version);
    return zeitpunkt && repositoryStandVor(url, zeitpunkt);
  };
  const stand = (gitHead && repositoryStand(url, gitHead))
    ?? repositoryStandZumTag(url, [`v${paket.version}`, paket.version, `${paket.name}@${paket.version}`])
    ?? vorher();
  return texteImStand(stand, typeof paket.repository === 'object' ? (paket.repository.directory ?? '') : '');
}

/**
 * Eintrag eines npm-Pakets mit Lizenztexten.
 * @param {string} ordner Ordner des Pakets (mit package.json)
 * @param {{ enthaltenIn?: string, kopfVorsilbe?: string }} [zusatz] Teil von etwas anderem (etwa der Zeichnung);
 *   Vorsilbe für die Köpfe der Texte aus dem Paket (etwa "npm-Register")
 */
export function npmEintrag(ordner, { enthaltenIn, kopfVorsilbe } = {}) {
  const paket = JSON.parse(readFileSync(join(ordner, 'package.json'), 'utf-8'));
  const lizenz = lizenzAusPaket(paket);
  const genannt = /^SEE LICEN[CS]E IN (.+)$/i.exec(typeof paket.license === 'string' ? paket.license : '')?.[1]?.trim();
  const { texte, fehlt } = texteFinden({
    lizenz,
    beimBaustein: () => {
      const dateien = lizenzdateien(ordner);
      if (genannt && existsSync(join(ordner, genannt)) && !dateien.includes(genannt)) dateien.push(genannt);
      const kopf = (d) => (kopfVorsilbe ? `${d} (${kopfVorsilbe})` : d);
      return dateien.map((d) => ({ kopf: kopf(d), inhalt: readFileSync(join(ordner, d), 'utf-8') }));
    },
    imRepository: () => texteImRepository(paket),
    urheber: [paket.author, ...(paket.contributors ?? [])].map(personName).filter(Boolean),
    urheberQuelle: 'package.json',
  });
  return {
    name: paket.name,
    fassung: paket.version,
    lizenz: lizenz ?? 'siehe Lizenztext',
    texte,
    fehlt,
    ...(quelltextNoetig(lizenz) && { quelltext: `https://www.npmjs.com/package/${paket.name}/v/${paket.version}` }),
    ...(enthaltenIn && { enthaltenIn }),
  };
}

/** Ordner eines Pakets in genau dieser Fassung aus dem npm-Register (im Zwischenspeicher, einmal geholt). */
export function paketAusRegister(name, fassung) {
  const ziel = join(ZWISCHENSPEICHER, 'npm', `${name.replace('/', '+')}@${fassung}`);
  if (!existsSync(join(ziel, 'package', 'package.json'))) {
    rmSync(ziel, { recursive: true, force: true });
    mkdirSync(ziel, { recursive: true });
    const [gepackt] = JSON.parse(execFileSync('npm', ['pack', `${name}@${fassung}`, '--json', '--pack-destination', ziel], { cwd: ziel, stdio: ['ignore', 'pipe', 'inherit'] }).toString());
    execFileSync('tar', ['-xzf', gepackt.filename, '-C', ziel], { cwd: ziel });
  }
  return join(ziel, 'package');
}
