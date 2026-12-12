/**
 * Meldungen liegen nie auf Bedienelementen einer überlagernden Schicht. Die Schicht lässt unten den Platz des
 * Stapels frei; braucht der Stapel mehr als die Hälfte des Platzes über seinem Fuß, rollt er. Meldungen stehen über
 * der Bildschirmtastatur, Schichten, die schon über ihr enden, lassen entsprechend weniger frei. Ein Tipp auf den
 * Hintergrund schließt nur, wenn die Fläche still lag. Eine Schicht kann den Platz der Meldungen begrenzen (Formel-
 * Werkstatt im Vollbild); über Leisten am unteren Rand stehen die Meldungen, neben festen Leisten über dem
 * Inhaltsbereich.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { flushSync, mount, tick, unmount } from 'svelte';
import Meldungen from '../src/oberflaeche/Meldungen.svelte';
import { T } from '../src/texte/huelle';
import { melden, meldungen, meldungSchliessen } from '../src/oberflaeche/zustand/meldungen.svelte';
import { MELDUNGSPLATZ, inhaltsBereich, meldungsAbstand, meldungsPlatz, meldungsSockel, meldungsSpalte, schichtFrei, type MeldungsMasse } from '../src/oberflaeche/logik/meldungsplatz';
import { hintergrundTippSchliesst } from '../src/oberflaeche/logik/hintergrund';
import { bereichOhneUnten, beiSichtbaremBereich, sichtbarerBereich, untenFreiLesen } from '../src/editor/menues/lage';
import { ebeneOeffnen, ebenenGrenzeUnten, ebenenMelden } from '../src/editor/menues/ebene';
import { leisteUntenOeffnen, offeneLeistenUnten } from '../src/editor/menues/randleisten';
import { editorEbenenVerfolgen, leistenUntenVerfolgen, meldungsplatz, meldungsplatzSetzen, schichtAnmelden, spaltenVerfolgen } from '../src/oberflaeche/zustand/meldungsplatz.svelte';
import { anzeige } from '../src/oberflaeche/zustand/anzeige.svelte';
import { hintergrundSchliesst, leisteUnten, meldungenAusweichen, spalteNeben } from '../src/oberflaeche/bausteine/schicht.svelte';

/** Telefon hoch (844 px), Stapel 16 px über dem Rand, 8 px Abstand zur Schicht. */
const TELEFON: MeldungsMasse = { fenster: 844, stapel: 0, unten: 16, luecke: 8 };

/** Wo eine Schicht bis zum Fensterrand höchstens enden darf und wo der Stapel beginnt (beide von oben gemessen). */
function lage(m: MeldungsMasse) {
  const p = meldungsPlatz(m);
  const stapelHoehe = p.rollt ? p.frei - m.unten - m.luecke : (p.zusammengefasst ? m.kurz ?? m.stapel : m.stapel) - p.kuerzen;
  return { ...p, schichtEnde: m.fenster - p.frei, stapelAnfang: m.fenster - m.unten - stapelHoehe, stapelHoehe };
}

afterEach(() => {
  meldungsplatzSetzen(0);
  anzeige.tastatur = 0;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Platz der Meldungen neben einer offenen Schicht', () => {
  it('ohne Meldung bleibt die Schicht, wie sie ist', () => {
    expect(meldungsPlatz(TELEFON)).toEqual({ frei: 0, rollt: false, zusammengefasst: false, kuerzen: 0 });
  });

  it('eine Meldung: die Schicht endet über ihr, mit Abstand', () => {
    const l = lage({ ...TELEFON, stapel: 44 });
    expect(l).toMatchObject({ frei: 68, rollt: false, zusammengefasst: false, kuerzen: 0 });
    expect(l.schichtEnde).toBe(l.stapelAnfang - TELEFON.luecke);
  });

  it('der Abstand zwischen Schicht und Stapel zählt mit', () => {
    expect(meldungsPlatz({ ...TELEFON, stapel: 44, luecke: 0 }).frei).toBe(60);
    expect(meldungsPlatz({ ...TELEFON, stapel: 44, luecke: 12 }).frei).toBe(72);
  });

  it('zwei und drei Meldungen übereinander: der Platz wächst mit dem Stapel', () => {
    const zwei = lage({ ...TELEFON, stapel: 2 * 44 + 8 });
    const drei = lage({ ...TELEFON, stapel: 3 * 44 + 2 * 8 });
    expect(zwei.frei).toBe(16 + 96 + 8);
    expect(drei.frei).toBe(16 + 148 + 8);
    for (const l of [zwei, drei]) expect(l.schichtEnde).toBeLessThanOrEqual(l.stapelAnfang - TELEFON.luecke);
  });

  it('rechnet Bruchteile auf, damit kein halbes Pixel überlappt', () => {
    expect(meldungsPlatz({ fenster: 860, stapel: 43.4, unten: 16.2, luecke: 8 }).frei).toBe(68);
  });

  it('ein Stapel, der unten über den Fensterrand ragt, zählt ab dem Rand', () => {
    expect(meldungsPlatz({ fenster: 844, stapel: 44, unten: -10, luecke: 8 })).toEqual({ frei: 52, rollt: false, zusammengefasst: false, kuerzen: 0 });
  });

  it('eine Leiste am unteren Rand hebt den Stapel und damit auch das Ende der Schicht', () => {
    const l = lage({ ...TELEFON, stapel: 44, unten: 16 + 52 });
    expect(l.frei).toBe(16 + 52 + 44 + 8);
    expect(l.schichtEnde).toBeLessThanOrEqual(l.stapelAnfang - TELEFON.luecke);
  });

  it('große Schrift auf dem Telefon quer: höchstens die Hälfte über dem Fuß, zusammengefasst, nichts rollt', () => {
    const quer: MeldungsMasse = { fenster: 390, stapel: 3 * 120 + 2 * 8, kurz: 120 + 8 + 44, unten: 16, luecke: 8 };
    const l = lage(quer);
    expect(l).toMatchObject({ rollt: false, zusammengefasst: true, kuerzen: 0 });
    expect(l.frei).toBe(16 + 172 + 8);
    expect(l.frei).toBeLessThanOrEqual(Math.floor(16 + (390 - 16) * MELDUNGSPLATZ.hoechstensAnteil));
    // Auch rollend liegt der Stapel ganz unter der Schicht und ganz im Fenster.
    expect(l.schichtEnde).toBe(l.stapelAnfang - quer.luecke);
    expect(l.stapelAnfang).toBeGreaterThanOrEqual(0);
  });

  it('genau an der Grenze wird noch nichts kürzer; bei ungerader Höhe zählt das ganze Pixel darunter', () => {
    const m = { fenster: 400, stapel: 184, unten: 16, luecke: 8 };
    expect(meldungsPlatz(m)).toEqual({ frei: 208, rollt: false, zusammengefasst: false, kuerzen: 0 });
    expect(meldungsPlatz({ ...m, stapel: 185 })).toEqual({ frei: 208, rollt: false, zusammengefasst: false, kuerzen: 1 });
    expect(meldungsPlatz({ ...m, fenster: 401, stapel: 185 })).toEqual({ frei: 208, rollt: false, zusammengefasst: false, kuerzen: 1 });
  });

  it('mit Bildschirmtastatur: der Stapel steht über ihr, die Grenze gilt für den Platz darüber', () => {
    const tastatur = 300;
    const l = lage({ fenster: 844, stapel: 3 * 44 + 2 * 8, unten: 16 + tastatur, luecke: 8 });
    expect(l).toMatchObject({ frei: 16 + tastatur + 148 + 8, rollt: false });
    expect(l.stapelAnfang + l.stapelHoehe).toBe(844 - tastatur - 16);
  });

  it('jeder Rechner und jedes Tablet: kein Schichtende unter dem Anfang des Stapels', () => {
    for (const fenster of [600, 744, 845, 860, 1133]) {
      for (const stapel of [40, 100, 180, 260, 400]) {
        const l = lage({ fenster, stapel, unten: 16, luecke: 8 });
        expect(l.schichtEnde).toBeLessThanOrEqual(l.stapelAnfang - 8);
        expect(l.frei).toBeLessThanOrEqual(16 + (fenster - 16) * MELDUNGSPLATZ.hoechstensAnteil);
      }
    }
  });
});

describe('Grenze einer Schicht (Formel-Werkstatt im Vollbild)', () => {
  it('die Meldungen bekommen höchstens die Grenze; eine zu hohe Meldung wird darin kürzer', () => {
    expect(meldungsPlatz({ ...TELEFON, stapel: 200, grenze: 150 })).toEqual({ frei: 150, rollt: false, zusammengefasst: false, kuerzen: 74 });
  });

  it('passt der Stapel unter die Grenze, bleibt alles wie ohne sie', () => {
    expect(meldungsPlatz({ ...TELEFON, stapel: 44, grenze: 150 })).toEqual({ frei: 68, rollt: false, zusammengefasst: false, kuerzen: 0 });
  });

  it('die Grenze gilt nur, wenn sie enger ist als die Hälfte, und nie unter 0', () => {
    expect(meldungsPlatz({ ...TELEFON, stapel: 900, grenze: 5000 })).toEqual(meldungsPlatz({ ...TELEFON, stapel: 900 }));
    expect(meldungsPlatz({ ...TELEFON, stapel: 44, grenze: -20 })).toEqual({ frei: 0, rollt: false, zusammengefasst: false, kuerzen: 68 });
    expect(meldungsPlatz({ ...TELEFON, stapel: 44, grenze: 150.7 }).frei).toBe(68);
  });

  it('offene Ebenen tragen ihre kleinste Grenze ein und nehmen sie beim Schließen mit', () => {
    const ende = editorEbenenVerfolgen();
    expect(meldungsplatz.grenze).toBe(Infinity);
    const werkstatt = document.body.appendChild(document.createElement('div'));
    let grenze = 300;
    const zu = ebeneOeffnen(werkstatt, { grenzeUnten: () => grenze });
    const menue = ebeneOeffnen(document.body.appendChild(document.createElement('div')));
    expect(ebenenGrenzeUnten()).toBe(300);
    expect(meldungsplatz.grenze).toBe(300);
    grenze = 240;
    ebenenMelden();
    expect(meldungsplatz.grenze).toBe(240);
    zu();
    expect(meldungsplatz.grenze).toBe(Infinity);
    menue();
    ende();
  });
});

describe('Leisten am unteren Rand', () => {
  const FENSTER = { fenster: 844, tastatur: 0, luecke: MELDUNGSPLATZ.leistenLuecke };

  it('ohne Leiste bleiben die Meldungen, wo sie sind', () => {
    expect(meldungsAbstand({ ...FENSTER, oben: [] })).toBe(0);
  });

  it('die Meldungen stehen über der Leiste, mit Abstand', () => {
    expect(meldungsAbstand({ ...FENSTER, oben: [844 - 56] })).toBe(56 + 8);
  });

  it('mehrere Leisten: über der höchsten', () => {
    expect(meldungsAbstand({ ...FENSTER, oben: [844 - 56, 844 - 300.4, 844 - 40] })).toBe(Math.ceil(300.4 + 8));
  });

  it('über der Tastatur zählt die Leiste ab ihrer Oberkante', () => {
    expect(meldungsAbstand({ ...FENSTER, tastatur: 300, oben: [844 - 300 - 48] })).toBe(48 + 8);
  });

  it('eine Leiste ganz unter der Tastatur (gleich weg) hebt nichts', () => {
    expect(meldungsAbstand({ ...FENSTER, tastatur: 300, oben: [844 - 20] })).toBe(0);
  });

  it('Anmeldung: offen nur, solange angemeldet und im Dokument', () => {
    const leiste = document.body.appendChild(document.createElement('div'));
    const zu = leisteUntenOeffnen(leiste);
    expect(offeneLeistenUnten()).toEqual([leiste]);
    leiste.remove();
    expect(offeneLeistenUnten()).toEqual([]);
    zu();
    zu();
    expect(offeneLeistenUnten()).toEqual([]);
  });

  it('setzt den Abstand der Meldungen an der Wurzel, folgt Tastatur und Abmeldung', () => {
    const wurzel = document.documentElement.style;
    const ende = leistenUntenVerfolgen();
    const leiste = document.body.appendChild(document.createElement('div'));
    let oben = innerHeight - 50;
    vi.spyOn(leiste, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
    vi.spyOn(leiste, 'getBoundingClientRect').mockImplementation(() => ({ left: 0, top: oben, right: 300, bottom: oben + 50, width: 300, height: 50, x: 0, y: oben, toJSON: () => ({}) }));
    const aktion = leisteUnten(leiste);
    expect(wurzel.getPropertyValue('--kt-meldungen-abstand')).toBe('58px');
    oben = innerHeight - 300 - 50;
    anzeige.tastatur = 300;
    flushSync();
    expect(wurzel.getPropertyValue('--kt-meldungen-abstand')).toBe('58px');
    aktion.update(false);
    expect(wurzel.getPropertyValue('--kt-meldungen-abstand')).toBe('');
    aktion.update(true);
    expect(wurzel.getPropertyValue('--kt-meldungen-abstand')).toBe('58px');
    aktion.destroy();
    expect(wurzel.getPropertyValue('--kt-meldungen-abstand')).toBe('');
    ende();
  });
});

describe('Teil einer Schicht, der frei bleibt', () => {
  it('eine Schicht bis zum Fensterrand lässt den ganzen Platz frei', () => {
    expect(schichtFrei({ schichtUnten: 844, fenster: 844, frei: 172 })).toBe(172);
  });

  it('eine Schicht über der Tastatur lässt nur frei, was über die Tastatur hinaus belegt ist', () => {
    const tastatur = 300;
    const frei = 16 + tastatur + 148 + 8;
    expect(schichtFrei({ schichtUnten: 844 - tastatur, fenster: 844, frei })).toBe(frei - tastatur);
  });

  it('eine Schicht, die über den Meldungen endet, und eine ohne Meldungen bleiben, wie sie sind', () => {
    expect(schichtFrei({ schichtUnten: 500, fenster: 844, frei: 172 })).toBe(0);
    expect(schichtFrei({ schichtUnten: 844, fenster: 844, frei: 0 })).toBe(0);
  });

  it('rundet auf ganze Pixel auf', () => {
    expect(schichtFrei({ schichtUnten: 843.6, fenster: 844, frei: 100 })).toBe(100);
  });
});

describe('Sichtbarer Bereich der schwebenden Menüs', () => {
  it('endet über dem Platz der Meldungen', () => {
    expect(bereichOhneUnten({ breite: 390, hoehe: 844 }, 844, 172)).toEqual({ breite: 390, hoehe: 672 });
    expect(bereichOhneUnten({ x: 0, y: 0, breite: 390, hoehe: 544 }, 844, 172)).toEqual({ x: 0, y: 0, breite: 390, hoehe: 544 });
    expect(bereichOhneUnten({ x: 0, y: 0, breite: 390, hoehe: 544 }, 844, 464)).toMatchObject({ hoehe: 380 });
    expect(bereichOhneUnten({ breite: 390, hoehe: 844 }, 844, 0)).toEqual({ breite: 390, hoehe: 844 });
  });

  it('der eingetragene Platz ist für Flächen ohne lage.ts lesbar (Blasenmenü, Werkstatt)', () => {
    meldungsplatzSetzen(210);
    expect(untenFreiLesen()).toBe(210);
    meldungsplatzSetzen(-5);
    expect(untenFreiLesen()).toBe(0);
  });

  it('der eingetragene Platz kürzt den Bereich, und wer ihn beobachtet, platziert neu', () => {
    const neu = vi.fn();
    const ab = beiSichtbaremBereich(neu);
    const voll = sichtbarerBereich().hoehe;
    meldungsplatzSetzen(100);
    expect(neu).toHaveBeenCalledTimes(1);
    expect(sichtbarerBereich().hoehe).toBe(Math.min(voll, innerHeight - 100));
    meldungsplatzSetzen(100);
    expect(neu).toHaveBeenCalledTimes(1);
    ab();
    meldungsplatzSetzen(0);
    expect(neu).toHaveBeenCalledTimes(1);
  });
});

describe('Anmeldung offener Schichten', () => {
  it('zählt offene Schichten, auch übereinander, und meldet jede nur einmal ab', () => {
    const vorher = meldungsplatz.schichten;
    const erste = schichtAnmelden();
    const zweite = schichtAnmelden();
    expect(meldungsplatz.schichten).toBe(vorher + 2);
    zweite();
    zweite();
    expect(meldungsplatz.schichten).toBe(vorher + 1);
    erste();
    expect(meldungsplatz.schichten).toBe(vorher);
  });

  it('Menüs des Editors zählen als Schichten, solange sie offen sind', () => {
    const vorher = meldungsplatz.schichten;
    const ende = editorEbenenVerfolgen();
    const menue = document.body.appendChild(document.createElement('div'));
    const zu = ebeneOeffnen(menue);
    expect(meldungsplatz.schichten).toBe(vorher + 1);
    zu();
    expect(meldungsplatz.schichten).toBe(vorher);
    const wieder = ebeneOeffnen(menue);
    ende();
    expect(meldungsplatz.schichten).toBe(vorher);
    wieder();
  });
});

/** Schicht mit festem unterem Rand (jsdom misst nichts). */
function schicht(unten: number): HTMLElement {
  const el = document.body.appendChild(document.createElement('div'));
  vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: 300, bottom: unten, width: 300, height: unten, x: 0, y: 0, toJSON: () => ({}) });
  return el;
}

describe('Aktion meldungenAusweichen', () => {
  it('meldet an und ab, setzt den freien Teil an der Schicht und nimmt ihn wieder weg', () => {
    const vorher = meldungsplatz.schichten;
    const el = schicht(innerHeight);
    const aktion = meldungenAusweichen(el);
    flushSync();
    expect(meldungsplatz.schichten).toBe(vorher + 1);
    expect(el.style.getPropertyValue('--kt-meldungen-frei')).toBe('');
    meldungsplatzSetzen(120);
    flushSync();
    expect(el.style.getPropertyValue('--kt-meldungen-frei')).toBe('120px');
    meldungsplatzSetzen(0);
    flushSync();
    expect(el.style.getPropertyValue('--kt-meldungen-frei')).toBe('');
    aktion.destroy();
    expect(meldungsplatz.schichten).toBe(vorher);
  });

  it('über der Tastatur nur den Teil, der über sie hinaus belegt ist', () => {
    const el = schicht(innerHeight - 300);
    const aktion = meldungenAusweichen(el);
    meldungsplatzSetzen(420);
    flushSync();
    expect(el.style.getPropertyValue('--kt-meldungen-frei')).toBe('120px');
    aktion.destroy();
  });

  it('nicht aktiv (Seitenleiste neben der Seite): weder angemeldet noch frei', () => {
    const vorher = meldungsplatz.schichten;
    const el = schicht(innerHeight);
    const aktion = meldungenAusweichen(el, { aktiv: false });
    meldungsplatzSetzen(120);
    flushSync();
    expect(meldungsplatz.schichten).toBe(vorher);
    expect(el.style.getPropertyValue('--kt-meldungen-frei')).toBe('');
    aktion.update({ aktiv: true });
    expect(meldungsplatz.schichten).toBe(vorher + 1);
    expect(el.style.getPropertyValue('--kt-meldungen-frei')).toBe('120px');
    aktion.update({ aktiv: false });
    expect(meldungsplatz.schichten).toBe(vorher);
    aktion.destroy();
    expect(meldungsplatz.schichten).toBe(vorher);
  });

  it('hält das fokussierte Element in der Schicht sichtbar, wenn sie kürzer wird', () => {
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => (f(0), 0));
    const el = schicht(innerHeight);
    const feld = el.appendChild(document.createElement('button'));
    const rollen = vi.fn();
    feld.scrollIntoView = rollen;
    feld.focus();
    const aktion = meldungenAusweichen(el);
    meldungsplatzSetzen(150);
    flushSync();
    expect(rollen).toHaveBeenCalledWith({ block: 'nearest' });
    aktion.destroy();
  });
});

describe('Tipp auf den Hintergrund', () => {
  const STILL = [10, 20, 300, 400];

  it('schließt nur, wenn er auf dem Hintergrund beginnt und endet und die Fläche still lag', () => {
    expect(hintergrundTippSchliesst({ aufHintergrund: true, lage: STILL }, { aufHintergrund: true, lage: STILL })).toBe(true);
    expect(hintergrundTippSchliesst(null, { aufHintergrund: true, lage: STILL })).toBe(false);
    expect(hintergrundTippSchliesst({ aufHintergrund: false, lage: STILL }, { aufHintergrund: true, lage: STILL })).toBe(false);
    expect(hintergrundTippSchliesst({ aufHintergrund: true, lage: STILL }, { aufHintergrund: false, lage: STILL })).toBe(false);
  });

  it('schließt nicht, wenn die Fläche dazwischen kürzer wurde (eine Meldung kam)', () => {
    expect(hintergrundTippSchliesst({ aufHintergrund: true, lage: STILL }, { aufHintergrund: true, lage: [10, 20, 300, 300] })).toBe(false);
    expect(hintergrundTippSchliesst({ aufHintergrund: true, lage: STILL }, { aufHintergrund: true, lage: [10, 20, 300, 400.3] })).toBe(true);
  });

  it('schließt nie im Streifen unter einer Fläche, die gerade den Meldungen weicht', () => {
    expect(hintergrundTippSchliesst({ aufHintergrund: true, lage: STILL, imStreifen: true }, { aufHintergrund: true, lage: STILL, imStreifen: true })).toBe(false);
    expect(hintergrundTippSchliesst({ aufHintergrund: true, lage: STILL }, { aufHintergrund: true, lage: STILL, imStreifen: true })).toBe(false);
    expect(hintergrundTippSchliesst({ aufHintergrund: true, lage: STILL, imStreifen: false }, { aufHintergrund: true, lage: STILL, imStreifen: false })).toBe(true);
  });

  it('als Aktion: der Streifen unter einer weichenden Leiste schließt nicht, daneben schon', () => {
    const hintergrund = document.body.appendChild(document.createElement('div'));
    const flaeche = document.body.appendChild(document.createElement('aside'));
    flaeche.style.setProperty('--kt-meldungen-frei', '120px');
    vi.spyOn(flaeche, 'getBoundingClientRect').mockImplementation(() => ({ left: 0, top: 0, right: 300, bottom: 600, width: 300, height: 600, x: 0, y: 0, toJSON: () => ({}) }));
    const schliessen = vi.fn();
    const aktion = hintergrundSchliesst(hintergrund, { schliessen, flaeche: () => flaeche });
    const tipp = (art: string, clientX: number, clientY: number) => hintergrund.dispatchEvent(new MouseEvent(art, { bubbles: true, clientX, clientY }));
    tipp('pointerdown', 100, 650);
    tipp('pointerup', 100, 650);
    expect(schliessen).not.toHaveBeenCalled();
    tipp('pointerdown', 500, 650);
    tipp('pointerup', 500, 650);
    expect(schliessen).toHaveBeenCalledTimes(1);
    aktion.destroy();
  });

  it('als Aktion: schließt bei ruhigem Tipp, nicht nach einer Bewegung der Fläche', () => {
    const hintergrund = document.body.appendChild(document.createElement('div'));
    const flaeche = hintergrund.appendChild(document.createElement('div'));
    let unten = 400;
    vi.spyOn(flaeche, 'getBoundingClientRect').mockImplementation(() => ({ left: 0, top: 0, right: 300, bottom: unten, width: 300, height: unten, x: 0, y: 0, toJSON: () => ({}) }));
    const schliessen = vi.fn();
    const aktion = hintergrundSchliesst(hintergrund, { schliessen, flaeche: () => flaeche });
    const tipp = (ziel: HTMLElement, art: string) => ziel.dispatchEvent(new MouseEvent(art, { bubbles: true }));
    tipp(hintergrund, 'pointerdown');
    tipp(hintergrund, 'pointerup');
    expect(schliessen).toHaveBeenCalledTimes(1);
    tipp(hintergrund, 'pointerdown');
    unten = 300;
    tipp(hintergrund, 'pointerup');
    expect(schliessen).toHaveBeenCalledTimes(1);
    tipp(flaeche, 'pointerdown');
    tipp(hintergrund, 'pointerup');
    expect(schliessen).toHaveBeenCalledTimes(1);
    aktion.destroy();
  });
});

describe('Ältere zusammenfassen (Nutzerentscheidung 12.12.2026)', () => {
  const HALB = { fenster: 844, unten: 16, luecke: 8 };

  it('passt der Stapel nicht, steht die neueste mit der Zeile darüber da', () => {
    // Drei Meldungen zu je 180 px: 556 px brauchen sie, 430 px gibt es; zusammengefasst 180 + 8 + 44.
    expect(meldungsPlatz({ ...HALB, stapel: 556, kurz: 232 })).toEqual({ frei: 16 + 232 + 8, rollt: false, zusammengefasst: true, kuerzen: 0 });
  });

  it('aufgeklappt rollt der ganze Stapel im erlaubten Teil', () => {
    expect(meldungsPlatz({ ...HALB, stapel: 556, kurz: 232, aufgeklappt: true })).toEqual({ frei: 430, rollt: true, zusammengefasst: false, kuerzen: 0 });
  });

  it('passt alles, wird nichts zusammengefasst, auch nicht aufgeklappt', () => {
    expect(meldungsPlatz({ ...HALB, stapel: 300, kurz: 200 })).toEqual({ frei: 324, rollt: false, zusammengefasst: false, kuerzen: 0 });
    expect(meldungsPlatz({ ...HALB, stapel: 300, kurz: 200, aufgeklappt: true })).toEqual({ frei: 324, rollt: false, zusammengefasst: false, kuerzen: 0 });
  });

  it('eine einzelne zu hohe Meldung steht ganz da, nur ihr Text wird kürzer', () => {
    expect(meldungsPlatz({ ...HALB, stapel: 600 })).toEqual({ frei: 430, rollt: false, zusammengefasst: false, kuerzen: 16 + 600 + 8 - 430 });
  });

  it('reicht der Platz nicht einmal für Zeile und neueste, bleiben beide ganz, nur ihr Text wird kürzer', () => {
    expect(meldungsPlatz({ ...HALB, stapel: 900, kurz: 500 })).toEqual({ frei: 430, rollt: false, zusammengefasst: true, kuerzen: 16 + 500 + 8 - 430 });
  });

  it('die Grenze einer Schicht gilt auch zusammengefasst', () => {
    expect(meldungsPlatz({ ...HALB, stapel: 400, kurz: 150, grenze: 200 })).toEqual({ frei: 16 + 150 + 8, rollt: false, zusammengefasst: true, kuerzen: 0 });
  });

  it('eine hohe Leiste am unteren Rand lässt unter dem Kopf die kleinste Form des Stapels frei, mit Abständen', () => {
    // Telefon quer, Schrift 26: Zeile 50, neueste mit einer Zeile Text 66, Abstand 8 zwischen beiden und zum Kopf.
    expect(meldungsSockel({ mindest: 50 + 8 + 66, luecke: 8 })).toBe(124 + 8 + MELDUNGSPLATZ.leistenLuecke);
    expect(meldungsSockel({ mindest: 100.2, luecke: 8 })).toBe(Math.ceil(100.2 + 8 + MELDUNGSPLATZ.leistenLuecke));
    expect(meldungsSockel({ mindest: 0, luecke: 8 })).toBe(0);
  });

  it('die Kommentare am Telefon enden unter dem Kopf, bevor der Stapel über ihnen nicht mehr passt', () => {
    const css = readFileSync('src/oberflaeche/kommentare/Kommentarspalte.svelte', 'utf-8');
    const unten = css.slice(css.indexOf('.kommentare.unten {'));
    expect(unten.slice(0, unten.indexOf('}'))).toMatch(/max-height:[^;]*calc\(100% - var\(--kt-kopf\) - var\(--kt-meldungen-sockel, 0px\)\)/);
  });

  it('Text der Zeile in Einzahl und Mehrzahl', () => {
    expect(T.meldung.weitere(1)).toBe('1 weitere Meldung');
    expect(T.meldung.weitere(2)).toBe('2 weitere Meldungen');
    expect(T.meldung.weitere(4)).toBe('4 weitere Meldungen');
  });
});

describe('Meldungen.svelte: zusammengefasst, aufgeklappt, zu', () => {
  let hoehe = 300;
  const kasten = (unten: number) => ({ left: 0, top: unten - 100, right: 300, bottom: unten, width: 300, height: 100, x: 0, y: 0, toJSON: () => ({}) });

  function aufbauen() {
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      if (this.classList.contains('meldung')) return hoehe;
      if (this.classList.contains('weitere')) return 40;
      return 0;
    });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return kasten(this.classList.contains('meldungen') ? innerHeight - 16 : 0) as DOMRect;
    });
    return mount(Meldungen, { target: document.body });
  }
  const zeigen = (n: number) => {
    for (let i = 0; i < n; i++) melden(`Meldung ${i + 1}`, 'info', undefined, { dauer: 600000 });
    flushSync();
  };
  const verborgen = () => [...document.querySelectorAll('.meldungen > .platz.weg .meldung')].map((m) => m.textContent?.trim());
  const zeile = () => document.querySelector<HTMLButtonElement>('.meldungen > .platz:not(.weg) .weitere');
  /** Tipp mit Finger oder Maus (`detail` 1, anders als ein Klick per Tastatur). */
  const tippen = (ziel: HTMLElement | null) => {
    ziel?.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    flushSync();
  };

  afterEach(() => {
    for (const m of [...meldungen.liste]) meldungSchliessen(m.id);
    flushSync();
  });

  it('drei zu hohe Meldungen: die neueste ganz, darüber "2 weitere Meldungen", die älteren träge', () => {
    hoehe = 300;
    const instanz = aufbauen();
    zeigen(3);
    expect(zeile()?.textContent?.trim()).toBe('2 weitere Meldungen');
    expect(verborgen()).toEqual(['Meldung 1', 'Meldung 2']);
    // Träge: nicht fokussierbar, für Vorleseprogramme weg (jsdom kennt `inert` nur als Eigenschaft).
    const traege = [...document.querySelectorAll<HTMLElement>('.meldungen > .platz')].filter((h) => h.inert || h.hasAttribute('inert'));
    expect(traege.map((h) => h.classList.contains('weg'))).toEqual([true, true]);
    expect(document.querySelector('.meldungen > .platz:not(.weg) .meldung')?.textContent).toContain('Meldung 3');
    unmount(instanz);
  });

  it('Tippen auf die Zeile klappt auf (der Stapel rollt), daneben tippen klappt zu', () => {
    hoehe = 300;
    const instanz = aufbauen();
    zeigen(3);
    expect(zeile()?.getAttribute('aria-expanded')).toBe('false');
    tippen(zeile());
    expect(verborgen()).toEqual([]);
    // Die Zeile bleibt und klappt wieder zu.
    expect(zeile()?.textContent?.trim()).toBe('Weniger anzeigen');
    expect(zeile()?.getAttribute('aria-expanded')).toBe('true');
    expect(document.querySelector<HTMLElement>('.meldungen')?.style.getPropertyValue('--kt-meldungen-rollen')).toBe('auto');
    document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    flushSync();
    expect(zeile()?.textContent?.trim()).toBe('2 weitere Meldungen');
    expect(zeile()?.getAttribute('aria-expanded')).toBe('false');
    unmount(instanz);
  });

  it('ein zweiter Tipp auf "Weniger anzeigen" klappt wieder zu', () => {
    hoehe = 300;
    const instanz = aufbauen();
    zeigen(3);
    tippen(zeile());
    tippen(zeile());
    expect(zeile()?.textContent?.trim()).toBe('2 weitere Meldungen');
    expect(verborgen()).toEqual(['Meldung 1', 'Meldung 2']);
    unmount(instanz);
  });

  it('per Tastatur aufgeklappt: der Fokus geht auf die neueste bisher verborgene Meldung, nicht ins Leere', async () => {
    hoehe = 300;
    const instanz = aufbauen();
    zeigen(3);
    zeile()?.focus();
    // Enter auf einer Taste löst einen Klick ohne Zeigerdruck aus (`detail` 0).
    zeile()?.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }));
    flushSync();
    await tick();
    await tick();
    const fokus = document.activeElement as HTMLElement;
    expect(fokus.tagName).toBe('BUTTON');
    expect(fokus.closest('.meldung')?.textContent).toContain('Meldung 2');
    expect(fokus.closest('[inert]')).toBeNull();
    unmount(instanz);
  });

  it('Esc klappt den aufgeklappten Stapel zu und lässt den Fokus auf der Zeile; zugeklappt geht Esc weiter', async () => {
    hoehe = 300;
    const instanz = aufbauen();
    zeigen(3);
    const weiter = vi.fn();
    document.addEventListener('keydown', weiter);
    zeile()?.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }));
    flushSync();
    await tick();
    await tick();
    const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    document.activeElement?.dispatchEvent(esc);
    flushSync();
    await tick();
    expect(esc.defaultPrevented).toBe(true);
    expect(weiter).not.toHaveBeenCalled();
    expect(zeile()?.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(zeile());
    // Zugeklappt: Esc gehört wieder dem offenen Menü.
    const nochmal = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    document.body.dispatchEvent(nochmal);
    expect(nochmal.defaultPrevented).toBe(false);
    expect(weiter).toHaveBeenCalledTimes(1);
    document.removeEventListener('keydown', weiter);
    unmount(instanz);
  });

  it('passt der Stapel wieder (eine geschlossen), klappt er von selbst zu und zeigt alles', () => {
    hoehe = 150;
    const instanz = aufbauen();
    zeigen(3);
    expect(zeile()?.textContent?.trim()).toBe('2 weitere Meldungen');
    zeile()?.click();
    flushSync();
    meldungSchliessen(meldungen.liste[0].id);
    flushSync();
    expect(zeile()).toBeNull();
    expect(verborgen()).toEqual([]);
    expect(document.querySelector<HTMLElement>('.meldungen')?.style.getPropertyValue('--kt-meldungen-rollen')).toBe('');
    meldungSchliessen(meldungen.liste[0].id);
    flushSync();
    hoehe = 300;
    zeigen(1);
    expect(zeile()?.textContent?.trim()).toBe('1 weitere Meldung');
    unmount(instanz);
  });

  it('Esc schickt den Fokus dorthin zurück, woher er in die Meldungen kam (etwa ins offene Menü)', async () => {
    hoehe = 300;
    const instanz = aufbauen();
    zeigen(3);
    const menueEintrag = document.body.appendChild(document.createElement('button'));
    menueEintrag.focus();
    zeile()?.focus();
    zeile()?.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }));
    flushSync();
    await tick();
    await tick();
    document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    flushSync();
    await tick();
    expect(zeile()?.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(menueEintrag);
    unmount(instanz);
  });

  it('verborgene Meldungen laufen nicht ab: ihre Frist beginnt, sobald sie zu sehen sind', () => {
    vi.useFakeTimers();
    try {
      hoehe = 300;
      const instanz = aufbauen();
      for (let i = 0; i < 3; i++) melden(`Meldung ${i + 1}`, 'info', undefined, { dauer: 1000 });
      flushSync();
      const texte = () => meldungen.liste.map((m) => m.text);
      vi.advanceTimersByTime(1001);
      flushSync();
      expect(texte()).toEqual(['Meldung 1', 'Meldung 2']);
      vi.advanceTimersByTime(1000);
      flushSync();
      expect(texte()).toEqual(['Meldung 1']);
      vi.advanceTimersByTime(1000);
      flushSync();
      expect(texte()).toEqual([]);
      unmount(instanz);
    } finally {
      vi.useRealTimers();
    }
  });

  it('der Zeiger über der Zeile hält alle an, wie über den Meldungen', () => {
    vi.useFakeTimers();
    try {
      hoehe = 300;
      const instanz = aufbauen();
      for (let i = 0; i < 3; i++) melden(`Meldung ${i + 1}`, 'info', undefined, { dauer: 1000 });
      flushSync();
      zeile()?.dispatchEvent(new PointerEvent('pointerenter'));
      vi.advanceTimersByTime(5000);
      flushSync();
      expect(meldungen.liste).toHaveLength(3);
      zeile()?.dispatchEvent(new PointerEvent('pointerleave'));
      vi.advanceTimersByTime(1001);
      flushSync();
      expect(meldungen.liste.map((m) => m.text)).toEqual(['Meldung 1', 'Meldung 2']);
      unmount(instanz);
    } finally {
      vi.useRealTimers();
    }
  });

  it('trägt die kleinste Form des Stapels als Sockel an der Wurzel ein (eine Zeile Text der neuesten) und nimmt ihn weg', () => {
    hoehe = 300;
    // Der Text der neuesten ist 200 px hoch, eine Zeile 20 px: Die kleinste Form ist 180 px niedriger.
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('text') ? 200 : 0;
    });
    vi.spyOn(window, 'getComputedStyle').mockImplementation(() => ({ lineHeight: '20px', rowGap: '8px' }) as CSSStyleDeclaration);
    const instanz = aufbauen();
    const sockel = () => document.documentElement.style.getPropertyValue('--kt-meldungen-sockel');
    zeigen(1);
    // Eine Meldung: ihre Hülle 300 und der Text ganz (200 mehr als die Hülle zeigt), davon bleibt eine Zeile.
    expect(sockel()).toBe(`calc(${meldungsSockel({ mindest: 300 + 200 - 180, luecke: 8 })}px + var(--kt-abstand-4))`);
    zeigen(2);
    expect(sockel()).toBe(`calc(${meldungsSockel({ mindest: 300 + 200 - 180 + 8 + 40, luecke: 8 })}px + var(--kt-abstand-4))`);
    for (const m of [...meldungen.liste]) meldungSchliessen(m.id);
    flushSync();
    expect(sockel()).toBe('');
    unmount(instanz);
  });

  it('aufgeklappt und rollend: ändert sich sein Platz (Fenster gedreht), rollt er wieder zur neuesten', async () => {
    hoehe = 300;
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
      return this.textContent?.includes('Meldung 3') ? 640 : 0;
    });
    const instanz = aufbauen();
    zeigen(3);
    tippen(zeile());
    await tick();
    await tick();
    const stapel = document.querySelector<HTMLElement>('.meldungen')!;
    const gerollt: number[] = [];
    Object.defineProperty(stapel, 'scrollTop', { configurable: true, get: () => 0, set: (v: number) => gerollt.push(v) });
    vi.stubGlobal('innerHeight', 390);
    window.dispatchEvent(new Event('resize'));
    flushSync();
    await tick();
    await tick();
    // Die neueste steht oben im sichtbaren Teil, unter der Zeile (40 hoch, Abstand in jsdom 0).
    expect(gerollt).toEqual([640 - 40]);
    unmount(instanz);
  });

  it('passt nicht einmal die neueste, wird nur ihr Text kürzer und rollt; Zeile und Tasten bleiben', () => {
    hoehe = 600;
    const instanz = aufbauen();
    zeigen(3);
    const texte = [...document.querySelectorAll<HTMLElement>('.meldungen .meldung .text')];
    const neueste = texte.at(-1);
    expect(neueste?.classList.contains('gekuerzt')).toBe(true);
    expect(neueste?.style.maxHeight).not.toBe('');
    expect(texte.slice(0, -1).every((t) => !t.classList.contains('gekuerzt'))).toBe(true);
    // Nichts anderes rollt: Die Zeile und die Tasten der neuesten stehen ganz da.
    expect(document.querySelector<HTMLElement>('.meldungen')?.style.getPropertyValue('--kt-meldungen-rollen')).toBe('');
    expect(zeile()?.textContent?.trim()).toBe('2 weitere Meldungen');
    unmount(instanz);
  });
});

describe('Tab aus einem Dialog erreicht die Meldungen (Fokusfalle)', () => {
  function aufbauen() {
    vi.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockImplementation(() => document.body);
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.innerHTML = '<button id="a">A</button><button id="b">B</button>';
    const stapel = document.createElement('div');
    stapel.setAttribute('data-kt-ueber-allem', '');
    stapel.innerHTML = '<div inert><button id="verborgen">V</button></div><button id="rueckgaengig">Rückgängig</button>';
    document.body.append(stapel, dialog);
    return (id: string) => document.getElementById(id) as HTMLElement;
  }
  const tab = (shiftKey = false) => {
    const e = new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true });
    return e;
  };

  it('Tab vom letzten Element geht in die Meldungen, von dort zurück zum ersten; träge Meldungen zählen nicht', async () => {
    const { fokusFalle } = await import('../src/oberflaeche/bausteine/portal');
    const el = aufbauen();
    el('b').focus();
    fokusFalle(tab(), el('b').parentElement as HTMLElement);
    expect(document.activeElement?.id).toBe('rueckgaengig');
    // Aus den Meldungen heraus (dort hört der Stapel auf Tab) gilt die oberste offene Falle.
    fokusFalle(tab());
    expect(document.activeElement?.id).toBe('a');
    fokusFalle(tab(true));
    expect(document.activeElement?.id).toBe('rueckgaengig');
    fokusFalle(tab(true));
    expect(document.activeElement?.id).toBe('b');
  });

  it('innerhalb des Dialogs läuft Tab wie gewohnt', async () => {
    const { fokusFalle } = await import('../src/oberflaeche/bausteine/portal');
    const el = aufbauen();
    el('a').focus();
    const e = tab();
    fokusFalle(e);
    expect(e.defaultPrevented).toBe(false);
  });
});

describe('Tipps auf die Meldungen schließen keine Schicht', () => {
  it('ueberAllen erkennt Ziele in einer Fläche über allen Schichten', async () => {
    const { ueberAllen } = await import('../src/editor/menues/ebene');
    const oben = document.createElement('div');
    oben.setAttribute('data-kt-ueber-allem', '');
    const knopf = document.createElement('button');
    oben.append(knopf);
    const daneben = document.createElement('button');
    document.body.append(oben, daneben);
    expect(ueberAllen(knopf)).toBe(true);
    expect(ueberAllen(oben)).toBe(true);
    expect(ueberAllen(daneben)).toBe(false);
    expect(ueberAllen(null)).toBe(false);
    oben.remove();
    daneben.remove();
  });

  it('danebenGetippt: Tipps in Menü, Auslöser und Meldungen sind nicht daneben', async () => {
    const { danebenGetippt } = await import('../src/editor/menues/ebene');
    const menue = document.body.appendChild(document.createElement('div'));
    const ausloeser = document.body.appendChild(document.createElement('button'));
    const stapel = document.body.appendChild(document.createElement('div'));
    stapel.setAttribute('data-kt-ueber-allem', '');
    const meldung = stapel.appendChild(document.createElement('button'));
    const sonst = document.body.appendChild(document.createElement('p'));
    const tipp = (ziel: Element) => {
      const e = new MouseEvent('pointerdown', { bubbles: true });
      Object.defineProperty(e, 'target', { value: ziel });
      return e;
    };
    expect(danebenGetippt(tipp(menue), menue, ausloeser)).toBe(false);
    expect(danebenGetippt(tipp(ausloeser), menue, ausloeser)).toBe(false);
    expect(danebenGetippt(tipp(meldung), menue, ausloeser)).toBe(false);
    expect(danebenGetippt(tipp(sonst), menue, ausloeser)).toBe(true);
    expect(danebenGetippt(tipp(sonst), menue, null)).toBe(true);
  });

  it('Klappmenüs der Blöcke (basis/dom.ts) bleiben offen, wenn eine Meldung angetippt wird', async () => {
    vi.useFakeTimers();
    try {
      const { schliessenBeiAussenklick } = await import('../src/editor/erweiterungen/basis/dom');
      const menue = document.body.appendChild(document.createElement('div'));
      const stapel = document.body.appendChild(document.createElement('div'));
      stapel.setAttribute('data-kt-ueber-allem', '');
      const meldung = stapel.appendChild(document.createElement('button'));
      const schliessen = vi.fn();
      const ende = new AbortController();
      schliessenBeiAussenklick(menue, schliessen, ende.signal);
      vi.advanceTimersByTime(1);
      meldung.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      expect(schliessen).not.toHaveBeenCalled();
      document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      expect(schliessen).toHaveBeenCalledTimes(1);
      ende.abort();
    } finally {
      vi.useRealTimers();
    }
  });

  it('jedes Menü und jede schwebende Fläche entscheidet "daneben" an einer Stelle (danebenGetippt)', () => {
    const quellen = [
      'src/editor/menues/Ausklappmenue.svelte',
      'src/editor/menues/schwebend.ts',
      'src/editor/erweiterungen/basis/dom.ts',
      'src/editor/erweiterungen/bloecke/gemeinsam/schwebend.ts',
      'src/editor/erweiterungen/bloecke/formel/stift.ts',
      'src/oberflaeche/bausteine/Schwebend.svelte',
    ];
    for (const datei of quellen) expect(readFileSync(datei, 'utf-8'), datei).toContain('danebenGetippt(e');
  });
});

describe('Feste Leisten neben dem Inhalt (Seitenleiste, Gliederung, Kommentare als Spalte)', () => {
  const REM = 17;

  it('der Inhaltsbereich liegt zwischen den Leisten links und rechts', () => {
    expect(inhaltsBereich({ fenster: 1280, spalten: [] })).toEqual({ links: 0, rechts: 1280 });
    expect(inhaltsBereich({ fenster: 1280, spalten: [{ links: 0, rechts: 298 }] })).toEqual({ links: 298, rechts: 1280 });
    expect(inhaltsBereich({ fenster: 1600, spalten: [{ links: 0, rechts: 298 }, { links: 1311, rechts: 1600 }] })).toEqual({ links: 298, rechts: 1311 });
    // Leere Kästen (ausgeblendet) zählen nicht.
    expect(inhaltsBereich({ fenster: 1280, spalten: [{ links: 0, rechts: 0 }] })).toEqual({ links: 0, rechts: 1280 });
  });

  it('die Meldungen stehen über der Mitte des Inhaltsbereichs, höchstens 30 rem breit', () => {
    expect(meldungsSpalte({ links: 298, rechts: 1280 }, REM)).toEqual({ mitte: 789, breite: MELDUNGSPLATZ.breiteRem * REM });
  });

  it('ein knapper Inhaltsbereich macht sie schmaler, mit Rand auf beiden Seiten', () => {
    // 40 rem Inhalt bei Schrift 26 (kleinste Breite neben einer festen Leiste): 38 rem für die Meldungen, also 30 rem.
    expect(meldungsSpalte({ links: 455, rechts: 455 + 40 * 26 }, 26)?.breite).toBe(30 * 26);
    expect(meldungsSpalte({ links: 300, rechts: 300 + 22 * REM }, REM)).toEqual({ mitte: 300 + 11 * REM, breite: 20 * REM });
  });

  it('reicht die Breite nicht, gibt es keine Spalte: über dem Fenster, die Leisten weichen', () => {
    expect(meldungsSpalte({ links: 900, rechts: 900 + 19 * REM }, REM)).toBeNull();
  });

  it('spaltenVerfolgen trägt die Lage ein und folgt An- und Abmelden', () => {
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(1280);
    const leiste = document.createElement('aside');
    document.body.append(leiste);
    vi.spyOn(leiste, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
    let rechts = 298;
    vi.spyOn(leiste, 'getBoundingClientRect').mockImplementation(() => ({ left: 0, right: rechts, top: 0, bottom: 800 }) as DOMRect);
    const ende = spaltenVerfolgen();
    expect(meldungsplatz.spalte).toBeNull();
    const aktion = spalteNeben(leiste);
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    expect(meldungsplatz.spalte).toEqual({ mitte: 789, breite: Math.min(30 * rem, 982 - 2 * rem) });
    expect(meldungsplatz.spaltenWeichen).toBe(false);
    // Die Leiste wird so breit, dass der Inhalt zu schmal ist: über dem Fenster, die Leisten weichen.
    rechts = 1280 - 10 * rem;
    window.dispatchEvent(new Event('resize'));
    expect(meldungsplatz.spalte).toBeNull();
    expect(meldungsplatz.spaltenWeichen).toBe(true);
    // Überlagernd (aktiv nein) zählt sie nicht mehr.
    aktion.update(false);
    expect(meldungsplatz.spalte).toBeNull();
    expect(meldungsplatz.spaltenWeichen).toBe(false);
    aktion.destroy();
    ende();
    leiste.remove();
    vi.restoreAllMocks();
  });

  it('Meldungen.svelte steht mit der Lage über dem Inhaltsbereich, ohne sie über dem Fenster', () => {
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
    const instanz = mount(Meldungen, { target: document.body });
    melden('Link kopiert', 'erfolg', undefined, { dauer: 600000 });
    flushSync();
    const stapel = document.querySelector<HTMLElement>('.meldungen')!;
    expect(stapel.style.left).toBe('');
    meldungsplatz.spalte = { mitte: 789, breite: 510 };
    flushSync();
    expect(stapel.style.left).toBe('789px');
    expect(stapel.style.width).toBe('510px');
    meldungsplatz.spalte = null;
    flushSync();
    expect(stapel.style.left).toBe('');
    expect(stapel.style.width).toBe('');
    for (const m of [...meldungen.liste]) meldungSchliessen(m.id);
    unmount(instanz);
    vi.unstubAllGlobals();
  });
});
