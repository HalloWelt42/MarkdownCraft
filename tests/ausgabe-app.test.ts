/**
 * Speichern in der App: Die Datei geht in Stücken an die App, nie als Ganzes in einer Nachricht. Abbrechen im
 * Speicherdialog liefert null, ein Fehler mitten drin verwirft die Zwischendatei und kommt beim Aufrufer an.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

const invoke = vi.hoisted(() => vi.fn());
vi.mock('@tauri-apps/api/core', () => ({ invoke }));

import { AUSGABE_GRENZEN, inAppSpeichern } from '../src/oberflaeche/dienste/ausgabe';

const STUECK = AUSGABE_GRENZEN.stueckBytes;

afterEach(() => {
  invoke.mockReset();
});

describe('Speichern in der App', () => {
  it('schickt die Datei in Stücken und schließt dann ab', async () => {
    const stuecke: Uint8Array[] = [];
    invoke.mockImplementation(async (befehl: string, daten: unknown, optionen?: unknown) => {
      if (befehl === 'export_beginnen') return 'k1';
      if (befehl === 'export_anhaengen') {
        expect(optionen).toEqual({ headers: { 'kt-kennung': 'k1' } });
        stuecke.push(daten as Uint8Array);
        return null;
      }
      if (befehl === 'export_abschliessen') return '/Ablage/Bericht.zip';
      throw new Error(befehl);
    });
    const inhalt = new Uint8Array(2 * STUECK + 5);
    for (let i = 0; i < inhalt.length; i += 4093) inhalt[i] = i % 251;
    const pfad = await inAppSpeichern(new File([inhalt], 'Bericht.zip', { type: 'application/zip' }), 'ZIP speichern');

    expect(pfad).toBe('/Ablage/Bericht.zip');
    expect(invoke.mock.calls[0]).toEqual(['export_beginnen', { name: 'Bericht.zip', titel: 'ZIP speichern' }]);
    expect(stuecke.map((s) => s.length)).toEqual([STUECK, STUECK, 5]);
    const zusammen = new Uint8Array(inhalt.length);
    stuecke.reduce((ab, s) => (zusammen.set(s, ab), ab + s.length), 0);
    expect(zusammen.every((byte, i) => byte === inhalt[i])).toBe(true);
    expect(invoke.mock.calls.at(-1)).toEqual(['export_abschliessen', { kennung: 'k1' }]);
  });

  it('eine leere Datei: beginnen und abschließen, kein Stück', async () => {
    invoke.mockImplementation(async (befehl: string) => (befehl === 'export_beginnen' ? 'k2' : befehl === 'export_abschliessen' ? '/Ablage/leer.png' : null));
    expect(await inAppSpeichern(new File([], 'leer.png'), 'PNG speichern')).toBe('/Ablage/leer.png');
    expect(invoke.mock.calls.map((c) => c[0])).toEqual(['export_beginnen', 'export_abschliessen']);
  });

  it('abgebrochen im Speicherdialog: null, sonst nichts', async () => {
    invoke.mockResolvedValue(null);
    expect(await inAppSpeichern(new File([new Uint8Array(10)], 'Bericht.pdf'), 'PDF speichern')).toBeNull();
    expect(invoke.mock.calls.map((c) => c[0])).toEqual(['export_beginnen']);
  });

  it('scheitert ein Stück, wird der Export verworfen und der Fehler kommt an', async () => {
    let n = 0;
    invoke.mockImplementation(async (befehl: string) => {
      if (befehl === 'export_beginnen') return 'k3';
      if (befehl === 'export_anhaengen' && ++n === 2) throw { art: 'ablage_voll' };
      return null;
    });
    await expect(inAppSpeichern(new File([new Uint8Array(3 * STUECK)], 'Gross.zip'), 'ZIP speichern')).rejects.toEqual({ art: 'ablage_voll' });
    expect(invoke.mock.calls.map((c) => c[0])).toEqual(['export_beginnen', 'export_anhaengen', 'export_anhaengen', 'export_verwerfen']);
    expect(invoke.mock.calls.at(-1)).toEqual(['export_verwerfen', { kennung: 'k3' }]);
  });
});
