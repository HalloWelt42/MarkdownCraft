/**
 * Automatisch speichern einstellbar (Vorgabe plus Abweichung je Speicherort), Speichern nur auf Wunsch mit
 * Nachfrage vor dem Verlassen, neue Dokumente sofort gesichert (Sicherung ohne Ort), Zustand im Kopf und das Lesen
 * eines Bereichs im Browser zum Übernehmen (Verschieben über den Papierkorb von: uebernehmen-papierkorb.test.ts).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FAEHIGKEITEN_ORDNER, OrdnerArbeitsbereich } from '../src/ablage/gemeinsam';
import { gut, type Arbeitsbereich } from '../src/ablage/schnittstelle';
import { SicherungsBereich } from '../src/ablage/sicherung';
import { speicherOrtVon } from '../src/ablage/speicherort';
import { BrowserSpeicherZugang } from '../src/ablage/browser-speicher';
import { arbeitsspeicherAblageSpeicher } from '../src/ablage/zuletzt';
import type { Griff } from '../src/ablage/griffe';
import { abweichungSetzen, autoSpeichernLesen, autoSpeichernVorgabe, regelFuer, regelOhneOrt } from '../src/kern/autospeichern';
import { einstellungen, einstellungenLesen, vorgaben, zuruecksetzen } from '../src/kern/einstellungen.svelte';
import { ArbeitsbereichKern } from '../src/kern/arbeitsbereich.svelte';
import { DokumentKern, geltendeRegel } from '../src/kern/dokument.svelte';

import { EreignisBus, type KernEreignisse } from '../src/kern/ereignisse';
import { OhneOrtListe, ohneOrtVon } from '../src/kern/ohne-ort.svelte';
import { speicherAnzeige } from '../src/oberflaeche/kopf/speicheranzeige';
import { uhrzeitText } from '../src/oberflaeche/logik/text';
import { T } from '../src/texte/huelle';
import { dokumente } from '../src/kern/dokument.svelte';
import { freigeben } from '../src/oberflaeche/dienste/verlassen';
import { dialoge, type UngesichertAnfrage, type UngesichertWahl } from '../src/oberflaeche/zustand/dialoge.svelte';
import { meldungen } from '../src/oberflaeche/zustand/meldungen.svelte';
import { adressenAttrappe, attrappe, Uhr } from './ablage-attrappe';

beforeEach(() => {
  zuruecksetzen();
  einstellungen.autoSpeichern.vorgabe.nachMs = 5;
});

describe('Regeln für automatisches Speichern', () => {
  it('Vorgabe plus Abweichung je Ort; fehlende Felder gelten wie die Vorgabe', () => {
    const a = autoSpeichernVorgabe();
    expect(regelFuer(a, 'nas')).toEqual({ an: true, nachMs: 800 });
    abweichungSetzen(a, 'nas', { an: false });
    abweichungSetzen(a, 'browser', { nachMs: 3000 });
    expect(regelFuer(a, 'nas')).toEqual({ an: false, nachMs: 800 });
    expect(regelFuer(a, 'browser')).toEqual({ an: true, nachMs: 3000 });
    expect(regelFuer(a, 'cloud')).toEqual({ an: true, nachMs: 800 });
    a.vorgabe.an = false;
    expect(regelFuer(a, 'cloud').an).toBe(false);
    expect(regelOhneOrt(a)).toEqual({ an: true, nachMs: 800 });
    abweichungSetzen(a, 'nas', null);
    expect(a.abweichungen).toEqual({ browser: { nachMs: 3000 } });
  });

  it('liest Gespeichertes streng und übernimmt die frühere Wartezeit', () => {
    expect(autoSpeichernLesen(undefined, 1500)).toEqual({ vorgabe: { an: true, nachMs: 1500 }, abweichungen: {} });
    expect(autoSpeichernLesen({ vorgabe: { an: 'ja', nachMs: -4 }, abweichungen: { nas: { an: false }, kaputt: 7, leer: {} } })).toEqual({
      vorgabe: { an: true, nachMs: 100 },
      abweichungen: { nas: { an: false } },
    });
    const alt = einstellungenLesen(JSON.stringify({ speichernNach: 3000, dichte: 'dicht' }));
    expect(alt.autoSpeichern.vorgabe).toEqual({ an: true, nachMs: 3000 });
    expect(alt.dichte).toBe('dicht');
    expect('speichernNach' in alt).toBe(false);
    expect(einstellungenLesen('kein json').autoSpeichern).toEqual(autoSpeichernVorgabe());
  });

  it('Zurücksetzen trifft nie die Vorgaben selbst', () => {
    const v = vorgaben();
    v.autoSpeichern.vorgabe.an = false;
    expect(vorgaben().autoSpeichern.vorgabe.an).toBe(true);
  });
});

describe('Speicherort eines Bereichs', () => {
  it('Browser, Ordner, App und zentrale Speicher', async () => {
    const fs = await attrappe({}).bereit();
    const basis = { id: 'b', name: 'B', wurzel: fs.wurzel, beobachter: null } as const;
    expect(speicherOrtVon(new OrdnerArbeitsbereich({ ...basis, art: 'browser-speicher', faehigkeiten: FAEHIGKEITEN_ORDNER }))).toBe('browser');
    expect(speicherOrtVon(new OrdnerArbeitsbereich({ ...basis, art: 'browser-ordner', faehigkeiten: FAEHIGKEITEN_ORDNER }))).toBe('ordner');
    expect(speicherOrtVon(new OrdnerArbeitsbereich({ ...basis, art: 'browser-ordner', faehigkeiten: { ...FAEHIGKEITEN_ORDNER, dauerhaft: false } }))).toBe('browser');
    const zentral = { art: 'zentral', faehigkeiten: FAEHIGKEITEN_ORDNER, speicherOrt: 'nas' } as unknown as Arbeitsbereich;
    expect(speicherOrtVon(zentral)).toBe('nas');
    const app = { art: 'tauri', faehigkeiten: FAEHIGKEITEN_ORDNER, speicherOrt: 'app' } as unknown as Arbeitsbereich;
    expect(speicherOrtVon(app)).toBe('app');
  });
});

/** Dokument-Kern über einem Ordner im Browser; `regel` steuert automatisches Speichern. */
async function kernMit(dateien: Record<string, string>, an: () => boolean) {
  const fs = await attrappe(dateien).bereit();
  const bereich = new OrdnerArbeitsbereich({
    id: 'd', name: 'Test', art: 'browser-speicher', wurzel: fs.wurzel, faehigkeiten: FAEHIGKEITEN_ORDNER, beobachter: null,
    uhr: () => fs.uhr.jetzt, adressen: adressenAttrappe(),
  });
  const bus = new EreignisBus<KernEreignisse>();
  const ab = new ArbeitsbereichKern(bus);
  await ab.oeffnen(bereich);
  const dok = new DokumentKern({ arbeitsbereich: ab, bus, adressen: adressenAttrappe(), autoRegel: () => ({ an: an(), nachMs: 5 }) });
  return { fs, dok, bus };
}

describe('Dokument ohne automatisches Speichern', () => {
  it('schreibt nur auf Wunsch; Wechsel und Schließen speichern nicht von selbst', async () => {
    const { fs, dok, bus } = await kernMit({ 'a.md': '# A\n', 'b.md': '# B\n' }, () => false);
    await dok.oeffnen('a.md');
    expect(dok.automatisch()).toBe(false);
    dok.geaendert(() => '# A\n\nNeu');
    await new Promise((r) => setTimeout(r, 30));
    expect(fs.lesen('a.md')).toBe('# A\n');
    await bus.senden('vorStrukturAenderung', { pfade: [] });
    await dok.sichernWennAutomatisch();
    expect(fs.lesen('a.md')).toBe('# A\n');
    expect((await dok.oeffnen('b.md')).ok).toBe(false);
    await dok.schliessen();
    expect(dok.zustand.aktuell?.pfad).toBe('a.md');
    await dok.jetztSpeichern();
    expect(fs.lesen('a.md')).toBe('# A\n\nNeu');
    expect(dok.hatUngespeichertes()).toBe(false);
  });

  it('"Nicht speichern" verwirft die Änderungen, das Dokument bleibt offen, der Editor bekommt den Stand', async () => {
    const { fs, dok } = await kernMit({ 'a.md': '# A\n' }, () => false);
    await dok.oeffnen('a.md');
    const neu = vi.fn();
    dok.beiNeuGeladen(neu);
    dok.geaendert(() => 'weg');
    expect(dok.hatUngespeichertes()).toBe(true);
    dok.aenderungenVerwerfen();
    expect(dok.hatUngespeichertes()).toBe(false);
    expect(dok.zustand.aktuell?.zustand).toBe('gespeichert');
    expect(neu).toHaveBeenCalledWith('# A\n', 'verworfen');
    expect((await dok.oeffnen('a.md')).ok).toBe(true);
    expect(fs.lesen('a.md')).toBe('# A\n');
  });

  it('wieder eingeschaltet speichert der nächste Tastendruck nach der Pause', async () => {
    let an = false;
    const { fs, dok } = await kernMit({ 'a.md': '# A\n' }, () => an);
    await dok.oeffnen('a.md');
    dok.geaendert(() => 'eins');
    an = true;
    dok.geaendert(() => 'zwei');
    await vi.waitFor(() => expect(fs.lesen('a.md')).toBe('zwei'));
  });

  it('ohne Ort gilt immer automatisch, sonst die Regel des Orts', async () => {
    einstellungen.autoSpeichern.vorgabe.an = false;
    const sicherung = new SicherungsBereich({ id: 's1', name: 'Neu.md', ort: 'browser', anlegen: async () => gut(sicherungsZiel()) });
    expect(geltendeRegel(sicherung).an).toBe(true);
    const fs = await attrappe({}).bereit();
    const ordner = new OrdnerArbeitsbereich({ id: 'o', name: 'O', art: 'browser-speicher', wurzel: fs.wurzel, faehigkeiten: FAEHIGKEITEN_ORDNER, beobachter: null });
    expect(geltendeRegel(ordner).an).toBe(false);
    abweichungSetzen(einstellungen.autoSpeichern, 'browser', { an: true, nachMs: 3000 });
    expect(geltendeRegel(ordner)).toEqual({ an: true, nachMs: 3000 });
  });
});

function sicherungsZiel(): Arbeitsbereich {
  const dateien = new Map<string, Uint8Array>();
  const fassung = () => ({ geaendert: 1, groesse: 1 });
  return {
    id: 's1', name: 'Neu.md', art: 'browser-ordner', einzeldatei: 'Neu.md', faehigkeiten: { ...FAEHIGKEITEN_ORDNER, ordner: false, dauerhaft: false },
    auflisten: async () => gut([]),
    info: async (pfad: string) => gut({ pfad, name: pfad, art: 'datei' as const, fassung: fassung() }),
    leseText: async (pfad: string) => gut({ text: new TextDecoder().decode(dateien.get(pfad)), fassung: fassung() }),
    leseBinaer: async (pfad: string) => gut({ daten: dateien.get(pfad) ?? new Uint8Array(), fassung: fassung() }),
    anzeigeUrl: async () => gut(''),
    schreibeText: async (pfad: string, text: string) => (dateien.set(pfad, new TextEncoder().encode(text)), gut(fassung())),
    schreibeBinaer: async (pfad: string, daten: Uint8Array) => (dateien.set(pfad, daten), gut(fassung())),
    ordnerAnlegen: async () => gut(undefined),
    verschieben: async (p: string) => gut(p),
    kopieren: async (p: string) => gut(p),
    inPapierkorb: async () => gut(undefined),
    ueberwachen: () => () => undefined,
    schliessen: () => undefined,
  } as unknown as Arbeitsbereich;
}

describe('Sicherung eines neuen Dokuments', () => {
  it('entsteht erst beim ersten Schreiben mit genau diesem Inhalt und dieser Kennung, danach auf der Datei', async () => {
    const angelegt: { name: string; text: string; id: string }[] = [];
    const ziel = sicherungsZiel();
    const gemeldet = vi.fn();
    const b = new SicherungsBereich({
      id: 's1', name: 'Neu.md', ort: 'browser', angelegt: gemeldet,
      anlegen: async (name, daten, id) => {
        angelegt.push({ name, text: new TextDecoder().decode(daten), id });
        await ziel.schreibeBinaer(name, daten);
        return gut(ziel);
      },
    });
    expect(b.angelegt).toBeNull();
    expect((await b.leseText('Neu.md')).ok).toBe(false);
    expect((await b.schreibeText('Anders.md', 'x')).ok).toBe(false);
    expect((await b.schreibeText('Neu.md', '# Neu\n', { neu: true })).ok).toBe(true);
    expect(angelegt).toEqual([{ name: 'Neu.md', text: '# Neu\n', id: 's1' }]);
    expect(gemeldet).toHaveBeenCalledWith(ziel);
    expect((await b.schreibeText('Neu.md', '# Neu\nmehr\n')).ok).toBe(true);
    expect(angelegt).toHaveLength(1);
    const gelesen = await b.leseText('Neu.md');
    expect(gelesen.ok && gelesen.wert.text).toBe('# Neu\nmehr\n');
  });

  it('gilt als ohne Ort, auch später über die gemerkte Kennung', () => {
    const merk: string[][] = [];
    const liste = new OhneOrtListe({ lesen: () => ['alt'], schreiben: (ids) => merk.push(ids) });
    const b = new SicherungsBereich({ id: 's1', name: 'Neu.md', ort: 'browser', anlegen: async () => gut(sicherungsZiel()) });
    expect(ohneOrtVon(b, liste)).toBe(true);
    expect(ohneOrtVon({ id: 'alt' } as Arbeitsbereich, liste)).toBe(true);
    expect(ohneOrtVon({ id: 'x' } as Arbeitsbereich, liste)).toBe(false);
    liste.merken('x');
    liste.vergessen('alt');
    expect(merk.at(-1)).toEqual(['x']);
  });
});

describe('Zustand im Kopf', () => {
  const jetzt = new Date(2026, 11, 2, 22, 50).getTime();
  const um = new Date(2026, 11, 2, 22, 41).getTime();
  const lage = { wartet: false, automatisch: true, ohneOrt: false, ortName: 'Im Browser', jetzt };

  it('Uhrzeit heute ohne Datum, sonst mit', () => {
    expect(uhrzeitText(um, jetzt)).toBe('22:41');
    expect(uhrzeitText(new Date(2026, 11, 1, 9, 5).getTime(), jetzt)).toBe('1.12. 09:05');
    expect(uhrzeitText(new Date(2025, 11, 1, 9, 5).getTime(), jetzt)).toBe('1.12.2025 09:05');
  });

  it('Gespeichert, Speichert, Wartet auf Netz, Nicht gespeichert mit Ursache', () => {
    const fassung = { geaendert: um, groesse: 3 };
    expect(speicherAnzeige({ pfad: 'a.md', zustand: 'gespeichert', fassung }, lage)).toMatchObject({ art: 'gespeichert', text: 'Gespeichert 22:41' });
    expect(speicherAnzeige({ pfad: 'a.md', zustand: 'speichert', fassung }, lage)).toMatchObject({ text: T.speichern.speichert });
    expect(speicherAnzeige({ pfad: 'a.md', zustand: 'gespeichert', fassung }, { ...lage, wartet: true })).toMatchObject({ art: 'wartet', text: 'Wartet auf Netz' });
    expect(speicherAnzeige({ pfad: 'a.md', zustand: 'ungespeichert', fassung }, lage).art).toBe('gleich');
    expect(speicherAnzeige({ pfad: 'a.md', zustand: 'ungespeichert', fassung }, { ...lage, automatisch: false })).toEqual({
      art: 'nicht', text: 'Nicht gespeichert', ursache: T.speichern.ursacheAus, speichern: true,
    });
    expect(speicherAnzeige({ pfad: undefined, zustand: 'ungespeichert' }, lage)).toMatchObject({ art: 'nicht', ursache: T.speichern.ursacheOhneOrt, speichern: false });
    expect(speicherAnzeige({ pfad: 'a.md', zustand: 'fehler', meldung: 'Kein Platz' }, lage)).toEqual({ art: 'fehler', text: 'Nicht gespeichert', ursache: 'Kein Platz' });
    expect(speicherAnzeige({ pfad: 'a.md', zustand: 'gespeichert', fassung }, { ...lage, ohneOrt: true })).toMatchObject({ text: 'Gesichert 22:41' });
    expect(speicherAnzeige({ pfad: 'a.md', zustand: 'gespeichert' }, { ...lage, ohneOrt: true })).toMatchObject({ text: '' });
  });
});

describe('Bereich im Browser lesen zum Übernehmen', () => {
  afterEach(() => vi.restoreAllMocks());

  it('liest ohne Eintrag in "Zuletzt"; ein Bereich im Papierkorb lässt sich nicht mehr übernehmen', async () => {
    const uhr = new Uhr();
    const opfs = await attrappe({}, {}, uhr).bereit();
    const speicher = arbeitsspeicherAblageSpeicher<Griff>(uhr.tick);
    const zugang = new BrowserSpeicherZugang({ speicher, wurzel: async () => opfs.wurzel, dauerhaftAnfragen: async () => true, neueId: () => 'b1', uhr: uhr.tick });
    const angelegt = await zugang.anlegen('Notizen');
    if (!angelegt.ok) throw new Error('anlegen');
    await angelegt.wert.schreibeText('Idee.md', '# Idee\n');
    await speicher.zuletzt.vergessen('b1');
    const gelesen = await zugang.oeffnen('b1');
    expect(gelesen.ok).toBe(true);
    expect(await speicher.zuletzt.lesen('b1')).toBeUndefined();
    const folgen = await zugang.folgen('b1');
    if (!folgen.ok) throw new Error('folgen');
    expect((await zugang.inPapierkorb('b1', folgen.wert.stand)).ok).toBe(true);
    expect((await zugang.oeffnen('b1')).ok).toBe(false);
    expect(opfs.lesen('bereiche-papierkorb/b1/Idee.md')).toBe('# Idee\n');
  });
});

describe('Nachfrage vor dem Verlassen', () => {
  afterEach(() => {
    dokumente.zustand.aktuell = null;
    dialoge.offen = null;
  });

  /** Beantwortet die nächste Nachfrage und merkt sich, was sie zeigte. */
  function antworten(wahl: UngesichertWahl): UngesichertAnfrage[] {
    const gesehen: UngesichertAnfrage[] = [];
    const weiter = (): void => {
      const offen = dialoge.offen;
      if (offen?.art !== 'ungesichert') return void setTimeout(weiter, 0);
      gesehen.push(offen.anfrage);
      offen.antwort(wahl);
    };
    setTimeout(weiter, 0);
    return gesehen;
  }

  function offenGeaendert(): void {
    dokumente.zustand.aktuell = { pfad: 'Notizen/Idee.md', titel: 'Idee', text: 'alt', zustand: 'gespeichert', nurQuelltext: false, art: 'markdown' };
    dokumente.geaendert(() => 'neu');
  }

  it('fragt nur, wenn automatisches Speichern aus ist', async () => {
    offenGeaendert();
    expect(await freigeben()).not.toBeNull();
    dokumente.verwerfen();
  });

  it('Abbrechen bleibt, Nicht speichern verwirft, die Vorschau nennt die Datei', async () => {
    einstellungen.autoSpeichern.vorgabe.an = false;
    offenGeaendert();
    const gesehen = antworten('abbrechen');
    expect(await freigeben()).toBeNull();
    expect(gesehen).toEqual([{ name: 'Idee.md', ort: 'Idee' }]);
    expect(dokumente.hatUngespeichertes()).toBe(true);
    antworten('verwerfen');
    expect(await freigeben()).not.toBeNull();
    expect(dokumente.hatUngespeichertes()).toBe(false);
    expect(dokumente.zustand.aktuell?.text).toBe('alt');
  });

  it('Speichern, das nicht klappt, bleibt und sagt es', async () => {
    einstellungen.autoSpeichern.vorgabe.an = false;
    offenGeaendert();
    antworten('speichern');
    expect(await freigeben()).toBeNull();
    expect(meldungen.liste.at(-1)?.text).toBe(T.speichern.nichtGesichert);
    dokumente.verwerfen();
  });
});
