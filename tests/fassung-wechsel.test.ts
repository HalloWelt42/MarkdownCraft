/**
 * Fassungswechsel: nie während der Bearbeitung, nur bei passendem Anlass, je Fassung ein Versuch; eine Seite,
 * die schon die neue Fassung ist, übernimmt ohne Neuladen.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fassungEntscheiden, type FassungsLage } from '../src/vorrat/fassung';
import { Ruhe } from '../src/kern/ruhe';
import { EntwurfBereich } from '../src/ablage/gemeinsam';
import { gut, type Arbeitsbereich } from '../src/ablage/schnittstelle';
import { nochNirgends, SicherungsBereich } from '../src/ablage/sicherung';

const lage = (o: Partial<FassungsLage> = {}): FassungsLage => ({
  wartet: true,
  gleich: false,
  ruhig: true,
  versucht: false,
  imStartfenster: false,
  anlass: 'seitenwechsel',
  ...o,
});

describe('Entscheidung', () => {
  it('ohne wartende Fassung nichts; schon dieselbe Fassung: übernehmen ohne Neuladen', () => {
    expect(fassungEntscheiden(lage({ wartet: false }))).toBe('nichts');
    expect(fassungEntscheiden(lage({ gleich: true, ruhig: false }))).toBe('uebernehmen');
  });

  it('lädt von selbst beim Seitenwechsel, wenn das Fenster nach vorn kommt und im Startfenster', () => {
    expect(fassungEntscheiden(lage({ anlass: 'seitenwechsel' }))).toBe('neu_laden');
    expect(fassungEntscheiden(lage({ anlass: 'sichtbar' }))).toBe('neu_laden');
    expect(fassungEntscheiden(lage({ anlass: 'start', imStartfenster: true }))).toBe('neu_laden');
    expect(fassungEntscheiden(lage({ anlass: 'takt', imStartfenster: true }))).toBe('neu_laden');
  });

  it('nie während der Bearbeitung und nie außerhalb eines Anlasses: dann die Taste', () => {
    expect(fassungEntscheiden(lage({ ruhig: false }))).toBe('taste');
    expect(fassungEntscheiden(lage({ anlass: 'takt' }))).toBe('taste');
    expect(fassungEntscheiden(lage({ anlass: 'start' }))).toBe('taste');
  });

  it('je Fassung nur ein selbsttätiger Versuch', () => {
    expect(fassungEntscheiden(lage({ versucht: true }))).toBe('taste');
  });

  it('die Taste lädt nur in Ruhe, auch nach einem Versuch', () => {
    expect(fassungEntscheiden(lage({ anlass: 'taste', versucht: true }))).toBe('neu_laden');
    expect(fassungEntscheiden(lage({ anlass: 'taste', ruhig: false }))).toBe('nichts');
  });
});

describe('Ruhe', () => {
  it('Sperren, Bedingungen und die Frist nach der letzten Eingabe', () => {
    let jetzt = 0;
    const r = new Ruhe(() => jetzt, 5_000);
    expect(r.ruhig()).toBe(true);
    const frei = r.halten('dialog');
    expect(r.gruende()).toEqual(['dialog']);
    frei();
    let gespeichert = false;
    const weg = r.bedingung(() => gespeichert);
    expect(r.ruhig()).toBe(false);
    gespeichert = true;
    expect(r.ruhig()).toBe(true);
    r.eingabe();
    jetzt = 4_000;
    expect(r.ruhig()).toBe(false);
    expect(r.ruhig({ eingabeEgal: true })).toBe(true);
    jetzt = 5_000;
    expect(r.ruhig()).toBe(true);
    weg();
    gespeichert = false;
    expect(r.ruhig()).toBe(true);
  });

  it('eine Bedingung nur für das Laden von selbst hält das Laden auf, nicht die Taste', () => {
    const r = new Ruhe(() => 0, 5_000);
    let nochNirgends = true;
    const weg = r.bedingung(() => !nochNirgends, { nurVonSelbst: true });
    expect(r.ruhig()).toBe(false);
    expect(r.ruhig({ eingabeEgal: true })).toBe(true);
    nochNirgends = false;
    expect(r.ruhig()).toBe(true);
    nochNirgends = true;
    weg();
    expect(r.ruhig()).toBe(true);
  });
});

describe('Neues Dokument vor dem ersten Schreiben', () => {
  const anlegen = async (name: string, _daten: Uint8Array, id: string) => gut(new EntwurfBereich(id, name) as Arbeitsbereich);

  it('Entwurf und Sicherung ohne Datei liegen noch nirgends, nach dem ersten Schreiben schon', async () => {
    expect(nochNirgends(null)).toBe(false);
    expect(nochNirgends(new EntwurfBereich('entwurf-1', 'Neu'))).toBe(true);
    const sicherung = new SicherungsBereich({ id: 's', name: 'Handschrift.handschrift.svg', anlegen, ort: 'browser' });
    expect(nochNirgends(sicherung)).toBe(true);
    await sicherung.schreibeText('Handschrift.handschrift.svg', '<svg/>');
    expect(nochNirgends(sicherung)).toBe(false);
  });

  it('die Hülle hält damit das Laden von selbst auf, ein Wechsel bleibt ein Anlass', () => {
    const quelle = readFileSync('src/oberflaeche/dienste/ohne-netz.svelte.ts', 'utf-8');
    expect(quelle).toContain('ruhe.bedingung(() => !nochNirgends(arbeitsbereich.zustand.bereich), { nurVonSelbst: true })');
    expect(quelle).toContain('beiWechsel(() => dokumente.zustand.aktuell?.pfad);');
    expect(quelle).toContain('beiWechsel(() => arbeitsbereich.zustand.bereich?.id);');
  });
});
