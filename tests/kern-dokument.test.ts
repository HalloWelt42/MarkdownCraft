import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OrdnerArbeitsbereich, FAEHIGKEITEN_ORDNER } from '../src/ablage/gemeinsam';
import { gut, schlecht, type FehlerArt } from '../src/ablage/schnittstelle';
import type { AusgangsMeldung } from '../src/ablage/ausgang-anzeige';
import { ArbeitsbereichKern } from '../src/kern/arbeitsbereich.svelte';
import { DokumentKern } from '../src/kern/dokument.svelte';
import { EreignisBus, type KernEreignisse } from '../src/kern/ereignisse';
import { einstellungen, zuruecksetzen } from '../src/kern/einstellungen.svelte';
import { adressenAttrappe, attrappe, AttrappenDatei } from './ablage-attrappe';

async function dokumentMit(dateien: Record<string, string>) {
  const fs = await attrappe(dateien).bereit();
  const bereich = new OrdnerArbeitsbereich({
    id: 'd',
    name: 'Test',
    art: 'browser-speicher',
    wurzel: fs.wurzel,
    faehigkeiten: FAEHIGKEITEN_ORDNER,
    beobachter: null,
    uhr: () => fs.uhr.jetzt,
    adressen: adressenAttrappe(),
  });
  const bus = new EreignisBus<KernEreignisse>();
  const kern = new ArbeitsbereichKern(bus);
  await kern.oeffnen(bereich);
  const adressen = adressenAttrappe();
  const dok = new DokumentKern({ arbeitsbereich: kern, bus, adressen });
  return { fs, bereich, kern, dok, bus, adressen };
}

beforeEach(() => {
  zuruecksetzen();
  einstellungen.autoSpeichern.vorgabe.nachMs = 5;
});

describe('Dokument: Öffnen und Speichern', () => {
  it('öffnet ohne zu schreiben und speichert erst nach echter Änderung', async () => {
    const { fs, dok } = await dokumentMit({ 'a.md': '# A\n' });
    const r = await dok.oeffnen('a.md');
    expect(r.ok && r.wert).toMatchObject({ pfad: 'a.md', titel: 'a', text: '# A\n', zustand: 'gespeichert', nurQuelltext: false });
    const datei = fs.finden('a.md') as AttrappenDatei;
    const vorher = datei.schreibvorgaenge;
    dok.geaendert(() => '# A\n');
    await dok.jetztSpeichern();
    expect(datei.schreibvorgaenge).toBe(vorher);
    expect(dok.zustand.aktuell?.zustand).toBe('gespeichert');
    let text = '# A\n\nNeu';
    dok.geaendert(() => text);
    expect(dok.zustand.aktuell?.zustand).toBe('ungespeichert');
    await vi.waitFor(() => expect(fs.lesen('a.md')).toBe('# A\n\nNeu'));
    await vi.waitFor(() => expect(dok.zustand.aktuell?.zustand).toBe('gespeichert'));
    text = 'Weiter';
    dok.geaendert(() => text);
    await dok.schliessen();
    expect(fs.lesen('a.md')).toBe('Weiter');
    expect(dok.zustand.aktuell).toBeNull();
  });

  it('große Dateien öffnen nur im Quelltext', async () => {
    const { dok } = await dokumentMit({ 'gross.md': 'x'.repeat(2 * 1024 * 1024 + 1) });
    const r = await dok.oeffnen('gross.md');
    expect(r.ok && r.wert.nurQuelltext).toBe(true);
  });

  it('Ordner ohne Datei: die Datei entsteht beim ersten Speichern', async () => {
    const { fs, dok, kern } = await dokumentMit({ 'Notizen/a.md': '' });
    const r = await dok.oeffnen('Notizen');
    expect(r.ok && r.wert.pfad).toBe('Notizen.md');
    dok.geaendert(() => 'Text der Ordnerseite');
    await dok.jetztSpeichern();
    expect(fs.lesen('Notizen.md')).toBe('Text der Ordnerseite');
    await vi.waitFor(() => expect(kern.knoten('Notizen')?.datei).toBe('Notizen.md'));
  });

  it('meldet Fehler verständlich, ohne rohe Ausnahmetexte', async () => {
    const { dok, fs } = await dokumentMit({ 'a.md': 'A' });
    await dok.oeffnen('a.md');
    const datei = fs.finden('a.md') as AttrappenDatei;
    datei.createWritable = async () => {
      const f = new Error('QuotaExceededError: intern');
      f.name = 'QuotaExceededError';
      throw f;
    };
    dok.geaendert(() => 'B');
    await dok.jetztSpeichern();
    expect(dok.zustand.aktuell?.zustand).toBe('fehler');
    expect(dok.zustand.aktuell?.meldung).toContain('Der Speicher ist voll');
    expect(dok.zustand.aktuell?.meldung).not.toContain('intern');
  });
});

describe('Dokument: Konflikte und Änderungen von außen', () => {
  it('erkennt Konflikt beim Speichern und löst ihn mit der eigenen Version', async () => {
    const { fs, dok } = await dokumentMit({ 'a.md': 'eins' });
    await dok.oeffnen('a.md');
    await fs.schreiben('a.md', 'von außen');
    dok.geaendert(() => 'meins');
    await dok.jetztSpeichern();
    const doc = dok.zustand.aktuell;
    expect(doc?.zustand).toBe('konflikt');
    expect(doc?.fremdText).toBe('von außen');
    expect(fs.lesen('a.md')).toBe('von außen');
    await dok.konfliktLoesen('meine');
    expect(fs.lesen('a.md')).toBe('meins');
    expect(dok.zustand.aktuell?.zustand).toBe('gespeichert');
  });

  it('löst Konflikt mit der Datei und meldet den neuen Text', async () => {
    const { fs, dok } = await dokumentMit({ 'a.md': 'eins' });
    await dok.oeffnen('a.md');
    const neu: string[] = [];
    dok.beiNeuGeladen((t, anlass) => neu.push(`${anlass}: ${t}`));
    await fs.schreiben('a.md', 'von außen');
    dok.geaendert(() => 'meins');
    await dok.jetztSpeichern();
    await dok.konfliktLoesen('datei');
    expect(neu).toEqual(['aussen: von außen']);
    expect(dok.zustand.aktuell).toMatchObject({ zustand: 'gespeichert', text: 'von außen' });
    expect(fs.lesen('a.md')).toBe('von außen');
  });

  it('gleicher Text von außen ist kein Konflikt', async () => {
    const { fs, dok } = await dokumentMit({ 'a.md': 'eins' });
    await dok.oeffnen('a.md');
    await fs.schreiben('a.md', 'zwei');
    dok.geaendert(() => 'zwei');
    await dok.jetztSpeichern();
    expect(dok.zustand.aktuell?.zustand).toBe('gespeichert');
  });

  it('lädt ohne eigene Änderungen neu, mit eigenen Änderungen wird es ein Konflikt', async () => {
    const { fs, dok, bereich, kern } = await dokumentMit({ 'a.md': 'eins' });
    await dok.oeffnen('a.md');
    const neu: string[] = [];
    dok.beiNeuGeladen((t) => neu.push(t));
    bereich.ueberwachen(() => undefined);
    await bereich.jetztAbgleichen();
    await fs.schreiben('a.md', 'zwei');
    await bereich.jetztAbgleichen();
    await kern.aussenVerarbeiten();
    await vi.waitFor(() => expect(neu).toEqual(['zwei']));
    dok.geaendert(() => 'eigene');
    await fs.schreiben('a.md', 'drei');
    await bereich.jetztAbgleichen();
    await kern.aussenVerarbeiten();
    await vi.waitFor(() => expect(dok.zustand.aktuell?.zustand).toBe('konflikt'));
    expect(dok.zustand.aktuell?.fremdText).toBe('drei');
  });

  it('folgt dem Umbenennen und lädt nach Linkanpassung neu', async () => {
    const { dok, kern } = await dokumentMit({ 'Start.md': '[B](B.md)', 'B.md': '' });
    await dok.oeffnen('Start.md');
    const neu: string[] = [];
    dok.beiNeuGeladen((t) => neu.push(t));
    await kern.umbenennen('B.md', 'C');
    await vi.waitFor(() => expect(neu).toEqual(['[B](C.md)']));
    await kern.umbenennen('Start.md', 'Anfang');
    expect(dok.zustand.aktuell).toMatchObject({ pfad: 'Anfang.md', titel: 'Anfang' });
  });

  it('speichert ausstehende Änderungen vor dem Wechsel', async () => {
    const { fs, dok } = await dokumentMit({ 'a.md': 'A', 'b.md': 'B' });
    await dok.oeffnen('a.md');
    dok.geaendert(() => 'A2');
    const r = await dok.oeffnen('b.md');
    expect(r.ok).toBe(true);
    expect(fs.lesen('a.md')).toBe('A2');
  });

  it('wechselt nicht, solange ein Konflikt offen ist', async () => {
    const { fs, dok } = await dokumentMit({ 'a.md': 'A', 'b.md': 'B' });
    await dok.oeffnen('a.md');
    await fs.schreiben('a.md', 'fremd');
    dok.geaendert(() => 'meins');
    const r = await dok.oeffnen('b.md');
    expect(r.ok ? 'ok' : r.fehler.art).toBe('konflikt');
    expect(dok.zustand.aktuell?.pfad).toBe('a.md');
  });
});

describe('Dokument: Neu und Speichern unter', () => {
  it('nimmt Anhänge aus dem Entwurf mit und passt Verweise an', async () => {
    einstellungen.anhangOrdner = '{seite}.assets';
    const { fs, dok, adressen } = await dokumentMit({ 'Ordner/': '' });
    await dok.neu();
    const verweis = await dok.anhangSpeichern(new File([new Uint8Array([1, 2])], 'bild.png'));
    expect(verweis.ok && verweis.wert).toEqual({ verweis: 'entwurf.assets/bild.png', schonDa: false });
    if (!verweis.ok) return;
    expect(await dok.anzeigeUrl(verweis.wert.verweis)).toMatch(/^blob:/);
    expect(await dok.anhangLesen(verweis.wert.verweis)).toEqual(new Uint8Array([1, 2]));
    const text = `# Idee\n\n![Bild](${verweis.wert.verweis})\n`;
    dok.geaendert(() => text);
    expect(dok.hatUngespeichertes()).toBe(true);
    const neu: string[] = [];
    dok.beiNeuGeladen((t) => neu.push(t));
    const r = await dok.speichernUnter('Ordner', 'Meine Idee');
    expect(r.ok && r.wert).toBe('Ordner/Meine Idee.md');
    expect(fs.lesen('Ordner/Meine Idee.md')).toBe('# Idee\n\n![Bild](Meine%20Idee.assets/bild.png)\n');
    expect(fs.pfade()).toContain('Ordner/Meine Idee.assets/bild.png');
    expect(neu).toEqual(['# Idee\n\n![Bild](Meine%20Idee.assets/bild.png)\n']);
    expect(dok.zustand.aktuell).toMatchObject({ pfad: 'Ordner/Meine Idee.md', zustand: 'gespeichert' });
    expect(adressen.offen.size).toBe(1);
  });

  it('Anhänge einer gespeicherten Seite liegen neben ihr, Namensgleichheit bekommt -1', async () => {
    const { fs, dok } = await dokumentMit({ 'O/s.md': '', 'O/assets/bild.png': 'alt' });
    await dok.oeffnen('O/s.md');
    const v = await dok.anhangSpeichern(new File(['neu'], 'bild.png'));
    expect(v.ok && v.wert).toEqual({ verweis: 'assets/bild-1.png', schonDa: false });
    expect(fs.lesen('O/assets/bild-1.png')).toBe('neu');
    expect((await dok.anhangSchreiben('assets/skizze.excalidraw.svg', '<svg/>')).ok).toBe(true);
    expect(new TextDecoder().decode((await dok.anhangLesen('assets/skizze.excalidraw.svg')) ?? new Uint8Array())).toBe('<svg/>');
    expect(await dok.anzeigeUrl('https://example.org/x.png')).toBe('https://example.org/x.png');
  });

  it('legt denselben Inhalt nur einmal ab, wenn die Seite es verlangt', async () => {
    const { fs, dok } = await dokumentMit({ 'O/s.md': '', 'O/assets/bild.png': 'alt', 'O/assets/anders.png': 'gleich' });
    await dok.oeffnen('O/s.md');
    const einmal = { gleichenInhaltNutzen: true };
    expect(await dok.anhangSpeichern(new File(['alt'], 'bild.png'), einmal)).toEqual({ ok: true, wert: { verweis: 'assets/bild.png', schonDa: true } });
    const unterAnderemNamen = await dok.anhangSpeichern(new File(['gleich'], 'foto.png'), einmal);
    expect(unterAnderemNamen.ok && unterAnderemNamen.wert).toEqual({ verweis: 'assets/anders.png', schonDa: true });
    const neu = await dok.anhangSpeichern(new File(['neu'], 'bild.png'), einmal);
    expect(neu.ok && neu.wert).toEqual({ verweis: 'assets/bild-1.png', schonDa: false });
    const nochmal = await dok.anhangSpeichern(new File(['neu'], 'bild.png'), einmal);
    expect(nochmal.ok && nochmal.wert).toEqual({ verweis: 'assets/bild-1.png', schonDa: true });
    expect(fs.pfade().filter((p) => p.startsWith('O/assets/')).sort()).toEqual(['O/assets/anders.png', 'O/assets/bild-1.png', 'O/assets/bild.png']);
    // Ohne den Wunsch legt jede Datei neu ab: Skizzen und Zeichnungen werden später an ihrem Ort überschrieben.
    const abgelegt = await dok.anhangSpeichern(new File(['alt'], 'bild.png'));
    expect(abgelegt.ok && abgelegt.wert).toEqual({ verweis: 'assets/bild-2.png', schonDa: false });
  });

  it('im Entwurf gilt derselbe Inhalt aus dem Arbeitsspeicher', async () => {
    const { dok } = await dokumentMit({ 'Ordner/': '' });
    expect(dok.anhaengeMoeglich()).toBe(false);
    await dok.neu();
    expect(dok.anhaengeMoeglich()).toBe(true);
    const daten = () => new File([new Uint8Array([7, 8, 9])], 'bild.png');
    const erst = await dok.anhangSpeichern(daten(), { gleichenInhaltNutzen: true });
    const dann = await dok.anhangSpeichern(daten(), { gleichenInhaltNutzen: true });
    expect([erst.ok && erst.wert, dann.ok && dann.wert]).toEqual([
      { verweis: 'assets/bild.png', schonDa: false },
      { verweis: 'assets/bild.png', schonDa: true },
    ]);
  });
});

describe('Dokument: Nachbesserungen', () => {
  it('eine Seite ohne Text legt beim Wechsel ohne Änderung keine Datei an und merkt sich den Knoten', async () => {
    const { fs, dok, bus } = await dokumentMit({ 'Notizen/a.md': 'A' });
    const gemerkt: string[] = [];
    bus.an('geoeffnet', (d) => void gemerkt.push(d.pfad));
    const r = await dok.oeffnen('Notizen');
    expect(r.ok && r.wert.pfad).toBe('Notizen.md');
    await dok.oeffnen('Notizen/a.md');
    expect(fs.lesen('Notizen.md')).toBeUndefined();
    expect(gemerkt).toEqual(['Notizen', 'Notizen/a.md']);
    const ueberDatei = await dok.oeffnen('Notizen.md');
    expect(ueberDatei.ok && ueberDatei.wert).toMatchObject({ pfad: 'Notizen.md', titel: 'Notizen', text: '' });
  });

  it('nach dem Löschen von außen: kein stilles Neuanlegen, Wechsel bleibt möglich, Tippen legt neu an', async () => {
    const { fs, dok, kern, bereich } = await dokumentMit({ 'a.md': 'A', 'b.md': 'B' });
    await dok.oeffnen('a.md');
    bereich.ueberwachen(() => undefined);
    await bereich.jetztAbgleichen();
    fs.entfernen('a.md');
    await bereich.jetztAbgleichen();
    await kern.aussenVerarbeiten();
    await vi.waitFor(() => expect(dok.zustand.aktuell?.zustand).toBe('fehler'));
    expect(dok.hatUngespeichertes()).toBe(false);
    dok.geaendert(() => 'A');
    await dok.jetztSpeichern();
    expect(fs.lesen('a.md')).toBeUndefined();
    dok.geaendert(() => 'A neu');
    await dok.jetztSpeichern();
    expect(fs.lesen('a.md')).toBe('A neu');
    expect(dok.zustand.aktuell?.zustand).toBe('gespeichert');
    fs.entfernen('a.md');
    await bereich.jetztAbgleichen();
    await kern.aussenVerarbeiten();
    await vi.waitFor(() => expect(dok.zustand.aktuell?.zustand).toBe('fehler'));
    const r = await dok.oeffnen('b.md');
    expect(r.ok).toBe(true);
    expect(fs.lesen('a.md')).toBeUndefined();
  });

  it('Schließen verwirft nichts: bei offenem Konflikt bleibt das Dokument offen', async () => {
    const { fs, dok } = await dokumentMit({ 'a.md': 'A' });
    await dok.oeffnen('a.md');
    await fs.schreiben('a.md', 'fremd');
    dok.geaendert(() => 'meins');
    await dok.schliessen();
    expect(dok.zustand.aktuell).toMatchObject({ pfad: 'a.md', zustand: 'konflikt' });
    expect(dok.hatUngespeichertes()).toBe(true);
  });

  it('meldet beim Wechsel den echten Speicherfehler, nicht "unbekannt"', async () => {
    const { fs, dok } = await dokumentMit({ 'a.md': 'A', 'b.md': 'B' });
    await dok.oeffnen('a.md');
    const datei = fs.finden('a.md') as AttrappenDatei;
    datei.createWritable = async () => {
      const f = new Error('NotAllowedError');
      f.name = 'NotAllowedError';
      throw f;
    };
    dok.geaendert(() => 'A2');
    const r = await dok.oeffnen('b.md');
    expect(r.ok ? 'ok' : r.fehler.art).toBe('keine_berechtigung');
    expect(dok.zustand.aktuell?.pfad).toBe('a.md');
  });

  it('nach Umbenennen der offenen Seite (Verschieben durch Kopieren) speichert sie ohne Scheinkonflikt', async () => {
    const { fs, dok, kern } = await dokumentMit({ 'a.md': 'A' });
    await dok.oeffnen('a.md');
    await kern.umbenennen('a.md', 'b');
    expect(dok.zustand.aktuell?.pfad).toBe('b.md');
    dok.geaendert(() => 'A geändert');
    await dok.jetztSpeichern();
    expect(dok.zustand.aktuell?.zustand).toBe('gespeichert');
    expect(fs.lesen('b.md')).toBe('A geändert');
  });
});

describe('Dokument: Ablage, die den Text vor der Antwort ablegt', () => {
  /**
   * Eine Ablage wie "zentral" mit Ausgang: Sie legt jeden Text gleich ab (`abgelegt`), die Antwort gibt der Test frei,
   * je Übergabe mit Annahme oder Fehler. Ohne Ausgang (`mitAusgang` false) ist sie wie ein Ordner oder die Desktop-App:
   * Abgelegt ist der Text erst mit der Antwort.
   */
  async function antwortAufAbruf(mitAusgang = true) {
    einstellungen.autoSpeichern.vorgabe.nachMs = 60_000;
    const d = await dokumentMit({ 'a.md': 'A\n' });
    const uebergeben: { text: string; basisText?: string; antworten(fehler?: FehlerArt | 'ausnahme'): void }[] = [];
    let zeit = 2_000_000;
    d.bereich.schreibeText = (pfad, text, o) =>
      new Promise((ok, scheitern) => {
        const antworten = (fehler?: FehlerArt | 'ausnahme') => {
          if (fehler === 'ausnahme') scheitern(new Error('Ablage kaputt'));
          else ok(fehler ? schlecht(fehler, pfad) : gut({ geaendert: ++zeit, groesse: text.length }));
        };
        uebergeben.push({ text, basisText: o?.basisText, antworten });
        if (mitAusgang) o?.abgelegt?.();
      });
    await d.dok.oeffnen('a.md');
    /** Tippt `text` und speichert; wartet, bis die Ablage ihn hat. `fertig` endet mit allen Antworten. */
    const speichern = async (text: string) => {
      const vorher = uebergeben.length;
      d.dok.geaendert(() => text);
      const fertig = d.dok.jetztSpeichern();
      await vi.waitFor(() => expect(uebergeben).toHaveLength(vorher + 1));
      return { fertig };
    };
    return { ...d, uebergeben, speichern };
  }

  it('der nächste Stand geht an die Ablage, während der vorige auf Antwort wartet; Basis bleibt der bestätigte Text', async () => {
    const { dok, uebergeben, speichern } = await antwortAufAbruf();
    await speichern('A\nB\n');
    const { fertig } = await speichern('A\nB\nC\n');
    expect(uebergeben.map((u) => [u.text, u.basisText])).toEqual([
      ['A\nB\n', 'A\n'],
      ['A\nB\nC\n', 'A\n'],
    ]);
    expect(dok.zustand.aktuell?.zustand).toBe('speichert');
    for (const u of uebergeben) u.antworten();
    await fertig;
    expect(dok.zustand.aktuell).toMatchObject({ text: 'A\nB\nC\n', zustand: 'gespeichert' });
  });

  it('ohne Ausgang beginnt der nächste Schreibvorgang erst nach der Antwort', async () => {
    const { dok, uebergeben, speichern } = await antwortAufAbruf(false);
    await speichern('A\nB\n');
    dok.geaendert(() => 'A\nB\nC\n');
    const fertig = dok.jetztSpeichern();
    await new Promise((r) => setTimeout(r, 50));
    expect(uebergeben).toHaveLength(1);
    uebergeben[0].antworten();
    await vi.waitFor(() => expect(uebergeben).toHaveLength(2));
    expect(uebergeben[1].basisText).toBe('A\nB\n');
    uebergeben[1].antworten();
    await fertig;
    expect(dok.zustand.aktuell).toMatchObject({ text: 'A\nB\nC\n', zustand: 'gespeichert' });
  });

  it('eine Antwort, die erst nach der auf Neueres kommt, ändert nichts mehr', async () => {
    const { dok, uebergeben, speichern } = await antwortAufAbruf();
    await speichern('A\nB\n');
    const { fertig } = await speichern('A\nB\nC\n');
    uebergeben[1].antworten();
    await vi.waitFor(() => expect(dok.zustand.aktuell?.zustand).toBe('gespeichert'));
    uebergeben[0].antworten();
    await fertig;
    expect(dok.zustand.aktuell).toMatchObject({ text: 'A\nB\nC\n', zustand: 'gespeichert' });
    const { fertig: weiter } = await speichern('A\nB\nC\nD\n');
    expect(uebergeben[2].basisText).toBe('A\nB\nC\n');
    uebergeben[2].antworten();
    await weiter;
  });

  it('wird das Neuere abgewiesen, beruht das Nächste auf dem angenommenen Älteren', async () => {
    const { dok, uebergeben, speichern } = await antwortAufAbruf();
    await speichern('A\nB\n');
    const { fertig } = await speichern('A\nB\n' + 'x'.repeat(50));
    uebergeben[0].antworten();
    uebergeben[1].antworten('ablage_voll');
    await fertig;
    expect(dok.zustand.aktuell).toMatchObject({ text: 'A\nB\n', zustand: 'fehler' });
    expect(dok.zustand.aktuell?.meldung).toMatch(/^Speichern hat nicht geklappt/);
    const { fertig: gekuerzt } = await speichern('A\nB\nC\n');
    expect(uebergeben[2].basisText).toBe('A\nB\n');
    uebergeben[2].antworten();
    await gekuerzt;
    expect(dok.zustand.aktuell).toMatchObject({ text: 'A\nB\nC\n', zustand: 'gespeichert' });
    expect(dok.zustand.aktuell?.meldung).toBeUndefined();
  });

  it('wird das Ältere abgewiesen und das Neuere angenommen, gilt die Seite als gespeichert', async () => {
    const { dok, uebergeben, speichern } = await antwortAufAbruf();
    await speichern('A\n' + 'x'.repeat(50));
    const { fertig } = await speichern('A\nB\n');
    expect(uebergeben[1].basisText).toBe('A\n');
    uebergeben[0].antworten('ablage_voll');
    uebergeben[1].antworten();
    await fertig;
    expect(dok.zustand.aktuell).toMatchObject({ text: 'A\nB\n', zustand: 'gespeichert' });
    expect(dok.zustand.aktuell?.meldung).toBeUndefined();
  });

  it('wird das Ältere abgewiesen, nachdem Neueres übergeben ist, bleibt die Basis, auch wenn das Neuere ebenso scheitert', async () => {
    const { dok, uebergeben, speichern } = await antwortAufAbruf();
    await speichern('A\n' + 'x'.repeat(50));
    const { fertig } = await speichern('A\n' + 'x'.repeat(60));
    uebergeben[0].antworten('ablage_voll');
    uebergeben[1].antworten('ablage_voll');
    await fertig;
    expect(dok.zustand.aktuell?.zustand).toBe('fehler');
    const { fertig: gekuerzt } = await speichern('A\nB\n');
    expect(uebergeben[2].basisText).toBe('A\n');
    uebergeben[2].antworten();
    await gekuerzt;
  });

  it('liegt der übergebene Text nur im Gerät, lädt eine Änderung von außen nicht still darüber', async () => {
    einstellungen.autoSpeichern.vorgabe.nachMs = 60_000;
    const { fs, bereich, bus, dok } = await dokumentMit({ 'a.md': 'A\n' });
    // Eine Ablage, die nichts über den Stand im Gerät legt: Lesen liefert, was in der Datei steht.
    bereich.schreibeText = async (_pfad, text) => gut({ geaendert: 9_000_000, groesse: text.length, text, zusammengefuehrt: false, wartet: true });
    await dok.oeffnen('a.md');
    dok.geaendert(() => 'A\nB\n');
    await dok.jetztSpeichern();
    expect(dok.zustand.aktuell?.text).toBe('A\nB\n');
    const neu: string[] = [];
    dok.beiNeuGeladen((t) => neu.push(t));
    await fs.schreiben('a.md', 'X\nA\n');
    await bus.senden('aussenGeaendert', { bereich, aenderungen: [{ art: 'geaendert', pfad: 'a.md' }] });
    await vi.waitFor(() => expect(dok.zustand.aktuell).toMatchObject({ zustand: 'konflikt', text: 'A\nB\n', fremdText: 'X\nA\n' }));
    expect(neu).toEqual([]);
  });

  it('zurück beim Text, der unterwegs ist: nichts Neues, seine Antwort entscheidet', async () => {
    const { dok, uebergeben, speichern } = await antwortAufAbruf();
    const { fertig } = await speichern('A\nB\n');
    dok.geaendert(() => 'A\nB\nC\n');
    dok.geaendert(() => 'A\nB\n');
    await Promise.race([dok.jetztSpeichern(), new Promise((r) => setTimeout(r, 50))]);
    expect(uebergeben).toHaveLength(1);
    expect(dok.zustand.aktuell?.zustand).toBe('speichert');
    uebergeben[0].antworten();
    await fertig;
    await dok.jetztSpeichern();
    expect(dok.zustand.aktuell).toMatchObject({ text: 'A\nB\n', zustand: 'gespeichert' });
  });

  it('wirft die Ablage, beruht der nächste Schreibvorgang wieder auf dem gespeicherten Text', async () => {
    const { uebergeben, speichern } = await antwortAufAbruf();
    const { fertig } = await speichern('A\nB\n');
    uebergeben[0].antworten('ausnahme');
    await fertig;
    const { fertig: weiter } = await speichern('A\nC\n');
    expect(uebergeben[1].basisText).toBe('A\n');
    uebergeben[1].antworten();
    await weiter;
  });

  it('meldet der Ausgang die Annahme, bevor die eigene Antwort kommt, beruht das Nächste schon auf dem angenommenen Text', async () => {
    // Der Ausgang nimmt einen angenommenen Eintrag gleich heraus und meldet es; die Antwort an den Aufrufer kommt erst nach
    // dem ganzen Durchgang. Was dazwischen übergeben wird, bekommt einen eigenen Eintrag und nennt seine Basis selbst.
    const { dok, bereich, uebergeben, speichern } = await antwortAufAbruf();
    const melden: ((m: AusgangsMeldung) => void)[] = [];
    Object.assign(bereich, {
      verbindung: 'verbunden',
      ausstehend: () => false,
      abgelehnt: () => undefined,
      beiAusgang: (r: (m: AusgangsMeldung) => void) => (melden.push(r), () => undefined),
    });
    await dok.oeffnen('a.md');
    const { fertig } = await speichern('A\nB\n');
    for (const r of melden) r({ art: 'gesendet', pfad: 'a.md', gesendet: 'A\nB\n', gilt: { text: 'A\nB\n', fassung: { geaendert: 9, groesse: 4 } } });
    const { fertig: weiter } = await speichern('A\nB\nC\n');
    // Eine Meldung über einen Text, den das Dokument nie übergeben hat, hebt nichts an.
    for (const r of melden) r({ art: 'gesendet', pfad: 'a.md', gesendet: 'fremd\n', gilt: { text: 'fremd\n', fassung: { geaendert: 10, groesse: 6 } } });
    const { fertig: danach } = await speichern('A\nB\nC\nD\n');
    expect(uebergeben.map((u) => u.basisText)).toEqual(['A\n', 'A\nB\n', 'A\nB\n']);
    for (const u of uebergeben) u.antworten();
    await Promise.all([fertig, weiter, danach]);
    expect(dok.zustand.aktuell).toMatchObject({ text: 'A\nB\nC\nD\n', zustand: 'gespeichert' });
  });

  it('eine Annahme an einem anderen Pfad hebt die Basis nur, wenn der Ausgang dieses Dokument als Ziel nennt', async () => {
    // Welche Seiten eine Annahme hebt, entscheidet der Ausgang; der Kern rechnet nichts nach.
    const { dok, bereich, uebergeben, speichern } = await antwortAufAbruf();
    const melden: ((m: AusgangsMeldung) => void)[] = [];
    Object.assign(bereich, {
      verbindung: 'verbunden',
      ausstehend: () => false,
      abgelehnt: () => undefined,
      beiAusgang: (r: (m: AusgangsMeldung) => void) => (melden.push(r), () => undefined),
    });
    await dok.oeffnen('a.md');
    const { fertig } = await speichern('A\nB\n');
    const gilt = { text: 'A\nB\n', fassung: { geaendert: 9, groesse: 4 } };
    for (const r of melden) r({ art: 'gesendet', pfad: 'alt.md', gesendet: 'A\nB\n', gilt });
    for (const r of melden) r({ art: 'gesendet', pfad: 'alt.md', gesendet: 'A\nB\n', gilt, ziele: ['alt.md', 'b.md'] });
    const { fertig: weiter } = await speichern('A\nB\nC\n');
    for (const r of melden) r({ art: 'gesendet', pfad: 'alt.md', gesendet: 'A\nB\n', gilt, ziele: ['b.md', 'a.md'] });
    const { fertig: danach } = await speichern('A\nB\nC\nD\n');
    expect(uebergeben.map((u) => u.basisText)).toEqual(['A\n', 'A\n', 'A\nB\n']);
    for (const u of uebergeben) u.antworten();
    await Promise.all([fertig, weiter, danach]);
  });

  it('verworfen, während ein Text unterwegs ist: der Editor zeigt ihn, seine Antwort entscheidet', async () => {
    const { dok, uebergeben, speichern } = await antwortAufAbruf();
    const { fertig } = await speichern('A\nB\n');
    const neuGeladen: string[] = [];
    dok.beiNeuGeladen((text) => neuGeladen.push(text));
    dok.geaendert(() => 'A\nB\nC\n');
    dok.aenderungenVerwerfen();
    expect(neuGeladen).toEqual(['A\nB\n']);
    expect(dok.zustand.aktuell?.zustand).toBe('speichert');
    uebergeben[0].antworten();
    await fertig;
    expect(dok.zustand.aktuell).toMatchObject({ text: 'A\nB\n', zustand: 'gespeichert' });
  });
});
