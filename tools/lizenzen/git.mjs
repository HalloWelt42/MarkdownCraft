/**
 * Quelltext aus Git-Repositorys für das Lizenzwerkzeug, immer zu einem festen Stand und mit
 * Zwischenspeicher unter node_modules/.cache/markdowncraft-lizenzen: der Arbeitsbereich des Satzkerns im Browser (typst.ts
 * zur Fassung aus package.json) und einzelne Dateien eines Repositorys zu dem Commit oder Tag, aus dem ein Baustein
 * veröffentlicht wurde.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { istLizenzdatei } from './texte.mjs';
import { ZWISCHENSPEICHER } from './zwischenspeicher.mjs';

export { ZWISCHENSPEICHER };

function git(ordner, argumente) {
  // Ohne Rückfrage nach Zugangsdaten: Ein Repository, das es nicht (mehr) gibt, gilt als nicht abrufbar.
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0' };
  return execFileSync('git', argumente, { cwd: ordner, env, maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }).toString('utf-8');
}

/**
 * Arbeitskopie eines Repositorys zu einem Tag (nur dieser Stand, ohne Verlauf). Liegt sie schon vor, bleibt sie.
 * @returns {{ ordner: string, commit: string }}
 */
export function arbeitskopieZumTag(url, tag, name) {
  const ordner = join(ZWISCHENSPEICHER, `${name}-${tag}`);
  if (!existsSync(join(ordner, '.git'))) {
    mkdirSync(ordner, { recursive: true });
    git(ordner, ['init', '-q']);
    git(ordner, ['fetch', '-q', '--depth', '1', url, `refs/tags/${tag}`]);
    git(ordner, ['checkout', '-q', 'FETCH_HEAD']);
  }
  return { ordner, commit: git(ordner, ['rev-parse', 'HEAD']).trim() };
}

/** Adresse eines Repositorys ohne Unterpfad (`.../tree/main/crates/x`) und ohne `.git` am Ende. */
export function repositoryAdresse(url) {
  const adresse = new URL(url.trim());
  const teile = adresse.pathname.split('/').filter(Boolean);
  const schmiede = /^(www\.)?(github\.com|gitlab\.com|codeberg\.org)$/.test(adresse.hostname);
  const pfad = (schmiede ? teile.slice(0, 2) : teile).join('/').replace(/\.git$/, '');
  return `https://${adresse.hostname.replace(/^www\./, '')}/${pfad}`;
}

/**
 * Leser für ein Repository zu einem Commit: lädt nur Bäume, Inhalte erst beim Lesen (partieller Abruf). Gibt null
 * zurück, wenn der Stand nicht abrufbar ist.
 */
export function repositoryStand(url, commit) {
  return standLesen(url, commit, [commit]);
}

/**
 * Leser für ein Repository zum ersten der Tags, den es gibt (etwa `v1.2.3` und `1.2.3`); null, wenn keiner abrufbar ist.
 * `stand` ist dann der Commit, auf den der Tag zeigt.
 */
export function repositoryStandZumTag(url, tags) {
  for (const tag of tags) {
    const leser = standLesen(url, `refs/tags/${tag}`, [`refs/tags/${tag}:refs/tags/${tag}`], tag);
    if (leser) return leser;
  }
  return null;
}

/**
 * Leser für ein Repository zum letzten Commit seines Hauptzweigs vor einem Zeitpunkt: für Fassungen, zu denen das
 * Repository weder den Commit der Veröffentlichung noch einen Tag kennt (etwa Pakete aus einem Monorepo). Geholt wird
 * nur der Verlauf (ohne Bäume und Inhalte); null, wenn nichts abrufbar ist.
 * @param {string} zeitpunkt ISO-Zeitpunkt der Veröffentlichung
 */
export function repositoryStandVor(url, zeitpunkt) {
  const ort = repositoryOrt(url);
  if (!ort) return null;
  let commit;
  try {
    // Frühere Abrufe einzelner Stände sind flach; für die Suche im Verlauf braucht es ihn ganz.
    const flach = git(ort.ordner, ['rev-parse', '--is-shallow-repository']).trim() === 'true';
    git(ort.ordner, ['fetch', '-q', '--filter=tree:0', ...(flach ? ['--unshallow'] : []), 'origin', 'HEAD:refs/heads/haupt']);
    commit = git(ort.ordner, ['rev-list', '-1', `--before=${zeitpunkt}`, 'refs/heads/haupt']).trim();
  } catch {
    return null;
  }
  if (!commit) return null;
  return standLesen(url, commit, [commit], `${commit.slice(0, 7)}, letzter Commit vor der Veröffentlichung`);
}

/** Adresse und Ordner der Kopie eines Repositorys im Zwischenspeicher (angelegt, falls neu); null bei kaputter Adresse. */
function repositoryOrt(url) {
  let adresse;
  try {
    adresse = repositoryAdresse(url);
  } catch {
    return null;
  }
  const ordner = join(ZWISCHENSPEICHER, 'repos', `${createHash('sha256').update(adresse).digest('hex').slice(0, 16)}.git`);
  try {
    if (!existsSync(join(ordner, 'HEAD'))) {
      mkdirSync(ordner, { recursive: true });
      git(ordner, ['init', '-q', '--bare']);
      git(ordner, ['remote', 'add', 'origin', adresse]);
    }
  } catch {
    return null;
  }
  return { adresse, ordner };
}

/**
 * @param {string} url Repository
 * @param {string} ref Commit oder Tag, wie git ihn im Speicher findet
 * @param {string[]} abruf was `git fetch` holen soll, falls der Stand fehlt
 * @param {string} [name] Name des Stands für die Köpfe der Texte (Vorgabe: kurzer Commit)
 */
function standLesen(url, ref, abruf, name) {
  const ort = repositoryOrt(url);
  if (!ort) return null;
  const { adresse, ordner } = ort;
  try {
    const vorhanden = (() => {
      try {
        git(ordner, ['cat-file', '-e', `${ref}^{commit}`]);
        return true;
      } catch {
        return false;
      }
    })();
    if (!vorhanden) git(ordner, ['fetch', '-q', '--depth', '1', '--filter=blob:none', 'origin', ...abruf]);
  } catch {
    return null;
  }
  const commit = git(ordner, ['rev-parse', `${ref}^{commit}`]).trim();
  return {
    adresse,
    commit,
    /** Name des Stands in den Köpfen der Texte. */
    stand: name ?? commit.slice(0, 7),
    /** Dateinamen direkt in einem Ordner des Repositorys ('' für die Wurzel), ohne Unterordner. */
    dateien: (pfad) =>
      git(ordner, ['ls-tree', commit, ...(pfad ? [`${pfad}/`] : [])])
        .split('\n')
        .map((zeile) => /^\d+ blob \S+\t(.+)$/.exec(zeile)?.[1])
        .filter((d) => d !== undefined)
        .map((d) => d.split('/').pop()),
    lesen: (pfad) => git(ordner, ['show', `${commit}:${pfad}`]),
  };
}

/**
 * Lizenzdateien in einem Stand eines Repositorys: im Ordner `pfad` oder der nächsten Ebene darüber, die welche hat.
 * @param {ReturnType<typeof repositoryStand>} stand
 * @returns {import('./texte.mjs').Text[]}
 */
export function texteImStand(stand, pfad = '') {
  if (!stand) return [];
  const teile = pfad.split('/').filter(Boolean);
  for (let n = teile.length; n >= 0; n--) {
    const ebene = teile.slice(0, n).join('/');
    const dateien = stand.dateien(ebene).filter(istLizenzdatei);
    if (!dateien.length) continue;
    return dateien.sort().map((d) => {
      const datei = ebene ? `${ebene}/${d}` : d;
      return { kopf: `${datei} (${stand.adresse}, Stand ${stand.stand})`, inhalt: stand.lesen(datei) };
    });
  }
  return [];
}
