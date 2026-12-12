/**
 * und zusammen: "Verschieben" eines Bereichs im Browser legt das Original auf demselben Weg in den
 * Papierkorb im Browser wie "In den Papierkorb" auf der Startseite (`bereichInPapierkorb` der Ablage, Ordner
 * `bereiche-papierkorb/<id>`), und zwar nur im Stand vor dem Kopieren. Es gibt genau einen Papierkorb für Bereiche.
 */
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BrowserAblage } from '../src/ablage/index';
import { arbeitsspeicherAblageSpeicher } from '../src/ablage/zuletzt';
import { attrappe, Uhr, type Attrappe } from './ablage-attrappe';

const h = vi.hoisted(() => ({}) as { ablage?: BrowserAblage; opfs?: Attrappe; ordner?: Attrappe });

// Die lokale Ablage der Hülle, je Prüfung frisch (siehe beforeEach); beim Laden der Module noch die echte.
vi.mock('../src/oberflaeche/dienste/ablage', async (original) => {
  const echt = await original<typeof import('../src/oberflaeche/dienste/ablage')>();
  return {
    ...echt,
    get ablage() {
      return h.ablage ?? echt.ablage;
    },
    ablageVon: () => h.ablage,
  };
});

import { uebernehmen, verschiebenMoeglich } from '../src/oberflaeche/dienste/uebernehmen';

/** Ein Bereich "Notizen" im Speicher des Browsers mit zwei Seiten. */
async function bereichImBrowser(): Promise<{ ablage: BrowserAblage; id: string }> {
  const ablage = h.ablage!;
  const r = await ablage.speicherbereichAnlegen('Notizen');
  if (!r.ok) throw new Error('anlegen');
  await r.wert.schreibeText('Idee.md', '# Idee\n');
  await r.wert.schreibeText('Reise/Plan.md', '# Plan\n');
  r.wert.schliessen();
  return { ablage, id: r.wert.id };
}

beforeEach(async () => {
  const uhr = new Uhr();
  h.opfs = await attrappe({}, {}, uhr).bereit();
  h.ordner = await attrappe({}, {}, uhr).bereit();
  let n = 0;
  h.ablage = new BrowserAblage({
    speicher: arbeitsspeicherAblageSpeicher(uhr.tick),
    neueId: () => `id-${++n}`,
    uhr: uhr.tick,
    auswahl: { showDirectoryPicker: async () => h.ordner!.wurzel },
    speicherWurzel: async () => h.opfs!.wurzel,
    dauerhaftAnfragen: async () => true,
    umgebung: { beobachter: null },
  });
  // Der Speicher im Browser gilt nur als verfügbar, wo es das private Dateisystem gibt.
  vi.stubGlobal('navigator', { storage: { getDirectory: async () => h.opfs!.wurzel } });
});

describe('Übernehmen: Verschieben eines Bereichs über den Papierkorb von', () => {
  it('legt das Original nach dem Kopieren in den Papierkorb im Browser, wiederherstellbar unter Lokal > Papierkorb', async () => {
    const { ablage, id } = await bereichImBrowser();
    const quelle = { art: 'bereich' as const, id, name: 'Notizen' };
    expect(verschiebenMoeglich(quelle)).toBe(true);

    const r = await uebernehmen(quelle, { art: 'ordner' }, 'verschieben', []);
    expect(r.ok && r.wert).toMatchObject({ anzahl: 2, fehler: [], wartet: false, entfernt: true });
    expect(h.ordner!.lesen('Notizen/Idee.md')).toBe('# Idee\n');
    expect(h.ordner!.lesen('Notizen/Reise/Plan.md')).toBe('# Plan\n');

    // Derselbe Papierkorb wie beim Löschen: Ordner bereiche-papierkorb/<id>, Liste und Wiederherstellen der Ablage.
    expect(h.opfs!.pfade().filter((p) => p.startsWith(`bereiche-papierkorb/${id}/`))).toEqual([
      `bereiche-papierkorb/${id}/Idee.md`,
      `bereiche-papierkorb/${id}/Reise/Plan.md`,
    ]);
    expect(await ablage.speicherbereiche()).toEqual([]);
    expect((await ablage.bereichePapierkorb()).map((b) => b.name)).toEqual(['Notizen']);
    const zurueck = await ablage.bereichWiederherstellen(id);
    expect(zurueck.ok).toBe(true);
    expect(await ablage.speicherbereiche()).toEqual([{ id, name: 'Notizen', art: 'browser-speicher' }]);
  });

  it('als Kopie bleibt das Original in der Liste, der Papierkorb bleibt leer', async () => {
    const { ablage, id } = await bereichImBrowser();
    const r = await uebernehmen({ art: 'bereich', id, name: 'Notizen' }, { art: 'ordner' }, 'kopie', []);
    expect(r.ok && r.wert).toMatchObject({ anzahl: 2, entfernt: false });
    expect(await ablage.speicherbereiche()).toEqual([{ id, name: 'Notizen', art: 'browser-speicher' }]);
    expect(await ablage.bereichePapierkorb()).toEqual([]);
  });
});
