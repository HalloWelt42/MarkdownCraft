import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { BrowserAblage } from '../src/ablage/index';
import { Datenbank } from '../src/ablage/idb';
import { idbAblageSpeicher, arbeitsspeicherAblageSpeicher } from '../src/ablage/zuletzt';
import type { Griff } from '../src/ablage/griffe';
import { attrappe, Uhr, type AttrappenOptionen } from './ablage-attrappe';

let zaehler = 0;
const neueId = () => `id-${++zaehler}`;

async function ablageMit(o: AttrappenOptionen = {}) {
  const uhr = new Uhr();
  const ordner = await attrappe({ 'Start.md': '# Hallo' }, o, uhr).bereit();
  const opfs = await attrappe({}, {}, uhr).bereit();
  const einzel = await attrappe({ 'notiz.md': 'x' }, o, uhr).bereit();
  const speicher = arbeitsspeicherAblageSpeicher<Griff>(uhr.tick);
  let dauerhaft = 0;
  const ablage = new BrowserAblage({
    speicher,
    neueId,
    uhr: uhr.tick,
    auswahl: {
      showDirectoryPicker: async () => ordner.wurzel,
      showOpenFilePicker: async () => [einzel.finden('notiz.md') as never],
    },
    speicherWurzel: async () => opfs.wurzel,
    dauerhaftAnfragen: async () => (++dauerhaft, true),
    umgebung: { beobachter: null },
  });
  return { ablage, ordner, opfs, speicher, dauerhaft: () => dauerhaft };
}

describe('Ablage: Browser-Ordner', () => {
  it('öffnet einen Ordner, merkt ihn und findet ihn wieder ohne Doppel', async () => {
    const { ablage } = await ablageMit();
    expect(ablage.echteDateien).toBe(true);
    expect(ablage.art).toBe('browser-ordner');
    const r1 = await ablage.ordnerWaehlen();
    if (!r1.ok) throw new Error('öffnen');
    // Gewählt ist noch nicht offen: In "Zuletzt geöffnet" kommt der Ordner erst beim Öffnen.
    expect(await ablage.zuletzt()).toEqual([]);
    await ablage.geoeffnet(r1.wert);
    const r2 = await ablage.ordnerWaehlen();
    expect(r2.ok && r1.wert.id === r2.wert.id).toBe(true);
    const zuletzt = await ablage.zuletzt();
    expect(zuletzt).toHaveLength(1);
    expect(zuletzt[0].art).toBe('browser-ordner');
    if (!r1.ok) return;
    const text = await r1.wert.leseText('Start.md');
    expect(text.ok && text.wert.text).toBe('# Hallo');
  });

  it('öffnet wieder mit Berechtigung und merkt die zuletzt offene Seite', async () => {
    const { ablage } = await ablageMit();
    const r = await ablage.ordnerWaehlen();
    if (!r.ok) throw new Error('öffnen');
    await ablage.geoeffnet(r.wert);
    await ablage.merkeSeite(r.wert.id, 'Start.md');
    expect(await ablage.berechtigung(r.wert.id)).toBe('erteilt');
    const wieder = await ablage.wiederOeffnen(r.wert.id);
    expect(wieder.ok).toBe(true);
    expect((await ablage.zuletzt())[0].seite).toBe('Start.md');
  });

  it('verweigerte Berechtigung wird zu keine_berechtigung', async () => {
    const o: AttrappenOptionen = {};
    const { ablage } = await ablageMit(o);
    o.berechtigung = 'denied';
    const r = await ablage.ordnerWaehlen();
    expect(r.ok ? 'ok' : r.fehler.art).toBe('keine_berechtigung');
  });

  it('Abbrechen der Auswahl wird zu abgebrochen', async () => {
    const speicher = arbeitsspeicherAblageSpeicher<Griff>();
    const ablage = new BrowserAblage({
      speicher,
      auswahl: {
        showDirectoryPicker: async () => {
          const f = new Error('abgebrochen');
          f.name = 'AbortError';
          throw f;
        },
      },
    });
    const r = await ablage.ordnerWaehlen();
    expect(r.ok ? 'ok' : r.fehler.art).toBe('abgebrochen');
  });

  it('verfallene Nutzergeste: Keine Auswahl geht auf, die Art ist ohne_geste, nicht keine_berechtigung', async () => {
    const { ablage } = await ablageMit();
    vi.stubGlobal('navigator', { ...navigator, userActivation: { isActive: false } });
    try {
      for (const r of [await ablage.ordnerWaehlen(), await ablage.dateiWaehlen()]) expect(r.ok ? 'ok' : r.fehler.art).toBe('ohne_geste');
      expect(await ablage.zuletzt()).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
    }
    // Mit Geste geht dieselbe Auswahl wie gewohnt auf.
    expect((await ablage.ordnerWaehlen()).ok).toBe(true);
  });

  it('SecurityError aus der Auswahl: ohne_geste, nicht keine_berechtigung', async () => {
    const ablage = new BrowserAblage({
      speicher: arbeitsspeicherAblageSpeicher<Griff>(),
      auswahl: {
        showDirectoryPicker: async () => {
          throw new DOMException('Must be handling a user gesture to show a file picker.', 'SecurityError');
        },
      },
    });
    const r = await ablage.ordnerWaehlen();
    expect(r.ok ? 'ok' : r.fehler.art).toBe('ohne_geste');
  });

  it('Einzeldatei: Bereich ohne Ordnerfähigkeit', async () => {
    const { ablage } = await ablageMit();
    const r = await ablage.dateiWaehlen();
    if (!r.ok) throw new Error('öffnen');
    expect(r.wert.faehigkeiten.ordner).toBe(false);
    expect(r.wert.einzeldatei).toBe('notiz.md');
    await ablage.geoeffnet(r.wert);
    expect((await ablage.zuletzt())[0].einzeldatei).toBe(true);
  });

  it('vergessen entfernt nur den Eintrag', async () => {
    const { ablage, ordner } = await ablageMit();
    const r = await ablage.ordnerWaehlen();
    if (!r.ok) throw new Error('öffnen');
    await ablage.geoeffnet(r.wert);
    await ablage.vergessen(r.wert.id);
    expect(await ablage.zuletzt()).toEqual([]);
    expect(ordner.pfade()).toEqual(['Start.md']);
  });

  it('ohne File System Access nur Browser-Speicher', () => {
    const ablage = new BrowserAblage({ speicher: arbeitsspeicherAblageSpeicher<Griff>(), auswahl: {} });
    expect(ablage.echteDateien).toBe(false);
    expect(ablage.art).toBe('browser-speicher');
  });
});

describe('Ablage: Browser-Speicher', () => {
  it('legt je Bereich einen Unterordner an und bittet um dauerhaften Speicher', async () => {
    const { ablage, opfs, dauerhaft } = await ablageMit();
    const r = await ablage.speicherbereichAnlegen('Notizen');
    if (!r.ok) throw new Error('anlegen');
    expect(r.wert.art).toBe('browser-speicher');
    expect(r.wert.faehigkeiten.dauerhaft).toBe(false);
    await r.wert.schreibeText('a.md', 'A');
    expect(opfs.pfade()).toEqual([`bereiche/${r.wert.id}/a.md`]);
    expect(dauerhaft()).toBe(1);
    expect(await ablage.speicherbereiche()).toEqual([{ id: r.wert.id, name: 'Notizen', art: 'browser-speicher' }]);
    const wieder = await ablage.wiederOeffnen(r.wert.id);
    expect(wieder.ok && wieder.wert.name).toBe('Notizen');
  });

  it('öffnet Speicherbereiche auch ohne Eintrag in Zuletzt', async () => {
    const { ablage } = await ablageMit();
    const r = await ablage.speicherbereichAnlegen('Anleitung');
    if (!r.ok) throw new Error('anlegen');
    await ablage.vergessen(r.wert.id);
    expect((await ablage.wiederOeffnen(r.wert.id)).ok).toBe(true);
  });
});

describe('Ablage: Browser-Speicher, Papierkorb im Browser', () => {
  it('legt einen Bereich nur im Stand der Vorschau um, listet und holt ihn zurück', async () => {
    const { ablage, opfs, speicher } = await ablageMit();
    const r = await ablage.speicherbereichAnlegen('Notizen');
    if (!r.ok) throw new Error('anlegen');
    await r.wert.schreibeText('Seite.md', '# Seite');
    await r.wert.schreibeText('Ordner/bild.png', 'png');
    const id = r.wert.id;
    const folgen = await ablage.bereichFolgen(id);
    if (!folgen.ok) throw new Error('folgen');
    expect(folgen.wert.papierkorb.art).toBe('browser');
    expect(folgen.wert.eintraege.map((e) => e.pfad).sort()).toEqual(['Ordner', 'Ordner/bild.png', 'Seite.md']);

    await r.wert.schreibeText('Neu.md', 'später dazu');
    const veraltet = await ablage.bereichInPapierkorb(id, folgen.wert.stand);
    expect(veraltet.ok || veraltet.fehler.art).toBe('konflikt');
    expect(opfs.pfade().some((p) => p.startsWith('bereiche-papierkorb/'))).toBe(false);

    const neu = await ablage.bereichFolgen(id);
    if (!neu.ok) throw new Error('folgen');
    const weg = await ablage.bereichInPapierkorb(id, neu.wert.stand);
    expect(weg.ok && weg.wert.name).toBe('Notizen');
    expect(opfs.pfade().filter((p) => p.startsWith(`bereiche-papierkorb/${id}/`)).sort()).toEqual([
      `bereiche-papierkorb/${id}/Neu.md`,
      `bereiche-papierkorb/${id}/Ordner/bild.png`,
      `bereiche-papierkorb/${id}/Seite.md`,
    ]);
    expect(await ablage.speicherbereiche()).toEqual([]);
    expect((await ablage.zuletzt()).some((z) => z.id === id)).toBe(false);
    expect((await ablage.wiederOeffnen(id)).ok).toBe(false);
    expect((await speicher.speicherbereiche.lesen(id))?.name).toBe('Notizen');
    expect((await ablage.bereichePapierkorb()).map((b) => b.id)).toEqual([id]);

    const zurueck = await ablage.bereichWiederherstellen(id);
    expect(zurueck.ok && zurueck.wert.name).toBe('Notizen');
    expect(await ablage.speicherbereiche()).toEqual([{ id, name: 'Notizen', art: 'browser-speicher' }]);
    expect(await ablage.bereichePapierkorb()).toEqual([]);
    expect(opfs.pfade().filter((p) => p.startsWith(`bereiche/${id}/`))).toHaveLength(3);
  });

  it('endgültig löscht nur genannte Bereiche aus dem Papierkorb, nie einen der Liste', async () => {
    const { ablage, opfs } = await ablageMit();
    const a = await ablage.speicherbereichAnlegen('Weg');
    const b = await ablage.speicherbereichAnlegen('Bleibt im Korb');
    const c = await ablage.speicherbereichAnlegen('Bleibt');
    if (!a.ok || !b.ok || !c.ok) throw new Error('anlegen');
    for (const x of [a.wert, b.wert, c.wert]) await x.schreibeText('s.md', x.name);
    for (const x of [a.wert, b.wert]) {
      const f = await ablage.bereichFolgen(x.id);
      if (!f.ok) throw new Error('folgen');
      await ablage.bereichInPapierkorb(x.id, f.wert.stand);
    }
    const r = await ablage.bereichEndgueltigLoeschen([a.wert.id, c.wert.id]);
    expect(r.ok && r.wert).toBe(1);
    expect(opfs.pfade().some((p) => p.includes(a.wert.id))).toBe(false);
    expect((await ablage.bereichePapierkorb()).map((x) => x.name)).toEqual(['Bleibt im Korb']);
    expect(await ablage.speicherbereiche()).toEqual([{ id: c.wert.id, name: 'Bleibt', art: 'browser-speicher' }]);
  });
});

describe('Ablage: Zuletzt in IndexedDB', () => {
  it('speichert, sortiert und vergisst Einträge', async () => {
    let jetzt = 10;
    const speicher = idbAblageSpeicher<Griff>(new Datenbank(`test-${Math.random()}`));
    const liste = speicher.zuletzt;
    (liste as unknown as { uhr: () => number }).uhr = () => ++jetzt;
    await liste.eintragen({ id: 'a', name: 'A', art: 'browser-ordner' });
    await liste.eintragen({ id: 'b', name: 'B', art: 'browser-speicher' });
    await liste.merkeSeite('a', 'x.md');
    const alle = await liste.alle();
    expect(alle.map((e) => e.id)).toEqual(['a', 'b']);
    expect(alle[0].seite).toBe('x.md');
    await liste.eintragen({ id: 'a', name: 'A', art: 'browser-ordner' });
    expect((await liste.lesen('a'))?.seite).toBe('x.md');
    await liste.vergessen('a');
    expect((await liste.alle()).map((e) => e.id)).toEqual(['b']);
    await speicher.speicherbereiche.schreiben('s', { id: 's', name: 'S', angelegt: 1 });
    expect(await speicher.speicherbereiche.alle()).toEqual([{ id: 's', name: 'S', angelegt: 1 }]);
  });
});
