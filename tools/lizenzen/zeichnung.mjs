/**
 * Bausteine der mitgelieferten Zeichnung, Teil der App-Oberfläche. Die Zeichnung liegt nicht im Repository,
 * tools/zeichnung-holen.sh holt sie in fester Fassung nach vendor/zeichnung/ (FASSUNG nennt Quelle, Tag und Commit).
 *
 * - Die Anwendung selbst (Apache-2.0, LICENSE im Ordner), ihre Symbolbibliotheken (Nutzungsvermerk) und Vorlagen
 *   (CC-BY-4.0), jeweils mit der Lizenzdatei aus dem Ordner.
 * - Ihre Abhängigkeiten laut etc/dependencies/package.json im Repository zum Commit der Fassung, in genau diesen
 *   Fassungen aus dem npm-Register (Lizenztexte über dieselbe Kette wie bei den Paketen der App).
 * - Fertige Bündel ohne Paketangaben (Diagrammsprachen, Anordnungen, Organigramme): hier festgehalten mit Lizenz,
 *   Urhebern und Quelle; ihr Text kommt aus dem Ordner oder als Standardtext mit diesen Urhebern.
 *
 * Gegenproben: Jeder Ordner unter js/ und math4/ gehört zu einem Baustein, und jeder Lizenzvermerk am Kopf eines
 * Skripts (`/*!`, `@license`, `@copyright`) zu einem bekannten. Sonst scheitert das Werkzeug.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { repositoryStand } from './git.mjs';
import { npmEintrag, paketAusRegister } from './npm.mjs';
import { quelltextNoetig, texteFinden } from './texte.mjs';

const ENTHALTEN_IN = 'Zeichnung';

/**
 * Bündel ohne Paketangaben. `ordner`: Ordner in vendor/zeichnung, die ganz oder zum Teil dazu gehören; `vermerk`:
 * erkennt den Lizenzvermerk am Kopf eines Skripts; `datei`: Lizenzdatei im Ordner der Zeichnung, falls vorhanden.
 */
const BUENDEL = [
  {
    name: 'Mermaid (Bündel @drawio/mermaid)',
    fassungAus: { datei: 'js/mermaid/drawio-mermaid.min.js', muster: /@drawio\/mermaid (\S+)/ },
    lizenz: 'MIT',
    urheber: ['Knut Sveidqvist', 'Mermaid contributors'],
    quelle: 'https://github.com/mermaid-js/mermaid',
    ordner: ['js/mermaid'],
    vermerk: /@drawio\/mermaid|dagre\.min\.js\.LEGAL/,
  },
  {
    name: 'Eclipse Layout Kernel (Bündel @drawio/elk)',
    fassungAus: { datei: 'js/elk/drawio-elk.min.js', muster: /@drawio\/elk (\S+)/ },
    lizenz: 'EPL-2.0',
    urheber: ['Kiel University and others'],
    quelle: 'https://github.com/kieler/elkjs',
    ordner: ['js/elk'],
    vermerk: /@drawio\/elk/,
  },
  {
    name: 'PlantUML (Apache-Ausgabe, Bündel drawio-plantuml)',
    lizenz: 'Apache-2.0',
    urheber: ['Arnaud Roques'],
    quelle: 'https://github.com/plantuml/plantuml',
    ordner: ['js/plantuml'],
  },
  {
    name: 'mhchemParser',
    fassungAus: { datei: 'math4/es5/drawio-mathjax.min.js', muster: /mhchemParser\.ts\s*\*\s*(\d+\.\d+\.\d+)/ },
    lizenz: 'Apache-2.0',
    urheber: ['Martin Hensel'],
    quelle: 'https://github.com/mhchem/mhchemParser',
    ordner: ['math4'],
    vermerk: /mhchem/,
  },
  {
    // Von Babel in app.min.js und purify.min.js eingesetzt
    name: 'regenerator-runtime',
    lizenz: 'MIT',
    urheber: ['Facebook, Inc.'],
    quelle: 'https://github.com/facebook/regenerator',
    ordner: [],
    vermerk: /regenerator-runtime/,
  },
  {
    name: 'libavoid (Adaptagrams)',
    lizenz: 'LGPL-2.1-or-later',
    urheber: ['Monash University', 'Michael Wybrow'],
    quelle: 'https://github.com/mjwybrow/adaptagrams',
    ordner: ['js/libavoid-js'],
    datei: 'js/libavoid-js/LICENSE',
  },
  {
    name: 'Bridge.NET',
    fassungAus: { datei: 'js/orgchart/bridge.min.js', muster: /@version\s*:\s*(\S+)/ },
    lizenz: 'Apache-2.0',
    urheber: ['Object.NET, Inc.'],
    quelle: 'https://github.com/bridgedotnet/Bridge',
    ordner: ['js/orgchart'],
    vermerk: /Bridge\.NET|Object\.NET|bridgedotnet/,
  },
  {
    name: 'OrgChart.Layout',
    lizenz: 'MIT',
    urheber: ['Roman Polunin'],
    quelle: 'https://github.com/romanpolunin/OrgChart',
    ordner: ['js/orgchart'],
  },
];

/** Ordner, die zur Anwendung selbst gehören (ihr eigener Code, Lizenz der Anwendung). */
const EIGENE_ORDNER = ['js/gliffy', 'js/vsd', 'js/orgchart'];

/** Abhängigkeit aus etc/dependencies/package.json -> Ordner in vendor/zeichnung. */
const ABHAENGIGKEIT_ORDNER = {
  'crypto-js': 'js/cryptojs',
  pako: 'js/deflate',
  'perfect-freehand': 'js/freehand',
  jquery: 'js/jquery',
  jszip: 'js/jszip',
  roughjs: 'js/rough',
  dompurify: 'js/sanitizer',
  'spin.js': 'js/spin',
  mathjax: 'math4',
};

/** Erkennt Lizenzvermerke der Abhängigkeiten in Skripten (auch eingebettet, etwa in app.min.js). */
const ABHAENGIGKEIT_VERMERK = {
  'crypto-js': /CryptoJS/,
  pako: /\bpako\b|\(MIT AND Zlib\)/,
  jquery: /jQuery/,
  jszip: /JSZip/,
  dompurify: /DOMPurify/,
  mathjax: /MathJax/,
};

/** Vermerke der Anwendung selbst. */
const EIGENER_VERMERK = /JGraph|draw\.io|drawio-vsd|Gliffy-to-draw/;

function fassung() {
  const datei = join(ORDNER(), 'FASSUNG');
  if (!existsSync(datei)) throw new Error('vendor/zeichnung fehlt: erst tools/zeichnung-holen.sh');
  const wert = (k) => new RegExp(`^${k}=(.*)$`, 'm').exec(readFileSync(datei, 'utf-8'))?.[1]?.trim();
  return { quelle: wert('quelle'), tag: wert('tag'), commit: wert('commit') };
}

let wurzelOrdner = '';
const ORDNER = () => join(wurzelOrdner, 'vendor/zeichnung');

/** Lizenzvermerke am Kopf und eingebettet: Kommentare mit `/*!` (bis 400 Zeichen), `@license`, `@copyright`. */
function vermerke(datei) {
  const text = readFileSync(datei, 'utf-8');
  const gefunden = new Set();
  const aufnehmen = (v) => gefunden.add(v.replace(/[\s*]+/g, ' ').trim());
  for (let i = text.indexOf('/*!'); i >= 0; i = text.indexOf('/*!', i + 3)) aufnehmen(text.slice(i, i + 400).split('*/')[0]);
  for (const m of text.matchAll(/@(license|copyright)[^\n*]{0,160}/g)) aufnehmen(m[0]);
  return gefunden;
}

function alleSkripte(ordner) {
  return readdirSync(ordner, { recursive: true })
    .map(String)
    .filter((d) => d.endsWith('.js') && statSync(join(ordner, d)).isFile())
    .sort();
}

/** Eintrag mit Text aus dem Ordner der Zeichnung oder dem Standardtext mit den angegebenen Urhebern. */
function eintrag({ name, fassung: f, lizenz, urheber, datei, quelle }) {
  const { texte, fehlt } = texteFinden({
    lizenz,
    beimBaustein: () => (datei ? [{ kopf: `${datei} (Zeichnung)`, inhalt: readFileSync(join(ORDNER(), datei), 'utf-8') }] : []),
    urheber,
    urheberQuelle: 'Angaben der Zeichnung (tools/lizenzen/zeichnung.mjs)',
  });
  return { name, fassung: f, lizenz: lizenz ?? 'siehe Lizenztext', texte, fehlt, ...(quelltextNoetig(lizenz) && { quelltext: quelle }), enthaltenIn: ENTHALTEN_IN };
}

/** @returns {import('./liste.mjs').Eintrag[]} */
export function zeichnungBausteine(wurzel) {
  wurzelOrdner = wurzel;
  try {
    execFileSync(join(wurzel, 'tools/zeichnung-holen.sh'), ['--pruefen'], { stdio: 'ignore' });
  } catch {
    throw new Error('vendor/zeichnung fehlt oder passt nicht zur Fassung in tools/zeichnung-holen.sh: erst tools/zeichnung-holen.sh');
  }
  const { quelle, tag, commit } = fassung();
  const stand = repositoryStand(quelle, commit);
  if (!stand) throw new Error(`Repository der Zeichnung zum Commit ${commit} nicht abrufbar`);
  /** @type {Record<string, string>} */
  const abhaengigkeiten = JSON.parse(stand.lesen('etc/dependencies/package.json')).dependencies;
  const npm = Object.entries(abhaengigkeiten)
    .map(([name, f]) => [name.toLowerCase(), f])
    .sort(([a], [b]) => (a < b ? -1 : 1));

  // Gegenprobe 1: jeder Ordner gehört zu einem Baustein, jeder genannte Ordner existiert
  const zugeordnet = new Set([...EIGENE_ORDNER, ...BUENDEL.flatMap((b) => b.ordner), ...npm.map(([n]) => ABHAENGIGKEIT_ORDNER[n])]);
  const fehler = npm.filter(([n]) => !ABHAENGIGKEIT_ORDNER[n]).map(([n]) => `Abhängigkeit ${n} ohne Ordner in tools/lizenzen/zeichnung.mjs`);
  const vorhanden = ['js', 'math4'].flatMap((o) => readdirSync(join(ORDNER(), o), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => (o === 'js' ? `js/${d.name}` : 'math4')));
  for (const o of new Set(vorhanden)) if (!zugeordnet.has(o)) fehler.push(`Ordner ${o} der Zeichnung gehört zu keinem Baustein`);
  for (const o of zugeordnet) if (o && !existsSync(join(ORDNER(), o))) fehler.push(`Ordner ${o} fehlt in der Zeichnung`);

  // Gegenprobe 2: jeder Lizenzvermerk in einem Skript gehört zu einem bekannten Baustein
  const erkennen = [EIGENER_VERMERK, ...BUENDEL.map((b) => b.vermerk).filter(Boolean), ...npm.map(([n]) => ABHAENGIGKEIT_VERMERK[n]).filter(Boolean)];
  for (const datei of alleSkripte(ORDNER())) {
    for (const v of vermerke(join(ORDNER(), datei))) if (!erkennen.some((r) => r.test(v))) fehler.push(`Lizenzvermerk ohne Baustein in ${relative(ORDNER(), join(ORDNER(), datei))}: ${v.slice(0, 120)}`);
  }
  if (fehler.length) throw new Error(`Zeichnung:\n  ${fehler.join('\n  ')}`);

  const f = tag.replace(/^v/, '');
  return [
    eintrag({ name: 'drawio', fassung: f, lizenz: 'Apache-2.0', urheber: ['JGraph Ltd'], datei: 'LICENSE' }),
    eintrag({ name: 'drawio Symbolbibliotheken', fassung: f, lizenz: null, urheber: [], datei: 'stencils/LICENSE' }),
    eintrag({ name: 'drawio Vorlagen', fassung: f, lizenz: 'CC-BY-4.0', urheber: ['JGraph Ltd'], datei: 'templates/LICENSE' }),
    ...npm.map(([name, f2]) => npmEintrag(paketAusRegister(name, f2), { enthaltenIn: ENTHALTEN_IN, kopfVorsilbe: `npm-Register, ${name} ${f2}` })),
    ...BUENDEL.map((b) => {
      const fb = b.fassungAus ? b.fassungAus.muster.exec(readFileSync(join(ORDNER(), b.fassungAus.datei), 'utf-8'))?.[1] : undefined;
      return eintrag({ ...b, fassung: fb ?? `in drawio ${f}` });
    }),
  ];
}
