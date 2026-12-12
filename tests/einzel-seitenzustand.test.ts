/**
 * Der Zustand einer Einzeldatei auf diesem Gerät (Klappzustand, Breite) bleibt gemerkt wie bei Seiten eines
 * Bereichs, auch wenn sie in einen anderen Bereich zieht: "Speichern unter" und "In Ordner öffnen" öffnen sie dort als
 * neues Dokument, der Zustand geht mit. Die Datei selbst bleibt unverändert.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { EinzeldateiWurzel, FAEHIGKEITEN_ORDNER, OrdnerArbeitsbereich, type EinzeldateiOrdner } from '../src/ablage/gemeinsam';
import { gut, type Arbeitsbereich } from '../src/ablage/schnittstelle';
import { arbeitsbereich } from '../src/kern/arbeitsbereich.svelte';
import { dokumente } from '../src/kern/dokument.svelte';
import { klappSpeicher } from '../src/kern/klappzustand';
import { breitenSpeicher } from '../src/kern/seitenbreite';
import { bereichSchliessen } from '../src/oberflaeche/dienste/aktionen';
import { editorKontext } from '../src/oberflaeche/editorKontext';
import { offeneSeite } from '../src/oberflaeche/dienste/seitenzustand';
import { dateiOeffnen, einzeldateiZiele, einzeldateiZieleSetzen, imOrdnerOeffnen, neuesDokument, speichernUnter } from '../src/oberflaeche/start/oeffnen';
import { adressenAttrappe, attrappe, type AttrappenDatei, type AttrappenOrdner } from './ablage-attrappe';

const ZUSTAND = { 'u:eins': true };

/** Bindet die offene Seite wie `Seite.svelte` und merkt sich dort Klappzustand und Breite. */
function offeneSeiteMitZustand(): { bereichId: string; pfad: string } {
  const dok = dokumente.zustand.aktuell!;
  const bereichId = arbeitsbereich.zustand.bereich!.id;
  offeneSeite.binden(dok, bereichId, dok.pfad);
  klappSpeicher(bereichId, dok.pfad!).schreiben(ZUSTAND);
  breitenSpeicher(bereichId, dok.pfad!).schreiben({ art: 'voll' });
  return { bereichId, pfad: dok.pfad! };
}

function einzeldatei(id: string, datei: AttrappenDatei): OrdnerArbeitsbereich {
  return new OrdnerArbeitsbereich({
    id, name: datei.name, art: 'browser-ordner', wurzel: new EinzeldateiWurzel(datei), einzeldatei: datei.name,
    faehigkeiten: { ...FAEHIGKEITEN_ORDNER, ordner: false }, beobachter: null, adressen: adressenAttrappe(),
  });
}

describe('Zustand einer Einzeldatei beim Umzug in einen anderen Bereich', () => {
  const vorher = einzeldateiZiele();
  afterEach(async () => {
    einzeldateiZieleSetzen(vorher);
    const dok = dokumente.zustand.aktuell;
    if (dok) offeneSeite.loesen(dok);
    if (arbeitsbereich.zustand.bereich) await bereichSchliessen();
    localStorage.clear();
  });

  it('eine geöffnete Datei merkt sich den Klappzustand je Gerät unter ihrer Kennung; die Datei bleibt unverändert', async () => {
    const platte = await attrappe({ 'Brief.md': '# Eins\n\nerster\n' }).bereit();
    expect(await dateiOeffnen(einzeldatei('brief', platte.finden('Brief.md') as AttrappenDatei))).toBe(true);
    editorKontext.klappzustand?.()?.schreiben(ZUSTAND);
    await bereichSchliessen();
    expect(await dateiOeffnen(einzeldatei('brief', platte.finden('Brief.md') as AttrappenDatei))).toBe(true);
    expect(editorKontext.klappzustand?.()?.lesen()).toEqual(ZUSTAND);
    expect(klappSpeicher('brief', 'Brief.md').lesen()).toEqual(ZUSTAND);
    expect(platte.lesen('Brief.md')).toBe('# Eins\n\nerster\n');
  });

  it('Speichern unter: der neue Ort hat Klappzustand und Breite, der alte behält beide', async () => {
    const ziel = await attrappe({ 'Neu.md': '' }).bereit();
    einzeldateiZieleSetzen({ imSpeicherAnlegen: async () => gut(einzeldatei('neu', ziel.finden('Neu.md') as AttrappenDatei)) });
    expect(await neuesDokument('markdown', { titel: 'Eins', text: '# Eins\n\nerster\n' })).toBe(true);
    const alt = offeneSeiteMitZustand();

    expect(await speichernUnter('browser', 'Neu')).toBe(true);
    expect(arbeitsbereich.zustand.bereich?.id).toBe('neu');
    expect(klappSpeicher('neu', 'Neu.md').lesen()).toEqual(ZUSTAND);
    expect(breitenSpeicher('neu', 'Neu.md').lesen()).toEqual({ art: 'voll' });
    expect(klappSpeicher(alt.bereichId, alt.pfad).lesen()).toEqual(ZUSTAND);
    expect(ziel.lesen('Neu.md')).toBe('# Eins\n\nerster\n');
  });

  it('Speichern unter auf eine Datei mit eigenem Zustand: ihr Zustand bleibt', async () => {
    const ziel = await attrappe({ 'Neu.md': '' }).bereit();
    einzeldateiZieleSetzen({ imSpeicherAnlegen: async () => gut(einzeldatei('neu', ziel.finden('Neu.md') as AttrappenDatei)) });
    klappSpeicher('neu', 'Neu.md').schreiben({ 'u:eins': false });
    expect(await neuesDokument('markdown', { titel: 'Eins', text: '# Eins\n\nerster\n' })).toBe(true);
    offeneSeiteMitZustand();

    expect(await speichernUnter('browser', 'Neu')).toBe(true);
    expect(klappSpeicher('neu', 'Neu.md').lesen()).toEqual({ 'u:eins': false });
  });

  it('In Ordner öffnen: die Seite im Ordner hat den Zustand der Einzeldatei', async () => {
    const platte = await attrappe({ 'Texte/Brief.md': '# Eins\n\nerster\n' }).bereit();
    const texte = platte.finden('Texte') as AttrappenOrdner;
    const ordner = new OrdnerArbeitsbereich({
      id: 'texte', name: 'Texte', art: 'browser-ordner', wurzel: texte, faehigkeiten: FAEHIGKEITEN_ORDNER, beobachter: null,
      adressen: adressenAttrappe(),
    });
    const zugang: EinzeldateiOrdner = { ordnerOeffnen: async () => gut({ bereich: ordner as Arbeitsbereich, seite: 'Brief.md' }) };
    const brief = Object.assign(einzeldatei('brief', platte.finden('Texte/Brief.md') as AttrappenDatei), zugang);
    expect(await dateiOeffnen(brief)).toBe(true);
    offeneSeiteMitZustand();

    expect(await imOrdnerOeffnen()).toBe(true);
    expect(arbeitsbereich.zustand.bereich?.id).toBe('texte');
    expect(dokumente.zustand.aktuell?.pfad).toBe('Brief.md');
    expect(klappSpeicher('texte', 'Brief.md').lesen()).toEqual(ZUSTAND);
    expect(breitenSpeicher('texte', 'Brief.md').lesen()).toEqual({ art: 'voll' });
    expect(platte.lesen('Texte/Brief.md')).toBe('# Eins\n\nerster\n');
  });
});
