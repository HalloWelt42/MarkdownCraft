/**
 * angepasste Breite je Seite. Grenzen (bis zur vollen Breite unabhängig vom Inhalt,; nie über dem
 * Fenster, Mindestbreite), Wirkung auf dem Telefon, Begrenzen ohne Springen, Ziehen und Tasten am Griff, Speicher je
 * Bereich und Seite samt kaputten Einträgen, Zustand der Hülle beim Einschalten, Wechseln und Umbenennen. Umzug und
 * Übernehmen aller Zustände je Seite stehen in `seitenzustand.test.ts`.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf; der Zustand braucht die Browser-Fassung.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import {
  begrenzen, breiteAusGriff, breiteNachTaste, breitenSchluessel, breitenSpeicher, breitenWahlPruefen,
  geltendeArt, grenzenBerechnen, LESBAR_VORGABE, MINDEST_SPANNE, MINDEST_ZEICHEN, wirksam, zeichenInPx,
  type BreitenMessung,
} from '../src/kern/seitenbreite';
import { einstellungen, einstellungenLesen, VORGABEN } from '../src/kern/einstellungen.svelte';
import { seitenbreite } from '../src/oberflaeche/zustand/seitenbreite.svelte';
import { breitenArt, breiteWaehlen, grundBreite, volleBreiteUmschalten } from '../src/oberflaeche/befehle';
import { arbeitsbereich } from '../src/kern/arbeitsbereich.svelte';
import { ereignisse } from '../src/kern/ereignisse';
import { offeneSeite, seitenzustandMitziehen } from '../src/oberflaeche/dienste/seitenzustand';
import type { Arbeitsbereich } from '../src/ablage/schnittstelle';
import type { SpaltenMessung } from '../src/oberflaeche/seite/breitenmessung';

/** Zeichen von 8 px: 100 Zeichen sind 800 px. */
const Z = 8;
const messung = (verfuegbarZeichen: number): BreitenMessung => ({ verfuegbarPx: verfuegbarZeichen * Z, zeichenPx: Z });

describe('Grenzen', () => {
  it('der Regler reicht bis zur vollen Breite, abgerundet auf ganze Zeichen', () => {
    expect(grenzenBerechnen(messung(200))).toEqual({ min: MINDEST_ZEICHEN, max: 200 });
    expect(grenzenBerechnen({ verfuegbarPx: 999, zeichenPx: Z }).max).toBe(124);
  });

  it('die Mindestbreite liegt nie über der Höchstbreite', () => {
    expect(grenzenBerechnen(messung(30))).toEqual({ min: 30, max: 30 });
  });

  it('ohne Zeichenbreite oder Platz bleibt der Bereich leer und wirkt nicht', () => {
    const g = grenzenBerechnen({ verfuegbarPx: 800, zeichenPx: 0 });
    expect(g.max - g.min).toBe(0);
    expect(wirksam(g)).toBe(false);
    expect(wirksam(grenzenBerechnen({ verfuegbarPx: 0, zeichenPx: Z }))).toBe(false);
  });

  it('wirkt erst ab einer Spanne von MINDEST_SPANNE Zeichen (Telefon: ohnehin voll breit)', () => {
    // Telefon: 375 px, Ränder ab, Zeichen von 7,2 px: gut 46 Zeichen.
    expect(wirksam(grenzenBerechnen({ verfuegbarPx: 335, zeichenPx: 7.2 }))).toBe(false);
    expect(wirksam(grenzenBerechnen(messung(MINDEST_ZEICHEN + MINDEST_SPANNE - 1)))).toBe(false);
    expect(wirksam(grenzenBerechnen(messung(MINDEST_ZEICHEN + MINDEST_SPANNE)))).toBe(true);
    // Tablet 820 px bei Schrift 26 (Zeichen etwa 11 px): wirkt.
    expect(wirksam(grenzenBerechnen({ verfuegbarPx: 724, zeichenPx: 11 }))).toBe(true);
  });
});

describe('Begrenzen ohne Springen', () => {
  const g = { min: 40, max: 120 };

  it('eine Wahl innerhalb der Grenzen bleibt, wie sie ist', () => {
    expect(begrenzen(90, g)).toBe(90);
  });

  it('über der Grenze gilt die Grenze, unter der Mindestbreite die Mindestbreite, gerundet', () => {
    expect(begrenzen(150, g)).toBe(120);
    expect(begrenzen(12, g)).toBe(40);
    expect(begrenzen(90.4, g)).toBe(90);
  });

  it('weniger Platz (Gliederung auf) rückt nur eine Breite über der neuen Grenze nach', () => {
    const weit = grenzenBerechnen(messung(200));
    const eng = grenzenBerechnen(messung(150));
    expect(begrenzen(180, weit)).toBe(180);
    expect(begrenzen(180, eng)).toBe(150);
    expect(begrenzen(120, eng)).toBe(120);
  });
});

describe('Griffe', () => {
  it('Ziehen ist symmetrisch: der Abstand zur Mitte zählt doppelt, links wie rechts', () => {
    expect(breiteAusGriff(900, 500, Z)).toBe(100);
    expect(breiteAusGriff(100, 500, Z)).toBe(100);
    expect(breiteAusGriff(500, 500, 0)).toBe(0);
  });

  it('Pfeile nach außen machen breiter, nach innen schmaler, je Griff', () => {
    const g = { min: 40, max: 120 };
    expect(breiteNachTaste('ArrowLeft', 'links', 80, g)).toBe(82);
    expect(breiteNachTaste('ArrowRight', 'links', 80, g)).toBe(78);
    expect(breiteNachTaste('ArrowRight', 'rechts', 80, g)).toBe(82);
    expect(breiteNachTaste('ArrowLeft', 'rechts', 80, g)).toBe(78);
    expect(breiteNachTaste('ArrowUp', 'links', 80, g)).toBe(82);
    expect(breiteNachTaste('ArrowDown', 'rechts', 80, g)).toBe(78);
  });

  it('Bild auf/ab in großen Schritten, Pos1 und Ende an die Grenzen, nie darüber hinaus', () => {
    const g = { min: 40, max: 120 };
    expect(breiteNachTaste('PageUp', 'links', 80, g)).toBe(90);
    expect(breiteNachTaste('PageDown', 'links', 80, g)).toBe(70);
    expect(breiteNachTaste('Home', 'rechts', 80, g)).toBe(40);
    expect(breiteNachTaste('End', 'rechts', 80, g)).toBe(120);
    expect(breiteNachTaste('PageUp', 'rechts', 118, g)).toBe(120);
    expect(breiteNachTaste('Enter', 'rechts', 80, g)).toBeNull();
  });

  it('Zeichen in Pixel', () => {
    expect(zeichenInPx(80, 7.2)).toBe(576);
  });
});

/** Speicher wie localStorage, für die Prüfung. */
function ablage(): Storage {
  const daten = new Map<string, string>();
  return {
    get length() { return daten.size; },
    clear: () => daten.clear(),
    getItem: (k) => daten.get(k) ?? null,
    key: (i) => [...daten.keys()][i] ?? null,
    removeItem: (k) => void daten.delete(k),
    setItem: (k, v) => void daten.set(k, String(v)),
  };
}

describe('Speicher je Seite', () => {
  it('liest und schreibt je Bereich und Seite, entfernt den Eintrag bei "aus"', () => {
    const speicher = ablage();
    const a = breitenSpeicher('notizen', 'Projekte/Garten.md', speicher);
    const b = breitenSpeicher('notizen', 'Rezepte.md', speicher);
    expect(a.lesen()).toBeNull();
    a.schreiben({ art: 'angepasst', zeichen: 96 });
    expect(a.lesen()).toEqual({ art: 'angepasst', zeichen: 96 });
    expect(b.lesen()).toBeNull();
    expect(speicher.getItem(breitenSchluessel('notizen', 'Projekte/Garten.md'))).toBe('{"art":"angepasst","zeichen":96}');
    a.schreiben(null);
    expect(speicher.length).toBe(0);
  });

  it('gleiche Pfade in verschiedenen Bereichen bleiben getrennt', () => {
    const speicher = ablage();
    breitenSpeicher('a', 'Seite.md', speicher).schreiben({ art: 'angepasst', zeichen: 70 });
    expect(breitenSpeicher('b', 'Seite.md', speicher).lesen()).toBeNull();
  });

  it('kaputte oder fremde Einträge gelten als keine Wahl', () => {
    const speicher = ablage();
    const schluessel = breitenSchluessel('a', 'Seite.md');
    for (const roh of ['{kaputt', '"text"', '[]', '{"art":"breit"}', '{"art":"angepasst"}', '{"art":"angepasst","zeichen":-3}', '{"art":"angepasst","zeichen":"80"}', 'null']) {
      speicher.setItem(schluessel, roh);
      expect(breitenSpeicher('a', 'Seite.md', speicher).lesen()).toBeNull();
    }
    expect(breitenWahlPruefen({ art: 'angepasst', zeichen: 81.6 })).toEqual({ art: 'angepasst', zeichen: 82 });
  });

  it('Normal und Voll sind eigene Wahlen der Seite, ohne Zahl', () => {
    expect(breitenWahlPruefen({ art: 'voll', zeichen: 80 })).toEqual({ art: 'voll' });
    expect(breitenWahlPruefen({ art: 'grund' })).toEqual({ art: 'grund' });
    const speicher = ablage();
    breitenSpeicher('a', 'Seite.md', speicher).schreiben({ art: 'voll' });
    expect(speicher.getItem(breitenSchluessel('a', 'Seite.md'))).toBe('{"art":"voll"}');
  });

  it('geltende Breite: eigene Wahl vor der Vorgabe der Darstellung, Angepasst nur, wo es wirkt', () => {
    expect(geltendeArt(null, true, 'breit')).toBe('grund');
    expect(geltendeArt(null, true, 'voll')).toBe('voll');
    expect(geltendeArt({ art: 'grund' }, true, 'voll')).toBe('grund');
    expect(geltendeArt({ art: 'voll' }, true, 'schmal')).toBe('voll');
    expect(geltendeArt({ art: 'angepasst', zeichen: 70 }, true, 'voll')).toBe('angepasst');
    expect(geltendeArt({ art: 'angepasst', zeichen: 70 }, false, 'voll')).toBe('voll');
    expect(geltendeArt({ art: 'angepasst', zeichen: 70 }, false, 'normal')).toBe('grund');
  });

  it('ohne Speicher oder bei Fehlern scheitert nichts nach außen', () => {
    const ohne = breitenSpeicher('a', 'Seite.md', null);
    ohne.schreiben({ art: 'angepasst', zeichen: 80 });
    expect(ohne.lesen()).toBeNull();
    const gesperrt = { getItem: () => { throw new Error('gesperrt'); }, setItem: () => { throw new Error('voll'); }, removeItem: () => {} };
    const s = breitenSpeicher('a', 'Seite.md', gesperrt);
    expect(() => s.schreiben({ art: 'angepasst', zeichen: 80 })).not.toThrow();
    expect(s.lesen()).toBeNull();
  });

  it('die lesbare Länge ist eine Einstellung mit begründeter Vorgabe, ältere Einstellungen bekommen sie', () => {
    expect(VORGABEN.lesbareZeichen).toBe(LESBAR_VORGABE);
    expect(einstellungenLesen('{"textbreite":"breit"}').lesbareZeichen).toBe(LESBAR_VORGABE);
    expect(einstellungenLesen('{"lesbareZeichen":100}').lesbareZeichen).toBe(100);
  });
});

describe('Zustand der Hülle', () => {
  /** Rechner: 150 Zeichen Platz, Spalte jetzt 102 Zeichen (Normal), Polster 2 x 50 px. */
  const rechner = (verfuegbarZeichen = 150, spalteZeichen = 102): SpaltenMessung => ({
    verfuegbarPx: verfuegbarZeichen * Z, zeichenPx: Z, polsterPx: 100, spaltePx: spalteZeichen * Z, mitteX: 700,
  });
  const dok = { name: 'Seite' };

  /** Wie die Seite: erst der Ort (Zustand je Seite übernimmt beim neuen Ort), dann die Breite dort. */
  function binden(dokument: object, bereichId: string | undefined, pfad: string | undefined): void {
    seitenbreite.binden(dokument, offeneSeite.binden(dokument, bereichId, pfad));
  }

  afterEach(() => {
    seitenbreite.loesen(dok);
    offeneSeite.loesen(dok);
    localStorage.clear();
    einstellungen.textbreite = 'normal';
    einstellungen.lesbareZeichen = LESBAR_VORGABE;
  });

  function oeffnen(messung: SpaltenMessung, pfad = 'Seite.md'): void {
    binden(dok, 'notizen', pfad);
    seitenbreite.messung = messung;
    seitenbreite.messerSetzen(() => seitenbreite.messung);
  }

  it('Einschalten: die Seite behält ihre Breite, gespeichert je Seite', () => {
    oeffnen(rechner());
    expect(seitenbreite.wirkt).toBe(true);
    expect(breitenArt()).toBe('grund');
    breiteWaehlen('angepasst');
    expect(breitenArt()).toBe('angepasst');
    expect(seitenbreite.zeichen).toBe(102);
    expect(seitenbreite.spalteMaxPx).toBe(102 * Z + 100);
    expect(JSON.parse(localStorage.getItem(breitenSchluessel('notizen', 'Seite.md')) ?? 'null')).toEqual({ art: 'angepasst', zeichen: 102 });
    expect(seitenbreite.zeigenBis).not.toBeNull();
  });

  it('der Regler reicht ohne breite Inhalte bis zur vollen Breite, nie darüber', () => {
    oeffnen(rechner());
    breiteWaehlen('angepasst');
    expect(seitenbreite.grenzen).toEqual({ min: MINDEST_ZEICHEN, max: 150 });
    seitenbreite.zeichenSetzen(500);
    expect(seitenbreite.zeichen).toBe(150);
    expect(seitenbreite.spalteMaxPx).toBe(150 * Z + 100);
  });

  it('Gliederung auf und zu: die gewählte Breite bleibt, gezeigt nur so breit, wie Platz ist', () => {
    oeffnen(rechner());
    breiteWaehlen('angepasst');
    seitenbreite.zeichenSetzen(140);
    seitenbreite.messung = rechner(120);
    expect(seitenbreite.zeichen).toBe(120);
    expect(seitenbreite.wahl).toEqual({ art: 'angepasst', zeichen: 140 });
    seitenbreite.messung = rechner(150);
    expect(seitenbreite.zeichen).toBe(140);
    // Eine Breite, die in den kleineren Platz passt, rückt gar nicht.
    seitenbreite.zeichenSetzen(100);
    seitenbreite.messung = rechner(120);
    expect(seitenbreite.zeichen).toBe(100);
  });

  it('gemerkte Werte bleiben gültig und werden nur auf die Spanne begrenzt', () => {
    localStorage.setItem(breitenSchluessel('notizen', 'Seite.md'), '{"art":"angepasst","zeichen":300}');
    oeffnen(rechner());
    expect(seitenbreite.zeichen).toBe(150);
    expect(seitenbreite.wahl).toEqual({ art: 'angepasst', zeichen: 300 });
  });

  it('Ziehen speichert erst am Ende, Doppelklick setzt auf die lesbare Länge', () => {
    oeffnen(rechner());
    breiteWaehlen('angepasst');
    const schluessel = breitenSchluessel('notizen', 'Seite.md');
    seitenbreite.zeichenSetzen(110, false);
    expect(seitenbreite.zeichen).toBe(110);
    expect(JSON.parse(localStorage.getItem(schluessel) ?? 'null').zeichen).toBe(102);
    seitenbreite.zeichenSetzen(110);
    expect(JSON.parse(localStorage.getItem(schluessel) ?? 'null').zeichen).toBe(110);
    seitenbreite.zuruecksetzen();
    expect(seitenbreite.zeichen).toBe(80);
    einstellungen.lesbareZeichen = 100;
    seitenbreite.zuruecksetzen();
    expect(seitenbreite.zeichen).toBe(100);
  });

  it('Telefon: "Angepasst" ändert nichts', () => {
    oeffnen({ verfuegbarPx: 335, zeichenPx: 7.2, polsterPx: 40, spaltePx: 335, mitteX: 187 });
    breiteWaehlen('angepasst');
    expect(seitenbreite.wahl).toBeNull();
    expect(localStorage.length).toBe(0);
  });

  it('Telefon: wirkt nicht, die Seite folgt der Textbreite, die Wahl bleibt gespeichert', () => {
    localStorage.setItem(breitenSchluessel('notizen', 'Seite.md'), '{"art":"angepasst","zeichen":90}');
    oeffnen({ verfuegbarPx: 335, zeichenPx: 7.2, polsterPx: 40, spaltePx: 335, mitteX: 187 });
    expect(seitenbreite.wahl).toEqual({ art: 'angepasst', zeichen: 90 });
    expect(seitenbreite.wirkt).toBe(false);
    expect(seitenbreite.angepasst).toBe(false);
    expect(seitenbreite.spalteMaxPx).toBeNull();
    expect(breitenArt()).toBe('grund');
  });

  const gespeichert = (pfad: string) => JSON.parse(localStorage.getItem(breitenSchluessel('notizen', pfad)) ?? 'null');

  it('Normal, Voll und Angepasst gelten je Seite; die Textbreite der Darstellung bleibt unverändert', () => {
    einstellungen.textbreite = 'breit';
    oeffnen(rechner());
    expect(grundBreite()).toBe('breit');
    breiteWaehlen('angepasst');
    volleBreiteUmschalten();
    expect(breitenArt()).toBe('voll');
    expect(seitenbreite.textbreite).toBe('voll');
    expect(seitenbreite.spalteMaxPx).toBeNull();
    expect(gespeichert('Seite.md')).toEqual({ art: 'voll' });
    expect(einstellungen.textbreite).toBe('breit');
    volleBreiteUmschalten();
    expect(breitenArt()).toBe('grund');
    expect(seitenbreite.textbreite).toBe('breit');
    expect(gespeichert('Seite.md')).toEqual({ art: 'grund' });
    expect(einstellungen.textbreite).toBe('breit');
    // Gegenprobe: eine andere Seite ohne eigene Wahl folgt weiter der Darstellung.
    const andere = { name: 'Andere' };
    binden(andere, 'notizen', 'Andere.md');
    expect(seitenbreite.wahl).toBeNull();
    expect(breitenArt()).toBe('grund');
    seitenbreite.loesen(andere);
  });

  it('Seiten ohne eigene Wahl folgen der Textbreite der Darstellung, auch Voll; eigene Wahl geht vor', () => {
    oeffnen(rechner());
    einstellungen.textbreite = 'voll';
    expect(breitenArt()).toBe('voll');
    expect(seitenbreite.textbreite).toBe('voll');
    expect(grundBreite()).toBe('normal');
    breiteWaehlen('grund');
    expect(breitenArt()).toBe('grund');
    expect(seitenbreite.textbreite).toBe('normal');
    einstellungen.textbreite = 'schmal';
    expect(seitenbreite.textbreite).toBe('schmal');
    breiteWaehlen('voll');
    einstellungen.textbreite = 'normal';
    expect(breitenArt()).toBe('voll');
  });

  it('jede Seite liest ihre eigene Wahl, auch nach dem Wechsel zurück', () => {
    oeffnen(rechner());
    breiteWaehlen('voll');
    const andere = { name: 'Andere' };
    binden(andere, 'notizen', 'Andere.md');
    breiteWaehlen('angepasst');
    binden(dok, 'notizen', 'Seite.md');
    expect(breitenArt()).toBe('voll');
    binden(andere, 'notizen', 'Andere.md');
    expect(breitenArt()).toBe('angepasst');
    seitenbreite.loesen(andere);
  });

  it('Umbenennen der offenen Seite nimmt die Wahl mit; Bereichswechsel desselben Dokuments übernimmt nichts', () => {
    oeffnen(rechner());
    breiteWaehlen('angepasst');
    binden(dok, 'notizen', 'Neu.md');
    expect(gespeichert('Neu.md')).toEqual({ art: 'angepasst', zeichen: 102 });
    expect(seitenbreite.wahl).toEqual({ art: 'angepasst', zeichen: 102 });
    binden(dok, 'anderer', 'Neu.md');
    expect(seitenbreite.wahl).toBeNull();
    expect(localStorage.getItem(breitenSchluessel('anderer', 'Neu.md'))).toBeNull();
    expect(gespeichert('Neu.md')).toEqual({ art: 'angepasst', zeichen: 102 });
  });

  it('Umbenennen und Verschieben im Bereich (Ereignis "verschoben") nehmen die Wahl auch nicht offener Seiten mit', async () => {
    localStorage.setItem(breitenSchluessel('notizen', 'Ordner/Zu.md'), '{"art":"voll"}');
    localStorage.setItem(breitenSchluessel('notizen', 'Offen.md'), '{"art":"grund"}');
    const vorher = arbeitsbereich.zustand.bereich;
    arbeitsbereich.zustand.bereich = { id: 'notizen' } as Arbeitsbereich;
    const abmelden = seitenzustandMitziehen();
    try {
      oeffnen(rechner(), 'Offen.md');
      await ereignisse.senden('verschoben', { bereich: arbeitsbereich.zustand.bereich!, umzuege: [{ alt: 'Ordner', neu: 'Archiv/Ordner' }, { alt: 'Offen.md', neu: 'Offen2.md' }] });
      binden(dok, 'notizen', 'Offen2.md');
    } finally {
      abmelden();
      arbeitsbereich.zustand.bereich = vorher;
    }
    expect(gespeichert('Archiv/Ordner/Zu.md')).toEqual({ art: 'voll' });
    expect(gespeichert('Ordner/Zu.md')).toBeNull();
    expect(gespeichert('Offen2.md')).toEqual({ art: 'grund' });
    expect(gespeichert('Offen.md')).toBeNull();
    expect(breitenArt()).toBe('grund');
  });

  it('Entwurf ohne Ort: gilt für die Sitzung und zieht beim Speichern unter an den Ort', () => {
    binden(dok, undefined, undefined);
    seitenbreite.messung = rechner();
    seitenbreite.messerSetzen(() => seitenbreite.messung);
    breiteWaehlen('angepasst');
    expect(localStorage.length).toBe(0);
    binden(dok, 'notizen', 'Entwurf.md');
    expect(JSON.parse(localStorage.getItem(breitenSchluessel('notizen', 'Entwurf.md')) ?? 'null')).toEqual({ art: 'angepasst', zeichen: 102 });
  });
});
