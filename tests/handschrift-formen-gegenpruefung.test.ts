/**
 * Gegenprüfung: je Fund ein Test.
 *
 * - Erkennen: Halten mitten im langsamen Schreiben macht aus Buchstaben keine Form (u, v, n mit schmaler Öffnung,
 *   schmale Schleifen, hin und zurück gezogene Striche); eine runde Schleife wird nie Rechteck oder Dreieck. Gezeichnete
 *   Formen bleiben erkennbar, auch klein. Die Schrift ist nachgebildet (Bögen und Geraden in Größe der Schrift bei
 *   Zeilenhöhe 72 mit leichtem Zittern der Hand); die Schwellen wurden zusätzlich an echten Schriftproben gemessen.
 * - Zwei Finger auf einer gewählten Form tippen Rückgängig und zoomen, statt sie zu ziehen.
 * - Feste Seite: Auf dem Tisch neben der Seite entsteht keine Form, Duplizieren bleibt auf der Seite, Einfügen aus einem
 *   anderen Blatt auch.
 * - Ein Dreieck mit unlesbaren Ecken bleibt wörtlich in der Datei.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Gesten, type Absichten, type Zeiger } from '../src/handschrift/eingabe/gesten';
import { formErkennen } from '../src/handschrift/formen/erkennen';
import { formRahmen } from '../src/handschrift/formen/geometrie';
import { formAus, istOffen, type Form, type Ort } from '../src/handschrift/formen/modell';
import { blattLesen, blattSchreiben } from '../src/handschrift/format/svg';
import { neuesBlatt, type Blatt } from '../src/handschrift/modell';
import { VORGABEN } from '../src/handschrift/vorgaben';
import { Schreibflaeche } from '../src/oberflaeche/schreibseite/flaeche';

// ---------- Nachgebildete Schrift ----------

const bahn = (f: (t: number) => Ort, n: number): Ort[] => Array.from({ length: n + 1 }, (_, i) => f(i / n));

/** Leichtes Zittern der Hand (fest, damit der Test immer gleich läuft). */
function zittern(punkte: Ort[], weite = 0.6): Ort[] {
  return punkte.map((p, i) => ({ x: p.x + weite * Math.sin(i * 1.7), y: p.y + weite * Math.cos(i * 2.3) }));
}

function versetzt(punkte: Ort[], dx: number, dy: number): Ort[] {
  return punkte.map((p) => ({ x: p.x + dx, y: p.y + dy }));
}

/** u: links hinab, unten rund, rechts hinauf; Öffnung oben so breit wie der Buchstabe. */
function u(breite: number, hoehe: number): Ort[] {
  const r = breite / 2;
  const gerade = hoehe - r;
  return [
    ...bahn((t) => ({ x: 0, y: t * gerade }), 20),
    ...bahn((t) => ({ x: r - r * Math.cos(Math.PI * t), y: gerade + r * Math.sin(Math.PI * t) }), 30).slice(1),
    ...bahn((t) => ({ x: breite, y: gerade * (1 - t) }), 20).slice(1),
  ];
}

function v(breite: number, hoehe: number): Ort[] {
  return [...bahn((t) => ({ x: (t * breite) / 2, y: t * hoehe }), 20), ...bahn((t) => ({ x: breite / 2 + (t * breite) / 2, y: hoehe * (1 - t) }), 20).slice(1)];
}

const n = (breite: number, hoehe: number): Ort[] => u(breite, hoehe).map((p) => ({ x: p.x, y: hoehe - p.y }));

/** Schleife wie beim l der Schreibschrift: von unten hinauf, oben rund, zurück zum Anfang. */
function schleife(breite: number, hoehe: number): Ort[] {
  return bahn((t) => {
    const w = 2 * Math.PI * t;
    return { x: (breite / 2) * Math.sin(w) * (1 - 0.2 * Math.cos(w)), y: hoehe - (hoehe * (1 - Math.cos(w))) / 2 };
  }, 80);
}

function gedreht(punkte: Ort[], grad: number): Ort[] {
  const w = (grad * Math.PI) / 180;
  return punkte.map((p) => ({ x: p.x * Math.cos(w) - p.y * Math.sin(w), y: p.x * Math.sin(w) + p.y * Math.cos(w) }));
}

function zug(...ecken: Ort[]): Ort[] {
  const aus: Ort[] = [];
  for (let i = 1; i < ecken.length; i++) aus.push(...bahn((t) => ({ x: ecken[i - 1].x + (ecken[i].x - ecken[i - 1].x) * t, y: ecken[i - 1].y + (ecken[i].y - ecken[i - 1].y) * t }), 12).slice(i === 1 ? 0 : 1));
  return aus;
}

const kreis = (cx: number, cy: number, r: number): Ort[] => bahn((t) => ({ x: cx + r * Math.cos(-Math.PI / 2 + 2 * Math.PI * t), y: cy + r * Math.sin(-Math.PI / 2 + 2 * Math.PI * t) }), 64);

describe('Erkennen: Buchstaben bleiben Schrift, Formen bleiben erkennbar', () => {
  it('u, v und n in Größe der Schrift mit schmaler Öffnung werden keine Form (die Lücke gilt nur relativ)', () => {
    const erkannt: string[] = [];
    for (const [name, buchstabe] of [['u', u], ['v', v], ['n', n]] as const) {
      for (const hoehe of [24, 32, 45, 70]) {
        for (const breite of [8, 10, 12, 16, 22]) {
          for (const neigung of [0, 12]) {
            const f = formErkennen(zittern(gedreht(buchstabe(breite, hoehe), neigung)));
            if (f) erkannt.push(`${name} ${breite}x${hoehe}: ${f.art}`);
          }
        }
      }
    }
    expect(erkannt).toEqual([]);
  });

  it('schmale Schleifen der Schreibschrift und ein hin und zurück gezogener Strich werden keine Form', () => {
    for (const hoehe of [24, 32, 45, 70]) expect(formErkennen(zittern(schleife(8, hoehe)))?.art ?? null).toBeNull();
    const hinUndZurueck = [...bahn((t) => ({ x: 3 * Math.sin(t * 6), y: t * 40 }), 30), ...bahn((t) => ({ x: 5 + 2 * Math.sin(t * 5), y: 40 - t * 40 }), 30).slice(1)];
    expect(formErkennen(zittern(hinUndZurueck))).toBeNull();
  });

  it('eine runde Schleife wird nie Rechteck oder Dreieck: passen beide, gilt die besser passende Form', () => {
    for (const hoehe of [24, 32, 45, 70]) {
      for (const breite of [12, 16, 22, 30]) {
        const art = formErkennen(zittern(schleife(breite, hoehe)))?.art ?? null;
        expect([null, 'ellipse'], `${breite}x${hoehe}: ${art}`).toContain(art);
      }
    }
  });

  it('gezeichnete Formen bleiben erkennbar: Kästchen, kleiner Kreis, Rahmen um ein Wort, Dreieck', () => {
    expect(formErkennen(zittern(zug({ x: 0, y: 0 }, { x: 24, y: 0 }, { x: 24, y: 24 }, { x: 0, y: 24 }, { x: 1, y: 2 }), 0.3))?.art).toBe('rechteck');
    expect(formErkennen(zittern(kreis(100, 100, 15), 0.3))?.art).toBe('ellipse');
    expect(formErkennen(zittern(zug({ x: 0, y: 0 }, { x: 300, y: 2 }, { x: 302, y: 42 }, { x: 1, y: 40 }, { x: 2, y: 4 })))?.art).toBe('rechteck');
    expect(formErkennen(zittern(zug({ x: 20, y: 0 }, { x: 40, y: 34 }, { x: 0, y: 34 }, { x: 19, y: 2 }), 0.3))?.art).toBe('dreieck');
  });
});

// ---------- Schreibfläche in jsdom ----------

function zeiger(typ: string, art: string, id: number, x: number, y: number): PointerEvent {
  return new PointerEvent(typ, { pointerType: art, pointerId: id, clientX: x, clientY: y, pressure: 0.5, button: 0, buttons: typ === 'pointerup' ? 0 : 1, bubbles: true, cancelable: true, width: 10, height: 10 });
}

describe('Schreibfläche: Halten beim Schreiben, zwei Finger, feste Seite', () => {
  let el: HTMLDivElement;
  let flaeche: Schreibflaeche;

  function neu(blatt: Blatt, werkzeug: 'fueller' | 'formen' | 'lasso' = 'formen'): void {
    flaeche?.zerstoeren();
    flaeche = new Schreibflaeche(el, blatt, { werkzeug, farbe: 'text', staerke: 3.5, radierer: 24, formArt: 'rechteck', fuellung: false },
      { geaendert: () => {}, zustand: () => {}, hinweis: () => {} }, { lesen: false, mausZeichnet: false });
  }

  function weg(art: string, id: number, punkte: Ort[]): void {
    el.dispatchEvent(zeiger('pointerdown', art, id, punkte[0].x, punkte[0].y));
    for (const p of punkte.slice(1)) el.dispatchEvent(zeiger('pointermove', art, id, p.x, p.y));
    el.dispatchEvent(zeiger('pointerup', art, id, punkte.at(-1)?.x ?? 0, punkte.at(-1)?.y ?? 0));
  }

  function festeSeite(): Blatt {
    const b = neuesBlatt();
    b.fest = true;
    b.breite = 800;
    b.hoehe = 1135;
    return b;
  }

  beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => setTimeout(() => f(0), 0) as unknown as number);
    vi.stubGlobal('cancelAnimationFrame', (x: number) => clearTimeout(x));
    el = document.createElement('div');
    document.body.append(el);
    neu(neuesBlatt());
  });

  afterEach(() => {
    flaeche.zerstoeren();
    el.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('langsam geschrieben mit Pausen und Halten am Ende bleiben u und v Striche', () => {
    vi.useFakeTimers();
    neu(neuesBlatt(), 'fueller');
    for (const [i, buchstabe] of [u(12, 32), v(10, 36)].entries()) {
      const punkte = versetzt(zittern(buchstabe), 100 + i * 60, 200);
      el.dispatchEvent(zeiger('pointerdown', 'pen', 1, punkte[0].x, punkte[0].y));
      for (const [k, p] of punkte.slice(1).entries()) {
        el.dispatchEvent(zeiger('pointermove', 'pen', 1, p.x, p.y));
        // Langsam: an jeder fünften Stelle eine Pause, am Ende still gehalten.
        vi.advanceTimersByTime(k % 5 === 0 ? 120 : 40);
      }
      vi.advanceTimersByTime(VORGABEN.formen.halteMs + 200);
      el.dispatchEvent(zeiger('pointerup', 'pen', 1, punkte.at(-1)?.x ?? 0, punkte.at(-1)?.y ?? 0));
    }
    expect(flaeche.blatt.formen).toEqual([]);
    expect(flaeche.blatt.striche).toHaveLength(2);
  });

  it('zwei Finger tippen auf der eben gezogenen, gewählten Form: Rückgängig, die Form wird nicht gezogen', () => {
    vi.useFakeTimers();
    weg('pen', 1, zug({ x: 100, y: 100 }, { x: 300, y: 200 }));
    expect(flaeche.formen.gewaehlt).not.toBeNull();
    vi.advanceTimersByTime(VORGABEN.eingabe.tippenNachStiftMs + 50);
    el.dispatchEvent(zeiger('pointerdown', 'touch', 5, 180, 150));
    el.dispatchEvent(zeiger('pointerdown', 'touch', 6, 220, 160));
    vi.advanceTimersByTime(60);
    el.dispatchEvent(zeiger('pointerup', 'touch', 5, 180, 150));
    el.dispatchEvent(zeiger('pointerup', 'touch', 6, 220, 160));
    expect(flaeche.blatt.formen).toHaveLength(0);
  });

  it('zwei Finger auf der gewählten Form zoomen; die Form bleibt, wo sie ist', () => {
    vi.useFakeTimers();
    weg('pen', 1, zug({ x: 100, y: 100 }, { x: 300, y: 200 }));
    const form = flaeche.blatt.formen[0];
    vi.advanceTimersByTime(VORGABEN.eingabe.tippenNachStiftMs + 50);
    const vorher = flaeche.zoom;
    el.dispatchEvent(zeiger('pointerdown', 'touch', 5, 190, 150));
    el.dispatchEvent(zeiger('pointerdown', 'touch', 6, 210, 150));
    for (let i = 1; i <= 8; i++) {
      el.dispatchEvent(zeiger('pointermove', 'touch', 5, 190 - i * 8, 150));
      el.dispatchEvent(zeiger('pointermove', 'touch', 6, 210 + i * 8, 150));
    }
    el.dispatchEvent(zeiger('pointerup', 'touch', 5, 126, 150));
    el.dispatchEvent(zeiger('pointerup', 'touch', 6, 274, 150));
    expect(flaeche.blatt.formen).toEqual([form]);
    expect(flaeche.zoom).toBeGreaterThan(vorher * 1.5);
  });

  it('feste Seite: auf dem Tisch neben der Seite entsteht keine Form, am Rand schon', () => {
    neu(festeSeite());
    weg('pen', 1, zug({ x: 840, y: 100 }, { x: 990, y: 220 }));
    expect(flaeche.blatt.formen).toHaveLength(0);
    flaeche.wahl = { ...flaeche.wahl, formArt: 'auto' };
    weg('pen', 2, versetzt(kreis(0, 0, 60), 950, 500));
    expect(flaeche.blatt.formen).toHaveLength(0);
    expect(flaeche.blatt.striche).toHaveLength(0);
    flaeche.wahl = { ...flaeche.wahl, formArt: 'rechteck' };
    weg('pen', 3, zug({ x: 700, y: 300 }, { x: 900, y: 400 }));
    expect(flaeche.blatt.formen).toHaveLength(1);
  });

  it('feste Seite: Duplizieren am Rand bleibt ganz auf der Seite', () => {
    neu(festeSeite());
    weg('pen', 1, zug({ x: 600, y: 1000 }, { x: 790, y: 1125 }));
    flaeche.formen.duplizieren();
    const kopie = flaeche.blatt.formen[1];
    const r = formRahmen(kopie);
    expect(r.x1).toBeLessThanOrEqual(800 + 1e-6);
    expect(r.y1).toBeLessThanOrEqual(1135 + 1e-6);
  });

  it('Lasso über Blätter: Formen am Rand eines breiten Blatts landen auf einer festen Seite ganz auf der Seite', () => {
    const quelle = neuesBlatt();
    quelle.breite = 1400;
    const f = formAus({ art: 'rechteck', kasten: { cx: 1200, cy: 300, breite: 200, hoehe: 120, drehung: 0 }, fuellung: false }, { farbe: 'farbe-blau', staerke: 3.5, fuellung: false, beginn: 1 });
    quelle.formen = [f];
    neu(quelle, 'lasso');
    flaeche.allesWaehlen();
    expect(flaeche.auswahlKopieren('quelle.handschrift.svg')).toBe(true);
    neu(festeSeite(), 'lasso');
    expect(flaeche.einfuegen('ziel.handschrift.svg')).toBe(true);
    const r = formRahmen(flaeche.blatt.formen[0]);
    expect(r.x0).toBeGreaterThanOrEqual(-1e-6);
    expect(r.x1).toBeLessThanOrEqual(800 + 1e-6);
    expect(flaeche.blatt.formen[0].id).not.toBe(f.id);
  });
});

// ---------- Gesten ohne Fläche ----------

describe('Gesten: ein Finger zieht die gewählte Form, ein zweiter macht eine Geste daraus', () => {
  function absichten(): Absichten & { aufrufe: string[] } {
    const aufrufe: string[] = [];
    const merken = (name: string) => () => void aufrufe.push(name);
    return {
      aufrufe,
      strichBeginn: merken('strichBeginn'), strichWeiter: merken('strichWeiter'), strichEnde: merken('strichEnde'), strichVerwerfen: merken('strichVerwerfen'),
      schweben: () => {}, rollen: merken('rollen'), zoomen: merken('zoomen'), ausrollen: () => {}, ausrollenAnhalten: () => {},
      rueckgaengig: merken('rueckgaengig'), wiederholen: merken('wiederholen'), einpassen: () => {}, gesteFertig: merken('gesteFertig'),
      tippen: merken('tippen'), greifen: () => true, gegriffenWeiter: merken('gegriffenWeiter'), gegriffenEnde: merken('gegriffenEnde'),
      gegriffenAbbrechen: merken('gegriffenAbbrechen'),
    };
  }
  const finger = (id: number, x: number, y: number, zeit: number): Zeiger => ({ id, art: 'finger', x, y, zeit, breite: 10, hoehe: 10, knopf: 0 });

  it('zweiter Finger vor jeder Bewegung: Zug ohne Wirkung, zwei Finger tippen Rückgängig', () => {
    const a = absichten();
    const g = new Gesten(a, { lesen: false, mausZeichnet: false });
    g.runter(finger(1, 100, 100, 1000));
    g.runter(finger(2, 140, 100, 1020));
    g.hoch(finger(1, 100, 100, 1100));
    g.hoch(finger(2, 140, 100, 1110));
    expect(a.aufrufe).toEqual(['gegriffenAbbrechen', 'rueckgaengig']);
  });

  it('hat die Form sich schon bewegt, bleibt ein zweiter Finger ohne Wirkung', () => {
    const a = absichten();
    const g = new Gesten(a, { lesen: false, mausZeichnet: false });
    g.runter(finger(1, 100, 100, 1000));
    g.bewegt(finger(1, 130, 100, 1050));
    g.runter(finger(2, 300, 100, 1060));
    g.bewegt(finger(2, 340, 100, 1080));
    g.hoch(finger(2, 340, 100, 1090));
    g.hoch(finger(1, 130, 100, 1100));
    expect(a.aufrufe).toEqual(['gegriffenWeiter', 'gegriffenEnde']);
  });
});

// ---------- Datei ----------

describe('Datei: unlesbare Angaben einer Form bleiben wörtlich', () => {
  it('ein Dreieck mit unlesbaren Ecken ist keine Form dieser Version und steht Zeichen für Zeichen wieder in der Datei', () => {
    const b = neuesBlatt();
    b.formen = [formAus({ art: 'dreieck', kasten: { cx: 300, cy: 300, breite: 120, hoehe: 100, drehung: 0 }, fuellung: false, ecken: [{ x: 0, y: -0.5 }, { x: 0.5, y: 0.5 }, { x: -0.5, y: 0.5 }] }, { farbe: 'text', staerke: 3.5, fuellung: false, beginn: 1 })];
    const text = blattSchreiben(b).replace(/kt:ecken="[^"]*"/, 'kt:ecken="0 -0.5 0.5 0.5 -0.5 0.5 0 0"');
    const r = blattLesen(text);
    if (!r.ok) throw new Error(r.grund);
    expect(r.blatt.formen).toHaveLength(0);
    expect(r.blatt.formenFremd).toHaveLength(1);
    expect(blattSchreiben(r.blatt)).toBe(text);
  });

  it('ohne Angabe der Ecken gilt das Dreieck der Vorgabe', () => {
    const b = neuesBlatt();
    const f: Form = formAus({ art: 'dreieck', kasten: { cx: 300, cy: 300, breite: 120, hoehe: 100, drehung: 0 }, fuellung: false }, { farbe: 'text', staerke: 3.5, fuellung: false, beginn: 1 });
    b.formen = [f];
    const r = blattLesen(blattSchreiben(b).replace(/ kt:ecken="[^"]*"/, ''));
    if (!r.ok) throw new Error(r.grund);
    const g = r.blatt.formen[0];
    expect(g && !istOffen(g) && g.ecken).toEqual([{ x: 0, y: -0.5 }, { x: 0.5, y: 0.5 }, { x: -0.5, y: 0.5 }]);
  });
});
