/**
 * Ablage "tauri" gegen eine Attrappe der Rust-Befehle: Freigaben, Lesen im Rahmen, Schreiben mit Kopfzeilen und
 * Fassung, Fehlerarten, Überwachen mit Ereignissen, Übergabe von außen und Anbindung an den Sync-Dienst.
 */
import { describe, expect, it } from 'vitest';
import { fehlerAus, rahmenLesen, syncAnbindung, TauriAblage, TAURI_EREIGNISSE, TAURI_VORGABEN, type AufrufOptionen, type TauriAufrufe } from '../src/ablage/tauri';
import type { Ablage, Aenderung, Arbeitsbereich } from '../src/ablage/schnittstelle';

interface Aufruf {
  befehl: string;
  argumente?: Record<string, unknown> | Uint8Array;
  optionen?: AufrufOptionen;
}

const FREIGABE = { id: 'b1', name: 'Notizen', wurzel: '/Nutzer/Notizen', speicher: false, seite: 'Idee.md', zuletzt: 20 };
const DATEI = { id: 'd1', name: 'Brief.txt', wurzel: '/Nutzer', einzeldatei: 'Brief.txt', speicher: false, zuletzt: 30 };

function rahmen(text: string, geaendert: number): ArrayBuffer {
  const daten = new TextEncoder().encode(text);
  const aus = new Uint8Array(16 + daten.length);
  const sicht = new DataView(aus.buffer);
  sicht.setBigUint64(0, BigInt(geaendert), true);
  sicht.setBigUint64(8, BigInt(daten.length), true);
  aus.set(daten, 16);
  return aus.buffer;
}

/** Antwortet wie `befehle.rs`; Fehler kommen als abgelehnte Zusage mit `{ art }`. */
class Attrappe implements TauriAufrufe {
  aufrufe: Aufruf[] = [];
  private sitzungen = 0;
  hoerer = new Map<string, ((n: unknown) => void)[]>();
  antworten: Record<string, (a: Aufruf) => unknown> = {
    ablage_zuletzt: () => [DATEI, FREIGABE],
    ablage_speicherbereiche: () => [],
    ablage_oeffnen: (a) => {
      const id = (a.argumente as { id: string }).id;
      const f = [FREIGABE, DATEI].find((x) => x.id === id);
      if (!f) throw { art: 'nicht_gefunden' };
      return { ...f, sitzung: `${f.id}-s${++this.sitzungen}` };
    },
    bereich_lesen: () => rahmen('﻿Hallo', 1234),
    bereich_schreiben: () => ({ geaendert: 2000, groesse: 5 }),
    bereich_anzeige: () => ({ pfad: '/Nutzer/Notizen/assets/bild.png', fassung: { geaendert: 7, groesse: 3 } }),
    bereich_papierkorb: () => {
      throw { art: 'keine_berechtigung', pfad: 'x.md' };
    },
    bereich_verschieben: () => {
      throw 'Command bereich_verschieben not allowed by ACL';
    },
  };

  async aufrufen<T>(befehl: string, argumente?: Record<string, unknown> | Uint8Array, optionen?: AufrufOptionen): Promise<T> {
    const aufruf = { befehl, argumente, optionen };
    this.aufrufe.push(aufruf);
    const antwort = this.antworten[befehl];
    return (antwort ? antwort(aufruf) : null) as T;
  }

  async hoeren<T>(ereignis: string, rueckruf: (nutzlast: T) => void): Promise<() => void> {
    const liste = this.hoerer.get(ereignis) ?? [];
    liste.push(rueckruf as (n: unknown) => void);
    this.hoerer.set(ereignis, liste);
    return () => this.hoerer.set(ereignis, (this.hoerer.get(ereignis) ?? []).filter((r) => r !== rueckruf));
  }

  senden(ereignis: string, nutzlast: unknown): void {
    for (const r of this.hoerer.get(ereignis) ?? []) r(nutzlast);
  }

  dateiAdresse(pfad: string): string {
    return `asset://localhost/${encodeURIComponent(pfad)}`;
  }

  befehle(): string[] {
    return this.aufrufe.map((a) => a.befehl);
  }
}

async function oeffnen(t: Attrappe, id = 'b1'): Promise<Arbeitsbereich> {
  const r = await new TauriAblage(t).wiederOeffnen(id);
  if (!r.ok) throw new Error(r.fehler.art);
  return r.wert;
}

const warten = () => new Promise((fertig) => setTimeout(fertig, 0));

describe('Ablage tauri: Speicherbereiche in den Papierkorb des Systems', () => {
  const INHALT = { ...FREIGABE, id: 's1', speicher: true, eintraege: [{ pfad: 'a.md', name: 'a.md', art: 'datei', fassung: { geaendert: 1, groesse: 2 } }] };

  it('Folgen und Papierkorb mit der Kennung, nur im Stand der Vorschau', async () => {
    const t = new Attrappe();
    t.antworten.ablage_speicherbereich_folgen = () => INHALT;
    t.antworten.ablage_speicherbereich_papierkorb = () => INHALT;
    const ablage = new TauriAblage(t);
    const folgen = await ablage.bereichFolgen('s1');
    if (!folgen.ok) throw new Error(folgen.fehler.art);
    expect(folgen.wert).toMatchObject({ id: 's1', ort: FREIGABE.wurzel, papierkorb: { art: 'system' } });
    expect(t.aufrufe.at(-1)).toMatchObject({ befehl: 'ablage_speicherbereich_folgen', argumente: { id: 's1' } });
    expect((await ablage.bereichInPapierkorb('s1', 'anderer Stand')).ok).toBe(false);
    expect(t.befehle()).not.toContain('ablage_speicherbereich_papierkorb');
    const weg = await ablage.bereichInPapierkorb('s1', folgen.wert.stand);
    expect(weg.ok).toBe(true);
    expect(t.aufrufe.at(-1)).toMatchObject({ befehl: 'ablage_speicherbereich_papierkorb', argumente: { id: 's1' } });
    expect((ablage as Ablage).bereichePapierkorb).toBeUndefined(); // zurück über den Papierkorb des Systems
  });

  it('ein fremder Ordner wird abgelehnt', async () => {
    const t = new Attrappe();
    t.antworten.ablage_speicherbereich_folgen = () => {
      throw { art: 'keine_berechtigung' };
    };
    const r = await new TauriAblage(t).bereichFolgen('b1');
    expect(r.ok || r.fehler.art).toBe('keine_berechtigung');
  });
});

describe('Ablage tauri', () => {
  it('liest den Rahmen aus Fassung und Daten', () => {
    const { daten, fassung } = rahmenLesen(rahmen('abc', 1_700_000_000_123));
    expect(fassung).toEqual({ geaendert: 1_700_000_000_123, groesse: 3 });
    expect(new TextDecoder().decode(daten)).toBe('abc');
  });

  it('übersetzt Fehler der Rust-Seite und von Tauri in feste Arten', () => {
    expect(fehlerAus({ art: 'konflikt', pfad: 'a.md' })).toEqual({ art: 'konflikt', pfad: 'a.md', ursache: undefined });
    expect(fehlerAus('nicht erlaubt', 'b.md')).toEqual({ art: 'unbekannt', pfad: 'b.md', ursache: 'nicht erlaubt' });
    expect(fehlerAus({ art: 'erfunden' }).art).toBe('unbekannt');
    // Jede Art, die die App kennt, auch "zu groß" der Rechner-App (FileTooLarge)
    expect(fehlerAus({ art: 'zu_gross', pfad: 'a.md' })).toEqual({ art: 'zu_gross', pfad: 'a.md', ursache: undefined });
  });

  it('meldet zuletzt geöffnete Orte mit Seite und Einzeldatei', async () => {
    const liste = await new TauriAblage(new Attrappe()).zuletzt();
    expect(liste).toEqual([
      { id: 'd1', name: 'Brief.txt', art: 'tauri', seite: undefined, einzeldatei: true, zuletzt: 30 },
      { id: 'b1', name: 'Notizen', art: 'tauri', seite: 'Idee.md', einzeldatei: undefined, zuletzt: 20 },
    ]);
  });

  it('öffnet Ordner und Einzeldatei mit passenden Fähigkeiten', async () => {
    const t = new Attrappe();
    const ordner = await oeffnen(t, 'b1');
    expect(ordner.faehigkeiten).toMatchObject({ ordner: true, papierkorb: 'system', ueberwachen: 'echt', imDateimanagerZeigen: true });
    const datei = await oeffnen(t, 'd1');
    expect(datei.einzeldatei).toBe('Brief.txt');
    expect(datei.faehigkeiten.ordner).toBe(false);
    const fehlt = await new TauriAblage(t).wiederOeffnen('weg');
    expect(fehlt.ok ? null : fehlt.fehler.art).toBe('nicht_gefunden');
  });

  it('liest Text samt BOM unverändert und mit Fassung', async () => {
    const bereich = await oeffnen(new Attrappe());
    const r = await bereich.leseText('Idee.md');
    expect(r.ok && r.wert).toEqual({ text: '﻿Hallo', fassung: { geaendert: 1234, groesse: 8 } });
  });

  it('schreibt roh mit Bereich, kodiertem Pfad, erwarteter Fassung und "neu" in Kopfzeilen', async () => {
    const t = new Attrappe();
    const bereich = await oeffnen(t);
    const r = await bereich.schreibeText('Ordner/Übersicht.md', 'Text', { erwartet: { geaendert: 1234, groesse: 8 }, neu: true });
    expect(r.ok && r.wert).toEqual({ geaendert: 2000, groesse: 5 });
    const aufruf = t.aufrufe.find((a) => a.befehl === 'bereich_schreiben');
    expect(ArrayBuffer.isView(aufruf?.argumente)).toBe(true);
    expect(new TextDecoder().decode(aufruf?.argumente as Uint8Array)).toBe('Text');
    expect(aufruf?.optionen?.headers).toEqual({
      'kt-sitzung': 'b1-s1',
      'kt-pfad': encodeURIComponent('Ordner/Übersicht.md'),
      'kt-erwartet': '1234:8',
      'kt-neu': '1',
    });
  });

  it('liefert Fehler als Ergebnis statt Ausnahme', async () => {
    const bereich = await oeffnen(new Attrappe());
    const papierkorb = await bereich.inPapierkorb('x.md');
    expect(papierkorb).toEqual({ ok: false, fehler: { art: 'keine_berechtigung', pfad: 'x.md', ursache: undefined } });
    const verschieben = await bereich.verschieben('a.md', 'b.md');
    expect(verschieben.ok ? null : verschieben.fehler.art).toBe('unbekannt');
  });

  it('bildet Anzeigeadressen über das Asset-Protokoll mit Fassung', async () => {
    const bereich = await oeffnen(new Attrappe());
    const r = await bereich.anzeigeUrl('assets/bild.png');
    expect(r.ok && r.wert).toBe(`asset://localhost/${encodeURIComponent('/Nutzer/Notizen/assets/bild.png')}?f=7-3`);
  });

  it('überwacht nur bei Bedarf und reicht nur Änderungen des eigenen Bereichs weiter', async () => {
    const t = new Attrappe();
    const bereich = await oeffnen(t);
    const gemeldet: Aenderung[][] = [];
    const ab1 = bereich.ueberwachen((a) => gemeldet.push(a));
    const ab2 = bereich.ueberwachen(() => undefined);
    await warten();
    const an = t.aufrufe.filter((a) => a.befehl === 'bereich_ueberwachen');
    expect(an).toHaveLength(1);
    expect(an[0].argumente).toEqual({ sitzung: 'b1-s1', an: true, verzoegerungMs: TAURI_VORGABEN.verzoegerungMs });
    t.senden(TAURI_EREIGNISSE.aenderungen, { sitzung: 'b1-s9', aenderungen: [{ art: 'neu', pfad: 'x.md' }] });
    t.senden(TAURI_EREIGNISSE.aenderungen, { sitzung: 'b1-s1', aenderungen: [{ art: 'geaendert', pfad: 'Idee.md' }] });
    expect(gemeldet).toEqual([[{ art: 'geaendert', pfad: 'Idee.md' }]]);
    ab1();
    await warten();
    expect(t.aufrufe.filter((a) => a.befehl === 'bereich_ueberwachen')).toHaveLength(1);
    ab2();
    await warten();
    expect(t.aufrufe.filter((a) => a.befehl === 'bereich_ueberwachen').at(-1)?.argumente).toMatchObject({ an: false });
    expect(t.hoerer.get(TAURI_EREIGNISSE.aenderungen)).toEqual([]);
  });

  it('gibt beim Schließen Überwachung und Bereich auf der Rust-Seite frei', async () => {
    const t = new Attrappe();
    const bereich = await oeffnen(t);
    bereich.ueberwachen(() => undefined);
    await warten();
    bereich.schliessen();
    await warten();
    expect(t.befehle()).toContain('ablage_schliessen');
    expect(t.hoerer.get(TAURI_EREIGNISSE.aenderungen)).toEqual([]);
  });

  it('Schließen einer alten Öffnung trifft nicht die neue derselben Freigabe', async () => {
    const t = new Attrappe();
    const alt = await oeffnen(t);
    const neu = await oeffnen(t);
    alt.schliessen();
    await warten();
    expect(t.aufrufe.filter((a) => a.befehl === 'ablage_schliessen').map((a) => a.argumente)).toEqual([{ sitzung: 'b1-s1' }]);
    await neu.leseText('Idee.md');
    expect(t.aufrufe.at(-1)?.argumente).toEqual({ sitzung: 'b1-s2', pfad: 'Idee.md' });
  });

  it('Abmelden und erneutes Anmelden kurz nacheinander lässt die Überwachung an', async () => {
    const t = new Attrappe();
    const bereich = await oeffnen(t);
    const ab = bereich.ueberwachen(() => undefined);
    ab();
    bereich.ueberwachen(() => undefined);
    await warten();
    await warten();
    const schalten = t.aufrufe.filter((a) => a.befehl === 'bereich_ueberwachen').map((a) => (a.argumente as { an: boolean }).an);
    expect(schalten.at(-1)).toBe(true);
    expect(t.hoerer.get(TAURI_EREIGNISSE.aenderungen)).toHaveLength(1);
  });

  it('Auswahl im Dialog: Abbruch ist "abgebrochen", Wahl öffnet die Freigabe', async () => {
    const t = new Attrappe();
    const ablage = new TauriAblage(t);
    t.antworten.ablage_waehlen = () => null;
    const abbruch = await ablage.ordnerWaehlen();
    expect(abbruch.ok ? null : abbruch.fehler.art).toBe('abgebrochen');
    t.antworten.ablage_waehlen = () => DATEI;
    const gewaehlt = await ablage.dateiWaehlen();
    expect(gewaehlt.ok && gewaehlt.wert.einzeldatei).toBe('Brief.txt');
    expect(t.aufrufe.find((a) => a.befehl === 'ablage_waehlen')?.argumente).toMatchObject({ art: 'ordner' });
  });

  it('"In Ordner öffnen" macht aus der Einzeldatei ihren Ordner mit der Datei als Seite', async () => {
    const t = new Attrappe();
    t.antworten.ablage_ordner_von = () => FREIGABE;
    const datei = (await oeffnen(t, 'd1')) as Arbeitsbereich & { ordnerOeffnen(): Promise<unknown> };
    const r = (await datei.ordnerOeffnen()) as { ok: boolean; wert: { bereich: Arbeitsbereich; seite: string } };
    expect(r.ok && r.wert.seite).toBe('Brief.txt');
    expect(t.aufrufe.find((a) => a.befehl === 'ablage_ordner_von')?.argumente).toEqual({ id: 'd1' });
    expect(r.wert.bereich.id).toBe('b1');
  });

  it('Übergaben und abgelegte Dateien', async () => {
    const t = new Attrappe();
    const ablage = new TauriAblage(t);
    t.antworten.uebergabe_abholen = () => ['d1'];
    expect(await ablage.uebergabenAbholen()).toEqual(['d1']);
    t.antworten.abgelegt_oeffnen = () => 'b1';
    const r = await ablage.abgelegtOeffnen(0);
    expect(r.ok && r.wert.name).toBe('Notizen');
    t.antworten.ziehen_ansehen = () => 'ordner';
    expect(await ablage.ziehenAnsehen()).toBe('ordner');
    t.antworten.ziehen_ansehen = () => 'datei';
    expect(await ablage.ziehenAnsehen()).toBeNull();
    t.antworten.ablegen_uebernehmen = (a) => [{ nr: 0, name: (a.argumente as { namen: string[] }).namen[0], art: 'dokument' }];
    expect(await ablage.ablegenUebernehmen(['Brief.md'])).toEqual([{ nr: 0, name: 'Brief.md', art: 'dokument' }]);
    expect(t.aufrufe.at(-1)).toEqual({ befehl: 'ablegen_uebernehmen', argumente: { namen: ['Brief.md'] } });
  });

  it('Sync-Dienst: nur vollständige Adressen, Anbindung aus der Einstellung', async () => {
    expect(syncAnbindung('https://markdowncraft.example')).toEqual({ schnittstelle: 'https://markdowncraft.example/api/v1' });
    expect(syncAnbindung('/')).toBeNull();
    expect(syncAnbindung('markdowncraft.test')).toBeNull();
    const t = new Attrappe();
    const ablage = new TauriAblage(t);
    t.antworten.konfiguration_lesen = () => ({ standard: {} });
    expect(await ablage.anbindung()).toBeNull();
    t.antworten.konfiguration_lesen = () => ({ syncDienst: 'https://s.test', cloud: 'https://w.test', standard: { syncDienst: 'https://s.test' } });
    expect(await ablage.anbindung()).toEqual({ schnittstelle: 'https://s.test/api/v1' });
  });
});

describe('Ablage tauri: Speicher der App', () => {
  it('legt ein Dokument mit Kennung und Inhalt an; der Bereich kennt seinen Ort', async () => {
    const t = new Attrappe();
    const neu = { id: '6f1c2a52-6a39-4d7e-9a4f-2f6f0a0c1b11', name: 'Neu.md', wurzel: '/App/dokumente/x', einzeldatei: 'Neu.md', speicher: true, zuletzt: 40 };
    t.antworten.ablage_dokument_anlegen = () => neu;
    t.antworten.ablage_oeffnen = () => ({ ...neu, sitzung: 's1' });
    const ablage = new TauriAblage(t);
    expect(ablage.orte).toEqual(['ordner', 'app']);
    const r = await ablage.einzeldateiZiele().imSpeicherAnlegen?.('Neu.md', new TextEncoder().encode('# Neu\n'), neu.id);
    expect(r?.ok).toBe(true);
    if (!r?.ok) return;
    expect((r.wert as unknown as { speicherOrt: string }).speicherOrt).toBe('app');
    expect(t.aufrufe.find((a) => a.befehl === 'ablage_dokument_anlegen')?.argumente).toEqual({ id: neu.id, name: 'Neu.md' });
    const schreiben = t.aufrufe.find((a) => a.befehl === 'bereich_schreiben');
    expect(new TextDecoder().decode(schreiben?.argumente as Uint8Array)).toBe('# Neu\n');
    const ordner = await oeffnen(new Attrappe(), 'b1');
    expect((ordner as unknown as { speicherOrt: string }).speicherOrt).toBe('ordner');
  });
});
