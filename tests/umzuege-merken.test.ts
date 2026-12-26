/**
 * Umbenennen und Verschieben in der App hängen ihre Schritte an `.klartext/umzuege.json`, damit alte
 * Adressen auch nach einem Neustart ihre Seite finden.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { OrdnerArbeitsbereich, FAEHIGKEITEN_ORDNER } from '../src/ablage/gemeinsam';
import { ArbeitsbereichKern } from '../src/kern/arbeitsbereich.svelte';
import { EreignisBus, type KernEreignisse } from '../src/kern/ereignisse';
import { zuruecksetzen } from '../src/kern/einstellungen.svelte';
import { UMZUEGE_DATEI, umzuegeLesen } from '../src/kern/umzuege';
import { pfadNachUmzuegen } from '../src/oberflaeche/logik/pfade';
import { adressenAttrappe, attrappe } from './ablage-attrappe';

async function kernMit(dateien: Record<string, string>) {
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
  const kern = new ArbeitsbereichKern(new EreignisBus<KernEreignisse>());
  await kern.oeffnen(bereich);
  return { fs, kern };
}

beforeEach(() => {
  zuruecksetzen();
  localStorage.clear();
});

describe('gemerkte Umzüge', () => {
  it('Umbenennen und Verschieben hängen ihre Schritte an, alte Adressen folgen ihnen', async () => {
    const { fs, kern } = await kernMit({ 'Astrax.md': '', 'Astrax/Handelsrouten.md': 'Routen\n', 'Nebelreich.md': '' });
    expect((await kern.umbenennen('Astrax/Handelsrouten.md', 'Fernhandel')).ok).toBe(true);
    expect((await kern.verschieben('Astrax.md', 'Nebelreich.md')).ok).toBe(true);
    const liste = umzuegeLesen(fs.lesen(UMZUEGE_DATEI));
    expect(liste).toEqual([
      { alt: 'Astrax/Handelsrouten.md', neu: 'Astrax/Fernhandel.md' },
      { alt: 'Astrax.md', neu: 'Nebelreich/Astrax.md' },
      { alt: 'Astrax', neu: 'Nebelreich/Astrax', seiteMitDatei: true },
    ]);
    expect(await kern.gemerkteUmzuege()).toEqual(liste);
    expect(pfadNachUmzuegen('Astrax/Handelsrouten.md', liste)).toBe('Nebelreich/Astrax/Fernhandel.md');
    expect(kern.knoten('Nebelreich/Astrax/Fernhandel.md')).toBeDefined();
  });

  it('ohne Umzug bleibt die Datei weg, eine kaputte Datei zählt als leer', async () => {
    const { fs, kern } = await kernMit({ 'A.md': '', [UMZUEGE_DATEI]: 'kaputt' });
    expect(await kern.gemerkteUmzuege()).toEqual([]);
    expect((await kern.verschieben('A.md', null)).ok).toBe(true);
    expect(fs.lesen(UMZUEGE_DATEI)).toBe('kaputt');
    expect((await kern.umbenennen('A.md', 'B')).ok).toBe(true);
    expect(umzuegeLesen(fs.lesen(UMZUEGE_DATEI))).toEqual([{ alt: 'A.md', neu: 'B.md' }]);
  });
});
