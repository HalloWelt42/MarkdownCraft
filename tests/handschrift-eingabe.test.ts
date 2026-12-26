/**
 * Stift-Kern der Schreibseite als reine Logik. Nur der Stift zeichnet, Finger rollen und zoomen, der
 * Handballen zeichnet nie, `pointercancel` verwirft den Strich; dazu Befehle und Rückgängig.
 */
import { describe, expect, it } from 'vitest';
import { Gesten, istHandBeruehrung, type Absichten, type Zeiger } from '../src/handschrift/eingabe/gesten';
import { neuesBlatt, type Strich } from '../src/handschrift/modell';
import { befehlEntfernen, befehlHinzu, befehlPapier, Verlauf } from '../src/handschrift/verlauf';
import { radiererTrifft } from '../src/handschrift/geometrie';
import { papierAusDatei } from '../src/handschrift/papier/papier';

type Aufruf = [keyof Absichten, ...unknown[]];

function aufbau(einstellung = { lesen: false, mausZeichnet: false }) {
  const aufrufe: Aufruf[] = [];
  // `greifen`, `hilfeGreifen` und `stiftDoppelt` fragen nur (greift der Finger eine gewählte Form, ein Lineal?): hier nie.
  const absicht = new Proxy({} as Absichten, {
    get: (_z, name: string) =>
      name === 'greifen' || name === 'hilfeGreifen' || name === 'stiftDoppelt' ? () => false : (...args: unknown[]) => aufrufe.push([name as keyof Absichten, ...args]),
  });
  const gesten = new Gesten(absicht, einstellung);
  const namen = () => aufrufe.map((a) => a[0]);
  return { gesten, aufrufe, namen };
}

let zeit = 1000;
function z(art: Zeiger['art'], id: number, x: number, y: number, extra: Partial<Zeiger> = {}): Zeiger {
  zeit += 10;
  return { id, art, x, y, zeit, breite: art === 'finger' ? 12 : 1, hoehe: art === 'finger' ? 12 : 1, knopf: 0, ...extra };
}

describe('Gesten: wer zeichnet', () => {
  it('der Stift zeichnet: Beginn, Punkte, Ende', () => {
    const { gesten, namen } = aufbau();
    expect(gesten.runter(z('stift', 1, 10, 10))).toBe(true);
    gesten.bewegt(z('stift', 1, 20, 20), [z('stift', 1, 15, 15), z('stift', 1, 20, 20)], [z('stift', 1, 25, 25)]);
    gesten.hoch(z('stift', 1, 20, 20));
    expect(namen()).toEqual(['ausrollenAnhalten', 'strichBeginn', 'strichWeiter', 'strichEnde']);
  });

  it('ein Finger zeichnet nie, er rollt erst nach einigen Pixeln', () => {
    const { gesten, namen, aufrufe } = aufbau();
    gesten.runter(z('finger', 5, 100, 100));
    gesten.bewegt(z('finger', 5, 103, 102));
    expect(namen()).not.toContain('rollen');
    gesten.bewegt(z('finger', 5, 100, 140));
    gesten.bewegt(z('finger', 5, 100, 160));
    gesten.hoch(z('finger', 5, 100, 160));
    expect(namen()).not.toContain('strichBeginn');
    expect(aufrufe.filter((a) => a[0] === 'rollen')).toEqual([['rollen', 0, 40], ['rollen', 0, 20]]);
    expect(namen()).toContain('ausrollen');
  });

  it('Handballen (große Fläche) zeichnet und rollt nie', () => {
    const { gesten, namen } = aufbau();
    expect(gesten.runter(z('finger', 7, 300, 300, { breite: 120, hoehe: 90 }))).toBe(false);
    gesten.bewegt(z('finger', 7, 300, 380));
    gesten.hoch(z('finger', 7, 300, 380));
    expect(namen()).toEqual([]);
  });

  it('eine Berührung, während der Stift schreibt, gilt als Hand und stört den Strich nicht', () => {
    const { gesten, namen } = aufbau();
    gesten.runter(z('stift', 1, 10, 10));
    gesten.runter(z('finger', 8, 400, 400));
    gesten.bewegt(z('finger', 8, 400, 480));
    gesten.bewegt(z('stift', 1, 30, 30));
    gesten.hoch(z('finger', 8, 400, 480));
    gesten.hoch(z('stift', 1, 30, 30));
    expect(namen()).toEqual(['ausrollenAnhalten', 'strichBeginn', 'strichWeiter', 'strichEnde']);
  });

  it('der Stift bricht eine laufende Fingergeste ab und hält das Ausrollen an', () => {
    const { gesten, namen } = aufbau();
    gesten.runter(z('finger', 5, 100, 100));
    gesten.bewegt(z('finger', 5, 100, 150));
    gesten.runter(z('stift', 1, 10, 10));
    gesten.bewegt(z('finger', 5, 100, 250));
    gesten.hoch(z('stift', 1, 10, 10));
    expect(namen().filter((n) => n === 'rollen')).toHaveLength(1);
    expect(namen()).toContain('strichEnde');
  });

  it('pointercancel verwirft den laufenden Strich', () => {
    const { gesten, namen } = aufbau();
    gesten.runter(z('stift', 1, 10, 10));
    gesten.bewegt(z('stift', 1, 20, 20));
    gesten.abbruch(z('stift', 1, 20, 20));
    expect(namen()).toEqual(['ausrollenAnhalten', 'strichBeginn', 'strichWeiter', 'strichVerwerfen']);
    expect(gesten.schreibt).toBe(false);
    gesten.runter(z('stift', 2, 10, 10));
    expect(namen().at(-1)).toBe('strichBeginn');
  });

  it('die Maus rollt, außer "Mit Maus zeichnen" ist an (nur mit der linken Taste)', () => {
    const ohne = aufbau();
    ohne.gesten.runter(z('maus', 1, 10, 10));
    expect(ohne.namen()).not.toContain('strichBeginn');
    const mit = aufbau({ lesen: false, mausZeichnet: true });
    mit.gesten.runter(z('maus', 1, 10, 10, { knopf: 2 }));
    expect(mit.namen()).not.toContain('strichBeginn');
    mit.gesten.runter(z('maus', 2, 10, 10));
    expect(mit.namen()).toContain('strichBeginn');
  });

  it('in der Lesefassung (Telefon) zeichnet auch der Stift nicht, Finger rollen', () => {
    const { gesten, namen } = aufbau({ lesen: true, mausZeichnet: true });
    gesten.runter(z('stift', 1, 10, 10));
    gesten.runter(z('finger', 3, 10, 10));
    gesten.bewegt(z('finger', 3, 10, 60));
    expect(namen()).not.toContain('strichBeginn');
    expect(namen()).toContain('rollen');
  });
});

describe('Gesten: Zoom und Tippen', () => {
  it('zwei Finger zoomen um ihre Mitte', () => {
    const { gesten, aufrufe } = aufbau();
    gesten.runter(z('finger', 1, 100, 100));
    gesten.runter(z('finger', 2, 200, 100));
    gesten.bewegt(z('finger', 2, 300, 100));
    const zoom = aufrufe.find((a) => a[0] === 'zoomen');
    expect(zoom?.[1]).toBeCloseTo(2, 5);
    gesten.hoch(z('finger', 2, 300, 100));
    gesten.hoch(z('finger', 1, 100, 100));
    expect(aufrufe.map((a) => a[0])).toContain('gesteFertig');
  });

  it('zwei Finger tippen: Rückgängig, drei Finger: Wiederholen', () => {
    const zwei = aufbau();
    zwei.gesten.runter(z('finger', 1, 100, 100));
    zwei.gesten.runter(z('finger', 2, 160, 100));
    zwei.gesten.hoch(z('finger', 1, 100, 100));
    zwei.gesten.hoch(z('finger', 2, 160, 100));
    expect(zwei.namen()).toContain('rueckgaengig');
    const drei = aufbau();
    for (const i of [1, 2, 3]) drei.gesten.runter(z('finger', i, 100 * i, 100));
    for (const i of [1, 2, 3]) drei.gesten.hoch(z('finger', i, 100 * i, 100));
    expect(drei.namen()).toContain('wiederholen');
  });

  it('kein Rückgängig kurz nach dem Stift (abgelegte Hand)', () => {
    const { gesten, namen } = aufbau();
    gesten.runter(z('stift', 9, 10, 10));
    gesten.hoch(z('stift', 9, 10, 10));
    gesten.runter(z('finger', 1, 100, 100));
    gesten.runter(z('finger', 2, 160, 100));
    gesten.hoch(z('finger', 1, 100, 100));
    gesten.hoch(z('finger', 2, 160, 100));
    expect(namen()).not.toContain('rueckgaengig');
  });

  it('Doppeltippen mit einem Finger passt ein', () => {
    const { gesten, namen } = aufbau();
    gesten.runter(z('finger', 1, 100, 100));
    gesten.hoch(z('finger', 1, 100, 100));
    gesten.runter(z('finger', 1, 100, 100));
    gesten.hoch(z('finger', 1, 100, 100));
    expect(namen()).toContain('einpassen');
  });
});

describe('Befehle und Rückgängig', () => {
  const strich = (id: string, y: number): Strich => ({
    id, werkzeug: 'fueller', farbe: 'text', staerke: 4, beginn: 0, ohneDruck: false,
    punkte: [{ x: 10, y, t: 0, druck: 0.5, azimut: 0, hoehe: 1 }, { x: 60, y, t: 8, druck: 0.5, azimut: 0, hoehe: 1 }],
  });

  it('Hinzu, Entfernen und Papier lassen sich zurücknehmen und wiederholen', () => {
    const b = neuesBlatt();
    const v = new Verlauf();
    v.ausfuehren(b, befehlHinzu([strich('a', 50)]));
    v.ausfuehren(b, befehlHinzu([strich('b', 80)]));
    v.ausfuehren(b, befehlEntfernen(['a']));
    v.ausfuehren(b, befehlPapier(papierAusDatei({ art: 'punktiert', zeilenhoehe: 56 })));
    expect(b.striche.map((s) => s.id)).toEqual(['b']);
    expect(b.papier.vorlage).toBe('punkte');
    v.rueckgaengig(b);
    v.rueckgaengig(b);
    expect(b.striche.map((s) => s.id)).toEqual(['a', 'b']);
    expect(b.papier.vorlage).toBe('liniert');
    v.wiederholen(b);
    expect(b.striche.map((s) => s.id)).toEqual(['b']);
    v.ausfuehren(b, befehlHinzu([strich('c', 90)]));
    expect(v.kannWiederholen).toBe(false);
  });

  it('das Blatt wächst nicht, wenn unten geschrieben wird (Seiten statt endlos)', () => {
    const b = neuesBlatt();
    const v = new Verlauf();
    const hoehe = b.hoehe;
    v.ausfuehren(b, befehlHinzu([strich('u', hoehe - 50)]));
    expect(b.hoehe).toBe(hoehe);
    v.rueckgaengig(b);
    expect(b.hoehe).toBe(hoehe);
  });

  it('der Radierer trifft die Mittellinie samt halber Stärke', () => {
    const s = strich('r', 100);
    expect(radiererTrifft(s, 30, 108, 7)).toBe(true);
    expect(radiererTrifft(s, 30, 112, 7)).toBe(false);
    expect(radiererTrifft(s, 200, 100, 7)).toBe(false);
  });
});

describe('Gegenprüfung: Hand und Verlassen', () => {
  it('die Hand löst keine Taste aus: Berührung beim Schreiben oder in Handgröße; Finger, Stift und Maus sonst schon', () => {
    expect(istHandBeruehrung({ art: 'finger', breite: 12, hoehe: 12 }, false)).toBe(false);
    expect(istHandBeruehrung({ art: 'finger', breite: 12, hoehe: 12 }, true)).toBe(true);
    expect(istHandBeruehrung({ art: 'finger', breite: 130, hoehe: 60 }, false)).toBe(true);
    // Ein fest aufgesetzter Finger meldet unter iPadOS rund 40 bis 75 Pixel: noch kein Handballen.
    expect(istHandBeruehrung({ art: 'finger', breite: 62, hoehe: 62 }, false)).toBe(false);
    expect(istHandBeruehrung({ art: 'stift', breite: 1, hoehe: 1 }, true)).toBe(false);
    expect(istHandBeruehrung({ art: 'maus', breite: 1, hoehe: 1 }, true)).toBe(false);
  });

  it('abschließen übernimmt den laufenden Strich einmal; das spätere Abheben bewirkt nichts', () => {
    const { gesten, namen } = aufbau();
    gesten.runter(z('stift', 1, 10, 10));
    gesten.bewegt(z('stift', 1, 20, 20));
    gesten.abschliessen(zeit);
    gesten.abschliessen(zeit);
    gesten.hoch(z('stift', 1, 20, 20));
    expect(namen()).toEqual(['ausrollenAnhalten', 'strichBeginn', 'strichWeiter', 'strichEnde']);
    expect(gesten.schreibt).toBe(false);
  });
});
