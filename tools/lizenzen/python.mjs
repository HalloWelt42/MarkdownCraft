/**
 * Python-Pakete des Sync-Dienstes. Ausgeliefert wird, was das Image installiert: genau die Pakete aus
 * dienst/requirements.lock (aufgelöst für Linux auf aarch64 mit Python 3.12, so wie der Dienst auf dem Pi läuft; das
 * Dockerfile installiert sie ohne weitere Auflösung). Je Paket kommen die Angaben aus dem Python-Paketindex und die
 * Lizenzdateien aus dem Rad (Wheel) genau dieser Fassung, sonst über die Kette in texte.mjs (Repository zum Tag der
 * Fassung, Standardtext mit den Urhebern aus den Paketangaben). Pakete aus einem Archiv (etwa appkern aus einem festen
 * Commit) liefern Lizenz und Texte aus dem Archiv.
 *
 * Räder mit übersetztem Code bringen fremde Bausteine mit (Rust-Crates im Satzkern typst, Bibliotheken in Pillow).
 * Welche, steht in ihren SBOM-Dateien (`*.dist-info/sboms/*.json`, CycloneDX); jeder dort genannte Baustein kommt als
 * Teil seines Pakets in die Liste. Crates mit ihren Texten aus dem veröffentlichten Crate (Kette wie bei den Rust-
 * Listen), andere Bibliotheken mit den Lizenzdateien des Rads, die ihre Texte sammeln, sonst dem Standardtext.
 *
 * Dazu die Textfassung der Liste für das Image (dienst/LIZENZEN.txt).
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { crateEintragAusRegister } from './cargo.mjs';
import { ZWISCHENSPEICHER, repositoryStandZumTag, texteImStand } from './git.mjs';
import { istLizenzdatei, lizenzAusdruck, quelltextNoetig, texteFinden } from './texte.mjs';

const SPERRDATEI = 'dienst/requirements.lock';
const PLATTFORM = 'linux/aarch64, Python 3.12';

/** Lizenzen aus den Klassifikatoren des Paketindex, wenn ein Paket keinen Lizenzausdruck nennt. */
const KLASSIFIKATOR = {
  'License :: OSI Approved :: MIT License': 'MIT',
  'License :: OSI Approved :: Apache Software License': 'Apache-2.0',
  'License :: OSI Approved :: ISC License (ISCL)': 'ISC',
  'License :: OSI Approved :: Mozilla Public License 2.0 (MPL 2.0)': 'MPL-2.0',
  'License :: OSI Approved :: Python Software Foundation License': 'PSF-2.0',
};

/** Pakete, deren Angaben die Lizenz nicht eindeutig nennen (etwa nur "BSD License"); geprüft am Lizenztext im Rad. */
const FESTGELEGT = {
  // Paketangaben ohne Lizenz; das Repository (messense/typst-py) und die LICENSE im Rad nennen Apache-2.0
  typst: 'Apache-2.0',
};

/** Pakete der Sperrdatei: Name und Fassung, oder Name und Adresse eines Archivs. */
export function gesperrtePakete(wurzel) {
  return readFileSync(join(wurzel, SPERRDATEI), 'utf-8')
    .split('\n')
    .map((z) => z.replace(/#.*$/, '').trim())
    .filter(Boolean)
    .map((z) => {
      const fest = /^([A-Za-z0-9._-]+)==(\S+)$/.exec(z);
      if (fest) return { name: fest[1], fassung: fest[2] };
      const archiv = /^([A-Za-z0-9._-]+)\s*@\s*(\S+)$/.exec(z);
      if (archiv) return { name: archiv[1], adresse: archiv[2] };
      throw new Error(`${SPERRDATEI}: Zeile nicht lesbar: ${z}`);
    });
}

/** Datei aus dem Netz in den Zwischenspeicher (einmal), mit Prüfsumme, wenn bekannt. */
function holen(adresse, name, sha256) {
  const ordner = join(ZWISCHENSPEICHER, 'python');
  const datei = join(ordner, name);
  if (!existsSync(datei)) {
    mkdirSync(ordner, { recursive: true });
    execFileSync('curl', ['-sSfL', '-o', datei, adresse]);
  }
  if (sha256) {
    const ist = createHash('sha256').update(readFileSync(datei)).digest('hex');
    if (ist !== sha256) throw new Error(`${name}: Prüfsumme weicht ab (${ist} statt ${sha256})`);
  }
  return datei;
}

function angabenAusIndex(name, fassung) {
  return JSON.parse(readFileSync(holen(`https://pypi.org/pypi/${name}/${fassung}/json`, `${name}-${fassung}.json`), 'utf-8'));
}

/** Rad für die Plattform des Dienstes: reines Python zuerst, sonst Linux aarch64 für CPython 3.12, sonst das Quellarchiv. */
function datenpaketWaehlen(dateien) {
  const raeder = dateien.filter((d) => d.packagetype === 'bdist_wheel');
  const linux = (d) => /manylinux[^-]*aarch64\.whl$/.test(d.filename) && /-(cp312-cp312|cp3\d+-abi3)-/.test(d.filename);
  return raeder.find((d) => /-py3-none-any\.whl$/.test(d.filename)) ?? raeder.find(linux) ?? dateien.find((d) => d.packagetype === 'sdist');
}

/** Lizenzdateien in einem Rad (dist-info, auch licenses/) oder Archiv (Wurzelordner) mit Inhalt. */
function lizenzdateienImArchiv(datei, anzeige) {
  const istRad = datei.endsWith('.whl') || datei.endsWith('.zip');
  const liste = (istRad ? execFileSync('unzip', ['-Z1', datei]) : execFileSync('tar', ['-tzf', datei])).toString().split('\n').filter(Boolean);
  const passend = liste
    .filter((p) => {
      const teile = p.split('/');
      const name = teile.at(-1);
      if (!name || !istLizenzdatei(name)) return false;
      if (istRad) return /\.dist-info$/.test(teile[0]) && (teile.length === 2 || teile[1] === 'licenses');
      return teile.length === 2;
    })
    .sort();
  return passend.map((p) => ({
    kopf: `${p} (${anzeige})`,
    inhalt: (istRad ? execFileSync('unzip', ['-p', datei, p]) : execFileSync('tar', ['-xzOf', datei, p])).toString('utf-8'),
  }));
}

/** Lizenzausdruck aus den Angaben des Paketindex. */
function lizenzAusIndex(name, info) {
  if (FESTGELEGT[name]) return FESTGELEGT[name];
  if (info.license_expression) return info.license_expression;
  const kurz = (info.license ?? '').trim();
  if (kurz && kurz.length < 60 && !kurz.includes('\n')) {
    try {
      lizenzAusdruck(kurz);
      if (/^[\w.+-]+(\s+(OR|AND|WITH)\s+[\w.+-]+)*$/.test(kurz)) return kurz;
    } catch {
      // kein Ausdruck, weiter mit den Klassifikatoren
    }
  }
  const aus = [...new Set((info.classifiers ?? []).map((c) => KLASSIFIKATOR[c]).filter(Boolean))];
  return aus.length ? aus.join(' OR ') : null;
}

const namenAus = (...felder) =>
  felder
    .filter(Boolean)
    .flatMap((f) => f.split(','))
    .map((n) => n.replace(/<[^>]*>/g, '').replace(/"/g, '').trim())
    .filter(Boolean);

function repositoryAusIndex(info) {
  const urls = Object.entries(info.project_urls ?? {});
  const passend = urls.find(([k, v]) => /source|repository|code/i.test(k) && /github|gitlab|codeberg/.test(v)) ?? urls.find(([, v]) => /github\.com|gitlab\.com|codeberg\.org/.test(v));
  return passend?.[1] ?? null;
}

/** Inhalte der SBOM-Dateien eines Rads (CycloneDX); [] bei Quellarchiven und Rädern ohne SBOM. */
function sbomsImRad(datei) {
  if (!datei.endsWith('.whl')) return [];
  return execFileSync('unzip', ['-Z1', datei])
    .toString()
    .split('\n')
    .filter((p) => /^[^/]+\.dist-info\/sboms\/[^/]+\.json$/.test(p))
    .sort()
    .map((p) => JSON.parse(execFileSync('unzip', ['-p', datei, p], { maxBuffer: 64 * 1024 * 1024 }).toString('utf-8')));
}

/** Lizenzausdruck eines Bausteins der SBOM (Ausdruck oder einzelne Kennungen, mehrere zusammen mit AND). */
function sbomLizenz(teil) {
  const teile = (teil.licenses ?? []).map((l) => l.expression ?? l.license?.id ?? l.license?.name).filter(Boolean);
  if (!teile.length) return null;
  return teile.length === 1 ? teile[0] : teile.map((t) => (/\s/.test(t) ? `(${t})` : t)).join(' AND ');
}

/**
 * Bausteine, die ein Rad laut SBOM mitbringt (ohne das Paket selbst).
 * @returns {import('./liste.mjs').Eintrag[]}
 */
function bestandteileImRad(datei, paketName, paketFassung, radTexte) {
  const enthaltenIn = `${paketName} ${paketFassung}`;
  const eigen = (purl) => new RegExp(`^pkg:pypi/${paketName.replace(/[-_.]+/g, '[-_.]+')}@`, 'i').test(purl ?? '');
  const gesehen = new Set();
  const eintraege = [];
  for (const sbom of sbomsImRad(datei)) {
    for (const teil of sbom.components ?? []) {
      if (teil.scope === 'excluded' || eigen(teil.purl)) continue;
      const kennung = `${teil.name}@${teil.version ?? ''}`;
      if (gesehen.has(kennung)) continue;
      gesehen.add(kennung);
      const lizenz = sbomLizenz(teil);
      const verweis = (teil.externalReferences ?? []).find((r) => r.type === 'vcs') ?? (teil.externalReferences ?? []).find((r) => ['website', 'distribution'].includes(r.type));
      if (teil.purl?.startsWith('pkg:cargo/')) {
        eintraege.push(crateEintragAusRegister({ name: teil.name, fassung: teil.version, lizenz, urheber: teil.author ? teil.author.split(/,\s*/) : [], repository: verweis?.type === 'vcs' ? verweis.url : null }, enthaltenIn));
        continue;
      }
      const { texte, fehlt } = texteFinden({
        lizenz,
        beimBaustein: () => radTexte,
        urheber: namenAus(teil.author, teil.publisher, teil.supplier?.name),
        urheberQuelle: `SBOM von ${enthaltenIn}`,
      });
      eintraege.push({
        name: teil.name,
        fassung: teil.version ?? `in ${enthaltenIn}`,
        lizenz: lizenz ?? 'siehe Lizenztext',
        texte,
        fehlt,
        ...(quelltextNoetig(lizenz) && { quelltext: verweis?.url ?? `https://pypi.org/project/${paketName}/${paketFassung}/` }),
        enthaltenIn,
      });
    }
  }
  return eintraege;
}

/** @returns {import('./liste.mjs').Eintrag[]} das Paket und was sein Rad mitbringt */
function eintraegeAusIndex({ name, fassung }) {
  const { info, urls } = angabenAusIndex(name, fassung);
  const paket = datenpaketWaehlen(urls);
  if (!paket) throw new Error(`${name} ${fassung}: kein Rad und kein Quellarchiv im Paketindex`);
  const datei = holen(paket.url, paket.filename, paket.digests?.sha256);
  const lizenz = lizenzAusIndex(name, info);
  const repo = repositoryAusIndex(info);
  const radTexte = lizenzdateienImArchiv(datei, paket.filename);
  const { texte, fehlt } = texteFinden({
    lizenz,
    beimBaustein: () => [...radTexte],
    imRepository: () => (repo ? texteImStand(repositoryStandZumTag(repo, [`v${fassung}`, fassung])) : []),
    urheber: namenAus(info.author, info.author_email, info.maintainer),
    urheberQuelle: 'Angaben im Python-Paketindex',
  });
  const paketName = info.name ?? name;
  return [
    {
      name: paketName,
      fassung,
      lizenz: lizenz ?? 'siehe Lizenztext',
      texte,
      fehlt,
      ...(quelltextNoetig(lizenz) && { quelltext: `https://pypi.org/project/${paketName}/${fassung}/` }),
    },
    ...bestandteileImRad(datei, paketName, fassung, radTexte),
  ];
}

/** @returns {import('./liste.mjs').Eintrag} Paket aus einem Archiv: Lizenz aus pyproject.toml, Texte aus dem Archiv. */
function eintragAusArchiv({ name, adresse }) {
  const dateiname = `${name}-${createHash('sha256').update(adresse).digest('hex').slice(0, 12)}.tar.gz`;
  const datei = holen(adresse, dateiname);
  const wurzel = execFileSync('tar', ['-tzf', datei]).toString().split('\n')[0].split('/')[0];
  const pyproject = execFileSync('tar', ['-xzOf', datei, `${wurzel}/pyproject.toml`]).toString('utf-8');
  // Fassung fest in pyproject.toml oder, bei dynamischer Fassung, aus version.json im Wurzelordner
  const lesen = (pfad) => {
    try {
      return execFileSync('tar', ['-xzOf', datei, `${wurzel}/${pfad}`], { stdio: ['ignore', 'pipe', 'ignore'] }).toString('utf-8');
    } catch {
      return null;
    }
  };
  const versionJson = lesen('version.json');
  const fassung = /^version\s*=\s*"([^"]+)"/m.exec(pyproject)?.[1] ?? (versionJson ? JSON.parse(versionJson).version : undefined);
  const lizenz = /^license\s*=\s*"([^"]+)"/m.exec(pyproject)?.[1] ?? /^license\s*=\s*\{\s*text\s*=\s*"([^"]+)"/m.exec(pyproject)?.[1] ?? null;
  const urheber = [...pyproject.matchAll(/\{\s*name\s*=\s*"([^"]+)"/g)].map((m) => m[1]);
  const { texte, fehlt } = texteFinden({
    lizenz,
    beimBaustein: () => lizenzdateienImArchiv(datei, adresse),
    urheber,
    urheberQuelle: 'pyproject.toml',
  });
  if (!fassung) throw new Error(`${name}: keine Fassung in pyproject.toml des Archivs ${adresse}`);
  return { name, fassung, lizenz: lizenz ?? 'siehe Lizenztext', texte, fehlt, ...(quelltextNoetig(lizenz) && { quelltext: adresse }) };
}

/** Einträge und Kopf der Liste des Sync-Dienstes. */
export async function dienstBausteine(wurzel) {
  const pakete = gesperrtePakete(wurzel);
  const eintraege = pakete.flatMap((p) => (p.adresse ? [eintragAusArchiv(p)] : eintraegeAusIndex(p)));
  return {
    eintraege,
    kopf: { bezeichnung: 'Sync-Dienst', plattform: PLATTFORM, herkunft: `${SPERRDATEI} (${pakete.length} Pakete), Python-Paketindex, SBOM der Räder` },
  };
}

/**
 * Textfassung einer Liste für das Image des Dienstes: erst je Paket Name, Fassung und Lizenz, dann jeder Text einmal
 * mit den Paketen, für die er gilt.
 * @param {{ bezeichnung: string, plattform: string, herkunft: string, bausteine: { name: string, fassung: string, lizenz: string, texte: number[], quelltext?: string, enthaltenIn?: string }[], texte: string[] }} liste
 */
export function dienstTextdatei(liste) {
  const trenner = '='.repeat(100);
  const zeilen = [
    `Lizenzen: ${liste.bezeichnung} (${liste.plattform}), ${liste.bausteine.length} Bausteine (Python-Pakete und was ihre Räder mitbringen).`,
    `Herkunft: ${liste.herkunft}.`,
    'Zuerst je Baustein Name, Fassung und Lizenz, danach die Lizenz- und Hinweistexte, jeder Text einmal mit den',
    'Bausteinen, für die er gilt. Über jedem Text steht, woher er kommt (Paket, Repository zum Stand der Veröffentlichung oder',
    'Standardtext der Lizenz). Erzeugt von tools/lizenzen.mjs, gleich der Liste src/lizenzen/dienst.json.',
    '',
    ...liste.bausteine.map((b) => `${b.name} ${b.fassung}: ${b.lizenz}${b.enthaltenIn ? `, in ${b.enthaltenIn}` : ''}${b.quelltext ? ` (Quelltext: ${b.quelltext})` : ''}`),
    '',
  ];
  liste.texte.forEach((text, i) => {
    const fuer = liste.bausteine.filter((b) => b.texte.includes(i)).map((b) => `${b.name} ${b.fassung}`);
    zeilen.push(trenner, `Gilt für: ${fuer.join(', ')}`, trenner, '', text, '');
  });
  return `${zeilen.join('\n')}\n`;
}
