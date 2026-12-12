/**
 * Zustand je Seite (Klappzustand, Breite) an einer Stelle. Schlüssel und sicherer Speicher,
 * Umzug beim Umbenennen und Verschieben (Seite, ganzer Ordner, nicht offene Seiten, jede Art), Löschen räumt nichts
 * auf, und der Klappzustand der offenen Seite schreibt nach dem Umbenennen am neuen Ort weiter. Bekommt die offene Seite
 * einen neuen Ort (Speichern unter, erstes Speichern eines Entwurfs), übernimmt er jede Art; der alte bleibt.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf; der Arbeitsbereich braucht die Browser-Fassung.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import type { Arbeitsbereich, RelPfad } from '../src/ablage/schnittstelle';
import { erstelleEditor } from '../src/editor';
import type { EditorKontext, MarkdownCraftEditor } from '../src/editor/vertrag';
import { arbeitsbereich } from '../src/kern/arbeitsbereich.svelte';
import { ereignisse } from '../src/kern/ereignisse';
import { klappSchluessel, klappSpeicher, klappSpeicherFuer } from '../src/kern/klappzustand';
import { breitenSchluessel, breitenSpeicher } from '../src/kern/seitenbreite';
import {
  gleicherOrt, seitenEintrag, seitenOrtImSpeicher, seitenSchluessel, seitenzustandNachUmzug, seitenzustandUebernehmen,
  type DurchsuchbareAblage,
} from '../src/kern/seitenzustand';
import { offeneSeite, seitenOrt, seitenzustandMitziehen } from '../src/oberflaeche/dienste/seitenzustand';
import { kontext as grundKontext } from './bloecke-hilfe';

/** Speicher wie im Browser, nur im Speicher des Tests. */
function ablage(): DurchsuchbareAblage & { daten: Map<string, string> } {
  const daten = new Map<string, string>();
  return {
    daten,
    get length() {
      return daten.size;
    },
    key: (i) => [...daten.keys()][i] ?? null,
    getItem: (k) => daten.get(k) ?? null,
    setItem: (k, v) => void daten.set(k, String(v)),
    removeItem: (k) => void daten.delete(k),
  };
}

describe('Eintrag je Seite', () => {
  it('Schlüssel je Art, Bereich und Seite; die Vorsilben der gespeicherten Daten bleiben', () => {
    expect(seitenSchluessel('klappen', 'a', 'Garten.md')).toBe('klartext.klappen.a:Garten.md');
    expect(seitenSchluessel('breite', 'a', 'Garten.md')).toBe('klartext.breite.a:Garten.md');
    expect(klappSchluessel('a', 'Garten.md')).toBe(seitenSchluessel('klappen', 'a', 'Garten.md'));
    expect(breitenSchluessel('a', 'Garten.md')).toBe(seitenSchluessel('breite', 'a', 'Garten.md'));
  });

  it('liest, schreibt und entfernt; Unlesbares ist kein Eintrag, Fehler bleiben drinnen', () => {
    const speicher = ablage();
    const e = seitenEintrag('klappen', 'a', 'S.md', speicher);
    expect(e.lesen()).toBeNull();
    e.schreiben({ 'u:x': true });
    expect(e.lesen()).toEqual({ 'u:x': true });
    e.schreiben(null);
    expect(speicher.length).toBe(0);
    speicher.setItem(seitenSchluessel('klappen', 'a', 'S.md'), '{kaputt');
    expect(e.lesen()).toBeNull();
    const gesperrt = { getItem: () => { throw new Error('gesperrt'); }, setItem: () => { throw new Error('voll'); }, removeItem: () => {} };
    const g = seitenEintrag('breite', 'a', 'S.md', gesperrt);
    expect(() => g.schreiben({ art: 'voll' })).not.toThrow();
    expect(g.lesen()).toBeNull();
    expect(seitenEintrag('breite', 'a', 'S.md', null).lesen()).toBeNull();
  });
});

describe('Umzug', () => {
  it('Seiten und ganze Ordner nehmen jede Art mit; andere Bereiche, ähnliche Namen und fremde Einträge bleiben', () => {
    const speicher = ablage();
    const klappen = (bereich: string, pfad: RelPfad) => klappSpeicher(bereich, pfad, speicher);
    const breite = (bereich: string, pfad: RelPfad) => breitenSpeicher(bereich, pfad, speicher);
    klappen('a', 'Garten.md').schreiben({ 'u:beete': true });
    breite('a', 'Garten.md').schreiben({ art: 'voll' });
    klappen('a', 'Garten/Beete.md').schreiben({ 't:sorten': true });
    breite('a', 'Garten/Beete.md').schreiben({ art: 'angepasst', zeichen: 70 });
    klappen('a', 'Gartenhaus.md').schreiben({ 'u:dach': true });
    klappen('b', 'Garten.md').schreiben({ 'u:anderer': true });
    speicher.setItem('klartext.einstellungen', '{"schrift":"serif"}');

    seitenzustandNachUmzug('a', [{ alt: 'Garten.md', neu: 'Hof.md' }, { alt: 'Garten', neu: 'Hof' }], speicher);

    expect(klappen('a', 'Hof.md').lesen()).toEqual({ 'u:beete': true });
    expect(breite('a', 'Hof.md').lesen()).toEqual({ art: 'voll' });
    expect(klappen('a', 'Hof/Beete.md').lesen()).toEqual({ 't:sorten': true });
    expect(breite('a', 'Hof/Beete.md').lesen()).toEqual({ art: 'angepasst', zeichen: 70 });
    expect(klappen('a', 'Garten.md').lesen()).toEqual({});
    expect(breite('a', 'Garten.md').lesen()).toBeNull();
    expect(klappen('a', 'Garten/Beete.md').lesen()).toEqual({});
    expect(klappen('a', 'Gartenhaus.md').lesen()).toEqual({ 'u:dach': true });
    expect(klappen('b', 'Garten.md').lesen()).toEqual({ 'u:anderer': true });
    expect(speicher.getItem('klartext.einstellungen')).toBe('{"schrift":"serif"}');
    expect(speicher.length).toBe(7);
  });

  it('Verschieben in einen anderen Ordner, ohne Speicher oder bei Fehlern scheitert nichts nach außen', () => {
    const speicher = ablage();
    klappSpeicher('a', 'Notiz.md', speicher).schreiben({ 'u:a': true });
    seitenzustandNachUmzug('a', [{ alt: 'Notiz.md', neu: 'Archiv/2026/Notiz.md' }], speicher);
    expect(klappSpeicher('a', 'Archiv/2026/Notiz.md', speicher).lesen()).toEqual({ 'u:a': true });
    expect(() => seitenzustandNachUmzug('a', [{ alt: 'x', neu: 'y' }], null)).not.toThrow();
    const kaputt = { ...ablage(), get length(): number { throw new Error('gesperrt'); } };
    expect(() => seitenzustandNachUmzug('a', [{ alt: 'x', neu: 'y' }], kaputt)).not.toThrow();
  });

  // Gegenprüfung
  it('gleichzeitige Umzüge hängen nicht an der Reihenfolge: Tausch zweier Namen und Kette', () => {
    const speicher = ablage();
    const klappen = (pfad: RelPfad) => klappSpeicher('a', pfad, speicher);
    klappen('A.md').schreiben({ 'u:a': true });
    klappen('B.md').schreiben({ 'u:b': true });
    seitenzustandNachUmzug('a', [{ alt: 'A.md', neu: 'B.md' }, { alt: 'B.md', neu: 'A.md' }], speicher);
    expect(klappen('B.md').lesen()).toEqual({ 'u:a': true });
    expect(klappen('A.md').lesen()).toEqual({ 'u:b': true });

    klappen('C.md').schreiben({ 'u:c': true });
    seitenzustandNachUmzug('a', [{ alt: 'A.md', neu: 'B.md' }, { alt: 'B.md', neu: 'C.md' }, { alt: 'C.md', neu: 'D.md' }], speicher);
    expect(klappen('B.md').lesen()).toEqual({ 'u:b': true });
    expect(klappen('C.md').lesen()).toEqual({ 'u:a': true });
    expect(klappen('D.md').lesen()).toEqual({ 'u:c': true });
    expect(klappen('A.md').lesen()).toEqual({});
  });

  it('Speicher voll: Der Eintrag, der nicht schreibbar ist, bleibt am alten Ort; alle anderen ziehen um', () => {
    const speicher = ablage();
    klappSpeicher('a', 'Ordner/Eins.md', speicher).schreiben({ 'u:1': true });
    klappSpeicher('a', 'Ordner/Zwei.md', speicher).schreiben({ 'u:2': true });
    breitenSpeicher('a', 'Ordner/Eins.md', speicher).schreiben({ art: 'voll' });
    const voll = klappSchluessel('a', 'Neu/Eins.md');
    const setItem = speicher.setItem;
    speicher.setItem = (k, v) => {
      if (k === voll) throw new DOMException('voll', 'QuotaExceededError');
      setItem(k, v);
    };
    expect(() => seitenzustandNachUmzug('a', [{ alt: 'Ordner', neu: 'Neu' }], speicher)).not.toThrow();
    expect(klappSpeicher('a', 'Ordner/Eins.md', speicher).lesen()).toEqual({ 'u:1': true });
    expect(klappSpeicher('a', 'Neu/Zwei.md', speicher).lesen()).toEqual({ 'u:2': true });
    expect(klappSpeicher('a', 'Ordner/Zwei.md', speicher).lesen()).toEqual({});
    expect(breitenSpeicher('a', 'Neu/Eins.md', speicher).lesen()).toEqual({ art: 'voll' });
    expect(breitenSpeicher('a', 'Ordner/Eins.md', speicher).lesen()).toBeNull();
  });

  it('Sonderzeichen und ähnliche Präfixe: Doppelpunkt, Raute, Prozent, Umlaute, Leerzeichen, Ordner "Garten" gegen "Gartenhaus"', () => {
    const speicher = ablage();
    const klappen = (pfad: RelPfad) => klappSpeicher('a', pfad, speicher);
    const seiten = ['Garten/Ä ö: #1 [x] 100%.md', 'Garten/Unter/C++ & Co.md', 'Gartenhaus/Dach.md', 'Garten-Alt/x.md', 'Garten.md'];
    seiten.forEach((p, i) => klappen(p).schreiben({ [`u:${i}`]: true }));
    seitenzustandNachUmzug('a', [{ alt: 'Garten', neu: 'Hof: Süd #2' }], speicher);
    expect(klappen('Hof: Süd #2/Ä ö: #1 [x] 100%.md').lesen()).toEqual({ 'u:0': true });
    expect(klappen('Hof: Süd #2/Unter/C++ & Co.md').lesen()).toEqual({ 'u:1': true });
    expect(klappen('Gartenhaus/Dach.md').lesen()).toEqual({ 'u:2': true });
    expect(klappen('Garten-Alt/x.md').lesen()).toEqual({ 'u:3': true });
    // `Garten.md` ist die Seite des Ordners (ohne Text): Sie zieht mit ihm um.
    expect(klappen('Hof: Süd #2.md').lesen()).toEqual({ 'u:4': true });
    expect(klappen('Garten.md').lesen()).toEqual({});
    expect(speicher.length).toBe(5);
  });
});

describe('In der Hülle', () => {
  afterEach(() => localStorage.clear());

  async function imBereich(f: () => Promise<void>): Promise<void> {
    const vorher = arbeitsbereich.zustand.bereich;
    arbeitsbereich.zustand.bereich = { id: 'notizen' } as Arbeitsbereich;
    const abmelden = seitenzustandMitziehen();
    try {
      await f();
    } finally {
      abmelden();
      arbeitsbereich.zustand.bereich = vorher;
    }
  }

  const klapp = (pfad: string) => JSON.parse(localStorage.getItem(klappSchluessel('notizen', pfad)) ?? 'null') as unknown;
  const breite = (pfad: string) => JSON.parse(localStorage.getItem(breitenSchluessel('notizen', pfad)) ?? 'null') as unknown;

  it('Umbenennen und Verschieben (Ereignis "verschoben") nehmen Klappzustand und Breite auch nicht offener Seiten mit', async () => {
    localStorage.setItem(klappSchluessel('notizen', 'Ordner/Zu.md'), '{"u:a":true}');
    localStorage.setItem(breitenSchluessel('notizen', 'Ordner/Zu.md'), '{"art":"voll"}');
    localStorage.setItem(klappSchluessel('notizen', 'Alt.md'), '{"t:b":false}');
    await imBereich(() => ereignisse.senden('verschoben', { bereich: arbeitsbereich.zustand.bereich!, umzuege: [{ alt: 'Ordner', neu: 'Archiv/Ordner' }, { alt: 'Alt.md', neu: 'Neu.md' }] }));
    expect(klapp('Archiv/Ordner/Zu.md')).toEqual({ 'u:a': true });
    expect(breite('Archiv/Ordner/Zu.md')).toEqual({ art: 'voll' });
    expect(klapp('Neu.md')).toEqual({ 't:b': false });
    expect(klapp('Ordner/Zu.md')).toBeNull();
    expect(breite('Ordner/Zu.md')).toBeNull();
    expect(klapp('Alt.md')).toBeNull();
  });

  it('Löschen (Ereignis "entfernt") räumt nichts auf, wie bei der Breite: aus dem Papierkorb zurück ist alles wieder da', async () => {
    localStorage.setItem(klappSchluessel('notizen', 'Weg.md'), '{"u:a":true}');
    localStorage.setItem(breitenSchluessel('notizen', 'Weg.md'), '{"art":"voll"}');
    await imBereich(() => ereignisse.senden('entfernt', { bereich: arbeitsbereich.zustand.bereich!, pfade: ['Weg.md'] }));
    expect(klapp('Weg.md')).toEqual({ 'u:a': true });
    expect(breite('Weg.md')).toEqual({ art: 'voll' });
  });

  it('ohne Anmeldung zieht nichts mit (eine Stelle für alle Arten, nicht die Seitenbreite)', async () => {
    localStorage.setItem(klappSchluessel('notizen', 'Alt.md'), '{"u:a":true}');
    const vorher = arbeitsbereich.zustand.bereich;
    arbeitsbereich.zustand.bereich = { id: 'notizen' } as Arbeitsbereich;
    try {
      await ereignisse.senden('verschoben', { bereich: arbeitsbereich.zustand.bereich!, umzuege: [{ alt: 'Alt.md', neu: 'Neu.md' }] });
    } finally {
      arbeitsbereich.zustand.bereich = vorher;
    }
    expect(klapp('Alt.md')).toEqual({ 'u:a': true });
  });
});

describe('Klappzustand der offenen Seite', () => {
  const offen: MarkdownCraftEditor[] = [];
  afterEach(() => {
    offen.splice(0).forEach((e) => e.zerstoeren());
    document.body.replaceChildren();
  });

  const klick = (el: Element) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));

  function editor(md: string, kontext: Partial<EditorKontext>): HTMLElement {
    const ziel = document.createElement('div');
    document.body.append(ziel);
    offen.push(erstelleEditor(ziel, md, { ...grundKontext, ...kontext }, { modus: 'bearbeiten' }));
    return ziel;
  }

  it('gebunden an das Dokument: nach Umbenennen und Umzug schreibt er am neuen Ort weiter, nie am alten', () => {
    const speicher = ablage();
    const dokument: { pfad?: RelPfad } = { pfad: 'Alt.md' };
    const ziel = editor('# A\n\nx\n\n# B\n\ny\n', { klappzustand: () => klappSpeicherFuer(() => seitenOrtImSpeicher('notizen', dokument.pfad!, speicher)) });
    klick(ziel.querySelectorAll('h1 .kt-klapp')[0]);
    expect(klappSpeicher('notizen', 'Alt.md', speicher).lesen()).toEqual({ 'u:a': true });

    // Umbenennen: erst zieht der gespeicherte Zustand um, dann bekommt das offene Dokument seinen neuen Pfad.
    seitenzustandNachUmzug('notizen', [{ alt: 'Alt.md', neu: 'Neu.md' }], speicher);
    dokument.pfad = 'Neu.md';
    klick(ziel.querySelectorAll('h1 .kt-klapp')[1]);
    expect(klappSpeicher('notizen', 'Neu.md', speicher).lesen()).toEqual({ 'u:a': true, 'u:b': true });
    expect(speicher.getItem(klappSchluessel('notizen', 'Alt.md'))).toBeNull();
  });

  it('Entwurf ohne Ort: gilt für die Sitzung; beim ersten Speichern landen Klappzustand und Breite am Ort', () => {
    const dokument: { pfad?: RelPfad } = {};
    const ort = () => seitenOrt(dokument, 'notizen', dokument.pfad);
    const ziel = editor('# A\n\nx\n\n# B\n\ny\n', { klappzustand: () => klappSpeicherFuer(ort) });
    offeneSeite.binden(dokument, 'notizen', undefined);
    klick(ziel.querySelectorAll('h1 .kt-klapp')[0]);
    breitenSpeicher(ort().bereichId, ort().pfad, ort().speicher).schreiben({ art: 'voll' });
    expect(localStorage.length).toBe(0);
    expect(ziel.querySelectorAll('.kt-eingeklappt').length).toBe(1);

    // Erstes Speichern: Das Dokument bekommt einen Ort, die Seite bindet neu (wie in Seite.svelte), ohne neuen Klick.
    dokument.pfad = 'Entwurf.md';
    offeneSeite.binden(dokument, 'notizen', 'Entwurf.md');
    expect(klappSpeicher('notizen', 'Entwurf.md').lesen()).toEqual({ 'u:a': true });
    expect(breitenSpeicher('notizen', 'Entwurf.md').lesen()).toEqual({ art: 'voll' });
    klick(ziel.querySelectorAll('h1 .kt-klapp')[1]);
    expect(klappSpeicher('notizen', 'Entwurf.md').lesen()).toEqual({ 'u:a': true, 'u:b': true });
    offeneSeite.loesen(dokument);
    localStorage.clear();
  });
});

describe('Neuer Ort der offenen Seite (Speichern unter, erstes Speichern eines Entwurfs)', () => {
  afterEach(() => localStorage.clear());

  const klapp = (pfad: string) => JSON.parse(localStorage.getItem(klappSchluessel('notizen', pfad)) ?? 'null') as unknown;
  const breite = (pfad: string) => JSON.parse(localStorage.getItem(breitenSchluessel('notizen', pfad)) ?? 'null') as unknown;

  it('Übernehmen: jede Art, die der neue Ort noch nicht hat; eine eigene bleibt, der alte Ort bleibt', () => {
    const speicher = ablage();
    const alt = seitenOrtImSpeicher('a', 'Alt.md', speicher);
    const neu = seitenOrtImSpeicher('a', 'Neu.md', speicher);
    seitenzustandUebernehmen(alt, neu);
    expect(speicher.length).toBe(0);
    klappSpeicher('a', 'Alt.md', speicher).schreiben({ 'u:a': true });
    breitenSpeicher('a', 'Alt.md', speicher).schreiben({ art: 'angepasst', zeichen: 88 });
    breitenSpeicher('a', 'Neu.md', speicher).schreiben({ art: 'voll' });
    seitenzustandUebernehmen(alt, neu);
    expect(klappSpeicher('a', 'Neu.md', speicher).lesen()).toEqual({ 'u:a': true });
    expect(breitenSpeicher('a', 'Neu.md', speicher).lesen()).toEqual({ art: 'voll' });
    expect(klappSpeicher('a', 'Alt.md', speicher).lesen()).toEqual({ 'u:a': true });
    expect(breitenSpeicher('a', 'Alt.md', speicher).lesen()).toEqual({ art: 'angepasst', zeichen: 88 });
    const gesperrt = { getItem: () => { throw new Error('gesperrt'); }, setItem: () => { throw new Error('voll'); }, removeItem: () => {} };
    expect(() => seitenzustandUebernehmen(alt, seitenOrtImSpeicher('a', 'X.md', gesperrt))).not.toThrow();
    expect(() => seitenzustandUebernehmen(seitenOrtImSpeicher('a', 'X.md', null), neu)).not.toThrow();
  });

  it('Speichern unter: Klappzustand und Breite landen beide am neuen Ort, der alte Ort behält beide', () => {
    const dok = { name: 'Seite' };
    localStorage.setItem(klappSchluessel('notizen', 'Alt.md'), '{"u:a":true}');
    localStorage.setItem(breitenSchluessel('notizen', 'Alt.md'), '{"art":"voll"}');
    offeneSeite.binden(dok, 'notizen', 'Alt.md');
    const ort = offeneSeite.binden(dok, 'notizen', 'Ordner/Kopie.md');
    expect(ort).toMatchObject({ bereichId: 'notizen', pfad: 'Ordner/Kopie.md', ohneOrt: false });
    expect(klapp('Ordner/Kopie.md')).toEqual({ 'u:a': true });
    expect(breite('Ordner/Kopie.md')).toEqual({ art: 'voll' });
    expect(klapp('Alt.md')).toEqual({ 'u:a': true });
    expect(breite('Alt.md')).toEqual({ art: 'voll' });
    offeneSeite.loesen(dok);
  });

  it('ein anderes Dokument, ein anderer Bereich oder eine geschlossene Seite übernehmen nichts', () => {
    const dok = { name: 'Seite' };
    const andere = { name: 'Andere' };
    localStorage.setItem(klappSchluessel('notizen', 'Alt.md'), '{"u:a":true}');
    offeneSeite.binden(dok, 'notizen', 'Alt.md');
    offeneSeite.binden(andere, 'notizen', 'Andere.md');
    expect(klapp('Andere.md')).toBeNull();
    offeneSeite.binden(dok, 'notizen', 'Alt.md');
    offeneSeite.binden(dok, 'anderer', 'Alt.md');
    expect(localStorage.getItem(klappSchluessel('anderer', 'Alt.md'))).toBeNull();
    offeneSeite.binden(dok, 'notizen', 'Alt.md');
    offeneSeite.loesen(dok);
    offeneSeite.binden(dok, 'notizen', 'Neu.md');
    expect(klapp('Neu.md')).toBeNull();
    offeneSeite.loesen(dok);
  });

  it('Entwürfe haben je Dokument einen eigenen Speicher der Sitzung', () => {
    const a = { name: 'a' };
    const b = { name: 'b' };
    expect(gleicherOrt(seitenOrt(a, 'notizen', undefined), seitenOrt(a, undefined, undefined))).toBe(true);
    expect(gleicherOrt(seitenOrt(a, 'notizen', undefined), seitenOrt(b, 'notizen', undefined))).toBe(false);
    expect(seitenOrt(a, 'notizen', 'S.md').speicher).toBe(localStorage);
  });
});
