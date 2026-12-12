/**
 * ganze Bereiche in den Papierkorb und zurück aus Sicht der Hülle. Nur eigene Bereiche tragen den Papierkorb,
 * Ordner und Dateien, die MarkdownCraft nur geöffnet hat, nur "Aus der Liste entfernen"; die Folgenvorschau nennt Speicher,
 * Ort, Umfang, alle Pfade und was mitgeht; eine veraltete Vorschau löscht nichts und wird neu gezeigt.
 */
import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { flushSync, mount, tick, unmount } from 'svelte';
import { BrowserAblage } from '../src/ablage/index';
import { arbeitsspeicherAblageSpeicher } from '../src/ablage/zuletzt';
import type { Griff } from '../src/ablage/griffe';
import type { BereichFolgen, SpeicherEintrag } from '../src/ablage/schnittstelle';
import { spalteLaden } from '../src/oberflaeche/dienste/speicherwahl.svelte';
import {
  bereichInPapierkorb,
  bereichWiederherstellen,
  kannInPapierkorb,
  papierkorbLeeren,
  verschwundenText,
  vorschauAus,
} from '../src/oberflaeche/dienste/bereich-entfernen';
import { dialoge, type BestaetigungsAnfrage } from '../src/oberflaeche/zustand/dialoge.svelte';
import { meldungen } from '../src/oberflaeche/zustand/meldungen.svelte';
import Bestaetigung from '../src/oberflaeche/dialoge/Bestaetigung.svelte';
import { T } from '../src/texte/huelle';
import { attrappe, Uhr } from './ablage-attrappe';

const P = T.bereichPapierkorb;

async function lokalMit() {
  const uhr = new Uhr();
  const opfs = await attrappe({}, {}, uhr).bereit();
  const ordner = await attrappe({ 'Start.md': '# Hallo' }, {}, uhr).bereit();
  let n = 0;
  const ablage = new BrowserAblage({
    speicher: arbeitsspeicherAblageSpeicher<Griff>(uhr.tick),
    neueId: () => `id-${++n}`,
    uhr: uhr.tick,
    auswahl: { showDirectoryPicker: async () => ordner.wurzel },
    speicherWurzel: async () => opfs.wurzel,
    dauerhaftAnfragen: async () => true,
    umgebung: { beobachter: null },
  });
  const speicher: SpeicherEintrag = { id: 'lokal', name: 'Lokal', symbol: 'fa-solid fa-laptop', ort: 'Nur dieses Gerät', ablage, erreichbar: true };
  return { ablage, speicher, opfs };
}

/** Beantwortet die nächsten Bestätigungen der Reihe nach; vorher läuft je Antwort `davor` (etwa eine Änderung). */
function antworten(...folge: { ja: boolean; davor?: () => Promise<unknown> }[]): BestaetigungsAnfrage[] {
  const gesehen: BestaetigungsAnfrage[] = [];
  const weiter = (): void => {
    const offen = dialoge.offen;
    if (offen?.art !== 'bestaetigen') return void setTimeout(weiter, 0);
    const schritt = folge.shift();
    if (!schritt) return;
    gesehen.push(offen.anfrage);
    void (schritt.davor?.() ?? Promise.resolve()).then(() => {
      offen.antwort(schritt.ja);
      if (folge.length > 0) setTimeout(weiter, 0);
    });
  };
  setTimeout(weiter, 0);
  return gesehen;
}

afterEach(() => {
  dialoge.offen = null;
  meldungen.liste = [];
});

describe('Bereich in den Papierkorb: Zeilen der Startseite', () => {
  it('eigene Bereiche sind "eigen", ein nur geöffneter Ordner nicht; der Papierkorb gehört zur Spalte', async () => {
    const { ablage, speicher } = await lokalMit();
    const eigen = await ablage.speicherbereichAnlegen('Testen');
    const fremd = await ablage.ordnerWaehlen();
    if (!eigen.ok || !fremd.ok) throw new Error('anlegen');
    for (const bereich of [eigen.wert, fremd.wert]) await ablage.geoeffnet(bereich);
    const spalte = await spalteLaden(speicher);
    const nachName = Object.fromEntries(spalte.bereiche.map((b) => [b.name, b.eigen]));
    expect(nachName).toEqual({ Testen: true, [fremd.wert.name]: false });
    expect(spalte.papierkorb).toEqual([]);
    expect(kannInPapierkorb(speicher, true)).toBe(true);
    expect(kannInPapierkorb(speicher, false)).toBe(false);
    expect(kannInPapierkorb({ ...speicher, erreichbar: false }, true)).toBe(false);
  });

  it('ein wiederhergestellter Bereich im Browser bleibt einer im Browser, auch wo der Browser echte Ordner öffnet', async () => {
    const { ablage, speicher } = await lokalMit();
    expect(ablage.art).toBe('browser-ordner');
    const r = await ablage.speicherbereichAnlegen('Zurück');
    if (!r.ok) throw new Error('anlegen');
    r.wert.schliessen();
    const folgen = await ablage.bereichFolgen(r.wert.id);
    if (!folgen.ok) throw new Error('folgen');
    expect((await ablage.bereichInPapierkorb(r.wert.id, folgen.wert.stand)).ok).toBe(true);
    expect((await ablage.bereichWiederherstellen(r.wert.id)).ok).toBe(true);
    // Nicht mehr in "Zuletzt": Die Zeile kommt aus `speicherbereiche()` und trägt trotzdem Globus, "Browser" und Übernehmen.
    expect((await ablage.zuletzt()).some((z) => z.id === r.wert.id)).toBe(false);
    const zeile = (await spalteLaden(speicher)).bereiche.find((b) => b.id === r.wert.id);
    expect(zeile).toMatchObject({ art: 'browser-speicher', eigen: true });
  });

  it('ein Dokument im Speicher der App ist kein eigener Bereich und trägt keinen Papierkorb', async () => {
    const { speicher } = await lokalMit();
    const app = {
      ...speicher.ablage,
      art: 'tauri' as const,
      zuletzt: async () => [{ id: 'd1', name: 'Neu.md', art: 'tauri' as const, einzeldatei: true, zuletzt: 5 }],
      speicherbereiche: async () => [{ id: 'd1', name: 'Neu.md', einzeldatei: true }, { id: 'd2', name: 'Alt.md', einzeldatei: true }, { id: 'b1', name: 'Notizen' }],
      bereichePapierkorb: undefined,
    };
    const spalte = await spalteLaden({ ...speicher, ablage: app });
    expect(spalte.bereiche.map((b) => [b.id, b.eigen, !!b.einzeldatei])).toEqual([
      ['d1', false, true],
      ['d2', false, true],
      ['b1', true, false],
    ]);
  });

  it('Startseite und Wechsler: Papierkorb nur bei eigenen Bereichen, sonst das Kreuz mit klarem Titel', () => {
    // Seit in der Liste je Speicher, als beschriftete Einträge im Menü "Mehr".
    const start = readFileSync('src/oberflaeche/start/StartListe.svelte', 'utf-8');
    const eigen = start.indexOf('if (z.eigen) {');
    // Nur zeigen, was jetzt geht: ohne erreichbaren Speicher kein (gesperrter) Papierkorb und auch kein Kreuz.
    const papierkorb = start.indexOf('if (kannInPapierkorb(sp, z.eigen)) {', eigen);
    const kreuz = start.indexOf('} else if (z.zuletzt) {');
    expect(eigen).toBeGreaterThan(0);
    expect(papierkorb).toBeGreaterThan(eigen);
    expect(kreuz).toBeGreaterThan(papierkorb);
    expect(start.slice(papierkorb, kreuz)).not.toContain('!kannInPapierkorb');
    expect(start.slice(kreuz, start.indexOf('return liste;', kreuz))).toContain('T.start.vergessenKurz');
    expect(T.start.vergessenKurz).toBe('Aus der Liste nehmen');
    const wechsler = readFileSync('src/oberflaeche/leiste/Wechsler.svelte', 'utf-8');
    expect(wechsler).toContain('kannInPapierkorb(speicher, zeile.eigen)');
    expect(wechsler).toContain('T.bereichPapierkorb.wechsler');
  });
});

describe('Bereich in den Papierkorb: Ablauf', () => {
  it('zeigt die Folgenvorschau, zeigt eine veraltete neu und legt erst dann in den Papierkorb im Browser', async () => {
    const { ablage, speicher, opfs } = await lokalMit();
    const r = await ablage.speicherbereichAnlegen('Testen');
    if (!r.ok) throw new Error('anlegen');
    await r.wert.schreibeText('Seite.md', '# Seite');
    await r.wert.schreibeText('Ordner/Unter.md', 'x');
    const gesehen = antworten({ ja: true, davor: () => r.wert.schreibeText('Spaet.md', 'dazu') }, { ja: true });
    expect(await bereichInPapierkorb(speicher, { id: r.wert.id, name: 'Testen' })).toBe(true);
    expect(gesehen).toHaveLength(2);
    const [erste, zweite] = gesehen;
    expect(erste.titel).toBe(P.frage('Testen'));
    expect(erste.text).toBe(P.text.browser('Lokal'));
    expect(erste.gefahr).toBe(true);
    expect(erste.angaben?.map((a) => a.name)).toEqual(['Speicher', 'Ort', 'Umfang', 'Dazu']);
    expect(erste.angaben?.[1].wert).toBe(P.ortBrowser);
    expect(erste.angaben?.[2].wert).toMatch(/^2 Seiten, 1 Ordner, /);
    expect(erste.folgen?.dateien).toEqual(['Ordner', 'Ordner/Unter.md', 'Seite.md']);
    expect(zweite.folgen?.dateien).toContain('Spaet.md');
    expect(erste.hinweis).toBeUndefined();
    expect(zweite.hinweis).toBe(P.veraltet); // im Dialog, nicht als Meldung über seinen Knöpfen
    expect(meldungen.liste.map((m) => m.text)).toEqual([P.erledigt('Testen', 'Lokal')]);
    expect(await ablage.speicherbereiche()).toEqual([]);
    expect(opfs.pfade().filter((p) => !p.startsWith('bereiche-papierkorb/'))).toEqual(['bereiche/']); // nur der leere Oberordner
  });

  it('Abbrechen ändert nichts; Wiederherstellen und Leeren nur nach eigener Vorschau', async () => {
    const { ablage, speicher } = await lokalMit();
    const r = await ablage.speicherbereichAnlegen('Testen');
    if (!r.ok) throw new Error('anlegen');
    await r.wert.schreibeText('Seite.md', '# Seite');
    await r.wert.schreibeText('Ordner/Unter.md', 'x');
    antworten({ ja: false });
    expect(await bereichInPapierkorb(speicher, { id: r.wert.id, name: 'Testen' })).toBe(false);
    expect(await ablage.speicherbereiche()).toHaveLength(1);

    antworten({ ja: true });
    await bereichInPapierkorb(speicher, { id: r.wert.id, name: 'Testen' });
    const [korb] = await ablage.bereichePapierkorb();
    expect(await bereichWiederherstellen(speicher, korb)).toBe(true);
    expect(meldungen.liste.at(-1)?.text).toBe(P.wiederDa('Testen'));

    antworten({ ja: true });
    await bereichInPapierkorb(speicher, { id: r.wert.id, name: 'Testen' });
    const leeren = antworten({ ja: false });
    expect(await papierkorbLeeren(speicher, await ablage.bereichePapierkorb())).toBe(false);
    // Endgültig: Vorschau mit Umfang und allen Pfaden, die verloren gehen, je Bereich.
    expect(leeren[0]).toMatchObject({
      titel: P.leerenFrage(1),
      gefahr: true,
      abschnitte: [{ titel: 'Testen', eintraege: ['Ordner', 'Ordner/Unter.md', 'Seite.md'] }],
    });
    expect(leeren[0].angaben?.map((a) => a.name)).toEqual(['Speicher', 'Ort', 'Umfang']);
    expect(leeren[0].angaben?.[2].wert).toMatch(/^2 Seiten, 1 Ordner, /);
    expect(await ablage.bereichePapierkorb()).toHaveLength(1);
    antworten({ ja: true });
    expect(await papierkorbLeeren(speicher, await ablage.bereichePapierkorb())).toBe(true);
    expect(await ablage.bereichePapierkorb()).toEqual([]);
  });
});

describe('Bereich in den Papierkorb: Vorschau und Meldungen', () => {
  const folgen: BereichFolgen = {
    id: 'cloud:1',
    name: 'Notizen',
    ort: 'Apps/MarkdownCraft/Notizen',
    papierkorb: { art: 'cloud' },
    eintraege: [{ pfad: 'Seite.md', name: 'Seite.md', art: 'datei', fassung: { geaendert: 1, groesse: 1300 } }],
    mitgenommen: [{ pfad: 'Apps/Fotos/Seite.md', art: 'verweis' }, { pfad: 'Apps/MarkdownCraft/Notizen/Seite.srt', art: 'begleiter' }],
    verborgen: 2,
    stand: '7',
  };
  const cloud = { id: 'cloud', name: 'Cloud', symbol: '', ort: '', erreichbar: true } as SpeicherEintrag;

  it('Cloud: Text, Ort, Links anderer Apps und was MarkdownCraft nicht sehen darf', () => {
    const v = vorschauAus(cloud, folgen);
    expect(v.text).toContain('Papierkorb von Cloud');
    expect(v.angaben?.find((a) => a.name === 'Ort')?.wert).toBe('Apps/MarkdownCraft/Notizen');
    expect(v.abschnitte).toEqual([
      {
        titel: P.mitgenommen,
        symbol: 'fa-solid fa-link',
        eintraege: ['Apps/Fotos/Seite.md', P.begleiter('Apps/MarkdownCraft/Notizen/Seite.srt')],
        zusatz: P.verborgen(2),
      },
    ]);
    const nas = vorschauAus({ ...cloud, name: 'NAS' }, { ...folgen, papierkorb: { art: 'ordner', ort: '/srv/nas/.klartext/papierkorb' } });
    expect(nas.text).toBe(P.text.ordner('NAS', '/srv/nas/.klartext/papierkorb'));
  });

  it('andere Geräte: im Papierkorb oder von außen gelöscht, mit Ungesendetem', () => {
    expect(verschwundenText({ name: 'Notizen', imPapierkorb: true, ungesendet: 0 }, 'Cloud')).toBe(P.weg.papierkorb('Notizen', 'Cloud'));
    expect(verschwundenText({ name: 'Notizen', imPapierkorb: false, ungesendet: 3 }, 'NAS')).toBe(
      `${P.weg.aussen('Notizen', 'NAS')} 3 Änderungen bleiben in diesem Browser gesichert, bis der Bereich wieder da ist.`,
    );
  });

  it('die Bestätigung zeigt Angaben und weitere Listen', async () => {
    const ziel = document.createElement('div');
    document.body.append(ziel);
    const komponente = mount(Bestaetigung, { target: ziel, props: { anfrage: vorschauAus(cloud, folgen), antwort: () => undefined } });
    flushSync();
    const text = document.body.textContent ?? '';
    for (const teil of ['Speicher', 'Cloud', 'Apps/MarkdownCraft/Notizen', '1 Seite', P.mitgenommen, 'Apps/Fotos/Seite.md', P.verborgen(2), P.knopf]) {
      expect(text).toContain(teil);
    }
    await tick();
    unmount(komponente);
    ziel.remove();
  });
});
