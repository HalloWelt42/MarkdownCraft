/**
 * Plan zum Umbenennen und Verschieben, in App und Sync-Dienst gleich. Die Fälle stehen in
 * dienst/tests/gleich_umbau.json (auch dienst/tests/test_umbau.py); ein Pfad mit `/` am Ende ist ein leerer Ordner.
 */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { OrdnerArbeitsbereich, FAEHIGKEITEN_ORDNER } from '../src/ablage/gemeinsam';
import { ArbeitsbereichKern } from '../src/kern/arbeitsbereich.svelte';
import { EreignisBus, type KernEreignisse } from '../src/kern/ereignisse';
import { einstellungen, zuruecksetzen } from '../src/kern/einstellungen.svelte';
import { adressenAttrappe, attrappe } from './ablage-attrappe';

interface Fall {
  stand: string;
  art: 'umbenennen' | 'verschieben';
  kennung: string;
  titel?: string;
  eltern?: string | null;
  erwartet: Record<string, unknown>;
}

const probe = JSON.parse(readFileSync('dienst/tests/gleich_umbau.json', 'utf-8')) as {
  staende: Record<string, { regel: string; dateien: Record<string, string> }>;
  faelle: Fall[];
};

beforeEach(() => {
  zuruecksetzen();
  localStorage.clear();
});

async function kernMit(dateien: Record<string, string>) {
  const echte = Object.fromEntries(Object.entries(dateien).filter(([p]) => !p.endsWith('/')));
  const fs = await attrappe(echte).bereit();
  for (const p of Object.keys(dateien)) if (p.endsWith('/')) await fs.ordner(p.slice(0, -1));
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
  const kern = new ArbeitsbereichKern(new EreignisBus<KernEreignisse>());
  await kern.oeffnen(bereich);
  return kern;
}

describe('gemeinsame Probe Umzugsplan', () => {
  it.each(probe.faelle)('$stand $art $kennung', async (fall) => {
    const stand = probe.staende[fall.stand];
    einstellungen.anhangOrdner = stand.regel;
    // Die Pläne sind privat im Kern; die Probe prüft genau sie, nicht die Ausführung.
    const kern = (await kernMit(stand.dateien)) as unknown as {
      planUmbenennen(id: string, titel: string): PlanErgebnis;
      planVerschieben(id: string, eltern: string | null): PlanErgebnis;
    };
    const r = fall.art === 'umbenennen' ? kern.planUmbenennen(fall.kennung, fall.titel ?? '') : kern.planVerschieben(fall.kennung, fall.eltern ?? null);
    if (!r.ok) {
      expect({ fehler: r.fehler.art }).toEqual(fall.erwartet);
      return;
    }
    const p = r.wert;
    expect({
      schritte: p.schritte.map((s) => ({ alt: s.alt, neu: s.neu, seite_mit_datei: !!s.seiteMitDatei })),
      anlegen: p.anlegen,
      ziel: p.ziel,
      ziel_ordner: p.zielOrdner,
      ziel_name: p.zielName,
      herkunft: p.herkunft ?? null,
      titel: p.titel ? [p.titel.pfad, p.titel.titel] : null,
    }).toEqual(fall.erwartet);
  });
});

type PlanErgebnis =
  | { ok: false; fehler: { art: string } }
  | {
      ok: true;
      wert: {
        schritte: { alt: string; neu: string; seiteMitDatei?: boolean }[];
        anlegen: string[];
        ziel: string;
        zielOrdner: string;
        zielName: string;
        herkunft?: string;
        titel?: { pfad: string; titel: string };
      };
    };
