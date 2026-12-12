// @vitest-environment node
/**
 * Ordner als ZIP mit dem echten Sync-Dienst (Ordner-Speicher "nas"): Mit Netz kommen Seiten und Anhänge
 * Byte für Byte ins ZIP, ohne `.klartext/` und andere Pfade mit Punkt. Ohne Netz kommen die Seiten aus dem Stand im
 * Gerät (`leseBinaer` wie `leseText`); Bilder, die das Gerät nicht hat, fehlen und stehen im Ergebnis.
 */
import 'fake-indexeddb/auto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { unzipSync } from 'fflate';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Datenbank } from '../src/ablage/idb';
import { ZentralAnschluss, type ZentralArbeitsbereich } from '../src/ablage/zentral';
import { BEREIT_DB_FASSUNG, BEREIT_SPEICHER, idbZwischenspeicher, ZENTRAL_DB_FASSUNG, ZENTRAL_SPEICHER } from '../src/ablage/zentral-zwischenspeicher';
import { sseUeberFetch } from '../src/ablage/sse';
import { ordnerZipErstellen } from '../src/export/ordnerzip';
import { ArbeitsbereichKern } from '../src/kern/arbeitsbereich.svelte';
import { EreignisBus, type KernEreignisse } from '../src/kern/ereignisse';
import { zuruecksetzen } from '../src/kern/einstellungen.svelte';
import { dienstStarten, Netz, type LaufenderDienst } from './zentral-hilfe';

let dienst: LaufenderDienst;
const offen: { anhalten(): void }[] = [];

beforeAll(async () => {
  dienst = await dienstStarten();
}, 30_000);

afterAll(async () => {
  await dienst?.beenden();
});

beforeEach(() => {
  zuruecksetzen();
});

afterEach(() => {
  for (const a of offen.splice(0)) a.anhalten();
});

function geraet(name: string): { netz: Netz; anschluss: ZentralAnschluss } {
  const netz = new Netz();
  const db = `zip-${name}-${Math.random()}`;
  const anschluss = new ZentralAnschluss({
    // Nichts im Hintergrund vorhalten: im Gerät liegt nur, was der Kern beim Öffnen gelesen hat.
    bereithalten: () => ({ bereiche: 0, texteBytes: 0 }),
    anbindung: { schnittstelle: dienst.schnittstelle },
    abrufen: netz.abrufen,
    sse: sseUeberFetch(netz.abrufen),
    zwischenspeicher: idbZwischenspeicher(
      new Datenbank(db, undefined, Object.values(ZENTRAL_SPEICHER), ZENTRAL_DB_FASSUNG),
      new Datenbank(`${db}-bereit`, undefined, [BEREIT_SPEICHER], BEREIT_DB_FASSUNG),
    ),
    geraet: `test-${name}`,
    ausgang: { wiederholenAbMs: 150, wiederholenBisMs: 600 },
    wiederverbindenAbMs: 150,
    wiederverbindenBisMs: 600,
    zeitlimitMs: 3000,
  });
  offen.push({ anhalten: () => anschluss.anhalten() });
  return { netz, anschluss };
}

async function bereichMit(name: string, dateien: Record<string, string | Uint8Array>) {
  const anlegen = geraet(`${name}-anlegen`);
  const angelegt = await anlegen.anschluss.ablage('nas').speicherbereichAnlegen(name);
  if (!angelegt.ok) throw new Error(`Bereich nicht angelegt: ${angelegt.fehler.art}`);
  angelegt.wert.schliessen();
  for (const [pfad, inhalt] of Object.entries(dateien)) {
    const ziel = join(dienst.nasOrdner, name, pfad);
    mkdirSync(join(ziel, '..'), { recursive: true });
    writeFileSync(ziel, inhalt);
  }
  const g = geraet(name);
  const r = await g.anschluss.ablage('nas').wiederOeffnen(angelegt.wert.id);
  if (!r.ok) throw new Error(`Bereich nicht geöffnet: ${r.fehler.art}`);
  const bereich = r.wert as ZentralArbeitsbereich;
  offen.push({ anhalten: () => bereich.schliessen() });
  const kern = new ArbeitsbereichKern(new EreignisBus<KernEreignisse>());
  await kern.oeffnen(bereich);
  offen.push({ anhalten: () => kern.schliessen() });
  return { netz: g.netz, bereich, kern };
}

const lauf = () => ({ signal: new AbortController().signal, fortschritt: () => undefined });
const BILD = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0xff, 0xfe, 0x80, 0x81]);

describe('Ordner als ZIP aus dem Sync-Dienst', () => {
  it('mit Netz alles Byte für Byte, ohne Netz die Seiten aus dem Gerät und die fehlenden Bilder benannt', async () => {
    const { netz, bereich, kern } = await bereichMit('Mappe', {
      'Projekte.md': '﻿# Projekte\r\n\r\n[Plan](Projekte/Plan.md) ![Bild](assets/projekt.png)\r\n',
      'Projekte/Plan.md': '# Plan\n\n![Skizze](assets/skizze.png) Straße\n',
      'Projekte/assets/skizze.png': BILD,
      'Projekte/.obsidian/app.json': '{}',
      'assets/projekt.png': BILD.slice().reverse(),
      'assets/fremd.png': BILD,
      '.klartext/reihenfolge.json': '{}',
    });
    const umfang = await kern.exportUmfang('Projekte.md');
    if (!umfang.ok) throw new Error(umfang.fehler.art);
    const namen = umfang.wert.dateien.map((d) => d.imZip);
    expect(namen).toEqual(['Projekte.md', 'Projekte/Plan.md', 'Projekte/assets/skizze.png', 'assets/projekt.png']);

    const mitNetz = await ordnerZipErstellen(bereich, umfang.wert, lauf());
    expect(mitNetz.fehlend).toEqual([]);
    const inhalt = unzipSync(new Uint8Array(await mitNetz.zip!.arrayBuffer()));
    expect(Object.keys(inhalt).sort()).toEqual(namen);
    for (const name of namen) expect([...inhalt[name]], name).toEqual([...readFileSync(join(dienst.nasOrdner, 'Mappe', name))]);

    netz.aus();
    const ohneNetzUmfang = await kern.exportUmfang('Projekte.md');
    if (!ohneNetzUmfang.ok) throw new Error(ohneNetzUmfang.fehler.art);
    expect(ohneNetzUmfang.wert.dateien.map((d) => d.imZip)).toEqual(namen);
    const ohneNetz = await ordnerZipErstellen(bereich, ohneNetzUmfang.wert, lauf());
    expect(ohneNetz.fehlend.map((f) => [f.datei.imZip, f.ohneNetz])).toEqual([
      ['Projekte/assets/skizze.png', true],
      ['assets/projekt.png', true],
    ]);
    const gelesen = unzipSync(new Uint8Array(await ohneNetz.zip!.arrayBuffer()));
    expect(Object.keys(gelesen).sort()).toEqual(['Projekte.md', 'Projekte/Plan.md']);
    for (const name of ['Projekte.md', 'Projekte/Plan.md']) expect([...gelesen[name]], name).toEqual([...readFileSync(join(dienst.nasOrdner, 'Mappe', name))]);
  }, 30_000);

  it('die Hilfe sagt für Browser und App getrennt, was ohne Netz im ZIP fehlt', () => {
    const hilfe = readFileSync('src/inhalte/hilfe/export.md', 'utf-8');
    const zip = hilfe.slice(hilfe.indexOf('## Ordner als ZIP')).split('\n## ')[0];
    // Die App für den Rechner hat keinen Spiegel im Service Worker (`main.ts`), wie dieser Test: Ohne Netz fehlen dort
    // alle Bilder, siehe oben. Im Browser hilft der Spiegel mit dem, was schon einmal geladen war.
    expect(zip).toMatch(/In der App für den Rechner fehlen ohne Netz alle Bilder und anderen Dateien/);
    expect(zip).toMatch(/Im Browser, auch in der App auf dem Home-Bildschirm, kommen die Bilder und Dateien mit, die du schon einmal angesehen hast/);
    expect(zip).not.toMatch(/noch nie angesehen hast, fehlen dann/);
  });

  it('die Hilfe nennt die Grenze des Formats und daneben nur Gemessenes, kein Versprechen für jedes Gerät', () => {
    const hilfe = readFileSync('src/inhalte/hilfe/export.md', 'utf-8');
    const grenze = hilfe.split('\n').find((z) => z.includes('65.535')) ?? '';
    expect(grenze).toMatch(/^Ein ZIP fasst höchstens 65\.535 Dateien und 4 GB\./);
    expect(grenze).toMatch(/braucht dabei Arbeitsspeicher\. Im Browser auf einem Rechner war ein ZIP mit 1 GB in etwa 6 Sekunden fertig/);
    expect(grenze).toMatch(/In der App geht das fertige ZIP danach in Stücken auf die Platte\./);
  });
});
