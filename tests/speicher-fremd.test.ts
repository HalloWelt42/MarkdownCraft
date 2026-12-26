/** Speicher einer anderen App (Buchseiten aus BücherFreunde) stehen in keiner Auswahl, öffnen aber über ihre Adresse. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { speicherRegister } from '../src/ablage/index';
import type { Ablage, SpeicherEintrag } from '../src/ablage/schnittstelle';
import { ablageVon } from '../src/oberflaeche/dienste/ablage';
import { speicherwahl } from '../src/oberflaeche/dienste/speicherwahl.svelte';

const eintrag = (id: string, fremd?: boolean): SpeicherEintrag => ({
  id, name: id, symbol: '', ort: '', erreichbar: true, ...(fremd ? { fremd } : {}),
  ablage: { art: 'zentral', zuletzt: async () => [], speicherbereiche: async () => [{ id: `${id}:1`, name: 'Eins' }] } as unknown as Ablage,
});

afterEach(() => vi.restoreAllMocks());

describe('Speicher einer anderen App', () => {
  it('fehlt in der Auswahl, die eigenen bleiben', async () => {
    vi.spyOn(speicherRegister, 'liste').mockReturnValue([eintrag('nas'), eintrag('buecherfreunde', true)]);
    await speicherwahl.laden();
    expect(speicherwahl.spalten.map((s) => s.eintrag.id)).toEqual(['nas']);
  });

  it('bleibt über seine Kennung erreichbar, damit "Ausfüllen" im Buch die Seite öffnet', () => {
    const buch = eintrag('buecherfreunde', true);
    vi.spyOn(speicherRegister, 'nach').mockReturnValue(buch);
    expect(ablageVon('buecherfreunde')).toBe(buch.ablage);
  });
});
