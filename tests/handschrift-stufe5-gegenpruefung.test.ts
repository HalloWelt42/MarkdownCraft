/**
 *, Gegenprüfung der Stufe 5: Der eigene Zerleger der Strichzeilen liest genau, was der DOM liest (Kommentar,
 * CDATA, fremdes Element um eine Zeile, Steuerzeichen, Entitäten, fremde Vorsilben), Kacheln zeichnen den ganzen Umriss
 * des Füllers, ein Marker unbekannter Farbe deckt die Schrift nicht zu, der laufende Marker liegt auch in SVG unter der
 * Tinte, und die neuen Texte reden in der Du-Form.
 */
import fs from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { blattLesen, blattSchreiben } from '../src/handschrift/format/svg';
import { umrissRahmen, umrissVon } from '../src/handschrift/geometrie';
import { neuesBlatt, rahmenVon, strichGestuft, type Strich, type StrichArt } from '../src/handschrift/modell';
import { vorschauSvg } from '../src/handschrift/vorschau';
import { strichDaten } from '../src/handschrift/zeichnen/daten';
import { farbeFuer, malfarben } from '../src/handschrift/zeichnen/farben';
import { Kachelwerk, kachelBlatt } from '../src/handschrift/zeichnen/kachelwerk';
import { KachelTinte } from '../src/oberflaeche/schreibseite/kacheln';
import { SvgTinte } from '../src/oberflaeche/schreibseite/tinte';
import { T } from '../src/texte/huelle';
import { paketVon } from '../src/vorrat/regeln';
import { SCHEMATA } from '../src/themen/schemata';

let zaehler = 0;
function strich(werkzeug: StrichArt, extra: Partial<Strich> = {}): Strich {
  zaehler++;
  return strichGestuft({
    id: `s-${zaehler}`,
    werkzeug,
    farbe: werkzeug === 'marker' ? 'mark-gelb' : 'text',
    staerke: werkzeug === 'marker' ? 18 : 3.5,
    beginn: 1_764_700_000_000 + zaehler,
    ohneDruck: false,
    punkte: Array.from({ length: 8 }, (_, i) => ({ x: 100 + i * 3, y: 100 + i, t: i * 4, druck: 0.5, azimut: 0.5, hoehe: 1 })),
    ...extra,
  });
}

/**
 * Ergebnis des Lesens als Vergleichswert: Kennungen, alle Angaben der Striche, fremde Elemente und Maße. Den Text beim
 * Schreiben vergleicht der Test nicht: Eine schnell gelesene Zeile bleibt Zeichen für Zeichen, wie sie war.
 */
function gelesen(text: string): unknown {
  const r = blattLesen(text);
  if (!r.ok) return r.grund;
  const { striche, fremd, aussen, breite, hoehe, papier, fest } = r.blatt;
  return { ids: striche.map((s) => s.id), striche, fremd, aussen, breite, hoehe, papier, fest };
}

/** Derselbe Text über den DOM: Mit einer XML-Erklärung davor nimmt das Lesen nie den schnellen Weg. */
const ueberDom = (text: string) => gelesen(`<?xml version="1.0" encoding="UTF-8"?>\n${text}`);

describe('Eigener Zerleger liest genau, was der DOM liest', () => {
  const b = neuesBlatt();
  b.striche = [strich('fueller'), strich('marker'), strich('bleistift')];
  const text = blattSchreiben(b);
  const zeilen = text.split('\n');
  const tinte = zeilen.findIndex((z) => z.startsWith('<g id="tinte"'));
  const strichZeilen = zeilen.filter((z) => z.includes(' kt:p="'));
  const eingefuegt = (stellen: [number, string][]) => {
    const z = [...zeilen];
    for (const [i, zeile] of [...stellen].sort((p, q) => q[0] - p[0])) z.splice(tinte + 1 + i, 0, zeile);
    return z.join('\n');
  };
  const faelle: Record<string, string> = {
    'Strich in einem fremden Element (Link um eine Zeile)': eingefuegt([[1, '<a href="#x">'], [2, '</a>']]),
    'auskommentierte Striche': eingefuegt([[0, '<!--'], [3, '-->']]),
    'Striche in CDATA': eingefuegt([[0, '<![CDATA['], [3, ']]>']]),
    'Tintengruppe in einem Kommentar vor der leeren echten': text
      .replace(strichZeilen.join('\n') + '\n', '')
      .replace('<g id="tinte" fill-rule="nonzero">', `<!--\n<g id="tinte" fill-rule="nonzero">\n${strichZeilen.join('\n')}\n</g>\n-->\n<g id="tinte" fill-rule="nonzero">`),
    'Zeichen außerhalb von Unicode': text.replace(`id="${b.striche[0].id}"`, 'id="s-&#x110000;"'),
    'Steuerzeichen als Zeichenreferenz': text.replace(`id="${b.striche[0].id}"`, 'id="s-&#1;"'),
    'Entität mit dem Namen einer Eigenschaft': text.replace(`id="${b.striche[0].id}"`, 'id="s-&constructor;"'),
    'Tab im Wert (der DOM macht ein Leerzeichen daraus)': text.replace(`id="${b.striche[0].id}"`, 'id="s-\t1"'),
    'Angabe mit fremder, nicht erklärter Vorsilbe': text.replace(`id="${b.striche[0].id}"`, `id="${b.striche[0].id}" foo:bar="1"`),
    'Zeilenenden CR LF': text.replace(/\n/g, '\r\n'),
    'Angaben in anderer Reihenfolge': text.replace(/<path (id="[^"]+") (fill="[^"]+")/, '<path $2 $1'),
    'Werte mit Entitäten': text.replace(`id="${b.striche[0].id}"`, 'id="s-&#x61;&amp;&lt;b"'),
  };
  for (const [name, fall] of Object.entries(faelle)) {
    it(name, () => {
      expect(gelesen(fall)).toEqual(ueberDom(fall));
    });
  }

  it('auskommentierte Striche kommen nicht zurück', () => {
    expect(gelesen(faelle['auskommentierte Striche'])).toMatchObject({ ids: [] });
    expect(gelesen(faelle['Strich in einem fremden Element (Link um eine Zeile)'])).toMatchObject({ ids: [b.striche[0].id, b.striche[2].id] });
  });

  it('Dateien, wie MarkdownCraft sie schreibt, gehen weiter den schnellen Weg (der DOM sieht nur Platzhalter)', () => {
    const spion = vi.spyOn(DOMParser.prototype, 'parseFromString');
    expect(gelesen(text)).toEqual(ueberDom(text));
    const erster = spion.mock.calls[0]?.[0] ?? '';
    expect(erster).not.toContain(' kt:p="');
    expect(erster.match(/<kt:zerleger-strich\/>/g)).toHaveLength(3);
    spion.mockRestore();
  });
});

describe('Kacheln zeichnen den ganzen Umriss', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('der Rahmen für Kacheln umfasst den Füller auch mit vollem Druck (breiter als die halbe Stärke)', () => {
    for (const art of ['fueller', 'marker', 'bleistift'] as const) {
      const s = strich(art, { staerke: art === 'marker' ? 26 : 6, punkte: Array.from({ length: 20 }, (_, i) => ({ x: 100 + i * 4, y: 100 + (i % 3), t: i * 4, druck: 1, azimut: 0, hoehe: 1.4 })) });
      const r = umrissRahmen(s);
      for (const [x, y] of umrissVon(s.punkte, s.staerke, s.ohneDruck, true, art)) {
        expect(x).toBeGreaterThanOrEqual(r.x0 - 1e-6);
        expect(x).toBeLessThanOrEqual(r.x1 + 1e-6);
        expect(y).toBeGreaterThanOrEqual(r.y0 - 1e-6);
        expect(y).toBeLessThanOrEqual(r.y1 + 1e-6);
      }
      expect(strichDaten(s).rahmen).toEqual(r);
    }
    const voll = strich('fueller', { staerke: 6, punkte: [{ x: 100, y: 100, t: 0, druck: 1, azimut: 0, hoehe: 1 }, { x: 140, y: 100, t: 8, druck: 1, azimut: 0, hoehe: 1 }] });
    const ys = umrissVon(voll.punkte, voll.staerke, false, true).map(([, y]) => y);
    expect(Math.max(...ys)).toBeGreaterThan(rahmenVon(voll).y1);
  });

  it('die Nachbarkachel zeichnet einen Füller, dessen Umriss in sie reicht', () => {
    class Pfad {
      constructor(readonly d = '') {}
    }
    vi.stubGlobal('Path2D', Pfad);
    const werk = new Kachelwerk(() => ({ getContext: () => null }) as unknown as HTMLCanvasElement, 512, 2);
    const b = kachelBlatt(512, 1, 2);
    // Mitte 4 Blattpixel über der Kante: Die halbe Stärke (3) reicht nicht bis zur Kante, der Umriss mit Radius 4,8 schon.
    const s = strich('fueller', { staerke: 6, punkte: Array.from({ length: 12 }, (_, i) => ({ x: 50 + i * 6, y: b - 4, t: i * 8, druck: 1, azimut: 0, hoehe: 1 })) });
    expect(rahmenVon(s).y1).toBeLessThan(b);
    werk.aendern([strichDaten(s)], []);
    const gefuellt: unknown[] = [];
    const ctx = { setTransform() {}, clearRect() {}, fill: (p: unknown) => gefuellt.push(p), globalAlpha: 1, fillStyle: '' };
    werk.malen(ctx as unknown as CanvasRenderingContext2D, 1, 0, 1);
    expect(gefuellt).toHaveLength(1);
  });
});

describe('Kacheln im Speicher und Wechsel der Pixeldichte', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** Kacheltinte in jsdom (ohne Worker, ohne 2D): Bilder laufen nur, wenn der Test sie anstößt. */
  function aufbauen(faktor: number) {
    const bilder: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => bilder.push(f));
    vi.stubGlobal('cancelAnimationFrame', () => {});
    vi.stubGlobal('devicePixelRatio', faktor);
    // Ohne Zeichnen: Es geht nur um Anlegen, Aufräumen und Größe der Kacheln.
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const container = document.createElement('div');
    const t = new KachelTinte(container, document.createElement('canvas'), () => {});
    t.setzen([strich('fueller')], []);
    const bild = () => {
      for (const f of bilder.splice(0)) f(0);
    };
    const rahmen = { breite: 800, hoehe: 200_000, seite: { x0: 0, y0: 0, x1: 800, y1: 200_000 }, flaecheBreite: 744, flaecheHoehe: 1133 };
    return { t, container, bild, rahmen };
  }

  it('beim Rollen durch ein langes Blatt bleiben höchstens 48 Kacheln', () => {
    const { t, container, bild, rahmen } = aufbauen(2);
    for (let y = 0; y < 60_000; y += 400) {
      t.ansicht({ x: 0, y: -y, z: 1, wisch: 0 }, rahmen, true);
      bild();
      expect(container.querySelectorAll('.sf-kachel').length).toBeLessThanOrEqual(48);
    }
    t.zerstoeren();
  });

  it('eine neue Pixeldichte legt die Kacheln in der neuen Dichte neu an', () => {
    const { t, container, bild, rahmen } = aufbauen(1);
    t.ansicht({ x: 0, y: 0, z: 1, wisch: 0 }, rahmen, true);
    bild();
    expect((container.querySelector('.sf-kachel') as HTMLElement).style.width).toBe('512px');
    vi.stubGlobal('devicePixelRatio', 2);
    t.ansicht({ x: 0, y: 0, z: 1, wisch: 0 }, rahmen, true);
    bild();
    const breiten = new Set([...container.querySelectorAll<HTMLElement>('.sf-kachel')].map((k) => k.style.width));
    expect([...breiten]).toEqual(['256px']);
    t.zerstoeren();
  });
});

describe('Worker der Kacheln', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** Worker zum Nachbilden: hält fest, was er bekommt, und lässt den Test Fehler und Antworten auslösen. */
  class ProbeWorker {
    static letzter: ProbeWorker | null = null;
    onmessage: ((e: { data: unknown }) => void) | null = null;
    onerror: ((e: { preventDefault(): void }) => void) | null = null;
    readonly bekommen: { art: string }[] = [];
    beendet = false;
    constructor() {
      ProbeWorker.letzter = this;
    }
    postMessage(n: { art: string }) {
      this.bekommen.push(n);
    }
    terminate() {
      this.beendet = true;
    }
  }

  function mitWorker() {
    class Leinwand {
      getContext() {
        return null;
      }
      transferToImageBitmap() {
        return {};
      }
    }
    vi.stubGlobal('OffscreenCanvas', Leinwand);
    vi.stubGlobal('Worker', ProbeWorker);
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => {});
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const t = new KachelTinte(document.createElement('div'), document.createElement('canvas'), () => {});
    t.setzen([strich('fueller'), strich('marker')], []);
    return { t, w: ProbeWorker.letzter as ProbeWorker };
  }

  it('ein Fehler im Worker legt das Zeichnen in den Hauptfaden', () => {
    const { t, w } = mitWorker();
    expect(t.art).toBe('worker');
    expect(w.bekommen.map((n) => n.art)).toEqual(['start', 'farben', 'striche']);
    w.onerror?.({ preventDefault() {} });
    expect(t.art).toBe('haupt');
    expect(w.beendet).toBe(true);
    t.zerstoeren();
  });

  it('ein Worker ohne 2D meldet sich unfähig und der Hauptfaden zeichnet', () => {
    const { t, w } = mitWorker();
    w.onmessage?.({ data: { art: 'unfaehig', grund: 'ohne 2D' } });
    expect(t.art).toBe('haupt');
    t.zerstoeren();
  });

  it('der Worker der Kacheln liegt im Vorrat ohne Netz (Paket der Hülle)', () => {
    expect(paketVon('assets/kachel-worker-CFp1Qnh1.js')).toMatchObject({ name: 'huelle', art: 'pflicht' });
  });
});

describe('Marker unbekannter Farbe und der laufende Marker', () => {
  it('ein Marker mit einer Farbe einer neueren Fassung zeichnet durchscheinend in der ersten Markerfarbe, nie deckend', () => {
    const m = malfarben(SCHEMATA[0].farben);
    expect(farbeFuer(m, 'mark-tuerkis', 'marker')).toBe(m.farben['mark-gelb']);
    expect(farbeFuer(m, 'farbe-tuerkis', 'fueller')).toBe(m.ersatz);
    const b = neuesBlatt();
    b.striche = [strich('marker', { farbe: 'mark-tuerkis' })];
    expect(vorschauSvg(b, 'v').svg).toContain('var(--kt-mark-tuerkis, var(--kt-mark-gelb))');
  });

  it('in SVG (ohne Leinwand) liegt der laufende Marker in der Gruppe der Marker unter der Tinte', () => {
    const NS = 'http://www.w3.org/2000/svg';
    const g = document.createElementNS(NS, 'g');
    const live = document.createElementNS(NS, 'path');
    const t = new SvgTinte(g, live);
    t.setzen([strich('fueller'), strich('marker')], []);
    const s = strich('marker');
    t.live({ werkzeug: 'marker', farbe: 'mark-gelb', staerke: 18, ohneDruck: false, punkte: s.punkte, vorhersage: [] } as never);
    const gruppe = g.querySelector('.kt-hs-marker') as SVGGElement;
    const mitPfad = [...g.querySelectorAll('path')].filter((p) => p.getAttribute('d'));
    expect(live.getAttribute('d')).toBe('');
    expect(mitPfad.filter((p) => gruppe.contains(p))).toHaveLength(2);
    expect(g.firstElementChild).toBe(gruppe);
    t.live(null);
    expect(gruppe.querySelectorAll('path')).toHaveLength(1);
  });
});

describe('Neue Texte der Stufe 5 in der Du-Form', () => {
  it('der Hinweis ohne kopierte Striche sagt, was du tun kannst', () => {
    expect(T.schreibseite.ablageLeer).toBe('Kopier erst etwas mit dem Lasso.');
  });

  it('die Hilfe zu Lasso und Zwischenablage nimmt die kurze Befehlsform und lässt keine Taste handeln', () => {
    const hilfe = fs.readFileSync('src/inhalte/hilfe/handschrift.md', 'utf-8').split('## Lasso')[1].split('\n## ')[0];
    expect(hilfe).not.toMatch(/\bWähle\b|\bAblage\b|wählt "Alles auswählen"|Handlungen/);
  });
});
