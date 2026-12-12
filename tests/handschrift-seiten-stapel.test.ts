/**
 * Zurückblättern im Stapel kommt auf der letzten Seite des vorigen Blatts an (`seitenziel.ts`); öffnet das
 * Blatt nicht, verfällt das Ziel und gilt nicht beim nächsten Öffnen.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FAEHIGKEITEN_ORDNER, OrdnerArbeitsbereich } from '../src/ablage/gemeinsam';
import { blattSchreiben } from '../src/handschrift/format/svg';
import { neuesBlatt } from '../src/handschrift/modell';
import { arbeitsbereich } from '../src/kern/arbeitsbereich.svelte';
import { zuruecksetzen } from '../src/kern/einstellungen.svelte';
import { seitenzielNehmen } from '../src/oberflaeche/schreibseite/seitenziel';
import { adressenAttrappe, attrappe } from './ablage-attrappe';

const oeffnen = vi.hoisted(() => ({ seiteOeffnen: vi.fn(async (_pfad: string) => true) }));

vi.mock('../src/oberflaeche/dienste/aktionen', async (original) => ({
  ...(await original<typeof import('../src/oberflaeche/dienste/aktionen')>()),
  seiteOeffnen: oeffnen.seiteOeffnen,
}));

const dienst = await import('../src/oberflaeche/handschrift/dienst');

const ERSTES = 'Handschrift/Mappe/Erstes.handschrift.svg';
const ZWEITES = 'Handschrift/Mappe/Zweites.handschrift.svg';

beforeEach(async () => {
  zuruecksetzen();
  localStorage.clear();
  oeffnen.seiteOeffnen.mockReset();
  const text = blattSchreiben({ ...neuesBlatt(), hoehe: 2400 });
  const fs = await attrappe({ 'Start.md': '# Start\n', [ERSTES]: text, [ZWEITES]: text }).bereit();
  await arbeitsbereich.oeffnen(new OrdnerArbeitsbereich({
    id: `b-${Math.random()}`, name: 'Test', art: 'browser-speicher', wurzel: fs.wurzel, faehigkeiten: FAEHIGKEITEN_ORDNER,
    beobachter: null, uhr: () => fs.uhr.jetzt, adressen: adressenAttrappe(),
  }));
});

afterEach(() => {
  seitenzielNehmen('');
  arbeitsbereich.schliessen();
});

describe('Blättern im Stapel über die Blattgrenze', () => {
  it('zurück öffnet das vorige Blatt mit dem Ziel "letzte Seite", vor ohne Ziel', async () => {
    oeffnen.seiteOeffnen.mockImplementation(async () => true);
    await dienst.blaettern(ZWEITES, -1, 'letzte');
    expect(oeffnen.seiteOeffnen).toHaveBeenCalledWith(ERSTES);
    expect(seitenzielNehmen(ERSTES)).toBe('letzte');
    await dienst.blaettern(ERSTES, 1, 'erste');
    expect(oeffnen.seiteOeffnen).toHaveBeenLastCalledWith(ZWEITES);
    expect(seitenzielNehmen(ZWEITES)).toBeUndefined();
  });

  it('öffnet das Blatt nicht (abgebrochen oder Fehler), verfällt das Ziel', async () => {
    oeffnen.seiteOeffnen.mockImplementation(async () => false);
    await dienst.blaettern(ZWEITES, -1, 'letzte');
    expect(seitenzielNehmen(ERSTES)).toBeUndefined();
    oeffnen.seiteOeffnen.mockImplementation(async () => {
      throw new Error('kaputt');
    });
    await expect(dienst.blaettern(ZWEITES, -1, 'letzte')).rejects.toThrow('kaputt');
    expect(seitenzielNehmen(ERSTES)).toBeUndefined();
  });
});
