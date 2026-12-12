import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OrdnerArbeitsbereich, FAEHIGKEITEN_ORDNER } from '../src/ablage/gemeinsam';
import { ArbeitsbereichKern } from '../src/kern/arbeitsbereich.svelte';
import { DokumentKern, DOKUMENT_VORGABEN } from '../src/kern/dokument.svelte';
import { EreignisBus, type KernEreignisse } from '../src/kern/ereignisse';
import { einstellungen, zuruecksetzen } from '../src/kern/einstellungen.svelte';
import { adressenAttrappe, attrappe, AttrappenDatei } from './ablage-attrappe';

async function dokumentMit(dateien: Record<string, string>) {
  const fs = await attrappe(dateien).bereit();
  const bereich = new OrdnerArbeitsbereich({
    id: 'd',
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
  return { fs, bereich, kern, dok };
}

beforeEach(() => {
  zuruecksetzen();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('Dokument: Speichern spätestens nach 10 s', () => {
  it('schreibt auch beim Tippen ohne Pause spätestens 10 s nach der ersten ungespeicherten Änderung', async () => {
    const { fs, bereich, dok } = await dokumentMit({ 'a.md': 'Anfang\n' });
    await dok.oeffnen('a.md');
    bereich.schliessen();
    const datei = fs.finden('a.md') as AttrappenDatei;
    const vorher = datei.schreibvorgaenge;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    einstellungen.autoSpeichern.vorgabe.nachMs = 800;
    let text = 'Anfang\n';
    // Alle 500 ms ein Zeichen: die Tipp-Pause von 800 ms kommt nie.
    for (let ms = 0; ms < DOKUMENT_VORGABEN.spaetestensNachMs - 500; ms += 500) {
      text += 'x';
      dok.geaendert(() => text);
      await vi.advanceTimersByTimeAsync(500);
      expect(datei.schreibvorgaenge).toBe(vorher);
    }
    text += 'x';
    dok.geaendert(() => text);
    await vi.advanceTimersByTimeAsync(600);
    expect(datei.schreibvorgaenge).toBe(vorher + 1);
    expect(fs.lesen('a.md')).toBe(text);
    // Danach beginnt die Frist neu.
    text += 'y';
    dok.geaendert(() => text);
    await vi.advanceTimersByTimeAsync(500);
    expect(datei.schreibvorgaenge).toBe(vorher + 1);
    await vi.advanceTimersByTimeAsync(400);
    expect(datei.schreibvorgaenge).toBe(vorher + 2);
  });

  it('lokale Ablagen bekommen den Basistext und zeigen weiter Konflikte', async () => {
    const { fs, dok } = await dokumentMit({ 'a.md': 'eins\n' });
    await dok.oeffnen('a.md');
    expect(dok.zustand.wartet).toBe(false);
    await fs.schreiben('a.md', 'fremd\n');
    dok.geaendert(() => 'eigen\n');
    await dok.jetztSpeichern();
    expect(dok.zustand.aktuell?.zustand).toBe('konflikt');
  });
});
