/**
 * Stifte der Handschrift: Katalog, Breitfeder, Dateiformat, Stiftwahl in den Einstellungen,
 * Lieblinge und zuletzt benutzt, Farbe vom Blatt, Übungslinien und langes Drücken.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { federPfad, federUmrisse, flaecheMitVorzeichen } from '../src/handschrift/feder';
import { blattAlsInkml, inkmlLesen } from '../src/handschrift/format/inkml';
import { blattLesen, blattSchreiben } from '../src/handschrift/format/svg';
import { pfadVon, stilPfad } from '../src/handschrift/geometrie';
import { STRICHARTEN, strichGestuft, type Blatt, type Punkt, type Strich } from '../src/handschrift/modell';
import { werteVon, vorlageVon } from '../src/handschrift/papier/katalog';
import { PAPIER_VORGABE } from '../src/handschrift/papier/papier';
import { FEDERBREITEN, uebungsPapier } from '../src/handschrift/papier/uebungslinien';
import { probePunkte } from '../src/handschrift/probe';
import {
  breiteBegrenzt, breiteZurStufe, leistenBreiten, mmPx, pxMm, STIFT_GRUPPEN, STIFTE, stiftVon, stufeZurBreite, winkelFuerHand,
} from '../src/handschrift/stifte';
import {
  LIEBLINGE_HOECHSTENS, liebling, stifteLesen, stiftListeLesen, stiftVorgabe, zuletztBenutzt, ZULETZT_HOECHSTENS, type StiftWahl,
} from '../src/handschrift/stiftwahl';
import { Gesten, type Absichten, type Zeiger } from '../src/handschrift/eingabe/gesten';
import { einstellungenLesen, vorgaben } from '../src/kern/einstellungen.svelte';
import { aktiveArt, flaechenStift, vomBlattNehmen } from '../src/oberflaeche/schreibseite/stiftbedienung';
import { VORGABEN } from '../src/handschrift/vorgaben';

const bogen = (n = 30): Punkt[] =>
  Array.from({ length: n }, (_, i) => ({ x: i * 4, y: 50 - Math.sin(i / 4) * 30, t: i * 10, druck: 0.6, azimut: 0, hoehe: 1 }));

function strich(werkzeug: Strich['werkzeug'], extra: Partial<Strich> = {}): Strich {
  return strichGestuft({ id: `s-${werkzeug}`, werkzeug, farbe: 'farbe-blau', staerke: stiftVon(werkzeug).breite, beginn: 1_764_700_000_000, ohneDruck: false, punkte: bogen(), ...extra });
}

describe('Katalog der Stifte', () => {
  it('jede Strichart hat genau einen Stift, jede Gruppe Stifte, Breiten aufsteigend in der Spanne', () => {
    expect(STIFTE.map((s) => s.art).sort()).toEqual([...STRICHARTEN].sort());
    for (const g of STIFT_GRUPPEN) expect(STIFTE.some((s) => s.gruppe === g)).toBe(true);
    for (const s of STIFTE) {
      expect([...s.breiten].sort((a, b) => a - b)).toEqual([...s.breiten]);
      expect(s.breiten.every((b) => b >= s.spanne.min - 1e-9 && b <= s.spanne.max + 1e-9), s.art).toBe(true);
      expect(s.breiten).toContain(s.breite);
    }
  });

  it('Millimeter und Blattpixel rechnen hin und zurück', () => {
    expect(pxMm(mmPx(2.5))).toBeCloseTo(2.5, 2);
    expect(breiteBegrenzt('breitfeder', 1000)).toBe(stiftVon('breitfeder').spanne.max);
  });

  it('die Leiste zeigt höchstens vier Breiten, Stufen 0 bis 2 treffen erste, mittlere und letzte', () => {
    for (const s of STIFTE) expect(leistenBreiten(s.art).length).toBeLessThanOrEqual(4);
    const b = stiftVon('breitfeder').breiten;
    expect(breiteZurStufe('breitfeder', 0)).toBe(b[0]);
    expect(breiteZurStufe('breitfeder', 2)).toBe(b[b.length - 1]);
    expect(stufeZurBreite('breitfeder', b[b.length - 1])).toBe(2);
  });

  it('Linkshand spiegelt den Federwinkel und ist sich selbst umgekehrt', () => {
    expect(winkelFuerHand(40, true)).toBe(140);
    expect(winkelFuerHand(winkelFuerHand(30, true), true)).toBe(30);
    expect(winkelFuerHand(40, false)).toBe(40);
  });
});

describe('Breitfeder', () => {
  it('Haar- und Grundstrich: quer zum Federwinkel breit, längs schmal', () => {
    const waagrecht: Punkt[] = Array.from({ length: 20 }, (_, i) => ({ x: i * 5, y: 0, t: i, druck: 0.5, azimut: 0, hoehe: 1 }));
    const senkrecht: Punkt[] = waagrecht.map((p) => ({ ...p, x: 0, y: p.x }));
    const stil = { staerke: 20, winkel: 0, druckAnteil: 0, ohneDruck: true };
    const flaeche = (pk: Punkt[]) => federUmrisse(pk, stil, true).reduce((s, u) => s + Math.abs(flaecheMitVorzeichen(u)), 0);
    // Federwinkel 0: die Spitze liegt waagrecht, ein waagrechter Zug ist eine Haarlinie, ein senkrechter breit.
    expect(flaeche(senkrecht)).toBeGreaterThan(flaeche(waagrecht) * 5);
  });

  it('alle Polygone gleichsinnig (die Füllregel vereinigt, nichts hebt sich auf), Pfad ohne NaN', () => {
    const umrisse = federUmrisse(bogen(), { staerke: 16, winkel: 40, druckAnteil: 0.2, ohneDruck: false }, true);
    expect(umrisse.length).toBeGreaterThan(0);
    for (const u of umrisse) expect(flaecheMitVorzeichen(u)).toBeGreaterThanOrEqual(0);
    expect(federPfad(bogen(), { staerke: 16, winkel: 40, druckAnteil: 0.2, ohneDruck: false }, true)).not.toMatch(/NaN/);
  });

  it('jeder Stift zeichnet einen Pfad, auch ein einzelner Punkt', () => {
    for (const s of STIFTE) {
      expect(stilPfad(bogen(), { werkzeug: s.art, staerke: s.breite, ohneDruck: false, winkel: s.winkel }, true), s.art).toMatch(/^M/);
      expect(stilPfad(bogen(1), { werkzeug: s.art, staerke: s.breite, ohneDruck: false, winkel: s.winkel }, true), s.art).toMatch(/^M/);
    }
  });
});

describe('Dateiformat', () => {
  const blatt = (striche: Strich[]): Blatt => ({ ...blattLesenOk(blattSchreiben(leer())), striche });
  function leer(): Blatt {
    const r = blattLesen('');
    if (!r.ok) throw new Error('leeres Blatt');
    return r.blatt;
  }
  function blattLesenOk(text: string): Blatt {
    const r = blattLesen(text);
    if (!r.ok) throw new Error('nicht lesbar');
    return r.blatt;
  }

  it('Federwinkel und Druckgefühl überstehen Schreiben und Lesen; mittel wird nicht geschrieben', () => {
    const b = blatt([strich('breitfeder', { winkel: 37.5 }), strich('pinsel', { gefuehl: 'weich' }), strich('fueller')]);
    const text = blattSchreiben(b);
    expect(text).toContain('kt:winkel="37.5"');
    expect(text).toContain('kt:gefuehl="weich"');
    expect(text).not.toContain('kt:gefuehl="mittel"');
    const zurueck = blattLesenOk(text);
    expect(zurueck.striche.map((s) => [s.werkzeug, s.winkel, s.gefuehl])).toEqual([['breitfeder', 37.5, undefined], ['pinsel', undefined, 'weich'], ['fueller', undefined, undefined]]);
  });

  it('InkML trägt Art, Federwinkel und Druckgefühl und liest sie zurück', () => {
    const ink = blattAlsInkml(blatt([strich('breitfeder', { winkel: 140 }), strich('pinsel', { gefuehl: 'hart' })]), 'Probe');
    expect(ink).toContain('name="markdowncraft-federwinkel" value="140"');
    expect(ink).toContain('name="markdowncraft-druckgefuehl" value="hart"');
    const r = inkmlLesen(ink, { breite: 800, obenAb: 96, jetzt: Date.now() });
    expect(r.ok && r.striche.map((s) => [s.werkzeug, s.winkel, s.gefuehl])).toEqual([['breitfeder', 140, undefined], ['pinsel', undefined, 'hart']]);
  });

  it('jede neue Art liest sich als sie selbst zurück, mit demselben Umriss', () => {
    const striche = STIFTE.map((s) => strich(s.art, { id: `s-${s.art}`, winkel: s.winkel }));
    const zurueck = blattLesenOk(blattSchreiben(blatt(striche)));
    expect(zurueck.striche.map((s) => s.werkzeug)).toEqual(striche.map((s) => s.werkzeug));
    for (const [i, s] of zurueck.striche.entries()) expect(pfadVon(s), s.werkzeug).toBe(pfadVon(striche[i]));
  });
});

describe('Stiftwahl in den Einstellungen', () => {
  it('Vorgaben: jeder Stift mit seiner Breite, Füller gewählt, keine Lieblinge', () => {
    const s = vorgaben().schreibseite;
    expect(Object.keys(s.stifte).sort()).toEqual([...STRICHARTEN].sort());
    expect(s.stifte.breitfeder).toEqual(stiftVorgabe('breitfeder'));
    expect(s.lieblinge).toEqual([]);
    expect(s.linkshand).toBe(false);
  });

  it('übernimmt die Wahl vor (Füller flach, Bleistift und Marker je ein Objekt)', () => {
    const alt = { schreibseite: { werkzeug: 'marker', farbe: 'farbe-rot', staerke: 3.5, bleistift: { farbe: 'farbe-blau', staerke: 2.5 }, marker: { farbe: 'mark-pink', staerke: 30 } } };
    const s = einstellungenLesen(JSON.stringify(alt)).schreibseite;
    expect(s.stifte.fueller).toMatchObject({ farbe: 'farbe-rot', staerke: 3.5 });
    expect(s.stifte.bleistift).toMatchObject({ farbe: 'farbe-blau', staerke: 2.5 });
    expect(s.stifte.marker).toMatchObject({ farbe: 'mark-pink', staerke: 30 });
    expect(s.letzterStift).toBe('marker');
    expect('farbe' in s).toBe(false);
    expect('bleistift' in s).toBe(false);
  });

  it('Ungültiges wird Vorgabe: fremde Farbe, Breite außerhalb, unbekannte Art, Winkel bei rundem Stift', () => {
    const st = stifteLesen({ fineliner: { farbe: 'mark-gelb', staerke: 9999, winkel: 30 }, quatsch: { farbe: 'text' } });
    expect(st.fineliner.farbe).toBe(stiftVorgabe('fineliner').farbe);
    expect(st.fineliner.staerke).toBe(stiftVon('fineliner').spanne.max);
    expect(st.fineliner.winkel).toBeUndefined();
    expect(stiftListeLesen([{ art: 'quatsch' }, { art: 'pinsel', farbe: 'text', staerke: 10 }, 7], 8).map((w) => w.art)).toEqual(['pinsel']);
  });

  it('die Fläche bekommt den Winkel mit Linkshand gespiegelt; das Werkzeug Formen nimmt den Füller', () => {
    const w = vorgaben().schreibseite;
    w.werkzeug = 'breitfeder';
    w.letzterStift = 'breitfeder';
    w.linkshand = true;
    expect(flaechenStift(w).winkel).toBe(180 - (stiftVon('breitfeder').winkel ?? 0));
    w.werkzeug = 'formen';
    expect(flaechenStift(w)).toEqual({ farbe: w.stifte.fueller.farbe, staerke: w.stifte.fueller.staerke, gefuehl: 'mittel' });
    expect(aktiveArt(w)).toBe('breitfeder');
  });
});

describe('Lieblinge und zuletzt benutzt', () => {
  const w = (art: StiftWahl['art'], farbe = 'text'): StiftWahl => ({ ...stiftVorgabe(art), art, farbe });

  it('Stern an und ab, höchstens LIEBLINGE_HOECHSTENS', () => {
    let l: StiftWahl[] = [];
    l = liebling(l, w('breitfeder'));
    expect(l).toHaveLength(1);
    l = liebling(l, w('breitfeder'));
    expect(l).toHaveLength(0);
    for (let i = 0; i < LIEBLINGE_HOECHSTENS + 2; i++) l = liebling(l, { ...w('fineliner'), staerke: mmPx(0.1 + i * 0.05) });
    expect(l).toHaveLength(LIEBLINGE_HOECHSTENS);
  });

  it('zuletzt benutzt: neueste vorne, ohne Doppel, ohne Lieblinge, höchstens drei', () => {
    const lieb = [w('pinsel')];
    let z: StiftWahl[] = [];
    for (const a of ['fueller', 'breitfeder', 'fueller', 'pinsel', 'marker', 'bleistift'] as const) z = zuletztBenutzt(z, w(a, a === 'marker' ? 'mark-gelb' : 'text'), lieb);
    expect(z.map((x) => x.art)).toEqual(['bleistift', 'marker', 'fueller']);
    expect(z).toHaveLength(ZULETZT_HOECHSTENS);
  });
});

describe('Farbe vom Blatt', () => {
  it('nimmt Farbe und Breite in den gewählten Stift, Breite in seinen Grenzen', () => {
    const w = vorgaben().schreibseite;
    w.werkzeug = 'fineliner';
    expect(vomBlattNehmen(w, strich('fueller', { farbe: 'farbe-rot', staerke: 999 }))).toBe(true);
    expect(w.stifte.fineliner).toMatchObject({ farbe: 'farbe-rot', staerke: stiftVon('fineliner').spanne.max });
  });

  it('eine Markerfarbe passt nicht zur Tinte: nichts übernommen', () => {
    const w = vorgaben().schreibseite;
    w.werkzeug = 'fueller';
    const vorher = { ...w.stifte.fueller };
    expect(vomBlattNehmen(w, strich('marker', { farbe: 'mark-gelb' }))).toBe(false);
    expect(w.stifte.fueller).toEqual(vorher);
  });

  it('ein Strich derselben Breitfeder gibt auch seinen Winkel', () => {
    const w = vorgaben().schreibseite;
    w.werkzeug = 'breitfeder';
    vomBlattNehmen(w, strich('breitfeder', { winkel: 60 }));
    expect(w.stifte.breitfeder.winkel).toBe(60);
  });
});

describe('Übungslinien', () => {
  it('x-Höhe fünf Federbreiten, Zeile elf, in den Grenzen der Vorlage', () => {
    const p = uebungsPapier(PAPIER_VORGABE, 2);
    const w = werteVon(vorlageVon(p.vorlage), p.werte);
    expect(p.vorlage).toBe('kalligrafie');
    expect(w.abstand).toBeCloseTo((FEDERBREITEN.oben + FEDERBREITEN.x + FEDERBREITEN.unten) * 2, 1);
    expect((w.abstand * w.anteil) / 100).toBeCloseTo(FEDERBREITEN.x * 2, 0);
  });

  it('breite Federn: Abstand am größten Wert, Anteil wächst', () => {
    const p = uebungsPapier(PAPIER_VORGABE, 6);
    const w = werteVon(vorlageVon(p.vorlage), p.werte);
    expect(w.abstand).toBe(34);
    expect(w.anteil).toBeLessThanOrEqual(50);
  });
});

describe('Strichprobe', () => {
  it('bleibt im Kasten', () => {
    for (const p of probePunkte(46, 28, 5)) {
      expect(p.x).toBeGreaterThanOrEqual(5);
      expect(p.x).toBeLessThanOrEqual(41);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(28);
    }
  });
});

describe('Langes Drücken (Gesten)', () => {
  afterEach(() => vi.useRealTimers());
  const absichten = (lang: (z: Zeiger) => boolean) =>
    ({
      strichBeginn: vi.fn(), strichWeiter: vi.fn(), strichEnde: vi.fn(), strichVerwerfen: vi.fn(), schweben: vi.fn(), rollen: vi.fn(), zoomen: vi.fn(),
      ausrollen: vi.fn(), ausrollenAnhalten: vi.fn(), rueckgaengig: vi.fn(), wiederholen: vi.fn(), einpassen: vi.fn(), gesteFertig: vi.fn(),
      tippen: vi.fn(), langGedrueckt: vi.fn(lang),
    }) satisfies Absichten;
  const finger = (x: number, zeit: number): Zeiger => ({ id: 1, art: 'finger', x, y: 10, zeit, breite: 10, hoehe: 10, knopf: 0 });

  it('ein stiller Finger drückt lange; danach zählt er nicht als Tippen', () => {
    vi.useFakeTimers();
    const a = absichten(() => true);
    const g = new Gesten(a, { lesen: false, mausZeichnet: false });
    g.runter(finger(10, 0));
    vi.advanceTimersByTime(VORGABEN.eingabe.langDrueckenMs + 10);
    g.hoch(finger(10, 700));
    expect(a.langGedrueckt).toHaveBeenCalledTimes(1);
    expect(a.tippen).not.toHaveBeenCalled();
  });

  it('bewegt oder zu kurz: kein langes Drücken', () => {
    vi.useFakeTimers();
    const a = absichten(() => true);
    const g = new Gesten(a, { lesen: false, mausZeichnet: false });
    g.runter(finger(10, 0));
    g.bewegt(finger(40, 50));
    vi.advanceTimersByTime(VORGABEN.eingabe.langDrueckenMs + 10);
    g.hoch(finger(40, 700));
    g.runter(finger(10, 1000));
    g.hoch(finger(10, 1100));
    vi.advanceTimersByTime(VORGABEN.eingabe.langDrueckenMs + 10);
    expect(a.langGedrueckt).not.toHaveBeenCalled();
  });

  it('ohne Wirkung (kein Strich getroffen) bleibt es eine gewöhnliche Berührung', () => {
    vi.useFakeTimers();
    const a = absichten(() => false);
    const g = new Gesten(a, { lesen: false, mausZeichnet: false });
    g.runter(finger(10, 0));
    vi.advanceTimersByTime(VORGABEN.eingabe.langDrueckenMs + 10);
    g.bewegt(finger(60, 650));
    expect(a.rollen).toHaveBeenCalled();
  });
});

describe('Druckgefühl der Feder', () => {
  it('weich folgt dem Druck stärker als hart, beim Kalligrafie-Marker wirkt es nicht', async () => {
    const { federDruckAnteil, hatGefuehl } = await import('../src/handschrift/stifte');
    expect(federDruckAnteil('breitfeder', 'weich')).toBeGreaterThan(federDruckAnteil('breitfeder', 'mittel'));
    expect(federDruckAnteil('breitfeder', 'hart')).toBeLessThan(federDruckAnteil('breitfeder', 'mittel'));
    expect(hatGefuehl('kalligrafiemarker')).toBe(false);
    const weich = stilPfad(bogen(), { werkzeug: 'breitfeder', staerke: 16, ohneDruck: false, gefuehl: 'weich' }, true);
    const hart = stilPfad(bogen(), { werkzeug: 'breitfeder', staerke: 16, ohneDruck: false, gefuehl: 'hart' }, true);
    expect(weich).not.toBe(hart);
  });
});

describe('Leser geben das Dokument frei', () => {
  it('nach dem Lesen hängt am Dokument kein Baum mehr, das Ergebnis bleibt vollständig', async () => {
    const { dokumentLesen } = await import('../src/handschrift/format/dokument');
    let gemerkt: Document | null = null;
    const n = dokumentLesen('<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0"/></svg>', 'image/svg+xml', (dok) => {
      gemerkt = dok;
      return dok.getElementsByTagName('path').length;
    });
    expect(n).toBe(1);
    expect((gemerkt as Document | null)?.documentElement).toBeNull();
  });
});
