/** Malerei: reine Logik ohne Grafikchip. */
import { describe, expect, it, vi } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { pigmentMischen } from '../src/malerei/farbe/pigment';
import { hexAus, hexNormal, hsvZuRgb, rgbVon, rgbZuHsv } from '../src/malerei/farbe/umrechnen';
import { farbenAusBild, PALETTEN, paletteLesen } from '../src/malerei/farbe/paletten';
import { abstufungen } from '../src/malerei/farbe/harmonien';
import { KATALOG } from '../src/malerei/pinsel/katalog';
import { pinselAus, pinselLesen, WERTE, WERT_NAMEN } from '../src/malerei/pinsel/modell';
import { strichRechnen, StrichRechner, type MalPunkt } from '../src/malerei/pinsel/strich';
import { bildLesen, bildNeu, bildSchreiben, bildZusammenfuehren, ebeneNeu } from '../src/malerei/modell';
import { geloest, pngLesen, pngSchreiben, vormultipliziert } from '../src/malerei/format/png';
import { oraSchreiben } from '../src/malerei/format/ora';
import { flaecheFinden, maskeWeiten } from '../src/malerei/fuellen';
import { MalGesten, type Beruehrung, type Empfaenger, type FingerRolle } from '../src/malerei/eingabe/gesten';
import { ARBEITSPLAETZE, arbeitsplatzLesen, bausteinEntfernen, bausteinSetzen, istBaustein, mehrfach, ZONEN } from '../src/malerei/arbeitsplatz';
import { MALEREI_VORGABE, malereiWahlLesen } from '../src/malerei/wahl';
import { hoechstEbenen, MALEREI } from '../src/malerei/vorgaben';
import { kornRechnen, spitzeRechnen } from '../src/malerei/gl/texturen';
import { AuswahlSchritt, Verlauf } from '../src/malerei/gl/verlauf';

const W = MALEREI.stempel.werte;
const punkte = (n: number, druck = 1): MalPunkt[] => Array.from({ length: n }, (_, i) => ({ x: 100 + i * 10, y: 100, druck, neigung: 0, azimut: 0, t: i * 8 }));

describe('Farbe', () => {
  it('rechnet hin und zurück', () => {
    for (const h of ['#000000', '#ffffff', '#1e6fd0', '#d62f26', '#7c7a4a']) expect(hexAus(hsvZuRgb(rgbZuHsv(rgbVon(h))))).toBe(h);
    expect(hexNormal('F0a')).toBe('#ff00aa');
    expect(hexNormal('rot')).toBeNull();
  });

  it('mischt wie Pigmente: Blau und Gelb ergeben Grün, beide Enden bleiben genau', () => {
    const [blau, gelb] = [rgbVon('#0a4fd0'), rgbVon('#ffd400')];
    expect(hexAus(pigmentMischen(blau, gelb, 0))).toBe('#0a4fd0');
    expect(hexAus(pigmentMischen(blau, gelb, 1))).toBe('#ffd400');
    const m = pigmentMischen(blau, gelb, 0.6);
    expect(m.g).toBeGreaterThan(m.r);
    expect(m.g).toBeGreaterThan(m.b);
  });

  it('hat nur gültige Farben in den Paletten und liest eigene geprüft', () => {
    for (const p of PALETTEN) for (const f of p.farben) expect(hexNormal(f)).toBe(f);
    expect(paletteLesen({ id: 'x', name: ' Meine ', farben: ['#ABCDEF', 'quatsch', 3] })).toEqual({ id: 'x', name: 'Meine', farben: ['#abcdef'] });
    expect(paletteLesen({ farben: [] })).toBeNull();
    expect(abstufungen('#d62f26')).toHaveLength(7);
  });

  it('findet die Farben eines Bildes', () => {
    const bild = new Uint8Array(400 * 4);
    for (let i = 0; i < 400; i++) bild.set(i < 200 ? [255, 0, 0, 255] : [0, 0, 255, 255], i * 4);
    expect(farbenAusBild(bild, 4).sort()).toEqual(['#0000ff', '#ff0000']);
  });
});

describe('Pinsel', () => {
  it('hält jeden eingebauten Pinsel in den Grenzen, jede Kennung einmal', () => {
    expect(new Set(KATALOG.map((p) => p.id)).size).toBe(KATALOG.length);
    for (const p of KATALOG) {
      for (const n of WERT_NAMEN) {
        expect(p[n], `${p.id}.${n}`).toBeGreaterThanOrEqual(WERTE[n].min);
        expect(p[n], `${p.id}.${n}`).toBeLessThanOrEqual(WERTE[n].max);
      }
      expect(pinselLesen(JSON.parse(JSON.stringify(p)))).toEqual(p);
    }
  });

  it('nimmt für Kaputtes die Vorgabe', () => {
    const p = pinselLesen({ id: 'x', familie: 'nie', groesse: 1e9, fluss: 'viel', spitze: 'nichts', aufbau: 0 });
    expect(p).toMatchObject({ familie: 'eigene', groesse: WERTE.groesse.max, fluss: WERTE.fluss.vorgabe, spitze: 'rund', aufbau: true });
    expect(pinselLesen({})).toBeNull();
  });

  const wahl = (werte = {}) => ({ pinsel: pinselAus('t', 'eigene', { glaettung: 0, druckGroesse: 0, abstand: 0.1, ...werte }), groesse: 20, farbe: '#336699', zweitfarbe: '#ffffff', start: 5 });

  it('setzt Stempel im gleichen Abstand', () => {
    const s = strichRechnen(punkte(11), wahl());
    expect(s.length / W).toBe(51);
    for (let i = 1; i < s.length / W; i++) expect(s[i * W] - s[(i - 1) * W]).toBeCloseTo(2, 1);
    expect(s[2]).toBe(10);
  });

  it('rechnet Stück für Stück dasselbe wie in einem Zug, auch mit Zufall', () => {
    const w = wahl({ streuung: 0.4, zufallGroesse: 0.5, farbTon: 0.2 });
    const p = punkte(30).map((q, i) => ({ ...q, y: 100 + Math.sin(i) * 20 }));
    const r = new StrichRechner(w);
    const teile = [r.punkte(p.slice(0, 7)), r.punkte(p.slice(7, 8)), r.punkte(p.slice(8)), r.ende(p.at(-1))];
    expect(Float32Array.from(teile.flatMap((t) => [...t]))).toEqual(strichRechnen(p, w));
  });

  it('läuft am Ende aus und folgt dem Druck', () => {
    const s = strichRechnen(punkte(40), wahl({ auslaufEnde: 5 }));
    expect(s[s.length - W + 2]).toBeLessThan(4);
    expect(s[(s.length / W >> 1) * W + 2]).toBe(10);
    expect(strichRechnen(punkte(5, 0.25), wahl({ druckGroesse: 1 }))[2]).toBeCloseTo(2.5);
  });

  it('macht aus einem Tippen einen Punkt', () => {
    expect(strichRechnen(punkte(1), wahl({ aufbau: false })).length / W).toBe(1);
    const voll = strichRechnen(punkte(1), wahl());
    expect(voll.length / W).toBe(2);
    expect([...voll.subarray(0, 2)]).toEqual([...voll.subarray(W, W + 2)]);
    expect(strichRechnen([], wahl()).length).toBe(0);
  });
  it('ein Tupfer bleibt auch bei Pinseln mit Anlauf und Aufbau als voller Punkt stehen, ein Strich nicht', () => {
    const w = wahl({ auslaufAnfang: 2, auslaufEnde: 2, aufbau: true, fluss: 0.9 });
    const groesster = (s: Float32Array) => Math.max(...Array.from({ length: s.length / W }, (_, i) => s[i * W + 2]));
    const tupfer = strichRechnen(punkte(1), w);
    expect(groesster(tupfer)).toBeCloseTo(groesster(strichRechnen(punkte(1), wahl())));
    expect(tupfer[tupfer.length - W + 5]).toBeCloseTo(0.9);
    const lang = strichRechnen(punkte(40), w);
    expect(lang[lang.length - W + 2]).toBeLessThan(groesster(tupfer) / 2);
  });

  it('rechnet Spitzen und Korn mit voller Spanne', () => {
    for (const t of [kornRechnen('papier', 128), spitzeRechnen('borsten', 64), spitzeRechnen('blatt', 64)]) {
      expect(Math.max(...t)).toBeGreaterThan(200);
      expect(Math.min(...t)).toBeLessThan(20);
    }
  });
});

describe('Format', () => {
  it('schreibt und liest ein Bild, Unbekanntes bleibt', () => {
    const b = bildNeu('Ebene 1');
    b.ebenen.push({ ...ebeneNeu('Schatten'), modus: 'multiplizieren', deckkraft: 0.5, schnitt: true, fremd: { notiz: 'x' } });
    b.fremd = { spaeter: { a: 1 } };
    expect(bildLesen(bildSchreiben(b))).toEqual(b);
  });

  it('nimmt keine Pfade als Dateinamen und kein leeres Bild', () => {
    const b = JSON.parse(bildSchreiben(bildNeu('a')));
    for (const datei of ['../fremd.png', 'a/b.png', '.versteckt.png', 'bild.png', 'x.exe']) {
      expect(bildLesen(JSON.stringify({ ...b, ebenen: [{ ...b.ebenen[0], datei }] }))).toBeNull();
    }
    expect(bildLesen('kein json')).toBeNull();
  });

  it('führt zwei Geräte zusammen: beide Ebenen bleiben, jede Angabe für sich', () => {
    const b = bildNeu('Grund');
    const eigen = structuredClone(b);
    const fremd = structuredClone(b);
    eigen.ebenen.push(ebeneNeu('hier'));
    eigen.ebenen[0].deckkraft = 0.4;
    fremd.ebenen.push(ebeneNeu('dort'));
    fremd.ebenen[0].name = 'Boden';
    fremd.hintergrund = '#112233';
    const z = bildLesen(bildZusammenfuehren(bildSchreiben(b), bildSchreiben(eigen), bildSchreiben(fremd)) ?? '');
    expect(z?.ebenen.map((e) => e.name).sort()).toEqual(['Boden', 'dort', 'hier']);
    expect(z?.ebenen[0]).toMatchObject({ name: 'Boden', deckkraft: 0.4 });
    expect(z?.hintergrund).toBe('#112233');
  });

  it('behält eine hier gelöschte Ebene, auf der das andere Gerät gemalt hat', () => {
    const b = bildNeu('Grund');
    b.ebenen.push({ ...ebeneNeu('oben'), stand: 5 });
    const eigen = { ...structuredClone(b), ebenen: [b.ebenen[0]], aktiv: b.ebenen[0].id };
    const still = structuredClone(b);
    const gemalt = structuredClone(b);
    gemalt.ebenen[1].stand = 9;
    const namen = (f: typeof b) => bildLesen(bildZusammenfuehren(bildSchreiben(b), bildSchreiben(eigen), bildSchreiben(f)) ?? '')?.ebenen.map((e) => e.name);
    expect(namen(still)).toEqual(['Grund']);
    expect(namen(gemalt)).toEqual(['Grund', 'oben']);
  });

  it('gibt jeden Pixel im PNG genau zurück, auch halb durchsichtige', async () => {
    const n = 64;
    const p = new Uint8Array(n * n * 4);
    for (let i = 0; i < n * n; i++) {
      const a = i % 256;
      p.set([Math.round(a * 0.3), Math.round(a * 0.9), (i * 7) % (a + 1), a], i * 4);
    }
    const datei = await pngSchreiben(geloest(p), n, n);
    const zurueck = await pngLesen(datei);
    expect(zurueck).toMatchObject({ breite: n, hoehe: n });
    expect(vormultipliziert(zurueck!.daten)).toEqual(p);
    expect(await pngLesen(datei.slice(0, 80))).toBeNull();
    expect(await pngLesen(new Uint8Array([1, 2, 3]))).toBeNull();
  });

  it('packt das Austauschformat mit der obersten Ebene zuerst', () => {
    const b = bildNeu('unten');
    b.ebenen.push({ ...ebeneNeu('<oben>'), modus: 'multiplizieren' });
    const zip = unzipSync(oraSchreiben(b, new Map([[b.ebenen[0].datei, new Uint8Array([1])]]), new Uint8Array([2]), new Uint8Array([3]), 'Grund'));
    const stapel = strFromU8(zip['stack.xml']);
    expect(Object.keys(zip)[0]).toBe('mimetype');
    expect(stapel.indexOf('&lt;oben&gt;')).toBeLessThan(stapel.indexOf('"unten"'));
    expect(stapel).toContain('svg:multiply');
  });

  it('begrenzt die Ebenen nach Speicher', () => {
    expect(hoechstEbenen(2048, 1536)).toBe(19);
    expect(hoechstEbenen(4096, 4096)).toBe(3);
    expect(hoechstEbenen(256, 256)).toBe(MALEREI.speicher.ebenenMax);
  });
});

describe('Füllen', () => {
  // Ein Rahmen in 9 x 9 teilt innen von außen.
  const n = 9;
  const p = new Uint8Array(n * n * 4).fill(255);
  for (let i = 2; i <= 6; i++) for (const [x, y] of [[i, 2], [i, 6], [2, i], [6, i]]) p.set([0, 0, 0, 255], (y * n + x) * 4);
  const summe = (m: Uint8Array) => m.reduce((s, w) => s + (w ? 1 : 0), 0);

  it('bleibt im Rahmen, füllt außen herum und findet auf Wunsch alles Gleiche', () => {
    expect(summe(flaecheFinden(p, n, n, 4, 4, 0.1))).toBe(9);
    expect(summe(flaecheFinden(p, n, n, 0, 0, 0.1))).toBe(81 - 25);
    expect(summe(flaecheFinden(p, n, n, 4, 4, 0.1, true))).toBe(81 - 16);
    expect(summe(flaecheFinden(p, n, n, 4, 4, 1))).toBe(81);
    expect(summe(flaecheFinden(p, n, n, -1, 4, 1))).toBe(0);
  });
  it('greift um einen Pixel unter die Linie', () => {
    expect(maskeWeiten(flaecheFinden(p, n, n, 4, 4, 0.1), n, n)[2 * n + 4]).toBeGreaterThan(0);
  });
});

describe('Stift und Finger', () => {
  function aufbau(rolle: FingerRolle, doppelt = false) {
    const rufe: string[] = [];
    const an: Empfaenger = {
      rolle: () => rolle,
      strichAnfang: (_, mit) => rufe.push(`anfang ${mit}`),
      strichWeiter: () => rufe.push('weiter'),
      strichEnde: () => rufe.push('ende'),
      strichAbbruch: () => rufe.push('abbruch'),
      stiftDoppelt: () => {
        rufe.push('doppelt');
        return doppelt;
      },
      pipette: (_, fertig) => rufe.push(fertig ? 'pipette fertig' : 'pipette'),
      bewegen: (b) => rufe.push(`bewegen ${b.zoom.toFixed(1)}`),
      bewegenEnde: () => rufe.push('bewegt'),
      tippen: (n) => rufe.push(`tippen ${n}`),
      lang: () => rufe.push('lang'),
    };
    return { g: new MalGesten(an), rufe };
  }
  const z = (id: number, x: number, zeit: number, art: Beruehrung['art'] = 'finger', breite = 30): Beruehrung => ({ id, art, x, y: 0, zeit, breite, hoehe: breite });

  it('bewegt mit dem Finger nur das Blatt, solange nichts anderes gewählt ist', () => {
    const { g, rufe } = aufbau('bewegen');
    g.runter(z(1, 0, 0));
    g.bewegung(z(1, 40, 20));
    g.hoch(z(1, 40, 30));
    expect(rufe).toEqual(['bewegen 1.0', 'bewegt']);
  });

  it('verwirft den Fingerstrich, wenn gleich ein zweiter Finger kommt', () => {
    const { g, rufe } = aufbau('wischen');
    g.runter(z(1, 0, 0));
    g.runter(z(2, 100, 60));
    g.bewegung(z(2, 200, 80));
    g.hoch(z(1, 0, 90));
    g.hoch(z(2, 200, 95));
    expect(rufe).toEqual(['anfang finger', 'abbruch', 'bewegen 2.0', 'bewegt']);
  });

  it('lässt einen laufenden Fingerstrich von einem späten Finger nicht stören', () => {
    const { g, rufe } = aufbau('malen');
    g.runter(z(1, 0, 0));
    g.bewegung(z(1, 30, 200));
    g.runter(z(2, 100, 400));
    g.hoch(z(2, 100, 420));
    g.hoch(z(1, 30, 500));
    expect(rufe).toEqual(['anfang finger', 'weiter', 'ende']);
  });

  it('nimmt einen späten zweiten Finger noch zur Geste, solange der erste kaum gewischt hat', () => {
    const { g, rufe } = aufbau('wischen');
    g.runter(z(1, 0, 0));
    g.bewegung(z(1, 12, 200));
    g.runter(z(2, 100, 400));
    expect(rufe).toEqual(['anfang finger', 'weiter', 'abbruch']);
  });

  it('erkennt Tippen mit zwei, drei und vier Fingern in jeder Rolle', () => {
    for (const rolle of ['bewegen', 'wischen', 'aus'] as const) {
      for (const n of [2, 3, 4]) {
        const { g, rufe } = aufbau(rolle);
        for (let i = 0; i < n; i++) g.runter(z(i, i * 50, i * 10));
        for (let i = 0; i < n; i++) g.hoch(z(i, i * 50, 100 + i * 10));
        expect(rufe.at(-1)).toBe(`tippen ${n}`);
      }
    }
  });

  it('hält die Hand heraus: während der Stift malt, kurz danach und bei großer Fläche', () => {
    const { g, rufe } = aufbau('wischen');
    g.runter(z(9, 0, 1000, 'stift'));
    expect(g.runter(z(1, 50, 1010))).toBe(false);
    g.hoch(z(9, 0, 1100, 'stift'));
    expect(g.runter(z(2, 50, 1200))).toBe(false);
    expect(g.runter(z(3, 50, 2000, 'finger', 120))).toBe(false);
    expect(g.runter(z(4, 50, 2000))).toBe(true);
    expect(rufe).toEqual(['anfang stift', 'ende', 'anfang finger']);
  });

  it('bricht einen Fingerstrich ab, wenn der Stift aufsetzt', () => {
    const { g, rufe } = aufbau('wischen');
    g.runter(z(1, 0, 0));
    g.runter(z(9, 0, 300, 'stift'));
    expect(rufe).toEqual(['anfang finger', 'abbruch', 'anfang stift']);
  });

  it('erkennt Doppeltippen nur mit dem Stift, schnell und auf derselben Stelle', () => {
    const tippen = (art: Beruehrung['art'], zweitesX: number, pause: number): string[] => {
      const { g, rufe } = aufbau('aus', true);
      g.runter(z(1, 0, 1000, art));
      g.hoch(z(1, 1, 1080, art));
      g.runter(z(1, zweitesX, 1080 + pause, art));
      g.hoch(z(1, zweitesX, 1160 + pause, art));
      return rufe;
    };
    expect(tippen('stift', 3, 150)).toEqual(['anfang stift', 'ende', 'anfang stift', 'doppelt']);
    // Punkte eines Umlauts, zu langsam, mit der Maus: zwei gewöhnliche Punkte.
    for (const rufe of [tippen('stift', 13, 150), tippen('stift', 3, 500), tippen('maus', 3, 150)]) expect(rufe).toEqual(['anfang stift', 'ende', 'anfang stift', 'ende']);
  });

  it('hält schnelle kurze Striche beim Schraffieren nicht für Doppeltippen', () => {
    const { g, rufe } = aufbau('aus', true);
    // Ein Strich, gleich darauf vier kurze Tupfer dicht nebeneinander.
    g.runter(z(1, 0, 1000, 'stift'));
    g.bewegung(z(1, 4, 1040, 'stift'));
    g.hoch(z(1, 4, 1060, 'stift'));
    for (let i = 0; i < 4; i++) {
      g.runter(z(1, 5 + i, 1200 + i * 150, 'stift'));
      g.hoch(z(1, 5 + i, 1250 + i * 150, 'stift'));
    }
    expect(rufe).not.toContain('doppelt');
    // Nach einer Pause gilt es wieder.
    for (const t of [3000, 3150]) {
      g.runter(z(1, 0, t, 'stift'));
      g.hoch(z(1, 0, t + 60, 'stift'));
    }
    expect(rufe).toContain('doppelt');
  });

  it('meldet langes Drücken nur ohne Bewegung und tippt danach nicht', () => {
    vi.useFakeTimers();
    const { g, rufe } = aufbau('bewegen');
    g.runter(z(1, 0, 0));
    vi.advanceTimersByTime(600);
    g.hoch(z(1, 0, 600));
    g.runter(z(1, 0, 1000));
    g.bewegung(z(1, 50, 1100));
    vi.advanceTimersByTime(600);
    g.hoch(z(1, 50, 1700));
    vi.useRealTimers();
    expect(rufe).toEqual(['lang', 'bewegen 1.0', 'bewegt']);
  });
});

describe('Auswahl im Verlauf', () => {
  it('holt eine aufgehobene Auswahl zurück und hebt sie beim Wiederholen wieder auf', () => {
    const verlauf = new Verlauf(() => {});
    const maske = new Uint8Array(4000).fill(255, 100, 900);
    let auswahl: Uint8Array | null = null;
    verlauf.dazu(new AuswahlSchritt(maske, () => auswahl, (m) => (auswahl = m)));
    verlauf.zurueck();
    expect(auswahl).toEqual(maske);
    verlauf.vor();
    expect(auswahl).toBeNull();
    verlauf.zurueck();
    expect(auswahl).toEqual(maske);
  });
});

describe('Arbeitsplätze und Wahl', () => {
  it('haben nur bekannte Bausteine, jeden einmal, und immer den Weg zurück', () => {
    for (const a of ARBEITSPLAETZE) {
      const alle = ZONEN.flatMap((z) => a.zonen[z]);
      expect(alle.every(istBaustein)).toBe(true);
      const einzeln = alle.filter((id) => !mehrfach(id));
      expect(new Set(einzeln).size, a.id).toBe(einzeln.length);
      expect(alle).toContain('arbeitsplatz');
      expect(alle).toContain('schliessen');
      expect(arbeitsplatzLesen(JSON.parse(JSON.stringify(a)))).toEqual(a);
    }
  });

  it('setzt, verschiebt und entfernt Bausteine', () => {
    const a = arbeitsplatzLesen({ id: 'x', zonen: { oben: ['schliessen', 'pinsel', 'farbe', 'arbeitsplatz'], links: ['pinsel', 'unfug'] } })!;
    expect(a.zonen.links).toEqual([]);
    expect(bausteinSetzen(a, 'pinsel', 'oben', 3).zonen.oben).toEqual(['schliessen', 'farbe', 'pinsel', 'arbeitsplatz']);
    const b = bausteinSetzen(a, 'pinsel', 'links', 0);
    expect(b.zonen).toMatchObject({ oben: ['schliessen', 'farbe', 'arbeitsplatz'], links: ['pinsel'] });
    expect(bausteinEntfernen(b, 'links', 0).zonen.links).toEqual([]);
    expect(bausteinEntfernen(b, 'oben', 2)).toBe(b);
  });

  it('liest gespeicherte Wahl geprüft', () => {
    expect(malereiWahlLesen(undefined)).toEqual(MALEREI_VORGABE);
    expect(malereiWahlLesen(JSON.parse(JSON.stringify(MALEREI_VORGABE)))).toEqual(MALEREI_VORGABE);
    const w = malereiWahlLesen({ finger: { rolle: 'wischen', staerke: 9 }, gesten: { zwei: 'nichts', drei: 'x' }, farbe: 'rot', schnell: ['pinsel'] });
    expect(w.finger).toMatchObject({ rolle: 'wischen', staerke: 1, wischen: 'finger' });
    expect(w.gesten).toMatchObject({ zwei: 'nichts', drei: 'vor' });
    expect(w.farbe).toBe(MALEREI_VORGABE.farbe);
    expect(w.schnell).toHaveLength(8);
  });

  it('wischt ab Werk nie mit dem Finger', () => {
    expect(MALEREI_VORGABE.finger.rolle).toBe('bewegen');
  });
});
