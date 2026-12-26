/**
 * Texte zentraler Bereiche vorhalten: die zuletzt geöffneten Bereiche, nur Texte, neueste zuerst, mit Grenze;
 * Unverändertes wird nicht noch einmal geholt; ohne Verbindung endet der Durchgang. Zuletzt geöffnete Seiten kommen vor
 * allen anderen (Stufe 7).
 */
import { describe, expect, it } from 'vitest';
import { Bereithalter } from '../src/ablage/zentral-bereithalten';
import { SyncDienst, type DienstEintrag } from '../src/ablage/zentral-dienst';
import { istTextDatei } from '../src/ablage/zentral';
import { arbeitsspeicherZwischenspeicher, dateiSchluessel } from '../src/ablage/zentral-zwischenspeicher';
import { ZULETZT_VORGABEN } from '../src/ablage/zuletzt';

const json = (wert: unknown, status = 200) => new Response(JSON.stringify(wert), { status, headers: { 'Content-Type': 'application/json' } });

const datei = (pfad: string, groesse: number, geaendert: number, fassung = `f-${pfad}`): DienstEintrag => ({ pfad, name: pfad, art: 'datei', groesse, geaendert, fassung });

function aufbau(
  baeume: Record<string, DienstEintrag[]>,
  o: { grenze?: number; bereiche?: number; netz?: () => boolean; weg?: string[] } = {},
) {
  const geholt: string[] = [];
  const abrufen: typeof fetch = async (eingabe) => {
    if (o.netz && !o.netz()) throw new TypeError('weg');
    const url = new URL(String(eingabe));
    if (url.pathname.endsWith('/bereiche')) {
      return json(Object.keys(baeume).filter((id) => !o.weg?.includes(id)).map((id) => ({ id, speicher: 'nas', name: id, fassung: 1 })));
    }
    const bereich = decodeURIComponent(url.pathname.split('/')[4]);
    if (url.pathname.endsWith('/baum')) return json(baeume[bereich] ?? []);
    const pfad = url.searchParams.get('pfad') ?? '';
    geholt.push(`${bereich}/${pfad}`);
    const e = baeume[bereich]?.find((x) => x.pfad === pfad);
    return new Response(`Text ${pfad}`, { headers: { 'X-Klartext-Fassung': e?.fassung ?? 'x', 'Content-Type': 'text/markdown' } });
  };
  const speicher = arbeitsspeicherZwischenspeicher();
  const dienst = new SyncDienst({ schnittstelle: 'http://d/api/v1', geraet: 'g', abrufen });
  const halter = new Bereithalter({
    dienst,
    speicher,
    grenzen: () => ({ bereiche: o.bereiche ?? 3, texteBytes: o.grenze ?? 1000 }),
    istText: istTextDatei,
    uhr: () => 42,
    gleichzeitig: 1,
    ruheMs: 5,
  });
  return { halter, speicher, geholt };
}

describe('Bereithalter', () => {
  it('holt Baum und alle Texte, keine Bilder, und merkt den Stand', async () => {
    const { halter, speicher, geholt } = aufbau({ 'nas:1': [datei('a.md', 10, 1), datei('b.txt', 10, 2), datei('bild.png', 500, 3)] });
    expect(await halter.bereithalten('nas:1')).toEqual({ bereich: 'nas:1', zeit: 42, dateien: 2, bytes: 20, ausgelassen: 0 });
    expect(geholt.sort()).toEqual(['nas:1/a.md', 'nas:1/b.txt']);
    expect((await speicher.stand.lesen(dateiSchluessel('nas:1', 'a.md')))?.text).toBe('Text a.md');
    expect((await speicher.baeume.lesen('nas:1'))?.eintraege).toHaveLength(3);
    expect(await halter.stand('nas:1')).toMatchObject({ dateien: 2 });
  });

  it('die neuesten zuerst bis zur Grenze; der Rest zählt als ausgelassen', async () => {
    const { halter, geholt } = aufbau({ 'nas:1': [datei('alt.md', 60, 1), datei('neu.md', 60, 3), datei('mittel.md', 30, 2)] }, { grenze: 100 });
    expect(await halter.bereithalten('nas:1')).toMatchObject({ dateien: 2, bytes: 90, ausgelassen: 1 });
    expect(geholt).toEqual(['nas:1/neu.md', 'nas:1/mittel.md']);
  });

  it('ein sehr großes Protokoll verdrängt keine Seiten, auch nicht zuletzt geöffnet', async () => {
    const MB = 1024 * 1024;
    const { halter, speicher, geholt } = aufbau({ 'nas:1': [datei('Protokoll.txt', 45 * MB, 9), datei('a.md', 4 * MB, 1), datei('b.md', 4 * MB, 2)] }, { grenze: 50 * MB });
    await speicher.zuletzt.eintragen({ id: 'nas:1', name: 'Eins', art: 'zentral' });
    await speicher.zuletzt.merkeSeite('nas:1', 'Protokoll.txt');
    expect(await halter.bereithalten('nas:1')).toMatchObject({ dateien: 2, ausgelassen: 1 });
    expect(geholt).toEqual(['nas:1/b.md', 'nas:1/a.md']);
  });

  it('was schon in derselben Fassung im Gerät liegt, wird nicht noch einmal geholt', async () => {
    const { halter, speicher, geholt } = aufbau({ 'nas:1': [datei('a.md', 5, 1, 'f9')] });
    await speicher.stand.schreiben(dateiSchluessel('nas:1', 'a.md'), { bereich: 'nas:1', pfad: 'a.md', etag: 'f9', text: 'schon da', groesse: 8 });
    expect(await halter.bereithalten('nas:1')).toMatchObject({ dateien: 1 });
    expect(geholt).toEqual([]);
  });

  it('hält nur die zuletzt geöffneten zentralen Bereiche vor (Zahl einstellbar)', async () => {
    const baeume = { 'nas:1': [datei('a.md', 1, 1)], 'nas:2': [datei('b.md', 1, 1)], 'nas:3': [datei('c.md', 1, 1)] };
    const { halter, speicher, geholt } = aufbau(baeume, { bereiche: 2 });
    let t = 0;
    for (const id of ['nas:1', 'nas:2', 'nas:3']) {
      await speicher.zuletzt.eintragen({ id, name: id, art: 'zentral' });
      await new Promise((ok) => setTimeout(ok, 2 + t++));
    }
    await halter.anstossen();
    expect(geholt.sort()).toEqual(['nas:2/b.md', 'nas:3/c.md']);
  });

  it('fragt keinen Bereich ab, der im Papierkorb liegt; er bleibt im Verlauf und zählt nicht zur Grenze', async () => {
    const baeume = { 'nas:1': [datei('a.md', 1, 1)], 'nas:2': [datei('b.md', 1, 1)], 'nas:3': [datei('c.md', 1, 1)] };
    const { halter, speicher, geholt } = aufbau(baeume, { bereiche: 2, weg: ['nas:3'] });
    let t = 0;
    for (const id of ['nas:1', 'nas:2', 'nas:3']) {
      await speicher.zuletzt.eintragen({ id, name: id, art: 'zentral' });
      await new Promise((ok) => setTimeout(ok, 2 + t++));
    }
    await halter.anstossen();
    expect(geholt.sort()).toEqual(['nas:1/a.md', 'nas:2/b.md']);
    expect((await speicher.zuletzt.alle()).map((z) => z.id)).toContain('nas:3');
  });

  it('ohne Verbindung endet der Durchgang ohne Fehler', async () => {
    let netz = true;
    const { halter, speicher } = aufbau({ 'nas:1': [datei('a.md', 1, 1)] }, { netz: () => netz });
    netz = false;
    expect(await halter.bereithalten('nas:1')).toBeNull();
    expect(await speicher.bereit.lesen('nas:1')).toBeUndefined();
  });

  it('zuletzt geöffnete Seiten zuerst, auch ältere und große Notizen; dann die neuesten bis zur Grenze', async () => {
    const baum = [datei('neu.md', 40, 9), datei('Notiz.handschrift.svg', 60, 1), datei('mittel.md', 40, 5), datei('Heft/heft.json', 1, 2)];
    const { halter, speicher, geholt } = aufbau({ 'nas:1': baum }, { grenze: 105 });
    await speicher.zuletzt.eintragen({ id: 'nas:1', name: 'Eins', art: 'zentral' });
    await speicher.zuletzt.merkeSeite('nas:1', 'Heft/heft.json');
    await speicher.zuletzt.merkeSeite('nas:1', 'Notiz.handschrift.svg');
    expect(await halter.bereithalten('nas:1')).toMatchObject({ dateien: 3, bytes: 101, ausgelassen: 1 });
    expect(geholt).toEqual(['nas:1/Notiz.handschrift.svg', 'nas:1/Heft/heft.json', 'nas:1/neu.md']);
  });
});

describe('Nachholen, was ein anderes Gerät ändert', () => {
  it('holt den Bereich nach kurzer Ruhe einmal nach, auch bei mehreren Änderungen hintereinander', async () => {
    const baum = { 'nas:1': [datei('a.md', 1, 1)] };
    const { halter, speicher, geholt } = aufbau(baum);
    await speicher.zuletzt.eintragen({ id: 'nas:1', name: 'Eins', art: 'zentral' });
    halter.nachAenderung('nas:1');
    baum['nas:1'].push(datei('Neu.handschrift.svg', 1, 2));
    halter.nachAenderung('nas:1');
    await new Promise((ok) => setTimeout(ok, 60));
    expect(geholt).toEqual(['nas:1/Neu.handschrift.svg', 'nas:1/a.md']);
    expect((await speicher.stand.lesen(dateiSchluessel('nas:1', 'Neu.handschrift.svg')))?.text).toBe('Text Neu.handschrift.svg');
  });

  it('nur Bereiche, die das Gerät vorhält; nach dem Abbrechen nichts mehr', async () => {
    const { halter, speicher, geholt } = aufbau({ 'nas:1': [datei('a.md', 1, 1)], 'nas:2': [datei('b.md', 1, 1)] }, { bereiche: 1 });
    await speicher.zuletzt.eintragen({ id: 'nas:2', name: 'Zwei', art: 'zentral' });
    halter.nachAenderung('nas:1');
    await new Promise((ok) => setTimeout(ok, 30));
    expect(geholt).toEqual([]);
    halter.nachAenderung('nas:2');
    halter.abbrechen();
    await new Promise((ok) => setTimeout(ok, 30));
    expect(geholt).toEqual([]);
  });
});

describe('Zuletzt geöffnete Seiten eines Bereichs', () => {
  it('die neueste vorn, jede einmal, höchstens so viele wie vorgegeben; Eintragen behält sie', async () => {
    const { zuletzt } = arbeitsspeicherZwischenspeicher();
    await zuletzt.eintragen({ id: 'nas:1', name: 'Eins', art: 'zentral' });
    for (const seite of ['a.md', 'b.md', 'a.md']) await zuletzt.merkeSeite('nas:1', seite);
    expect((await zuletzt.lesen('nas:1'))?.benutzt).toEqual(['a.md', 'b.md']);
    await zuletzt.merkeSeite('nas:1', undefined);
    expect(await zuletzt.lesen('nas:1')).toMatchObject({ seite: undefined, benutzt: ['a.md', 'b.md'] });
    for (let i = 0; i < ZULETZT_VORGABEN.seiten + 5; i++) await zuletzt.merkeSeite('nas:1', `s${i}.md`);
    await zuletzt.eintragen({ id: 'nas:1', name: 'Eins', art: 'zentral' });
    const benutzt = (await zuletzt.lesen('nas:1'))?.benutzt ?? [];
    expect(benutzt).toHaveLength(ZULETZT_VORGABEN.seiten);
    expect(benutzt[0]).toBe(`s${ZULETZT_VORGABEN.seiten + 4}.md`);
  });
});
