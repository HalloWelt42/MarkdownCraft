/**
 * Lizenztexte je Baustein, für alle Arten von Bausteinen (Rust-Crates, npm-Pakete, Python-Pakete,
 * Teile der Zeichnung). Viele Bausteine bringen ihre Lizenzdatei im veröffentlichten Paket nicht mit (etwa
 * alloc-stdlib oder die objc2-Bausteine). Deshalb gilt eine Kette, bis die Lizenz des Bausteins gedeckt ist:
 *
 * 1. Lizenzdateien beim Baustein (im veröffentlichten Paket; was "beim Baustein" heißt, weiß die Art des Bausteins),
 * 2. Lizenzdateien im Quell-Repository zu genau dem Stand, aus dem der Baustein veröffentlicht wurde,
 * 3. der Standardtext der Lizenz aus der SPDX-Lizenzliste (Paket spdx-license-list), mit den Urhebern aus den
 *    Paketangaben (Cargo.toml, package.json, Metadaten des Python-Pakets).
 *
 * Ausnahmen (`GPL-2.0-only WITH Font-exception-2.0`) gehören zur Lizenz und brauchen ihren eigenen Text: Er kommt aus
 * denselben Fundorten, sonst als Standardtext aus der Ausnahmeliste derselben Fassung der SPDX-Lizenzliste
 * (Repository spdx/license-list-data zum Tag der Fassung, die spdx-license-list nennt; das Paket enthält die
 * Ausnahmen nicht).
 *
 * "Gedeckt" heißt: Für den Lizenzausdruck (etwa `MIT OR Apache-2.0`) liegt zu einer Wahl, bei `AND` zu jedem Teil,
 * ein Text vor, der fast alle Wörter des Standardtexts enthält, bei `WITH` auch einer zur Ausnahme. Ein Hinweis wie
 * "lizenziert unter MIT" deckt nichts. Bleibt ein Baustein ungedeckt, scheitert das Werkzeug.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { ZWISCHENSPEICHER } from './zwischenspeicher.mjs';

const require = createRequire(import.meta.url);
/** @type {Record<string, { name: string, licenseText: string }>} */
const SPDX = require('spdx-license-list/full');
const SPDX_FASSUNG = require('spdx-license-list/package.json').version;
const SPDX_KENNUNG = new Map(Object.keys(SPDX).map((k) => [k.toLowerCase(), k]));

const LIZENZDATEI = /^(licen[cs]e|copying|notice|copyright|unlicense)([-._].*)?$/i;
/** Anteil der Wörter des Standardtexts, die ein Text enthalten muss, um die Lizenz zu decken. */
const DECKUNG = 0.9;

// ---------------------------------------------------------------------------------------------------------------
// Ausnahmen der SPDX-Lizenzliste (WITH)

/** Repository der SPDX-Lizenzliste mit den Ausnahmen; Tag `v<Fassung der Liste>`. */
const SPDX_DATEN = 'https://github.com/spdx/license-list-data';

/** Fassung der SPDX-Lizenzliste, aus der spdx-license-list stammt (steht nur in seiner Beschreibung). */
function spdxListenFassung() {
  const beschreibung = readFileSync(require.resolve('spdx-license-list/readme.md'), 'utf-8');
  const fassung = /SPDX License List version (\d+\.\d+(?:\.\d+)?)/.exec(beschreibung)?.[1];
  if (!fassung) throw new Error('spdx-license-list nennt die Fassung der SPDX-Lizenzliste nicht (readme.md)');
  return fassung;
}

/** JSON-Datei der SPDX-Lizenzliste zum Tag ihrer Fassung, einmal geholt. */
function spdxDaten(pfad) {
  const tag = `v${spdxListenFassung()}`;
  const datei = join(ZWISCHENSPEICHER, 'spdx', tag, pfad);
  if (!existsSync(datei)) {
    mkdirSync(join(datei, '..'), { recursive: true });
    const adresse = `${SPDX_DATEN.replace('github.com', 'raw.githubusercontent.com')}/${tag}/${pfad}`;
    try {
      execFileSync('curl', ['-sSfL', '--max-time', '60', '-o', datei, adresse], { stdio: ['ignore', 'ignore', 'pipe'] });
    } catch (f) {
      throw new Error(`SPDX-Lizenzliste ${tag}: ${pfad} nicht abrufbar (${adresse}): ${f.stderr?.toString().trim() || f.message}`);
    }
  }
  return { tag, daten: JSON.parse(readFileSync(datei, 'utf-8')) };
}

/**
 * @typedef {object} AusnahmeText
 * @property {string} kennung Kennung in der Schreibweise der Liste
 * @property {string} text Standardtext der Ausnahme
 * @property {string} herkunft für den Kopf des Texts
 */

/**
 * Standardtext einer Ausnahme aus der SPDX-Lizenzliste; null, wenn die Liste sie nicht kennt.
 * @param {string} kennung
 * @returns {AusnahmeText | null}
 */
export function spdxAusnahme(kennung) {
  const { tag, daten } = spdxDaten('json/exceptions.json');
  const eintrag = daten.exceptions.find((a) => a.licenseExceptionId.toLowerCase() === kennung.toLowerCase());
  if (!eintrag) return null;
  const { daten: ausnahme } = spdxDaten(`json/exceptions/${eintrag.licenseExceptionId}.json`);
  return {
    kennung: eintrag.licenseExceptionId,
    text: ausnahme.licenseExceptionText,
    herkunft: `Ausnahmeliste der SPDX-Lizenzliste (${SPDX_DATEN}, ${tag})`,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Lizenzausdruck (SPDX): Kennung, `A WITH Ausnahme`, `A AND B`, `A OR B`, Klammern; `A/B` ist die alte Form von OR.

/**
 * @typedef {{ art: 'lizenz', kennung: string, ausnahme?: string } | { art: 'und' | 'oder', teile: Ausdruck[] }} Ausdruck
 */

/** @returns {Ausdruck} */
export function lizenzAusdruck(text) {
  const zeichen = text.replace(/\//g, ' OR ').replace(/([()])/g, ' $1 ').trim().split(/\s+/);
  let i = 0;
  const naechstes = () => zeichen[i];
  const ist = (wort) => naechstes()?.toUpperCase() === wort;
  function verknuepfung(art, wort, teil) {
    const teile = [teil()];
    while (ist(wort)) {
      i++;
      teile.push(teil());
    }
    return teile.length === 1 ? teile[0] : { art, teile };
  }
  const oder = () => verknuepfung('oder', 'OR', und);
  const und = () => verknuepfung('und', 'AND', einzeln);
  function einzeln() {
    if (naechstes() === '(') {
      i++;
      const innen = oder();
      if (naechstes() !== ')') throw new Error(`Lizenzausdruck "${text}": Klammer fehlt`);
      i++;
      return innen;
    }
    const kennung = zeichen[i++];
    if (!kennung) throw new Error(`Lizenzausdruck "${text}" endet zu früh`);
    if (!ist('WITH')) return { art: 'lizenz', kennung };
    const ausnahme = zeichen[i + 1];
    if (!ausnahme || ausnahme === '(' || ausnahme === ')') throw new Error(`Lizenzausdruck "${text}": Ausnahme nach WITH fehlt`);
    i += 2;
    return { art: 'lizenz', kennung, ausnahme };
  }
  const ausdruck = oder();
  if (i < zeichen.length) throw new Error(`Lizenzausdruck "${text}" nicht lesbar ab "${zeichen[i]}"`);
  return ausdruck;
}

const woerter = (text) => new Set(text.toLowerCase().match(/[a-z]{4,}/g) ?? []);

/** Ob einer der Texte fast alle Wörter des Standardtexts enthält. */
function enthaelt(standardtext, texte) {
  const noetig = woerter(standardtext);
  return texte.some((t) => {
    const da = woerter(t);
    let treffer = 0;
    for (const w of noetig) if (da.has(w)) treffer++;
    return treffer / noetig.size >= DECKUNG;
  });
}

/** Ob einer der Texte den Standardtext der Lizenz enthält; Kennungen außerhalb der SPDX-Liste deckt jeder Text. */
function deckt(kennung, texte) {
  const spdx = SPDX_KENNUNG.get(kennung.toLowerCase());
  return spdx ? enthaelt(SPDX[spdx].licenseText, texte) : texte.length > 0;
}

/** Eine Ergänzung: Standardtext einer Lizenz oder einer Ausnahme. */
/** @typedef {{ art: 'lizenz', kennung: string } | { art: 'ausnahme', ausnahme: AusnahmeText }} Ergaenzung */

/**
 * Ergänzung für eine Ausnahme ([] = gedeckt). Eigene Ausnahmen (`AdditionRef-`) deckt jeder Text, wie eigene Lizenzen;
 * eine Ausnahme, die die Liste nicht kennt, lässt sich nicht decken (null).
 * @param {(kennung: string) => AusnahmeText | null} ausnahmeText
 * @returns {Ergaenzung[] | null}
 */
function ausnahmeErgaenzung(kennung, texte, ausnahmeText) {
  if (/^AdditionRef-/i.test(kennung)) return texte.length ? [] : null;
  const ausnahme = ausnahmeText(kennung);
  if (!ausnahme) return null;
  return enthaelt(ausnahme.text, texte) ? [] : [{ art: 'ausnahme', ausnahme }];
}

const hatAusnahme = (a) => (a.art === 'lizenz' ? !!a.ausnahme : a.teile.some(hatAusnahme));

/**
 * Standardtexte, die fehlen, damit der Ausdruck gedeckt ist ([] = schon gedeckt); bei OR die kürzeste Ergänzung.
 * null, wenn sich der Ausdruck mit der SPDX-Liste nicht decken lässt. Bei OR kommen Wahlen ohne Ausnahme zuerst
 * dran: Ist eine schon gedeckt, wird keine Ausnahme nachgeschlagen.
 * @param {Ausdruck} ausdruck
 * @param {(kennung: string) => AusnahmeText | null} ausnahmeText
 * @returns {Ergaenzung[] | null}
 */
function ergaenzung(ausdruck, texte, ausnahmeText) {
  if (ausdruck.art === 'lizenz') {
    const spdx = SPDX_KENNUNG.get(ausdruck.kennung.toLowerCase());
    const lizenz = deckt(ausdruck.kennung, texte) ? [] : spdx ? [{ art: 'lizenz', kennung: spdx }] : null;
    if (!lizenz || !ausdruck.ausnahme) return lizenz;
    const ausnahme = ausnahmeErgaenzung(ausdruck.ausnahme, texte, ausnahmeText);
    return ausnahme && [...lizenz, ...ausnahme];
  }
  if (ausdruck.art === 'und') {
    const teile = ausdruck.teile.map((t) => ergaenzung(t, texte, ausnahmeText));
    if (teile.includes(null)) return null;
    const je = new Map(teile.flat().map((e) => [e.art === 'lizenz' ? e.kennung : `WITH ${e.ausnahme.kennung}`, e]));
    return [...je.values()];
  }
  const moeglich = [];
  for (const teil of [...ausdruck.teile].sort((a, b) => Number(hatAusnahme(a)) - Number(hatAusnahme(b)))) {
    const e = ergaenzung(teil, texte, ausnahmeText);
    if (e?.length === 0) return [];
    if (e) moeglich.push(e);
  }
  return moeglich.sort((a, b) => a.length - b.length)[0] ?? null;
}

/**
 * Ob die Texte den Lizenzausdruck decken (zu einer Wahl bei OR, zu jedem Teil bei AND, bei WITH auch die Ausnahme).
 * @param {(kennung: string) => AusnahmeText | null} [ausnahmeText] Standardtext einer Ausnahme (Vorgabe: SPDX-Liste)
 */
export function gedeckt(lizenz, texte, ausnahmeText = spdxAusnahme) {
  return ergaenzung(lizenzAusdruck(lizenz), texte, ausnahmeText)?.length === 0;
}

// ---------------------------------------------------------------------------------------------------------------
// Kette

/** @typedef {{ kopf: string, inhalt: string }} Text */

/** Lizenzdateien eines Ordners (LICENSE, COPYING, NOTICE und ähnliche), sortiert; [] wenn es den Ordner nicht gibt. */
export function lizenzdateien(ordner) {
  if (!existsSync(ordner)) return [];
  return readdirSync(ordner)
    .filter((d) => LIZENZDATEI.test(d) && statSync(join(ordner, d)).isFile())
    .sort();
}

/** Ob ein Dateiname nach einer Lizenz- oder Hinweisdatei aussieht. */
export const istLizenzdatei = (name) => LIZENZDATEI.test(name);

/**
 * Lizenzen, die verlangen, dass der Quelltext zu bekommen ist (schwaches und starkes Copyleft), auch als Wahl in
 * einem OR-Ausdruck: Dann nennt die Ansicht die Quelle, ohne dass jemand die Wahl nachrechnen muss.
 */
const COPYLEFT = /^(MPL|LGPL|GPL|AGPL|EPL|CDDL|EUPL|OSL|CPL)-/i;

/** Ob die Lizenz einen Hinweis braucht, wo der Quelltext zu bekommen ist. */
export function quelltextNoetig(lizenz) {
  if (!lizenz) return false;
  const pruefen = (a) => (a.art === 'lizenz' ? COPYLEFT.test(a.kennung) : a.teile.some(pruefen));
  return pruefen(lizenzAusdruck(lizenz));
}

/**
 * 3. Standardtext der Lizenz, mit den Urhebern aus den Paketangaben (die Standardtexte tragen nur Platzhalter), oder
 * der Ausnahme.
 * @param {Ergaenzung} ergaenzt
 */
function standardtext(ergaenzt, urheber, urheberQuelle) {
  if (ergaenzt.art === 'ausnahme') {
    const { kennung, text, herkunft } = ergaenzt.ausnahme;
    return { kopf: `${kennung}, Standardtext der Ausnahme aus der ${herkunft}`, inhalt: text };
  }
  const kopf = [`${ergaenzt.kennung}, Standardtext der SPDX-Lizenzliste (spdx-license-list ${SPDX_FASSUNG})`];
  if (urheber.length) kopf.push(`Urheber laut ${urheberQuelle}: ${urheber.join(', ')}`);
  return { kopf: kopf.join('\n'), inhalt: SPDX[ergaenzt.kennung].licenseText };
}

/**
 * @typedef {object} Fundorte
 * @property {string | null} lizenz Lizenzausdruck (SPDX) des Bausteins, null wenn unbekannt
 * @property {() => Text[]} beimBaustein 1. Texte im veröffentlichten Paket
 * @property {() => Text[]} [imRepository] 2. Texte im Quell-Repository zum Stand der Veröffentlichung (darf ins Netz)
 * @property {string[]} urheber Urheber für den Standardtext
 * @property {string} urheberQuelle woher die Urheber stammen (für den Kopf des Standardtexts)
 */

/**
 * Texte, die die Lizenz des Bausteins decken, und wenn das nicht gelingt, der Grund.
 * @param {Fundorte} fundorte
 * @returns {{ texte: Text[], fehlt: string | null }}
 */
export function texteFinden({ lizenz, beimBaustein, imRepository, urheber, urheberQuelle }) {
  const texte = beimBaustein();
  const inhalte = () => texte.map((t) => t.inhalt);
  if (!lizenz) return texte.length ? { texte, fehlt: null } : { texte, fehlt: 'weder Lizenzkennung noch Lizenzdatei' };

  const ausdruck = lizenzAusdruck(lizenz);
  if (imRepository && ergaenzung(ausdruck, inhalte(), spdxAusnahme)?.length !== 0) texte.push(...imRepository());
  const fehlend = ergaenzung(ausdruck, inhalte(), spdxAusnahme);
  if (fehlend === null) return { texte, fehlt: `kein Text für ${lizenz}, auch nicht in der SPDX-Liste` };
  texte.push(...fehlend.map((e) => standardtext(e, urheber, urheberQuelle)));
  return { texte, fehlt: null };
}
