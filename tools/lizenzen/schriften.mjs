/**
 * Schriften, die npm-Pakete ohne eigene Lizenzangabe mitbringen: Die Skizze liefert die Schriften aus
 * @excalidraw/excalidraw aus (src/integration/skizze/vite-schriften.ts); das Paket steht unter MIT, die Schriften
 * nicht, und Lizenzdateien zu ihnen liegen weder im Paket noch im Repository. Maßgeblich ist deshalb die Schrift
 * selbst: Urheber, Fassung und Lizenzvermerk stehen in ihrer Namenstabelle (Einträge 0, 5, 13). Die Lizenz je
 * Schrift ist hier festgehalten, weil die Vermerke sie nicht immer als Kennung nennen; der Text kommt über die Kette in
 * texte.mjs (Vermerk in der Schrift, sonst Standardtext mit dem Urheber aus der Namenstabelle).
 *
 * Gegenprobe: Jeder Schriftordner, den der Bau mitliefert, braucht einen Eintrag, und jeder Eintrag einen Ordner. Verlangt
 * die Lizenz den Quelltext, zeigt der Hinweis auf die Schriftdateien im Repository des Pakets zum Tag seiner Fassung
 * (genau die Dateien, die der Bau mitliefert); fehlen sie dort, scheitert das Werkzeug.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { decompress } from 'woff2-encoder';
import { repositoryStandZumTag } from './git.mjs';
import { quelltextNoetig, texteFinden } from './texte.mjs';

/**
 * Schriftordner je Paket: Ordner im Paket, darin je Schrift ein Unterordner mit Name und Lizenz (SPDX). Dazu das
 * Repository des Pakets und je Schrift ihr Ordner darin (`quelle`), für Lizenzen, die den Quelltext verlangen.
 * @type {Record<string, { ordner: string, repository: string, schriften: Record<string, { name: string, lizenz: string, quelle?: string }> }>}
 */
const SCHRIFTEN = {
  '@excalidraw/excalidraw': {
    ordner: 'dist/prod/fonts',
    repository: 'https://github.com/excalidraw/excalidraw',
    schriften: {
      Assistant: { name: 'Assistant', lizenz: 'OFL-1.1' },
      Cascadia: { name: 'Cascadia Code', lizenz: 'OFL-1.1' },
      ComicShanns: { name: 'Comic Shanns', lizenz: 'MIT' },
      Excalifont: { name: 'Excalifont', lizenz: 'OFL-1.1' },
      Liberation: {
        name: 'Liberation Sans',
        lizenz: 'GPL-2.0-only WITH Font-exception-2.0',
        quelle: 'packages/excalidraw/fonts/Liberation',
      },
      Lilita: { name: 'Lilita One', lizenz: 'OFL-1.1' },
      Nunito: { name: 'Nunito', lizenz: 'OFL-1.1' },
      Virgil: { name: 'Virgil', lizenz: 'OFL-1.1' },
      Xiaolai: { name: 'Xiaolai SC', lizenz: 'OFL-1.1' },
    },
  },
};

/** Einträge der Namenstabelle einer TrueType- oder OpenType-Schrift (Unicode bevorzugt). */
export function namenstabelle(daten) {
  const dv = new DataView(daten.buffer, daten.byteOffset, daten.byteLength);
  const tabellen = dv.getUint16(4);
  let anfang = -1;
  for (let i = 0; i < tabellen; i++) {
    const eintrag = 12 + i * 16;
    if (String.fromCharCode(...daten.subarray(eintrag, eintrag + 4)) === 'name') anfang = dv.getUint32(eintrag + 8);
  }
  if (anfang < 0) throw new Error('Schrift ohne Namenstabelle');
  const anzahl = dv.getUint16(anfang + 2);
  const texte = anfang + dv.getUint16(anfang + 4);
  /** @type {Record<number, string>} */
  const namen = {};
  const plattformJe = new Map();
  for (let i = 0; i < anzahl; i++) {
    const r = anfang + 6 + i * 12;
    const plattform = dv.getUint16(r);
    const id = dv.getUint16(r + 6);
    const laenge = dv.getUint16(r + 8);
    const b = daten.subarray(texte + dv.getUint16(r + 10), texte + dv.getUint16(r + 10) + laenge);
    // Unicode (0) und Windows (3) als UTF-16BE, Macintosh (1) als einfache Zeichen; der erste Unicode-Eintrag gewinnt
    const text = plattform === 1 ? String.fromCharCode(...b) : String.fromCharCode(...Array.from({ length: laenge / 2 }, (_, k) => (b[2 * k] << 8) | b[2 * k + 1]));
    if (namen[id] === undefined || (plattform !== 1 && plattformJe.get(id) === 1)) {
      namen[id] = text.trim();
      plattformJe.set(id, plattform);
    }
  }
  return namen;
}

/**
 * Adresse der Schriftdateien im Repository des Pakets zum Tag seiner Fassung; scheitert, wenn dort nicht dieselben
 * Dateien liegen, die der Bau mitliefert.
 * @param {string[]} dateien Schriftdateien im Ordner des Pakets
 */
function quelltextAdresse(repository, fassung, pfad, dateien) {
  const tag = `v${fassung}`;
  const stand = repositoryStandZumTag(repository, [tag]);
  if (!stand) throw new Error(`${repository}: Tag ${tag} nicht abrufbar (Quelltext der Schriften in ${pfad})`);
  const imRepository = new Set(stand.dateien(pfad));
  const fehlend = dateien.filter((d) => !imRepository.has(d));
  if (fehlend.length) throw new Error(`${repository} ${tag}: ${pfad} enthält ${fehlend.join(', ')} nicht`);
  return `${stand.adresse}/tree/${tag}/${pfad}`;
}

async function schriftDaten(datei) {
  const roh = readFileSync(datei);
  return datei.endsWith('.woff2') ? decompress(roh) : new Uint8Array(roh);
}

/**
 * Einträge der Schriften in den Paketen des Baus.
 * @param {{ name: string, fassung: string, ordner: string }[]} pakete
 * @returns {Promise<import('./liste.mjs').Eintrag[]>}
 */
export async function schriftenInPaketen(wurzel, pakete) {
  const eintraege = [];
  for (const paket of pakete) {
    const angabe = SCHRIFTEN[paket.name];
    if (!angabe) continue;
    const basis = join(wurzel, paket.ordner, angabe.ordner);
    const ordner = readdirSync(basis, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
    const ohne = ordner.filter((o) => !angabe.schriften[o]);
    const verwaist = Object.keys(angabe.schriften).filter((o) => !ordner.includes(o));
    if (ohne.length || verwaist.length) {
      throw new Error(`Schriften in ${paket.name} ${paket.fassung} passen nicht zu tools/lizenzen/schriften.mjs: ohne Eintrag ${ohne.join(', ') || '-'}, ohne Ordner ${verwaist.join(', ') || '-'}`);
    }
    for (const o of ordner) {
      const { name, lizenz, quelle } = angabe.schriften[o];
      const schriftdateien = readdirSync(join(basis, o)).filter((d) => /\.(woff2|ttf|otf)$/.test(d)).sort();
      const datei = schriftdateien[0];
      const namen = namenstabelle(await schriftDaten(join(basis, o, datei)));
      const urheber = namen[0] ?? '';
      const kopf = (eintrag) => `Namenstabelle der Schrift (${eintrag}), ${angabe.ordner}/${o}/${datei} in ${paket.name} ${paket.fassung}`;
      const { texte, fehlt } = texteFinden({
        lizenz,
        beimBaustein: () => [
          ...(urheber ? [{ kopf: kopf('Urheber'), inhalt: urheber }] : []),
          ...(namen[13] ? [{ kopf: kopf('Lizenz'), inhalt: [namen[13], namen[14]].filter(Boolean).join('\n') }] : []),
        ],
        urheber: urheber && urheber.length < 400 ? [urheber.replace(/\s+/g, ' ')] : [],
        urheberQuelle: 'Namenstabelle der Schrift',
      });
      eintraege.push({
        name,
        fassung: (namen[5] ?? '').replace(/^Version\s*/i, '').split(';')[0].trim() || paket.fassung,
        lizenz,
        texte,
        fehlt,
        ...(quelltextNoetig(lizenz) && { quelltext: quelle && quelltextAdresse(angabe.repository, paket.fassung, quelle, schriftdateien) }),
        enthaltenIn: `${paket.name} ${paket.fassung}`,
      });
    }
  }
  return eintraege;
}
