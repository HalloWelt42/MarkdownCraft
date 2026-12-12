/**
 *, Gegenprüfung: Grenzfälle von "Automatisch speichern aus" (Umbenennen der offenen Seite, Umschalten der
 * Regel bei offenen Änderungen), Byte-genauigkeit der Sicherung ohne Ort.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { FAEHIGKEITEN_ORDNER, OrdnerArbeitsbereich } from '../src/ablage/gemeinsam';
import { gut } from '../src/ablage/schnittstelle';
import { SicherungsBereich } from '../src/ablage/sicherung';
import { zuruecksetzen } from '../src/kern/einstellungen.svelte';
import { ArbeitsbereichKern } from '../src/kern/arbeitsbereich.svelte';
import { DokumentKern } from '../src/kern/dokument.svelte';
import { EreignisBus, type KernEreignisse } from '../src/kern/ereignisse';
import { adressenAttrappe, attrappe } from './ablage-attrappe';

beforeEach(() => {
  zuruecksetzen();
});

const warte = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function kernMit(dateien: Record<string, string>, an: () => boolean, mitMove = false) {
  const fs = await attrappe(dateien, { mitMove }).bereit();
  const bereich = new OrdnerArbeitsbereich({
    id: 'g', name: 'Gegen', art: 'browser-speicher', wurzel: fs.wurzel, faehigkeiten: FAEHIGKEITEN_ORDNER, beobachter: null,
    uhr: () => fs.uhr.jetzt, adressen: adressenAttrappe(),
  });
  const bus = new EreignisBus<KernEreignisse>();
  const ab = new ArbeitsbereichKern(bus);
  await ab.oeffnen(bereich);
  const dok = new DokumentKern({ arbeitsbereich: ab, bus, adressen: adressenAttrappe(), autoRegel: () => ({ an: an(), nachMs: 5 }) });
  return { fs, dok, ab };
}

describe('Automatisch speichern aus: Grenzfälle', () => {
  for (const mitMove of [false, true]) {
    it(`Umbenennen der offenen Seite nimmt die ungespeicherten Änderungen mit (move ${mitMove ? 'ja' : 'nein'})`, async () => {
      const { fs, dok, ab } = await kernMit({ 'Alt.md': '# Alt\n' }, () => false, mitMove);
      await dok.oeffnen('Alt.md');
      dok.geaendert(() => '# Alt\n\nUngespeichert\n');
      const r = await ab.umbenennen('Alt.md', 'Neu');
      expect(r.ok).toBe(true);
      expect(dok.zustand.aktuell?.pfad).toBe('Neu.md');
      expect(dok.hatUngespeichertes()).toBe(true);
      expect(fs.lesen('Neu.md')).toBe('# Alt\n');
      await dok.jetztSpeichern();
      expect(dok.zustand.aktuell?.zustand).toBe('gespeichert');
      expect(fs.lesen('Neu.md')).toBe('# Alt\n\nUngespeichert\n');
    });
  }

  it('wieder eingeschaltet speichert ohne weiteren Tastendruck', async () => {
    let an = false;
    const { fs, dok } = await kernMit({ 'a.md': '# A\n' }, () => an);
    await dok.oeffnen('a.md');
    dok.geaendert(() => '# A\n\nNeu\n');
    an = true;
    dok.regelGeaendert();
    await warte(30);
    expect(fs.lesen('a.md')).toBe('# A\n\nNeu\n');
    expect(dok.hatUngespeichertes()).toBe(false);
  });

  it('ausgeschaltet, während die Wartezeit läuft: es wird nicht mehr von selbst gespeichert', async () => {
    let an = true;
    const { fs, dok } = await kernMit({ 'a.md': '# A\n' }, () => an);
    await dok.oeffnen('a.md');
    dok.geaendert(() => '# A\n\nNeu\n');
    an = false;
    dok.regelGeaendert();
    await warte(30);
    expect(fs.lesen('a.md')).toBe('# A\n');
    expect(dok.hatUngespeichertes()).toBe(true);
  });
});

describe('Sicherung ohne Ort: Byte-genau', () => {
  it('legt genau die Bytes des Textes an (BOM, CRLF, ohne Zeilenende am Schluss, Umlaute)', async () => {
    const text = '﻿# Überschrift\r\n\r\nGrüße  \r\n- [ ] Aufgabe\r\n\tEingerückt';
    let angelegt: Uint8Array | null = null;
    const ziel = await attrappe({}).bereit();
    const sicherung = new SicherungsBereich({
      id: 'id-1', name: 'Neu.md', ort: 'browser',
      anlegen: async (name, daten) => {
        angelegt = daten;
        await ziel.schreiben(name, new TextDecoder('utf-8', { ignoreBOM: true }).decode(daten));
        return gut(new OrdnerArbeitsbereich({
          id: 'id-1', name, art: 'browser-speicher', wurzel: ziel.wurzel, faehigkeiten: FAEHIGKEITEN_ORDNER, beobachter: null,
          uhr: () => ziel.uhr.jetzt, adressen: adressenAttrappe(),
        }));
      },
    });
    const r = await sicherung.schreibeText('Neu.md', text, { neu: true });
    expect(r.ok).toBe(true);
    expect(angelegt).toEqual(new TextEncoder().encode(text));
    const gelesen = await sicherung.leseText('Neu.md');
    expect(gelesen.ok && gelesen.wert.text).toBe(text);
  });
});
