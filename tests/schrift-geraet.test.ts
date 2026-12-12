/**
 * Schriftgröße je Gerät: Solange nichts gewählt ist, gilt die Vorgabe des Geräts, auf dem Tablet größer als
 * am Rechner. Eine abgelegte 17 von vor der Vorgabe je Gerät war die damalige Vorgabe und gilt als "nichts gewählt";
 * jede andere Wahl bleibt. Plus und Minus gehen von der geltenden Größe aus, "Standard" kehrt zur Vorgabe zurück.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { geraetArt, geraetArtNach } from '../src/kern/geraet';
import {
  einstellungen, einstellungenLesen, schriftAendern, schriftVorgabe, schriftZuruecksetzen, SCHRIFT_MAX, SCHRIFT_MIN,
  SCHRIFT_VORGABE, VORGABEN, wirksameSchrift, zuruecksetzen,
} from '../src/kern/einstellungen.svelte';
import { anwenden } from '../src/themen/darstellung';

/** Bildschirm und Zeiger eines Geräts nachstellen. */
function geraet(breite: number, hoehe: number, finger: boolean): void {
  vi.stubGlobal('screen', { width: breite, height: hoehe });
  vi.stubGlobal('matchMedia', (frage: string) => ({ matches: finger && frage === '(pointer: coarse)', media: frage, addEventListener() {}, removeEventListener() {} }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  zuruecksetzen();
});

describe('Art des Geräts', () => {
  it('Finger und kurze Seite entscheiden, nicht die Fensterbreite', () => {
    expect(geraetArtNach({ kurzeSeite: 393, grob: true })).toBe('telefon');
    expect(geraetArtNach({ kurzeSeite: 744, grob: true })).toBe('tablet');
    expect(geraetArtNach({ kurzeSeite: 820, grob: true })).toBe('tablet');
    expect(geraetArtNach({ kurzeSeite: 900, grob: false })).toBe('rechner');
    expect(geraetArtNach({ kurzeSeite: 393, grob: false })).toBe('rechner');
  });

  it('liest Bildschirm und Zeiger', () => {
    geraet(820, 1180, true);
    expect(geraetArt()).toBe('tablet');
    geraet(1180, 820, true);
    expect(geraetArt()).toBe('tablet');
    geraet(390, 844, true);
    expect(geraetArt()).toBe('telefon');
    geraet(1440, 900, false);
    expect(geraetArt()).toBe('rechner');
  });
});

describe('Vorgabe der Schrift je Gerät', () => {
  it('Tablet größer als Rechner, alle Vorgaben im erlaubten Bereich', () => {
    expect(SCHRIFT_VORGABE.tablet).toBeGreaterThan(SCHRIFT_VORGABE.rechner);
    for (const px of Object.values(SCHRIFT_VORGABE)) {
      expect(px).toBeGreaterThanOrEqual(SCHRIFT_MIN);
      expect(px).toBeLessThanOrEqual(SCHRIFT_MAX);
    }
  });

  it('ohne Wahl gilt die Vorgabe des Geräts, auch für die Wurzel der Seite', () => {
    expect(VORGABEN.schriftgroesse).toBeNull();
    geraet(820, 1180, true);
    expect(schriftVorgabe()).toBe(SCHRIFT_VORGABE.tablet);
    expect(wirksameSchrift({ schriftgroesse: null })).toBe(SCHRIFT_VORGABE.tablet);
    anwenden({ ...einstellungen, schriftgroesse: null }, false);
    expect(document.documentElement.style.fontSize).toBe(`${SCHRIFT_VORGABE.tablet}px`);
    geraet(1440, 900, false);
    expect(wirksameSchrift({ schriftgroesse: null })).toBe(SCHRIFT_VORGABE.rechner);
  });

  it('eine Wahl gilt auf jedem Gerät', () => {
    geraet(820, 1180, true);
    expect(wirksameSchrift({ schriftgroesse: 15 })).toBe(15);
    anwenden({ ...einstellungen, schriftgroesse: 24 }, false);
    expect(document.documentElement.style.fontSize).toBe('24px');
  });

  it('Plus und Minus gehen von der geltenden Größe aus, Standard kehrt zur Vorgabe zurück', () => {
    geraet(820, 1180, true);
    expect(einstellungen.schriftgroesse).toBeNull();
    schriftAendern(1);
    expect(einstellungen.schriftgroesse).toBe(SCHRIFT_VORGABE.tablet + 1);
    schriftZuruecksetzen();
    expect(einstellungen.schriftgroesse).toBeNull();
    schriftAendern(-1);
    expect(einstellungen.schriftgroesse).toBe(SCHRIFT_VORGABE.tablet - 1);
    for (let i = 0; i < 40; i++) schriftAendern(1);
    expect(einstellungen.schriftgroesse).toBe(SCHRIFT_MAX);
  });
});

describe('Abgelegte Schriftgröße lesen', () => {
  const lesen = (abgelegt: object) => einstellungenLesen(JSON.stringify(abgelegt));

  it('alte Ablage mit 17 (der damaligen Vorgabe) heißt: nichts gewählt', () => {
    expect(lesen({ farbschema: 'hell', schriftgroesse: 17 }).schriftgroesse).toBeNull();
  });

  it('alte Ablage mit einer anderen Größe behält sie', () => {
    expect(lesen({ schriftgroesse: 20 }).schriftgroesse).toBe(20);
    expect(lesen({ schriftgroesse: 13 }).schriftgroesse).toBe(13);
  });

  it('neue Ablage behält auch 17 als Wahl', () => {
    const e = lesen({ schriftgroesse: 17, formatStand: 2 });
    expect(e.schriftgroesse).toBe(17);
    expect(e.formatStand).toBe(2);
  });

  it('nichts gewählt bleibt nichts gewählt, ungültige Werte werden zur Vorgabe oder in den Bereich geholt', () => {
    expect(lesen({ schriftgroesse: null, formatStand: 2 }).schriftgroesse).toBeNull();
    expect(lesen({}).schriftgroesse).toBeNull();
    expect(lesen({ schriftgroesse: 'gross' }).schriftgroesse).toBeNull();
    expect(lesen({ schriftgroesse: 40, formatStand: 2 }).schriftgroesse).toBe(SCHRIFT_MAX);
    expect(lesen({ schriftgroesse: 5, formatStand: 2 }).schriftgroesse).toBe(SCHRIFT_MIN);
  });

  it('nach dem Lesen steht der aktuelle Stand in den Einstellungen', () => {
    expect(lesen({ schriftgroesse: 17 }).formatStand).toBe(VORGABEN.formatStand);
  });
});
