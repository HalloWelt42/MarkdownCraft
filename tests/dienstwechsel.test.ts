/**
 * Folgen, wenn eine andere Adresse des Sync-Dienstes gilt. Ein offener Bereich des vorigen Dienstes schließt
 * ohne Rückfrage, Ungespeichertes geht vorher in seinen Ausgang (hier in den Bereich, der ihn nachbildet), auch bei
 * ausgeschaltetem automatischem Speichern. Lässt sich etwas nicht speichern, bleibt der Bereich offen, nichts wird
 * verworfen, und eine Meldung sagt es. Was bei einer anderen Adresse wartet, nennt beim Wechsel und beim Start dieselbe
 * Meldung.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FAEHIGKEITEN_ORDNER, OrdnerArbeitsbereich } from '../src/ablage/gemeinsam';
import { schlecht, type Ergebnis, type Fassung } from '../src/ablage/schnittstelle';
import type { DienstWechsel } from '../src/ablage/register';
import { arbeitsbereich } from '../src/kern/arbeitsbereich.svelte';
import { dokumente } from '../src/kern/dokument.svelte';
import { einstellungen, zuruecksetzen } from '../src/kern/einstellungen.svelte';
import { dienstwechselFolgen, wartendBeiAnderenMelden } from '../src/oberflaeche/dienste/dienstwechsel';
import { dialoge } from '../src/oberflaeche/zustand/dialoge.svelte';
import { meldungen, meldungSchliessen } from '../src/oberflaeche/zustand/meldungen.svelte';
import { T } from '../src/texte/huelle';
import { adressenAttrappe, attrappe } from './ablage-attrappe';

const wartend = vi.hoisted(() => ({ liste: [] as { schluessel: string; wartend: number }[] }));
vi.mock('../src/ablage/index', async (original) => ({
  ...(await original<typeof import('../src/ablage/index')>()),
  wartendBeiAnderenAdressen: async () => wartend.liste,
}));

const ALT = 'https://alt.example/api/v1';
const NEU = 'https://neu.example/api/v1';

/** Wechsel von `ALT` zu `NEU`, bei dem `anzahl` Änderungen für `ALT` warten (gezählt erst beim Abfragen). */
function wechsel(anzahl: () => number): DienstWechsel {
  return { vorher: { schluessel: ALT, wartend: anzahl }, jetzt: NEU };
}

/** Ein Bereich des vorigen Dienstes; `schreiben` ersetzt das Schreiben (etwa ein Fehler). */
async function zentralOffen(dateien: Record<string, string>, schreiben?: () => Promise<Ergebnis<Fassung>>) {
  const fs = await attrappe(dateien).bereit();
  const bereich = new OrdnerArbeitsbereich({
    id: `z-${Math.random()}`, name: 'Reise', art: 'zentral', wurzel: fs.wurzel, faehigkeiten: FAEHIGKEITEN_ORDNER,
    beobachter: null, uhr: () => fs.uhr.jetzt, adressen: adressenAttrappe(),
  });
  if (schreiben) bereich.schreibeText = schreiben;
  await arbeitsbereich.oeffnen(bereich);
  const offen = await dokumente.oeffnen('Plan.md');
  if (!offen.ok) throw new Error('Plan.md öffnet nicht');
  return { fs, bereich };
}

/** Jeder Dialog, der aufgeht, wird notiert und abgelehnt (Abbrechen), damit der Test nicht hängen bleibt. */
function dialogeNotieren(): { gesehen: string[]; ende(): void } {
  const gesehen: string[] = [];
  const uhr = setInterval(() => {
    const offen = dialoge.offen;
    if (!offen) return;
    gesehen.push(offen.art === 'bestaetigen' ? `bestaetigen: ${offen.anfrage.knopf}` : offen.art);
    if (offen.art === 'ungesichert') offen.antwort('abbrechen');
    else if (offen.art === 'bestaetigen') offen.antwort(false);
    dialoge.offen = null;
  }, 1);
  return { gesehen, ende: () => clearInterval(uhr) };
}

const texte = () => meldungen.liste.map((m) => m.text);

beforeEach(() => {
  zuruecksetzen();
  einstellungen.autoSpeichern.vorgabe.nachMs = 5;
  localStorage.clear();
  wartend.liste = [];
});

afterEach(() => {
  dokumente.verwerfen();
  arbeitsbereich.schliessen();
  dialoge.offen = null;
  for (const m of [...meldungen.liste]) meldungSchliessen(m.id);
});

describe('Wechsel zu einem anderen Sync-Dienst mit offenem Bereich', () => {
  it('ohne automatisches Speichern geht Ungespeichertes ohne Rückfrage in den Ausgang der alten Adresse, dann Startseite', async () => {
    einstellungen.autoSpeichern.vorgabe.an = false;
    const { fs } = await zentralOffen({ 'Plan.md': 'Eins\n' });
    dokumente.geaendert(() => 'Eins\nZwei\n');
    expect(dokumente.hatUngespeichertes()).toBe(true);

    const dialog = dialogeNotieren();
    let geschrieben = '';
    await dienstwechselFolgen(wechsel(() => ((geschrieben = fs.lesen('Plan.md') ?? ''), 1))).finally(dialog.ende);

    expect(dialog.gesehen, 'keine Rückfrage, kein "Verwerfen und schließen"').toEqual([]);
    expect(fs.lesen('Plan.md')).toBe('Eins\nZwei\n');
    expect(geschrieben, 'gezählt wird erst, wenn der Text im Ausgang liegt').toBe('Eins\nZwei\n');
    expect(arbeitsbereich.zustand.bereich).toBeNull();
    expect(dokumente.zustand.aktuell).toBeNull();
    expect(texte()).toEqual([T.dienstwechsel.wartetBeiVoriger(1, 'alt.example')]);
  });

  it('lässt sich die Seite nicht speichern, bleibt der Bereich offen, nichts wird verworfen, und die Meldung sagt es', async () => {
    const { bereich } = await zentralOffen({ 'Plan.md': 'Eins\n' }, async () => schlecht('ablage_voll', 'Plan.md'));
    dokumente.geaendert(() => 'Eins\nZwei\n');

    const dialog = dialogeNotieren();
    await dienstwechselFolgen(wechsel(() => 0)).finally(dialog.ende);

    expect(dialog.gesehen, 'keine Rückfrage, kein "Verwerfen und schließen"').toEqual([]);
    expect(arbeitsbereich.zustand.bereich).toBe(bereich);
    expect(dokumente.zustand.aktuell?.pfad).toBe('Plan.md');
    expect(dokumente.hatUngespeichertes()).toBe(true);
    expect(texte()).toEqual([T.dienstwechsel.bereichBleibtOffen]);
  });

  it('ohne offenen Bereich nur die Meldung, nichts wartet: gar keine', async () => {
    await dienstwechselFolgen(wechsel(() => 3));
    expect(texte()).toEqual([T.dienstwechsel.wartetBeiVoriger(3, 'alt.example')]);
    for (const m of [...meldungen.liste]) meldungSchliessen(m.id);
    await dienstwechselFolgen(wechsel(() => 0));
    await dienstwechselFolgen(null);
    expect(texte()).toEqual([]);
  });
});

describe('Start mit einer Adresse, während bei einer anderen etwas wartet', () => {
  it('nennt dieselbe Meldung wie der Wechsel, je Adresse', async () => {
    wartend.liste = [{ schluessel: ALT, wartend: 2 }, { schluessel: 'https://dritte.example:8443/api/v1', wartend: 1 }];
    await wartendBeiAnderenMelden();
    const beimStart = texte();
    for (const m of [...meldungen.liste]) meldungSchliessen(m.id);
    await dienstwechselFolgen(wechsel(() => 2));
    expect(beimStart).toEqual([
      texte()[0],
      T.dienstwechsel.wartetBeiVoriger(1, 'dritte.example:8443'),
    ]);
    expect(beimStart[0]).toBe('2 Änderungen für alt.example sind noch nicht gesendet. MarkdownCraft sendet sie, sobald diese Adresse wieder gilt.');
  });

  it('wartet nirgends etwas, kommt keine Meldung', async () => {
    await wartendBeiAnderenMelden();
    expect(texte()).toEqual([]);
  });
});
