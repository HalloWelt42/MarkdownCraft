/**
 *, Gegenprüfung nach dem Zusammenführen: Die Meldung zu einem Zusammenstoß steht eine Weile. Wird in der Zeit
 * ein anderer Bereich geöffnet, gilt ihre Wahl weiter dem Bereich, in dem der Zusammenstoß war, statt still nichts zu tun.
 */
import { flushSync } from 'svelte';
import { afterEach, describe, expect, it } from 'vitest';
import { FAEHIGKEITEN_ORDNER, OrdnerArbeitsbereich } from '../src/ablage/gemeinsam';
import type { UmbauAnzeige, UmbauMeldung, WartenderUmbau } from '../src/ablage/ausgang-anzeige';
import { arbeitsbereich } from '../src/kern/arbeitsbereich.svelte';
import { umbautenAnschliessen } from '../src/oberflaeche/dienste/umbauten.svelte';
import { meldungen } from '../src/oberflaeche/zustand/meldungen.svelte';
import { adressenAttrappe, attrappe } from './ablage-attrappe';

afterEach(() => {
  arbeitsbereich.schliessen();
  meldungen.liste.splice(0);
});

/** Ordner-Bereich, der wie die Ablage "zentral" Umbauten zeigt und Wahlen mitschreibt. */
async function bereichMitUmbauten(id: string) {
  const fs = await attrappe({ 'a.md': '# A\n' }).bereit();
  const bereich = new OrdnerArbeitsbereich({ id, name: id, art: 'browser-ordner', wurzel: fs.wurzel, faehigkeiten: FAEHIGKEITEN_ORDNER, beobachter: null, adressen: adressenAttrappe() });
  const gewaehlt: [string, string][] = [];
  const melder = new Set<(m: UmbauMeldung) => void>();
  const anzeige: UmbauAnzeige = {
    umbauten: () => [],
    beiUmbau: (r) => (melder.add(r), () => melder.delete(r)),
    waehlen: async (vorgang, wahl) => (gewaehlt.push([vorgang, wahl]), { ok: true, wert: undefined }),
    wartetAufWahl: () => false,
  };
  return { bereich: Object.assign(bereich, anzeige), gewaehlt, melden: (m: UmbauMeldung) => melder.forEach((r) => r(m)) };
}

describe('Meldung zu einem Zusammenstoß', () => {
  it('die Wahl gilt dem Bereich des Zusammenstoßes, auch nach einem Wechsel', async () => {
    const abbauen = umbautenAnschliessen();
    try {
      const a = await bereichMitUmbauten('a');
      const b = await bereichMitUmbauten('b');
      await arbeitsbereich.oeffnen(a.bereich);
      flushSync();
      const u: WartenderUmbau = { vorgang: { id: 'v1', art: 'umbenennen', titel: 'Notiz', ziel: 'Liste' }, zusammenstoss: { art: 'abgelehnt', pfad: 'Notiz.md', fehler: 'ablage_voll' }, wahlen: ['wiederholen'] };
      a.melden({ art: 'zusammenstoss', umbau: u });
      const meldung = meldungen.liste.at(-1);
      expect(meldung?.aktionen?.length).toBe(1);
      await arbeitsbereich.oeffnen(b.bereich);
      flushSync();
      meldung!.aktionen![0].ausfuehren();
      await new Promise((r) => setTimeout(r, 0));
      expect(a.gewaehlt).toEqual([['v1', 'wiederholen']]);
      expect(b.gewaehlt).toEqual([]);
    } finally {
      abbauen();
    }
  });
});
