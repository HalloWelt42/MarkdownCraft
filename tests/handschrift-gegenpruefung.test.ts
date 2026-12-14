/**
 *, Gegenprüfung: Ein Strich unter dem Stift geht beim Verlassen der Seite nicht verloren, Links auf eine
 * Handschrift-Notiz außerhalb von `Handschrift/` öffnen die Notiz, und ihre Vorschau ist das Bild, nie der SVG-Text.
 * Gleichzeitige Striche zweier Geräte in einem Ordner ohne Sync-Dienst werden zusammengeführt statt zum Konflikt.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FAEHIGKEITEN_ORDNER, OrdnerArbeitsbereich } from '../src/ablage/gemeinsam';
import { blattLesen, blattSchreiben } from '../src/handschrift/format/svg';
import { neuesBlatt, strichGestuft, type Blatt, type Strich } from '../src/handschrift/modell';
import { handschriftZusammenfuehren } from '../src/handschrift/zusammenfuehren';
import { arbeitsbereich, ArbeitsbereichKern } from '../src/kern/arbeitsbereich.svelte';
import { DokumentKern, dokumente } from '../src/kern/dokument.svelte';
import { EreignisBus, type KernEreignisse } from '../src/kern/ereignisse';
import { einstellungen, zuruecksetzen } from '../src/kern/einstellungen.svelte';
import { freigeben, vorVerlassenAnmelden } from '../src/oberflaeche/dienste/verlassen';
import { dialoge, type UngesichertWahl } from '../src/oberflaeche/zustand/dialoge.svelte';
import { adressenAttrappe, attrappe } from './ablage-attrappe';
import { papierAusDatei } from '../src/handschrift/papier/papier';

const geoeffnet = vi.hoisted(() => ({ seiten: [] as string[], handschrift: [] as string[] }));

vi.mock('../src/oberflaeche/dienste/aktionen', async (original) => ({
  ...(await original<typeof import('../src/oberflaeche/dienste/aktionen')>()),
  seiteOeffnen: async (pfad: string) => {
    geoeffnet.seiten.push(pfad);
    return true;
  },
  handschriftOeffnen: async (pfad?: string) => {
    geoeffnet.handschrift.push(pfad ?? '');
  },
}));

const { editorKontext } = await import('../src/oberflaeche/editorKontext');

const LEER = blattSchreiben(neuesBlatt());

function mitStrich(): string {
  const b = neuesBlatt();
  b.striche.push(strichGestuft({
    id: 's-1', werkzeug: 'fueller', farbe: 'text', staerke: 3.5, beginn: 1, ohneDruck: false,
    punkte: [{ x: 10, y: 120, t: 0, druck: 0.4, azimut: 0.5, hoehe: 1.2 }, { x: 40, y: 125, t: 8.3, druck: 0.6, azimut: 0.5, hoehe: 1.2 }],
  }));
  return blattSchreiben(b);
}

function antworten(wahl: UngesichertWahl): void {
  const weiter = (): void => {
    const offen = dialoge.offen;
    if (offen?.art !== 'ungesichert') return void setTimeout(weiter, 0);
    offen.antwort(wahl);
  };
  setTimeout(weiter, 0);
}

beforeEach(() => {
  zuruecksetzen();
  geoeffnet.seiten.length = 0;
  geoeffnet.handschrift.length = 0;
});

afterEach(() => {
  dokumente.verwerfen();
  arbeitsbereich.schliessen();
});

describe('Verlassen mitten im Strich', () => {
  it('der Strich unter dem Stift wird vorher übernommen; ohne automatisches Speichern fragt die Nachfrage danach', async () => {
    einstellungen.autoSpeichern.vorgabe.an = false;
    dokumente.zustand.aktuell = { pfad: 'Handschrift/A.handschrift.svg', titel: 'A', text: LEER, zustand: 'gespeichert', nurQuelltext: false, art: 'handschrift' };
    const ab = vorVerlassenAnmelden({ abschliessen: () => dokumente.geaendert(() => mitStrich()) });
    antworten('abbrechen');
    expect(await freigeben()).toBeNull();
    expect(dokumente.hatUngespeichertes()).toBe(true);
    ab();
  });
});

describe('Links auf eine Handschrift-Notiz', () => {
  async function bereich(): Promise<void> {
    const fs = await attrappe({
      'Projekt.md': '# Projekt\n',
      'Projekt/Skizze.handschrift.svg': mitStrich(),
      'Handschrift/Einkauf.handschrift.svg': LEER,
    }).bereit();
    await arbeitsbereich.oeffnen(new OrdnerArbeitsbereich({
      id: `g-${Math.random()}`, name: 'Test', art: 'browser-speicher', wurzel: fs.wurzel, faehigkeiten: FAEHIGKEITEN_ORDNER,
      beobachter: null, uhr: () => fs.uhr.jetzt, adressen: adressenAttrappe(),
    }));
    dokumente.zustand.aktuell = { pfad: 'Projekt.md', titel: 'Projekt', text: '# Projekt\n', zustand: 'gespeichert', nurQuelltext: false, art: 'markdown' };
  }

  it('ein Link auf eine Notiz unter einer Seite öffnet die Notiz selbst', async () => {
    await bereich();
    editorKontext.linkOeffnen('Projekt/Skizze.handschrift.svg');
    editorKontext.linkOeffnen('Handschrift/Einkauf.handschrift.svg');
    expect(geoeffnet.seiten).toEqual(['Projekt/Skizze.handschrift.svg', 'Handschrift/Einkauf.handschrift.svg']);
    expect(geoeffnet.handschrift).toEqual([]);
  });

  it('die Vorschau eines Wiki-Links auf eine Notiz ist ihr Bild, nicht der Text der SVG', async () => {
    await bereich();
    const v = await editorKontext.seitenVorschau?.('Skizze');
    expect(v?.bild).toBeTruthy();
    expect(v?.text).toBe('');
    expect(v?.titel).toBe('Skizze');
  });
});

function s(id: string, y = 120): Strich {
  return strichGestuft({ id, werkzeug: 'fueller', farbe: 'text', staerke: 3.5, beginn: 1, ohneDruck: false,
    punkte: [{ x: 10, y, t: 0, druck: 0.4, azimut: 0.5, hoehe: 1.2 }, { x: 40, y: y + 5, t: 8.3, druck: 0.6, azimut: 0.5, hoehe: 1.2 }] });
}

function blatt(...ids: string[]): string {
  const b = neuesBlatt();
  b.striche = ids.map((id) => s(id));
  return blattSchreiben(b);
}

function ids(text: string | null | undefined): string[] {
  const r = blattLesen(text ?? '');
  return r.ok ? r.blatt.striche.map((x) => x.id) : [];
}

describe('Zwei Geräte schreiben gleichzeitig (Ordner ohne Sync-Dienst)', () => {
  it('Striche beider Seiten bleiben, Radiertes bleibt weg, eigenes Papier gilt', () => {
    const basis = blatt('s-a', 's-b');
    const eigenBlatt = (blattLesen(blatt('s-a', 's-hier')) as { blatt: Blatt }).blatt;
    eigenBlatt.papier = papierAusDatei({ art: 'kariert', zeilenhoehe: 72 });
    const eigen = blattSchreiben(eigenBlatt);
    const fremd = blatt('s-b', 's-dort');
    const zusammen = handschriftZusammenfuehren(basis, eigen, fremd);
    // s-a dort radiert, s-b hier radiert: beide weg; s-hier und s-dort bleiben.
    expect(ids(zusammen)).toEqual(['s-dort', 's-hier']);
    const r = blattLesen(zusammen ?? '');
    expect(r.ok && r.blatt.papier.vorlage).toBe('kariert');
    expect(handschriftZusammenfuehren(basis, eigen, '<kaputt')).toBeNull();
  });

  async function notiz(text: string) {
    const fs = await attrappe({ 'Handschrift/N.handschrift.svg': text }).bereit();
    const bereich = new OrdnerArbeitsbereich({
      id: `z-${Math.random()}`, name: 'Test', art: 'browser-speicher', wurzel: fs.wurzel, faehigkeiten: FAEHIGKEITEN_ORDNER,
      beobachter: null, uhr: () => fs.uhr.jetzt, adressen: adressenAttrappe(),
    });
    const bus = new EreignisBus<KernEreignisse>();
    const kern = new ArbeitsbereichKern(bus);
    await kern.oeffnen(bereich);
    const dok = new DokumentKern({ arbeitsbereich: kern, bus, adressen: adressenAttrappe() });
    await dok.oeffnen('Handschrift/N.handschrift.svg');
    return { fs, bereich, kern, dok };
  }

  it('beim Speichern: die Datei wurde dazwischen geändert, beide Striche landen in der Datei, kein Konfliktdialog', async () => {
    einstellungen.autoSpeichern.vorgabe.an = false;
    const { fs, dok } = await notiz(blatt('s-a'));
    const gezeigt: string[] = [];
    dok.beiNeuGeladen((t) => gezeigt.push(t));
    await fs.schreiben('Handschrift/N.handschrift.svg', blatt('s-a', 's-dort'));
    dok.geaendert(() => blatt('s-a', 's-hier'));
    await dok.jetztSpeichern();
    expect(dok.zustand.aktuell?.zustand).toBe('gespeichert');
    expect(ids(fs.lesen('Handschrift/N.handschrift.svg'))).toEqual(['s-a', 's-dort', 's-hier']);
    expect(ids(gezeigt.at(-1))).toEqual(['s-a', 's-dort', 's-hier']);
  });

  it('Änderung von außen bei eigenen ungespeicherten Strichen: zusammengeführt und gespeichert', async () => {
    einstellungen.autoSpeichern.vorgabe.nachMs = 5;
    const { fs, dok, bereich, kern } = await notiz(blatt('s-a'));
    bereich.ueberwachen(() => undefined);
    await bereich.jetztAbgleichen();
    einstellungen.autoSpeichern.vorgabe.an = false;
    dok.geaendert(() => blatt('s-a', 's-hier'));
    await fs.schreiben('Handschrift/N.handschrift.svg', blatt('s-a', 's-dort'));
    await bereich.jetztAbgleichen();
    await kern.aussenVerarbeiten();
    await vi.waitFor(() => expect(dok.zustand.aktuell?.text).toBe(blatt('s-a', 's-dort')));
    expect(dok.zustand.aktuell?.zustand).toBe('ungespeichert');
    await dok.jetztSpeichern();
    expect(ids(fs.lesen('Handschrift/N.handschrift.svg'))).toEqual(['s-a', 's-dort', 's-hier']);
    expect(dok.zustand.aktuell?.zustand).toBe('gespeichert');
  });
});
