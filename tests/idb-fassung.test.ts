/**
 * Fassungen der IndexedDB-Datenbanken: Ein älterer Bau öffnet eine schon höher gestellte Datenbank (Rückweg),
 * und ein Tab gibt seine Verbindung ab, wenn ein neuerer Bau höher stellen will, statt ihn aufzuhalten.
 */
import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { Datenbank } from '../src/ablage/idb';

const name = () => `fassung-${Math.random()}`;

describe('Datenbank-Fassung', () => {
  it('ein älterer Bau liest eine höher gestellte Datenbank', async () => {
    const n = name();
    const neu = new Datenbank(n, undefined, ['a', 'b'], 2);
    await neu.schreiben('a', 'k', 'wert');
    const alt = new Datenbank(n, undefined, ['a'], 1);
    expect(await alt.lesen('a', 'k')).toBe('wert');
  });

  it('ein offener Tab hält einen neueren Bau nicht auf und liest danach weiter', async () => {
    const n = name();
    const alt = new Datenbank(n, undefined, ['a'], 1);
    await alt.schreiben('a', 'k', 'eins');
    const neu = new Datenbank(n, undefined, ['a', 'b'], 2);
    await neu.schreiben('b', 'k', 'zwei');
    expect(await neu.lesen('b', 'k')).toBe('zwei');
    expect(await alt.lesen('a', 'k')).toBe('eins');
  });
});
