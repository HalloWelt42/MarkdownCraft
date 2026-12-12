/**
 *, Gegenprüfung Stufe 6 (Handschrift-Block in Textseiten): Der Rückweg von der Notiz zur Textseite ("Fertig")
 * folgt Umbenennen und Verschieben der Textseite und der Notiz, solange die Notiz offen ist.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { FAEHIGKEITEN_ORDNER, OrdnerArbeitsbereich } from '../src/ablage/gemeinsam';
import { blattSchreiben } from '../src/handschrift/format/svg';
import { neuesBlatt } from '../src/handschrift/modell';
import { arbeitsbereich } from '../src/kern/arbeitsbereich.svelte';
import { dokumente } from '../src/kern/dokument.svelte';
import { rueckwegMitziehen } from '../src/oberflaeche/dienste/handschrift-block';
import { sitzung } from '../src/oberflaeche/zustand/sitzung.svelte';
import { adressenAttrappe, attrappe } from './ablage-attrappe';

const BESTAND = {
  'Projekt.md': '# Projekt\n\n![Skizze](assets/Skizze.handschrift.svg "width=60")\n',
  'assets/Skizze.handschrift.svg': blattSchreiben(neuesBlatt()),
  'Ziel.md': '# Ziel\n',
  'Handschrift/Besprechung.handschrift.svg': blattSchreiben(neuesBlatt()),
};

async function oeffnen() {
  const fs = await attrappe(BESTAND).bereit();
  const bereich = new OrdnerArbeitsbereich({
    id: `b-${Math.random()}`, name: 'Test', art: 'browser-speicher', wurzel: fs.wurzel, faehigkeiten: FAEHIGKEITEN_ORDNER,
    beobachter: null, uhr: () => fs.uhr.jetzt, adressen: adressenAttrappe(),
  });
  await arbeitsbereich.oeffnen(bereich);
  return fs;
}

describe('Rückweg zur Textseite bei Umbenennen und Verschieben', () => {
  let abmelden: () => void = () => {};
  afterEach(() => {
    abmelden();
    sitzung.rueckkehr = null;
    dokumente.verwerfen();
    arbeitsbereich.schliessen();
  });

  it('Textseite umbenannt und verschoben, während die Notiz offen ist: "Fertig" führt zur Seite unter ihrem neuen Pfad', async () => {
    // Vorher zeigte der Rückweg auf die alte Datei; "Fertig" meldete nur, dass die Seite fehlt.
    await oeffnen();
    abmelden = rueckwegMitziehen();
    sitzung.rueckkehr = { von: 'Projekt.md', zu: 'assets/Skizze.handschrift.svg', titel: 'Projekt', rollen: 120 };
    expect((await arbeitsbereich.umbenennen('Projekt.md', 'Plan')).ok).toBe(true);
    expect(sitzung.rueckkehr).toEqual({ von: 'Plan.md', zu: 'assets/Skizze.handschrift.svg', titel: 'Plan', rollen: 120 });
    expect((await arbeitsbereich.verschieben('Plan.md', 'Ziel.md')).ok).toBe(true);
    expect(sitzung.rueckkehr?.von).toBe('Ziel/Plan.md');
  });

  it('die offene Notiz umbenannt: der Rückweg bleibt (sonst verschwände "Fertig")', async () => {
    await oeffnen();
    abmelden = rueckwegMitziehen();
    sitzung.rueckkehr = { von: 'Projekt.md', zu: 'Handschrift/Besprechung.handschrift.svg', titel: 'Projekt', rollen: 0 };
    expect((await arbeitsbereich.umbenennen('Handschrift/Besprechung.handschrift.svg', 'Entwurf')).ok).toBe(true);
    expect(sitzung.rueckkehr?.zu).toBe('Handschrift/Entwurf.handschrift.svg');
    expect(sitzung.rueckkehr?.von).toBe('Projekt.md');
  });

  it('ohne Rückweg oder fremde Umzüge: nichts ändert sich', async () => {
    await oeffnen();
    abmelden = rueckwegMitziehen();
    expect((await arbeitsbereich.umbenennen('Projekt.md', 'Plan')).ok).toBe(true);
    expect(sitzung.rueckkehr).toBeNull();
    const weg = { von: 'Plan.md', zu: 'assets/Skizze.handschrift.svg', titel: 'Plan', rollen: 0 };
    sitzung.rueckkehr = weg;
    expect((await arbeitsbereich.umbenennen('Ziel.md', 'Anders')).ok).toBe(true);
    expect(sitzung.rueckkehr).toBe(weg);
  });
});
