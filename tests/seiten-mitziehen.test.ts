/**
 * Was an einer Seite hängt, zieht beim Umbenennen und Verschieben mit und geht mit ihr in den Papierkorb,
 * auch die Seite ohne Text eines Ordners (`Ordner.md`). Öffnen liest erst und wechselt dann: Lässt sich eine Seite
 * nicht lesen, bleibt die offene stehen. Ein Heft öffnet nie als leere Textseite.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import type { RelPfad } from '../src/ablage/schnittstelle';
import { OrdnerArbeitsbereich, FAEHIGKEITEN_ORDNER } from '../src/ablage/gemeinsam';
import { ArbeitsbereichKern } from '../src/kern/arbeitsbereich.svelte';
import { DokumentKern } from '../src/kern/dokument.svelte';
import { EreignisBus, type KernEreignisse } from '../src/kern/ereignisse';
import { einstellungen, zuruecksetzen } from '../src/kern/einstellungen.svelte';
import { kuenftigeSeite, pfadNachHandlung, pfadNachUmzug, vonPfadBetroffen } from '../src/kern/seitenpfade';
import type { Knoten } from '../src/kern/vertrag';
import { adressenAttrappe, attrappe } from './ablage-attrappe';

async function mit(dateien: Record<string, string>) {
  const fs = await attrappe(dateien).bereit();
  const bereich = new OrdnerArbeitsbereich({
    id: `b-${Math.random()}`,
    name: 'Test',
    art: 'browser-speicher',
    wurzel: fs.wurzel,
    faehigkeiten: FAEHIGKEITEN_ORDNER,
    beobachter: null,
    uhr: () => fs.uhr.jetzt,
    adressen: adressenAttrappe(),
  });
  const bus = new EreignisBus<KernEreignisse>();
  const kern = new ArbeitsbereichKern(bus);
  await kern.oeffnen(bereich);
  const dok = new DokumentKern({ arbeitsbereich: kern, bus, adressen: adressenAttrappe() });
  return { fs, bereich, bus, kern, dok };
}

beforeEach(() => {
  zuruecksetzen();
  einstellungen.autoSpeichern.vorgabe.an = false;
  localStorage.clear();
});

describe('Seitenpfade (eine Wahrheit)', () => {
  it('ein Pfad zieht mit, wenn er selbst umzieht oder darunter liegt', () => {
    expect(pfadNachUmzug('A.md', { alt: 'A.md', neu: 'B.md' })).toBe('B.md');
    expect(pfadNachUmzug('A/Kind.md', { alt: 'A', neu: 'X/A' })).toBe('X/A/Kind.md');
    expect(pfadNachUmzug('AB.md', { alt: 'A', neu: 'B' })).toBeNull();
  });

  it('die Seite ohne Text eines Ordners zieht mit dem Ordner, die einer Datei gibt es nicht', () => {
    expect(kuenftigeSeite('Ordner')).toBe('Ordner.md');
    expect(pfadNachUmzug('Ordner.md', { alt: 'Ordner', neu: 'Archiv/Neu' })).toBe('Archiv/Neu.md');
    expect(pfadNachUmzug('A.md.md', { alt: 'A.md', neu: 'B.md' })).toBeNull();
    expect(pfadNachHandlung('Ordner.md', [{ alt: 'Andere.md', neu: 'X.md' }, { alt: 'Ordner', neu: 'Neu' }])).toBe('Neu.md');
    expect(pfadNachHandlung('Bleibt.md', [{ alt: 'Ordner', neu: 'Neu' }])).toBeNull();
  });

  it('hat die Seite eine eigene Datei, zieht sie nicht mit dem Ordner allein um (etwa wenn ihr eigener Umzug scheitert)', () => {
    const nurOrdner = { alt: 'Seite', neu: 'Neu', seiteMitDatei: true };
    expect(pfadNachUmzug('Seite.md', nurOrdner)).toBeNull();
    expect(pfadNachUmzug('Seite/Kind.md', nurOrdner)).toBe('Neu/Kind.md');
    expect(pfadNachHandlung('Seite.md', [nurOrdner])).toBeNull();
    expect(pfadNachHandlung('Seite.md', [{ alt: 'Seite.md', neu: 'Neu.md' }, nurOrdner])).toBe('Neu.md');
  });

  it('der Papierkorb eines Ordners trifft seine Seite ohne Text und alles darin, nichts daneben', () => {
    expect(vonPfadBetroffen('Ordner.md', 'Ordner')).toBe(true);
    expect(vonPfadBetroffen('Ordner/x.md', 'Ordner')).toBe(true);
    expect(vonPfadBetroffen('Ordnerweg.md', 'Ordner')).toBe(false);
    expect(vonPfadBetroffen('A.md.md', 'A.md')).toBe(false);
  });
});

describe('Dokument: erst lesen, dann wechseln', () => {
  it('lässt sich die neue Seite nicht lesen, bleibt die offene stehen, auch mit ungespeicherter Änderung', async () => {
    const { dok } = await mit({ 'A.md': 'Text A' });
    await dok.oeffnen('A.md');
    const r = await dok.oeffnen('Weg.md');
    expect(r.ok ? 'ok' : r.fehler.art).toBe('nicht_gefunden');
    expect(dok.zustand.aktuell).toMatchObject({ pfad: 'A.md', text: 'Text A', zustand: 'gespeichert' });
    dok.geaendert(() => 'Text A, geändert');
    const nochmal = await dok.oeffnen('Weg.md');
    expect(nochmal.ok).toBe(false);
    expect(dok.zustand.aktuell).toMatchObject({ pfad: 'A.md', zustand: 'ungespeichert' });
  });

  it('scheitert das Lesen am Netz, bleibt die offene Seite ebenso', async () => {
    const { dok, bereich } = await mit({ 'A.md': 'Text A', 'B.md': 'Text B' });
    await dok.oeffnen('A.md');
    const lesen = vi.spyOn(bereich, 'leseText').mockResolvedValueOnce({ ok: false, fehler: { art: 'unbekannt', pfad: 'B.md' } });
    const r = await dok.oeffnen('B.md');
    lesen.mockRestore();
    expect(r.ok).toBe(false);
    expect(dok.zustand.aktuell?.pfad).toBe('A.md');
    expect((await dok.oeffnen('B.md')).ok).toBe(true);
    expect(dok.zustand.aktuell?.text).toBe('Text B');
  });

  it('ein Heft ist keine Seite ohne Text: Es öffnet nicht als leere Textseite, die offene bleibt', async () => {
    const { dok, kern } = await mit({
      'A.md': 'Text A',
      'Handschrift/Heft/heft.json': '{"seiten":[]}',
      'Handschrift/Stapel/Blatt.handschrift.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>',
    });
    await dok.oeffnen('A.md');
    expect(kern.knoten('Handschrift/Heft.md')?.heft).toBe(true);
    expect((await dok.oeffnen('Handschrift/Heft.md')).ok).toBe(false);
    expect((await dok.oeffnen('Handschrift/Stapel.md')).ok).toBe(false);
    expect(dok.zustand.aktuell?.pfad).toBe('A.md');
  });
});

describe('Seite ohne Text eines Ordners (Ordner.md)', () => {
  it('Umbenennen des Ordners: offene Seite, Favorit, Zuletzt und Links ziehen mit', async () => {
    const { dok, kern, fs } = await mit({ 'Ordner/Kind.md': 'Kind', 'Start.md': '[Ordner](Ordner.md)' });
    await dok.oeffnen('Ordner.md');
    expect(dok.zustand.aktuell?.pfad).toBe('Ordner.md');
    kern.favorit('Ordner.md', true);
    const r = await kern.umbenennen('Ordner', 'Neu');
    expect(r.ok).toBe(true);
    expect(dok.zustand.aktuell?.pfad).toBe('Neu.md');
    expect(kern.zustand.favoriten).toEqual(['Neu.md']);
    // "Zuletzt" merkt die Seite ohne Text unter ihrem Knoten.
    expect(kern.zustand.zuletzt).toEqual(['Neu']);
    expect(fs.lesen('Start.md')).toBe('[Ordner](Neu.md)');
  });

  it('Papierkorb des Ordners: offene Seite, Favorit und Zuletzt gehen mit', async () => {
    const { dok, kern, bus } = await mit({ 'Ordner/Kind.md': 'Kind', 'Ordnerweg.md': '' });
    await dok.oeffnen('Ordner.md');
    kern.favorit('Ordner.md', true);
    kern.favorit('Ordnerweg.md', true);
    const entfernt: RelPfad[] = [];
    bus.an('entfernt', (d) => void entfernt.push(...d.pfade));
    expect((await kern.inPapierkorb('Ordner')).ok).toBe(true);
    expect(dok.zustand.aktuell).toBeNull();
    expect(kern.zustand.favoriten).toEqual(['Ordnerweg.md']);
    expect(kern.zustand.zuletzt).toEqual([]);
    expect(entfernt).toEqual(['Ordner']);
  });

  it('die Ereignisse nennen den Bereich (für Tabs, die gerade nicht gebunden sind)', async () => {
    const { kern, bus, bereich } = await mit({ 'A.md': '' });
    const gesehen: string[] = [];
    bus.an('verschoben', (d) => void gesehen.push(d.bereich.id));
    await kern.umbenennen('A.md', 'B');
    expect(gesehen).toEqual([bereich.id]);
  });

  it('der Baum gilt erst als gelesen, wenn die Liste da ist', async () => {
    const { kern, bereich } = await mit({ 'A.md': '' });
    expect(kern.zustand.baumGelesen).toBe(true);
    kern.schliessen();
    expect(kern.zustand.baumGelesen).toBe(false);
    const auflisten = vi.spyOn(bereich, 'auflisten').mockResolvedValue({ ok: false, fehler: { art: 'unbekannt' } });
    await kern.oeffnen(bereich);
    expect(kern.zustand.baumGelesen).toBe(false);
    auflisten.mockRestore();
  });
});

// ---------- Hülle: ein Heft als Favorit ----------

import { arbeitsbereich } from '../src/kern/arbeitsbereich.svelte';
import { dokumente } from '../src/kern/dokument.svelte';
import * as aktionen from '../src/oberflaeche/dienste/aktionen';
import { sitzung } from '../src/oberflaeche/zustand/sitzung.svelte';

describe('Hülle: Heft als Favorit', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    arbeitsbereich.zustand.bereich = null;
    sitzung.sonderansicht = null;
  });

  it('öffnet seine Ansicht statt einer leeren Seite', async () => {
    const heft: Knoten = { id: 'Handschrift/Heft', art: 'seite', titel: 'Heft', kinder: [], ordner: 'Handschrift/Heft', heft: true };
    arbeitsbereich.zustand.bereich = { id: 'h', name: 'h', faehigkeiten: { ordner: true, schreiben: true } } as unknown as NonNullable<typeof arbeitsbereich.zustand.bereich>;
    vi.spyOn(arbeitsbereich, 'knoten').mockImplementation((p: RelPfad) => (p === 'Handschrift/Heft.md' || p === 'Handschrift/Heft' ? heft : undefined));
    const oeffnen = vi.spyOn(dokumente, 'oeffnen');
    expect(await aktionen.seiteOeffnen('Handschrift/Heft.md')).toBe(true);
    expect(oeffnen).not.toHaveBeenCalled();
    expect(sitzung.sonderansicht).toMatchObject({ art: 'handschrift', pfad: 'Heft' });
  });
});
