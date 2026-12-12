/**
 * Andere Programme suchen und sehen den Seitenbaum über den Sync-Dienst, mit einem Nachbau in Python
 * (dienst/markdowncraft_sync/seiten). Diese Probe hält beide gleich: Sie rechnet Suche und Baum mit dem Kern der App und
 * vergleicht mit den Erwartungen in dienst/tests/gleich_wie_app.json, die auch pytest prüft (tests/test_seiten.py).
 * Nach einer gewollten Änderung an Suche oder Baum schreibt `SCHREIBEN=1 npx vitest run tests/gleich-wie-app.test.ts`
 * die Erwartungen neu; danach muss der Dienst sie wieder treffen.
 *
 * Gelesen wird nach den Regeln der App (`ArbeitsbereichKern`): Text in die Suche, Handschrift nur mit Titel, Seiten
 * eines Hefts gar nicht; Symbole von Handschrift-Notizen aus dem Kopf und von Heften aus `heft.json`.
 * `seiten` sind Seiten samt Inhalt, `dateien` weitere Dateien mit Inhalt (`heft.json`), `weitere` Dateien ohne.
 * `reihenfolgen` sind Texte von `.klartext/reihenfolge.json` mit der Reihenfolge, die die App daraus liest; was
 * `JSON.parse` nicht liest (etwa `NaN`), heißt keine eigene Reihenfolge, auch im Dienst.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { env } from 'node:process';
import { describe, expect, it } from 'vitest';
import type { Eintrag } from '../src/ablage/schnittstelle';
import { istHandschrift } from '../src/kern/pfade';
import { baueBaum, heftSeitenRegel, reihenfolgeLesen, type SeitenMeta } from '../src/kern/seitenbaum';
import { istSymbolQuelle, symbolAusDatei } from '../src/kern/seitensymbol';
import { SuchIndex } from '../src/kern/suche';
import type { Knoten } from '../src/kern/vertrag';

interface Probe {
  hinweis: string;
  seiten: Record<string, string>;
  dateien: Record<string, string>;
  weitere: string[];
  anfragen: { anfrage: string; treffer?: unknown[] }[];
  baeume: { anhang: string; reihenfolge: Record<string, string[]>; baum?: unknown[] }[];
  reihenfolgen: { text: string; reihenfolge?: Record<string, string[]> }[];
}

const DATEI = 'dienst/tests/gleich_wie_app.json';
const probe = JSON.parse(readFileSync(DATEI, 'utf-8')) as Probe;

function eintraege(): Eintrag[] {
  const dateien = [...Object.keys(probe.seiten), ...Object.keys(probe.dateien), ...probe.weitere];
  const ordner = new Set<string>();
  for (const pfad of dateien) {
    const teile = pfad.split('/');
    for (let i = 1; i < teile.length; i++) ordner.add(teile.slice(0, i).join('/'));
  }
  return [
    ...[...ordner].map((pfad): Eintrag => ({ pfad, name: pfad.split('/').pop() as string, art: 'ordner' })),
    ...dateien.map((pfad): Eintrag => ({ pfad, name: pfad.split('/').pop() as string, art: 'datei', fassung: { geaendert: 1, groesse: 1 } })),
  ];
}

interface Gleich {
  art: string;
  symbol?: string;
  kinder: Gleich[];
}

function alle(knoten: Gleich[]): Gleich[] {
  return knoten.flatMap((k) => [k, ...alle(k.kinder)]);
}

/** Knoten so, wie ihn der Dienst liefert: Art seite, handschrift oder heft, ohne leere Angaben. */
function wieDienst(k: Knoten): unknown {
  const art = k.heft ? 'heft' : k.datei?.endsWith('.handschrift.svg') ? 'handschrift' : 'seite';
  return {
    titel: k.titel,
    art,
    ...(k.datei ? { datei: k.datei } : {}),
    ...(k.ordner ? { ordner: k.ordner } : {}),
    ...(k.symbol ? { symbol: k.symbol } : {}),
    kinder: k.kinder.map(wieDienst),
  };
}

const imHeft = heftSeitenRegel(eintraege());
const index = new SuchIndex({ ortVon: () => '' });
for (const [pfad, text] of Object.entries(probe.seiten)) if (!imHeft(pfad)) index.setzen(pfad, istHandschrift(pfad) ? '' : text);
/** Wie `metaVon` der App: ein gelesenes Symbol aus Kopf oder `heft.json` geht vor, sonst die Angaben des Texts. */
const symbole = new Map(
  Object.entries({ ...probe.seiten, ...probe.dateien })
    .filter(([pfad]) => istSymbolQuelle(pfad) && !imHeft(pfad))
    .map(([pfad, text]) => [pfad, symbolAusDatei(pfad, text)]),
);
function meta(pfad: string): SeitenMeta | undefined {
  if (!symbole.has(pfad)) return index.analyse(pfad);
  const symbol = symbole.get(pfad);
  return { schlagwoerter: [], ...(symbol ? { symbol } : {}) };
}

const anfragen = probe.anfragen.map(({ anfrage }) => ({
  anfrage,
  treffer: index.suchen(anfrage, 20).map((t) => ({
    pfad: t.pfad,
    titel: t.titel,
    ...(t.ausschnitt ? { ausschnitt: t.ausschnitt } : {}),
    ...(t.anker ? { anker: t.anker } : {}),
  })),
}));
const baeume = probe.baeume.map(({ anhang, reihenfolge }) => ({
  anhang,
  reihenfolge,
  baum: baueBaum(eintraege(), { alleDateien: false, anhangOrdner: anhang, reihenfolge, meta }).map(wieDienst),
}));
const reihenfolgen = probe.reihenfolgen.map(({ text }) => ({ text, reihenfolge: reihenfolgeLesen(text) }));

describe('Dienst und App suchen und ordnen gleich', () => {
  if (env.SCHREIBEN === '1') {
    writeFileSync(DATEI, `${JSON.stringify({ ...probe, anfragen, baeume, reihenfolgen }, null, 2)}\n`);
  }

  it('Suche', () => {
    expect(anfragen).toEqual(probe.anfragen);
    expect(anfragen.filter((a) => a.treffer.length > 0).length).toBeGreaterThan(15);
  });

  it('Seitenbaum', () => {
    expect(baeume).toEqual(probe.baeume);
  });

  it('Reihenfolge, auch aus Unlesbarem', () => {
    expect(reihenfolgen).toEqual(probe.reihenfolgen);
    expect(reihenfolgen.some((r) => r.text.includes('NaN') && Object.keys(r.reihenfolge).length === 0)).toBe(true);
    expect(reihenfolgen.some((r) => Object.keys(r.reihenfolge).length > 1)).toBe(true);
  });

  it('Seitenbaum mit Symbolen von Handschrift und Heften', () => {
    const knoten = baeume.flatMap((b) => alle(b.baum as Gleich[]));
    expect(knoten.some((k) => k.art === 'handschrift' && k.symbol)).toBe(true);
    expect(knoten.some((k) => k.art === 'heft' && k.symbol)).toBe(true);
    expect(knoten.some((k) => k.art === 'heft' && !k.symbol)).toBe(true);
    // Seiten eines Hefts tragen kein Symbol, auch wenn ihr Kopf eins nennt.
    const heftSeiten = knoten.filter((k) => k.art === 'heft').flatMap((k) => k.kinder);
    expect(heftSeiten.length).toBeGreaterThan(0);
    expect(heftSeiten.every((k) => !k.symbol)).toBe(true);
  });
});
