/**
 * Handschrift-Notiz als Notizart im Seitenbaum. Anlegen (im Ordner Handschrift/ oder unter einer Seite),
 * Symbol und Art im Baum, Öffnen als Dokument der Art Handschrift, automatisches Speichern, Umbenennen, Verschieben und
 * Papierkorb wie bei Seiten (Endung bleibt), keine Unterseiten, kein SVG-Text in der Suche; Lesefassung am Telefon.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OrdnerArbeitsbereich, FAEHIGKEITEN_ORDNER } from '../src/ablage/gemeinsam';
import { blattLesen, blattSchreiben } from '../src/handschrift/format/svg';
import { neuesBlatt, strichGestuft } from '../src/handschrift/modell';
import { ArbeitsbereichKern } from '../src/kern/arbeitsbereich.svelte';
import { DokumentKern } from '../src/kern/dokument.svelte';
import { EreignisBus, type KernEreignisse } from '../src/kern/ereignisse';
import { einstellungen, zuruecksetzen } from '../src/kern/einstellungen.svelte';
import { istHandschriftKnoten } from '../src/kern/seitenbaum';
import { telefonNach } from '../src/oberflaeche/schreibseite/geraet';
import { adressenAttrappe, attrappe } from './ablage-attrappe';

async function mit(dateien: Record<string, string>) {
  const fs = await attrappe(dateien).bereit();
  const bereich = new OrdnerArbeitsbereich({
    id: `h-${Math.random()}`,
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
  const dok = new DokumentKern({ arbeitsbereich: kern, bus, adressen: adressenAttrappe() });
  return { fs, kern, dok };
}

const LEER = blattSchreiben(neuesBlatt());

function mitStrich(): string {
  const b = neuesBlatt();
  b.striche.push(strichGestuft({
    id: 's-1', werkzeug: 'fueller', farbe: 'text', staerke: 3.5, beginn: 1_764_700_000_000, ohneDruck: false,
    punkte: [{ x: 10, y: 120, t: 0, druck: 0.4, azimut: 0.5, hoehe: 1.2 }, { x: 40, y: 125, t: 8.3, druck: 0.6, azimut: 0.5, hoehe: 1.2 }],
  }));
  return blattSchreiben(b);
}

beforeEach(() => {
  zuruecksetzen();
  einstellungen.autoSpeichern.vorgabe.nachMs = 5;
  localStorage.clear();
});

describe('Handschrift-Notiz im Seitenbaum', () => {
  it('ohne Ort entsteht sie im Ordner Handschrift/, mit eindeutigem Namen', async () => {
    const { kern, fs } = await mit({ 'Start.md': '# Start\n' });
    const a = await kern.handschriftAnlegen(null, 'Skizze', LEER);
    const b = await kern.handschriftAnlegen(null, 'Skizze', LEER);
    expect(a.ok && a.wert).toBe('Handschrift/Skizze.handschrift.svg');
    expect(b.ok && b.wert).toBe('Handschrift/Skizze 2.handschrift.svg');
    expect(fs.lesen('Handschrift/Skizze.handschrift.svg')).toBe(LEER);
    const knoten = kern.knoten('Handschrift/Skizze.handschrift.svg');
    expect(knoten).toMatchObject({ art: 'seite', titel: 'Skizze', datei: 'Handschrift/Skizze.handschrift.svg' });
    expect(knoten && istHandschriftKnoten(knoten)).toBe(true);
    expect(kern.zustand.baum.map((k) => k.titel)).toEqual(['Handschrift', 'Start']);
  });

  it('unter einer Seite wie eine Unterseite; selbst hat sie keine Unterseiten', async () => {
    const { kern } = await mit({ 'Projekt.md': '# Projekt\n' });
    const r = await kern.handschriftAnlegen('Projekt.md', 'Plan', LEER);
    expect(r.ok && r.wert).toBe('Projekt/Plan.handschrift.svg');
    expect(kern.knoten('Projekt.md')?.kinder.map((k) => k.titel)).toEqual(['Plan']);
    const unter = await kern.seiteAnlegen('Projekt/Plan.handschrift.svg', 'Kind');
    expect(unter.ok).toBe(false);
  });

  it('ein Ordner gleichen Namens wird nicht zu ihren Unterseiten', async () => {
    const { kern } = await mit({ 'Skizze.handschrift.svg': LEER, 'Skizze/Teil.md': '' });
    expect(kern.knoten('Skizze.handschrift.svg')?.kinder).toEqual([]);
    expect(kern.knoten('Skizze')?.kinder.map((k) => k.titel)).toEqual(['Teil']);
  });

  it('Umbenennen, Verschieben und Papierkorb behalten die Endung', async () => {
    const { kern, fs } = await mit({ 'Ziel.md': '', 'Handschrift/Alt.handschrift.svg': mitStrich() });
    const u = await kern.umbenennen('Handschrift/Alt.handschrift.svg', 'Neu');
    expect(u.ok && u.wert).toBe('Handschrift/Neu.handschrift.svg');
    const v = await kern.verschieben('Handschrift/Neu.handschrift.svg', 'Ziel.md');
    expect(v.ok && v.wert).toBe('Ziel/Neu.handschrift.svg');
    expect(fs.lesen('Ziel/Neu.handschrift.svg')).toBe(mitStrich());
    const d = await kern.duplizieren('Ziel/Neu.handschrift.svg');
    expect(d.ok && d.wert).toBe('Ziel/Neu Kopie.handschrift.svg');
    const p = await kern.inPapierkorb('Ziel/Neu.handschrift.svg');
    expect(p.ok).toBe(true);
    expect(kern.knoten('Ziel/Neu.handschrift.svg')).toBeUndefined();
  });

  it('kommt nur mit Titel in die Suche, nie mit dem Text der SVG', async () => {
    const { kern } = await mit({ 'Handschrift/Einkauf.handschrift.svg': mitStrich() });
    await kern.neuLaden();
    expect(kern.seitenNachTitel('Einkauf').map((t) => t.pfad)).toEqual(['Handschrift/Einkauf.handschrift.svg']);
    expect(kern.suchen('fueller')).toEqual([]);
    expect(kern.suchen('tinte')).toEqual([]);
  });
});

describe('Handschrift-Notiz als Dokument', () => {
  it('öffnet als Art Handschrift und speichert Änderungen automatisch', async () => {
    const { fs, dok } = await mit({ 'Handschrift/Skizze.handschrift.svg': LEER });
    const r = await dok.oeffnen('Handschrift/Skizze.handschrift.svg');
    expect(r.ok && r.wert).toMatchObject({ art: 'handschrift', titel: 'Skizze', nurQuelltext: false, text: LEER });
    const neu = mitStrich();
    dok.geaendert(() => neu);
    await vi.waitFor(() => expect(fs.lesen('Handschrift/Skizze.handschrift.svg')).toBe(neu));
    const gelesen = blattLesen(fs.lesen('Handschrift/Skizze.handschrift.svg') ?? '');
    expect(gelesen.ok && gelesen.blatt.striche[0].punkte).toHaveLength(2);
  });
});

describe('Lesefassung', () => {
  it('hängt am Gerät: Telefon nur mit Finger und kurzer Bildschirmseite, Tablet im geteilten Bildschirm schreibt', () => {
    expect(telefonNach({ kurzeSeite: 393, grob: true })).toBe(true);
    expect(telefonNach({ kurzeSeite: 744, grob: true })).toBe(false);
    expect(telefonNach({ kurzeSeite: 393, grob: false })).toBe(false);
  });
});
