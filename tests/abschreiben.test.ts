/**
 * Abschreiben. Die Zeilen des Lineals aus dem Raster des Papiers (nur Zeilen mit Schrift), die gemerkten
 * Einstellungen, wann die Teilung und die Mitschrift wirken, das Bewegen des Lineals mit Tasten und Mitlaufen, die
 * Lage "oben" beim Rollen und die Vorlage als Bild.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { neuesBlatt, type Blatt, type Strich } from '../src/handschrift/modell';
import { rasterBeginn, zeileAufSeite, zeileBegrenzt, zeilenVon } from '../src/handschrift/zeilen';
import { vorlageSvg } from '../src/handschrift/vorschau';
import { VORGABEN } from '../src/handschrift/vorgaben';
import { dokumente } from '../src/kern/dokument.svelte';
import { abschreibenLesen, einstellungen, einstellungenLesen, vorgaben, zuruecksetzen } from '../src/kern/einstellungen.svelte';
import { zielRollstand } from '../src/oberflaeche/dienste/schreibmaschine';
import { abschreibTastenAnmelden } from '../src/oberflaeche/dienste/abschreibtasten';
import {
  abschreibenAktiv, abschreibenMoeglich, abschrift, linealAuf, linealUm, mitschriftWirkt, nebenMoeglich, NEBEN_AB_PX, teilen, teilungBeenden,
  teilungWirksam, zeilenGelesen,
} from '../src/oberflaeche/zustand/abschreiben.svelte';
import { anzeige } from '../src/oberflaeche/zustand/anzeige.svelte';
import { sitzung } from '../src/oberflaeche/zustand/sitzung.svelte';
import { papierAusDatei } from '../src/handschrift/papier/papier';

function strich(y: number, hoehe = 30): Strich {
  return {
    id: `s-${y}`, werkzeug: 'fueller', farbe: 'text', staerke: 3, beginn: 1_764_700_000_000, ohneDruck: false,
    punkte: [{ x: 40, y, t: 0, druck: 0.5, azimut: 0.5, hoehe: 1.2 }, { x: 300, y: y + hoehe, t: 30, druck: 0.5, azimut: 0.5, hoehe: 1.2 }],
  };
}

function blattMit(...ys: number[]): Blatt {
  const b = neuesBlatt(papierAusDatei({ art: 'liniert', zeilenhoehe: 72 }));
  b.striche.push(...ys.map((y) => strich(y)));
  return b;
}

function offen(): void {
  dokumente.zustand.aktuell = { pfad: 'Seite.md', titel: 'Seite', text: '', zustand: 'gespeichert', art: 'markdown', nurQuelltext: false };
}

/** Teilung mit einer Vorlage aus einem Blatt und drei Zeilen, ohne Ablage. */
function geteilt(): void {
  offen();
  abschrift.vorlage = { art: 'blatt', id: 'Handschrift/Notiz.handschrift.svg', titel: 'Notiz' };
  abschrift.datei = 'Handschrift/Notiz.handschrift.svg' as never;
  zeilenGelesen(zeilenVon(blattMit(110, 182, 400)));
}

beforeEach(() => {
  zuruecksetzen();
  sitzung.ansicht = 'bearbeiten';
  sitzung.sonderansicht = null;
});

afterEach(() => {
  abschrift.vorlage = null;
  abschrift.datei = null;
  abschrift.zeile = 0;
  abschrift.zeilen = [];
  abschrift.wahlOffen = false;
  dokumente.zustand.aktuell = null;
});

describe('Zeilen des Lineals', () => {
  it('liegen beim linierten Papier zwischen den Linien, die erste reicht bis an den oberen Rand', () => {
    const b = blattMit(110);
    const oben = VORGABEN.blatt.linienOben;
    expect(rasterBeginn(b)).toBe(oben - Math.ceil(oben / 72) * 72);
    const [z] = zeilenVon(b);
    // Ein Strich von 110 bis 140 steht über der Linie bei 96 + 72 = 168.
    expect(z).toEqual({ oben: oben, unten: oben + 72, seite: 0 });
  });

  it('zählen nur Zeilen mit Schrift, von oben nach unten, und eine Zeile nur einmal', () => {
    const z = zeilenVon(blattMit(400, 110, 120, 182));
    expect(z.map((x) => x.oben)).toEqual([96, 168, 384]);
  });

  it('nehmen beim leeren Blatt das ganze Raster', () => {
    const b = neuesBlatt(papierAusDatei({ art: 'kariert', zeilenhoehe: 60 }));
    const z = zeilenVon(b);
    expect(z[0].oben).toBe(0);
    expect(z.length).toBe(Math.ceil(b.hoehe / 60));
    expect(z.every((x, i) => i === 0 || x.oben === z[i - 1].unten)).toBe(true);
  });

  it('kennen ihre Seite und finden die erste Zeile einer Seite', () => {
    const h = VORGABEN.blatt.seitenhoehe;
    const b = blattMit(110, h + 120);
    b.hoehe = 2 * h;
    const z = zeilenVon(b);
    expect(z.map((x) => x.seite)).toEqual([0, 1]);
    expect(zeileAufSeite(z, 1)).toBe(1);
    expect(zeileAufSeite(z, 5)).toBe(1);
    expect(zeileBegrenzt(z, 9)).toBe(1);
    expect(zeileBegrenzt(z, -3)).toBe(0);
    expect(zeileBegrenzt([], 2)).toBe(0);
  });
});

describe('Vorlage als Bild', () => {
  it('zeigt das ganze Blatt mit Linien und Schrift in den Farben des Schemas, ohne deckende Fläche, Seitengrenzen als Linie', () => {
    const h = VORGABEN.blatt.seitenhoehe;
    const b = blattMit(110);
    b.hoehe = 2 * h;
    const bild = vorlageSvg(b, 'kt-test');
    expect([bild.breite, bild.hoehe]).toEqual([b.breite, 2 * h]);
    expect(bild.svg).toContain('var(--kt-linie-stark)');
    expect(bild.svg).not.toContain('var(--kt-flaeche-inhalt)');
    expect(bild.svg).toContain(`y="${h - VORGABEN.vorschau.linienStaerke}"`);
    expect(bild.svg.match(/<path /g)?.length).toBe(1);
  });
});

describe('Einstellungen des Abschreibens', () => {
  it('beginnen untereinander mit Mitschrift, Lineal und Mitlaufen', () => {
    expect(vorgaben().abschreiben).toEqual({ teilung: 'unter', mitschrift: true, lineal: true, mitlaufen: true, zoom: 100, anteil: 45, vorlageRechts: false });
  });

  it('werden gemerkt; Unbekanntes gilt als Vorgabe, Zahlen bleiben in ihren Grenzen', () => {
    const v = vorgaben().abschreiben;
    expect(abschreibenLesen(v, { teilung: 'neben', zoom: 900, anteil: 3, mitschrift: false })).toMatchObject({ teilung: 'neben', zoom: 250, anteil: 25, mitschrift: false });
    expect(abschreibenLesen(v, { teilung: 'quer' as never, zoom: Number.NaN, lineal: 'ja' as never })).toMatchObject({ teilung: 'unter', zoom: 100, lineal: true });
    expect(einstellungenLesen(JSON.stringify({ abschreiben: { vorlageRechts: true } })).abschreiben.vorlageRechts).toBe(true);
  });
});

describe('Wann geteilt wird', () => {
  it('nur bei einer Textseite; ohne Vorlage öffnet Teilen die Wahl', () => {
    expect(abschreibenMoeglich()).toBe(false);
    offen();
    expect(abschreibenMoeglich()).toBe(true);
    teilen('unter');
    expect(abschreibenAktiv()).toBe(false);
    expect(abschrift.wahlOffen).toBe(true);
    sitzung.sonderansicht = { art: 'begriffe' };
    expect(abschreibenMoeglich()).toBe(false);
  });

  it('nebeneinander nur mit genug Breite, sonst untereinander', () => {
    einstellungen.abschreiben.teilung = 'neben';
    const vorher = anzeige.breite;
    anzeige.breite = NEBEN_AB_PX;
    expect([nebenMoeglich(), teilungWirksam()]).toEqual([true, 'neben']);
    anzeige.breite = NEBEN_AB_PX - 1;
    expect([nebenMoeglich(), teilungWirksam()]).toEqual([false, 'unter']);
    anzeige.breite = vorher;
  });

  it('Mitschrift wirkt nur geteilt, untereinander, eingeschaltet und nicht beim Lesen', () => {
    geteilt();
    expect(mitschriftWirkt()).toBe(true);
    sitzung.ansicht = 'lesen';
    expect(mitschriftWirkt()).toBe(false);
    sitzung.ansicht = 'bearbeiten';
    einstellungen.abschreiben.mitschrift = false;
    expect(mitschriftWirkt()).toBe(false);
    einstellungen.abschreiben.mitschrift = true;
    teilungBeenden();
    expect([abschreibenAktiv(), mitschriftWirkt()]).toEqual([false, false]);
    expect(abschrift.vorlage?.titel).toBe('Notiz');
  });
});

describe('Lineal', () => {
  it('geht Zeile um Zeile und bleibt am Ende eines einzelnen Blatts stehen', () => {
    geteilt();
    expect(abschrift.zeilen.length).toBe(3);
    linealUm(1);
    linealUm(1);
    expect(abschrift.zeile).toBe(2);
    linealUm(1);
    expect(abschrift.zeile).toBe(2);
    linealUm(-1);
    expect(abschrift.zeile).toBe(1);
    linealAuf(99);
    expect(abschrift.zeile).toBe(2);
  });

  it('Alt mit Pfeil bewegt nur das Lineal; ohne Teilung bleibt die Taste frei', () => {
    const abmelden = abschreibTastenAnmelden();
    try {
      const runter = new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, cancelable: true });
      window.dispatchEvent(runter);
      expect(runter.defaultPrevented).toBe(false);
      geteilt();
      const nochmal = new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, cancelable: true });
      window.dispatchEvent(nochmal);
      expect(nochmal.defaultPrevented).toBe(true);
      expect(abschrift.zeile).toBe(1);
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, cancelable: true }));
      expect(abschrift.zeile).toBe(0);
    } finally {
      abmelden();
    }
  });
});

describe('Rollen an die Kante (Mitschrift)', () => {
  const sicht = { oben: 400, unten: 800 };
  it('stellt die Zeile oben an den sichtbaren Teil, mit einer halben Zeile Luft', () => {
    expect(zielRollstand({ zeile: { oben: 700, unten: 720 }, sicht, rollstand: 1000, hoechstens: 5000 }, 'oben')).toBe(1290);
    expect(zielRollstand({ zeile: { oben: 410, unten: 430 }, sicht, rollstand: 0, hoechstens: 5000 }, 'oben')).toBe(0);
  });
});
