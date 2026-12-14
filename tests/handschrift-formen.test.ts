/**
 * Formen als Objekte. Erkennen beim Begradigen (Schwellen wie im Entwurf Schreibseite 02), Aufziehen, Griffe,
 * Format in der `.handschrift.svg` mit exaktem Rundlauf und Rückwärtsverträglichkeit, Zusammenführen über Kennungen,
 * InkML-Export als Striche mit Vermerk, Zwischenablage, Bild der Notiz, Zeichnen in Kacheln (Schicht zwischen Marker
 * und Tinte) und die Bedienung auf der Schreibfläche mit echten Zeigerereignissen.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aufziehen, griffe, nachfuehren, sichtbar, verschoben, ziehen } from '../src/handschrift/formen/bearbeiten';
import { formErkennen } from '../src/handschrift/formen/erkennen';
import { formPfad, formRahmen, formTrifft, welt } from '../src/handschrift/formen/geometrie';
import { formAus, formGeaendert, formGestuft, istOffen, type Form, type FormUmriss, type GeschlosseneForm, type OffeneForm, type Ort } from '../src/handschrift/formen/modell';
import { ohneStand } from '../src/handschrift/stand';
import { blattAlsInkml, inkmlLesen } from '../src/handschrift/format/inkml';
import { blattLesen, blattSchreiben } from '../src/handschrift/format/svg';
import { neuesBlatt, strichGestuft, type Blatt, type Strich } from '../src/handschrift/modell';
import { befehlBuendel, befehlFormenEntfernen, befehlFormenErsetzen, befehlFormenHinzu, Verlauf } from '../src/handschrift/verlauf';
import { VORGABEN } from '../src/handschrift/vorgaben';
import { inhaltsRahmen, notizBild } from '../src/handschrift/vorschau';
import { satzBild } from '../src/handschrift/satzbild';
import { handschriftZusammenfuehren } from '../src/handschrift/zusammenfuehren';
import { ablageInhalt, ablageText } from '../src/handschrift/zwischenablage';
import { formDaten, strichDaten } from '../src/handschrift/zeichnen/daten';
import { Kachelwerk } from '../src/handschrift/zeichnen/kachelwerk';
import { Schreibflaeche } from '../src/oberflaeche/schreibseite/flaeche';

// ---------- Hilfen ----------

function kreis(cx: number, cy: number, r: number, n = 48, ry = r): Ort[] {
  return Array.from({ length: n + 1 }, (_, i) => ({ x: cx + r * Math.cos((2 * Math.PI * i) / n), y: cy + ry * Math.sin((2 * Math.PI * i) / n) }));
}

function strecke(a: Ort, b: Ort, n = 16): Ort[] {
  return Array.from({ length: n + 1 }, (_, i) => ({ x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n }));
}

function zug(...ecken: Ort[]): Ort[] {
  const aus: Ort[] = [];
  for (let i = 1; i < ecken.length; i++) aus.push(...strecke(ecken[i - 1], ecken[i]).slice(i === 1 ? 0 : 1));
  return aus;
}

const wahl = { farbe: 'farbe-blau', staerke: 3.5, fuellung: false, beginn: 1_764_800_000_000 };

function form(umriss: FormUmriss, extra: Partial<typeof wahl> = {}): Form {
  return formAus(umriss, { ...wahl, ...extra });
}

function rechteck(cx = 300, cy = 200, breite = 200, hoehe = 100, drehung = 0, fuellung = false): GeschlosseneForm {
  return form({ art: 'rechteck', kasten: { cx, cy, breite, hoehe, drehung }, fuellung: false }, { fuellung }) as GeschlosseneForm;
}

function blattMit(formen: Form[], striche: Strich[] = []): Blatt {
  const b = neuesBlatt();
  b.formen = formen;
  b.striche = striche;
  return b;
}

function lesen(text: string): Blatt {
  const r = blattLesen(text);
  if (!r.ok) throw new Error(r.grund);
  return r.blatt;
}

function strich(id: string, x0 = 100, y0 = 500): Strich {
  return strichGestuft({
    id, werkzeug: 'fueller', farbe: 'text', staerke: 3.5, beginn: 1_764_700_000_000, ohneDruck: false,
    punkte: Array.from({ length: 20 }, (_, i) => ({ x: x0 + i * 4, y: y0 + Math.sin(i / 2) * 6, t: i * 8, druck: 0.5, azimut: 0, hoehe: 1.2 })),
  });
}

// ---------- Erkennen ----------

describe('Begradigen: aus einem Freihandstrich die ideale Form', () => {
  it('eine fast gerade Linie wird eine Linie; fast waagrecht wird genau waagrecht', () => {
    const roh = strecke({ x: 100, y: 100 }, { x: 400, y: 112 }, 30).map((p, i) => ({ x: p.x, y: p.y + (i % 2 ? 2 : -2) }));
    const f = formErkennen(roh);
    expect(f?.art).toBe('linie');
    if (!f || !istOffen(f)) throw new Error('keine Linie');
    expect(f.b.y).toBeCloseTo(f.a.y, 6);
  });

  it('eine Linie, deren Punkte weiter als 7 % der Länge abweichen, ist keine Linie', () => {
    const roh = [...strecke({ x: 100, y: 100 }, { x: 250, y: 130 }, 15), ...strecke({ x: 250, y: 130 }, { x: 400, y: 100 }, 15).slice(1)];
    expect(formErkennen(roh)?.art).not.toBe('linie');
  });

  it('ein Kreis mit fast gleichen Achsen wird ein Kreis, eine flache Ellipse bleibt Ellipse', () => {
    const k = formErkennen(kreis(300, 300, 100, 48, 92));
    expect(k?.art).toBe('ellipse');
    if (!k || istOffen(k)) throw new Error('kein Kreis');
    expect(k.kasten.breite).toBeCloseTo(k.kasten.hoehe, 6);
    const e = formErkennen(kreis(300, 300, 140, 48, 70));
    if (!e || istOffen(e)) throw new Error('keine Ellipse');
    expect(e.art).toBe('ellipse');
    expect(e.kasten.breite / e.kasten.hoehe).toBeGreaterThan(1.6);
    expect(e.kasten.drehung).toBe(0);
  });

  it('vier Ecken werden ein Rechteck ohne Drehung, drei Ecken ein Dreieck mit gerader Grundlinie', () => {
    const r = formErkennen(zug({ x: 100, y: 100 }, { x: 400, y: 104 }, { x: 398, y: 260 }, { x: 102, y: 256 }, { x: 101, y: 106 }));
    expect(r?.art).toBe('rechteck');
    if (!r || istOffen(r)) throw new Error('kein Rechteck');
    expect(r.kasten.drehung).toBe(0);
    expect(r.kasten.breite).toBeGreaterThan(290);
    const d = formErkennen(zug({ x: 250, y: 100 }, { x: 400, y: 300 }, { x: 100, y: 306 }, { x: 248, y: 104 }));
    expect(d?.art).toBe('dreieck');
    if (!d || istOffen(d) || !d.ecken) throw new Error('kein Dreieck');
    const unten = d.ecken.map((e) => welt(d.kasten, { x: e.x * d.kasten.breite, y: e.y * d.kasten.hoehe })).filter((p) => p.y > 200);
    expect(unten).toHaveLength(2);
    expect(unten[0].y).toBeCloseTo(unten[1].y, 6);
  });

  it('Gekritzel, offene Bögen und kurze Striche bleiben Striche', () => {
    const kritzel = Array.from({ length: 60 }, (_, i) => ({ x: 100 + i * 5, y: 100 + (i % 2 ? 40 : -40) }));
    expect(formErkennen(kritzel)).toBeNull();
    expect(formErkennen(kreis(300, 300, 100, 48).slice(0, 30))).toBeNull();
    expect(formErkennen(strecke({ x: 10, y: 10 }, { x: 25, y: 10 }, 6))).toBeNull();
  });
});

// ---------- Aufziehen und Griffe ----------

describe('Aufziehen und Griffe', () => {
  it('Linie und Pfeil vom Anfang zum Ende (eng eingerastet), Rechteck von Ecke zu Ecke; Antippen erzeugt nichts', () => {
    const p = aufziehen('pfeil', { x: 100, y: 100 }, { x: 300, y: 103 });
    if (!istOffen(p)) throw new Error('kein Pfeil');
    expect(p.b.y).toBeCloseTo(100, 6);
    const r = aufziehen('rechteck', { x: 300, y: 300 }, { x: 100, y: 200 });
    if (istOffen(r)) throw new Error('kein Rechteck');
    expect(r.kasten).toEqual({ cx: 200, cy: 250, breite: 200, hoehe: 100, drehung: 0 });
    expect(sichtbar(aufziehen('ellipse', { x: 10, y: 10 }, { x: 13, y: 12 }))).toBe(false);
  });

  it('ein Eckgriff ändert die Größe, die Gegenecke bleibt stehen, auch gedreht', () => {
    const f = rechteck(300, 200, 200, 100, 30);
    const g = griffe(f, 1);
    const gegen = g.find((x) => x.id === 'ecke0')?.p as Ort;
    const ecke = g.find((x) => x.id === 'ecke2')?.p as Ort;
    const neu = ziehen(f, 'ecke2', ecke, { x: ecke.x + 40, y: ecke.y + 25 }) as GeschlosseneForm;
    const nachher = griffe(neu, 1).find((x) => x.id === 'ecke0')?.p as Ort;
    expect(nachher.x).toBeCloseTo(gegen.x, 6);
    expect(nachher.y).toBeCloseTo(gegen.y, 6);
    expect(neu.kasten.breite).toBeGreaterThan(200);
  });

  it('der Drehgriff rastet je Vierteldrehung (5 Grad), sonst folgt er frei', () => {
    const f = rechteck();
    const fast = ziehen(f, 'drehen', { x: 300, y: 100 }, { x: 300 + 200, y: 200 + 200 * Math.tan((3 * Math.PI) / 180) }) as GeschlosseneForm;
    expect(fast.kasten.drehung).toBe(90);
    const frei = ziehen(f, 'drehen', { x: 300, y: 100 }, { x: 400, y: 100 }) as GeschlosseneForm;
    expect(frei.kasten.drehung).toBeCloseTo(45, 6);
  });

  it('Endgriffe bei Linie und Pfeil, Ziehen in der Form verschiebt, Nachführen nach dem Halten skaliert', () => {
    const l = form({ art: 'linie', a: { x: 100, y: 100 }, b: { x: 300, y: 100 } }) as OffeneForm;
    expect(griffe(l, 1).map((g) => g.id)).toEqual(['a', 'b']);
    const ende = ziehen(l, 'b', l.b, { x: 300, y: 250 }) as OffeneForm;
    expect(ende.a).toEqual(l.a);
    expect(ende.b).toEqual({ x: 300, y: 250 });
    const weg = ziehen(l, 'schieben', { x: 150, y: 100 }, { x: 170, y: 130 }) as OffeneForm;
    expect(weg.a).toEqual({ x: 120, y: 130 });
    const r = rechteck(300, 200, 200, 100);
    const groesser = nachfuehren(r, { x: 400, y: 200 }, { x: 500, y: 200 }) as GeschlosseneForm;
    expect(groesser.kasten.breite).toBeCloseTo(400, 6);
    expect(groesser.kasten.hoehe).toBeCloseTo(200, 6);
  });

  it('Antippen trifft den Umriss, eine gefüllte Form auch innen', () => {
    const leer = rechteck(300, 200, 200, 100);
    expect(formTrifft(leer, { x: 300, y: 151 }, 4)).toBe(true);
    expect(formTrifft(leer, { x: 300, y: 200 }, 4)).toBe(false);
    expect(formTrifft(rechteck(300, 200, 200, 100, 0, true), { x: 300, y: 200 }, 4)).toBe(true);
  });
});

// ---------- Format ----------

describe('Formen in der .handschrift.svg', () => {
  const formen: Form[] = [
    form({ art: 'linie', a: { x: 100.123, y: 100 }, b: { x: 300, y: 140.456 } }),
    form({ art: 'pfeil', a: { x: 120, y: 300 }, b: { x: 420, y: 260 } }, { farbe: 'farbe-rot', staerke: 6 }),
    rechteck(400, 500, 220, 90, 17.5, true),
    form({ art: 'ellipse', kasten: { cx: 200, cy: 700, breite: 180, hoehe: 120, drehung: 330 }, fuellung: false }, { fuellung: true, farbe: 'farbe-gruen' }),
    form({ art: 'dreieck', kasten: { cx: 500, cy: 900, breite: 160, hoehe: 140, drehung: 0 }, fuellung: false, ecken: [{ x: 0, y: -0.5 }, { x: 0.5, y: 0.5 }, { x: -0.5, y: 0.5 }] }),
  ];
  const b = blattMit(formen, [strich('s-1')]);
  const text = blattSchreiben(b);

  it('je Form eine Zeile als echte SVG-Form in der Gruppe "formen" vor der Tinte', () => {
    const zeilen = text.split('\n');
    const von = zeilen.indexOf('<g id="formen">');
    expect(von).toBeGreaterThan(0);
    expect(zeilen.indexOf('<g id="tinte" fill-rule="nonzero">')).toBe(von + formen.length + 2);
    const dok = new DOMParser().parseFromString(text, 'image/svg+xml');
    const gruppe = [...dok.documentElement.children].find((e) => e.getAttribute('id') === 'formen') as Element;
    expect([...gruppe.children].map((e) => e.localName)).toEqual(['line', 'path', 'rect', 'ellipse', 'polygon']);
    const r = gruppe.children[2];
    expect(r.getAttribute('transform')).toBe('rotate(17.5 400 500)');
    expect(r.getAttribute('fill-opacity')).toBe('0.18');
    expect(r.getAttribute('stroke-width')).toBe('3.5');
    expect(r.getAttributeNS('urn:klartext:handschrift', 'fuellung')).toBe('ja');
    expect(gruppe.children[0].getAttribute('fill')).toBe('none');
  });

  it('Rundlauf exakt: Lesen ergibt dieselben Formen, Schreiben denselben Text', () => {
    const gelesen = lesen(text);
    expect(gelesen.formen).toEqual(formen);
    expect(blattSchreiben(gelesen)).toBe(text);
  });

  it('ein Blatt ohne Formen bleibt Zeichen für Zeichen wie vor den Formen (keine leere Gruppe)', () => {
    const ohne = blattSchreiben(blattMit([], [strich('s-1')]));
    expect(ohne).not.toContain('id="formen"');
    expect(blattSchreiben(lesen(ohne))).toBe(ohne);
  });

  it('eine unbekannte Art (neuere Version) und fremde Angaben bleiben wörtlich in der Gruppe', () => {
    const fremd = text.replace('<g id="formen">\n', '<g id="formen">\n<path id="f-stern" d="M0 0L10 10" kt:form="stern" kt:spitzen="5"/>\n')
      .replace(/(<g id="formen">[\s\S]*?<line [^>]*?)\/>/, '$1 kt:muster="gestrichelt"/>');
    const gelesen = lesen(fremd);
    expect(gelesen.formen).toHaveLength(formen.length);
    expect(gelesen.formenFremd).toEqual(['<path id="f-stern" d="M0 0L10 10" kt:form="stern" kt:spitzen="5"/>']);
    expect(blattSchreiben(gelesen)).toBe(fremd);
  });

  it('eine ältere Version, die die Gruppe nicht kennt, behält sie als fremdes Element, und die Formen kommen zurück', () => {
    // So liest eine Version vor die Gruppe: als Element außerhalb der Tinte, das sie wörtlich auf eine Zeile schreibt.
    const alt = blattSchreiben(lesen(text.replace('<g id="formen">', '<g id="unbekannt">')));
    expect(lesen(alt).formen).toHaveLength(0);
    expect(alt.split('\n').filter((z) => z.startsWith('<g id="unbekannt">'))).toHaveLength(1);
    expect(lesen(alt.replace('<g id="unbekannt">', '<g id="formen">')).formen).toEqual(formen);
  });

  it('Formen auf einer Seite unter dem Blatt lassen es beim Lesen wachsen wie Striche', () => {
    const unten = blattSchreiben(blattMit([rechteck(400, 1500, 200, 100)]));
    expect(lesen(unten.replace(/"hoehe":\d+/, '"hoehe":1200').replace(/viewBox="0 0 800 \d+"/, 'viewBox="0 0 800 1200"')).hoehe).toBeGreaterThan(1550);
  });
});

// ---------- Befehle, Zusammenführen, Ablage, Export ----------

describe('Befehle und Zusammenführen', () => {
  it('Hinzufügen, Ersetzen und Entfernen sind je ein Schritt; eine Form auf einer späteren Seite bekommt ihre Seite', () => {
    const b = neuesBlatt();
    const v = new Verlauf();
    const f = rechteck(400, 1300, 200, 100);
    v.ausfuehren(b, befehlFormenHinzu([f]));
    expect(b.hoehe).toBe(2400);
    const neu = formGeaendert(verschoben(f, 10, 0));
    v.ausfuehren(b, befehlFormenErsetzen([[f, neu]]));
    expect(b.formen.map((x) => x.id)).toEqual([f.id]);
    v.ausfuehren(b, befehlBuendel([befehlFormenEntfernen([f.id])]));
    expect(b.formen).toHaveLength(0);
    v.rueckgaengig(b);
    v.rueckgaengig(b);
    expect(b.formen.map(ohneStand)).toEqual([f]);
    v.rueckgaengig(b);
    expect(b.formen).toHaveLength(0);
    expect(b.hoehe).toBe(1200);
  });

  it('zwei Geräte: neue Formen beider Seiten bleiben, dort entfernte bleiben weg, eine geänderte steht an ihrer Stelle', () => {
    const gemeinsam = rechteck(300, 200);
    const weg = rechteck(300, 400);
    const basis = blattSchreiben(blattMit([gemeinsam, weg]));
    const hierNeu = form({ art: 'linie', a: { x: 10, y: 10 }, b: { x: 200, y: 10 } });
    const geaendert = { ...formGeaendert(gemeinsam, { farbe: 'farbe-rot' }), stand: 1_764_900_000_000 };
    const eigen = blattSchreiben(blattMit([geaendert, weg, hierNeu]));
    const dortNeu = rechteck(600, 600);
    const fremd = blattSchreiben(blattMit([gemeinsam, dortNeu]));
    const ergebnis = lesen(handschriftZusammenfuehren(basis, eigen, fremd) as string);
    expect(ergebnis.formen.map((f) => f.id)).toEqual([gemeinsam.id, dortNeu.id, hierNeu.id]);
    expect(ergebnis.formen[0].farbe).toBe('farbe-rot');
  });

  it('die Zwischenablage trägt Striche und Formen im Format der Datei', () => {
    const f = rechteck();
    const inhalt = ablageInhalt(ablageText([strich('s-1')], [f]));
    expect(inhalt.striche).toHaveLength(1);
    expect(inhalt.formen).toEqual([f]);
  });

  it('InkML: jede Form als Striche entlang ihres Umrisses in einer Gruppe mit Vermerk; der Import liest sie als Striche', () => {
    const pfeil = form({ art: 'pfeil', a: { x: 100, y: 100 }, b: { x: 300, y: 100 } });
    const text = blattAlsInkml(blattMit([pfeil, rechteck(300, 300, 200, 100, 0, true)], [strich('s-1')]), 'Probe');
    const dok = new DOMParser().parseFromString(text, 'application/xml');
    const gruppen = [...dok.getElementsByTagName('traceGroup')];
    expect(gruppen).toHaveLength(2);
    expect(gruppen[0].getElementsByTagName('annotation')[0].textContent).toBe('pfeil');
    expect(gruppen[0].getElementsByTagName('trace')).toHaveLength(2);
    expect([...gruppen[1].getElementsByTagName('annotation')].map((a) => `${a.getAttribute('type')}=${a.textContent}`)).toEqual(['klartext-form=rechteck', 'klartext-fuellung=ja']);
    const r = inkmlLesen(text, { breite: 800, obenAb: 0, jetzt: 0 });
    expect(r.ok && r.striche.length).toBe(4);
  });
});

// ---------- Bild der Notiz und Kacheln ----------

describe('Bild der Notiz und Zeichnen', () => {
  it('eine Notiz nur mit Formen ist nicht leer; ihr Bild zeigt den Umriss nachgezogen zwischen Marker und Tinte', () => {
    const b = blattMit([rechteck(300, 200, 200, 100, 0, true)]);
    expect(inhaltsRahmen(b)).not.toBeNull();
    const bild = notizBild(b, { farben: { art: 'schema' } });
    expect(bild?.svg).toContain('stroke:var(--kt-farbe-blau');
    expect(bild?.svg).toContain('fill-opacity:0.18');
    expect(satzBild(blattSchreiben(b), 'Formen')?.art).toBe('svg');
  });

  it('Kacheln zeichnen Formen nach den Markern und vor der Tinte', () => {
    class Pfad {
      constructor(readonly d = '') {}
    }
    vi.stubGlobal('Path2D', Pfad);
    try {
      const werk = new Kachelwerk(() => ({ getContext: () => null }) as unknown as HTMLCanvasElement, 512, 1);
      const marker = strichGestuft({ ...strich('s-m', 200, 200), werkzeug: 'marker', farbe: 'mark-gelb', staerke: 18 });
      const tinte = strich('s-t', 200, 200);
      const f = rechteck(240, 200, 200, 100);
      werk.aendern([strichDaten(tinte), formDaten(f), strichDaten(marker)], []);
      const folge: string[] = [];
      const ctx = {
        setTransform() {}, clearRect() {}, globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 0, lineCap: '', lineJoin: '',
        fill: () => folge.push('fill'), stroke: () => folge.push('stroke'),
      };
      werk.malen(ctx as unknown as CanvasRenderingContext2D, 1, 0, 0);
      expect(folge).toEqual(['fill', 'stroke', 'fill']);
      expect(formRahmen(f).y0).toBeLessThan(150);
      expect(formPfad(f)).toMatch(/^M.*Z$/);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('Formen stehen auf den Stufen der Datei', () => {
    const f = formGestuft(rechteck(100.123456, 50.987654, 33.333333, 12.345678, 359.999));
    if (istOffen(f)) throw new Error('kein Rechteck');
    expect(f.kasten).toEqual({ cx: 100.12, cy: 50.99, breite: 33.33, hoehe: 12.35, drehung: 0 });
  });
});

// ---------- Schreibfläche ----------

describe('Formen auf der Schreibfläche (Zeigerereignisse in jsdom)', () => {
  let el: HTMLDivElement;
  let flaeche: Schreibflaeche;
  let gemeldet: ({ form: Form } | null)[];

  function zeiger(typ: string, art: string, id: number, x: number, y: number): PointerEvent {
    return new PointerEvent(typ, { pointerType: art, pointerId: id, clientX: x, clientY: y, pressure: 0.5, button: 0, buttons: typ === 'pointerup' ? 0 : 1, bubbles: true, cancelable: true, width: 10, height: 10 });
  }

  function weg(art: string, id: number, punkte: Ort[]): void {
    el.dispatchEvent(zeiger('pointerdown', art, id, punkte[0].x, punkte[0].y));
    for (const p of punkte.slice(1)) el.dispatchEvent(zeiger('pointermove', art, id, p.x, p.y));
    el.dispatchEvent(zeiger('pointerup', art, id, punkte.at(-1)?.x ?? 0, punkte.at(-1)?.y ?? 0));
  }

  beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => setTimeout(() => f(0), 0) as unknown as number);
    vi.stubGlobal('cancelAnimationFrame', (n: number) => clearTimeout(n));
    el = document.createElement('div');
    document.body.append(el);
    gemeldet = [];
    flaeche = new Schreibflaeche(el, neuesBlatt(), { werkzeug: 'formen', farbe: 'farbe-blau', staerke: 3.5, radierer: 24, formArt: 'rechteck', fuellung: false },
      { geaendert: () => {}, zustand: () => {}, hinweis: () => {}, form: (w) => gemeldet.push(w) }, { lesen: false, mausZeichnet: false });
  });

  afterEach(() => {
    flaeche.zerstoeren();
    el.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('Werkzeug Formen: aufziehen legt die Form ab und wählt sie, Rückgängig nimmt sie weg', () => {
    weg('pen', 1, strecke({ x: 100, y: 100 }, { x: 300, y: 200 }, 8));
    expect(flaeche.blatt.formen).toHaveLength(1);
    expect(flaeche.blatt.formen[0].art).toBe('rechteck');
    expect(flaeche.formen.gewaehlt?.id).toBe(flaeche.blatt.formen[0].id);
    expect(el.querySelectorAll('.sf-griffe circle')).toHaveLength(5);
    expect(gemeldet.at(-1)?.form.id).toBe(flaeche.blatt.formen[0].id);
    flaeche.rueckgaengig();
    expect(flaeche.blatt.formen).toHaveLength(0);
    expect(gemeldet.at(-1)).toBeNull();
  });

  it('kurz antippen erzeugt keine Form', () => {
    weg('pen', 1, [{ x: 100, y: 100 }, { x: 102, y: 101 }]);
    expect(flaeche.blatt.formen).toHaveLength(0);
  });

  it('Automatisch: absetzen begradigt; Gekritzel bleibt ein Strich', () => {
    flaeche.wahl = { ...flaeche.wahl, formArt: 'auto' };
    weg('pen', 1, kreis(300, 300, 80));
    expect(flaeche.blatt.formen.map((f) => f.art)).toEqual(['ellipse']);
    expect(flaeche.blatt.striche).toHaveLength(0);
    weg('pen', 2, Array.from({ length: 40 }, (_, i) => ({ x: 100 + i * 6, y: 600 + (i % 2 ? 30 : -30) })));
    expect(flaeche.blatt.striche).toHaveLength(1);
  });

  it('Füller: still halten macht aus dem Strich die Form, sie folgt dem liegenden Stift', () => {
    vi.useFakeTimers();
    flaeche.wahl = { ...flaeche.wahl, werkzeug: 'fueller' };
    const punkte = kreis(300, 300, 80);
    el.dispatchEvent(zeiger('pointerdown', 'pen', 1, punkte[0].x, punkte[0].y));
    for (const p of punkte.slice(1)) el.dispatchEvent(zeiger('pointermove', 'pen', 1, p.x, p.y));
    vi.advanceTimersByTime(600);
    el.dispatchEvent(zeiger('pointermove', 'pen', 1, 420, 300));
    el.dispatchEvent(zeiger('pointerup', 'pen', 1, 420, 300));
    expect(flaeche.blatt.striche).toHaveLength(0);
    const f = flaeche.blatt.formen[0];
    if (!f || istOffen(f)) throw new Error('keine Form');
    expect(f.art).toBe('ellipse');
    expect(f.kasten.breite).toBeGreaterThan(200);
  });

  it('Füller ohne "Formen beim Halten" und der Marker bleiben Striche', () => {
    vi.useFakeTimers();
    for (const [werkzeug, halten] of [['fueller', false], ['marker', true]] as const) {
      flaeche.wahl = { ...flaeche.wahl, werkzeug };
      flaeche.formenHalten = halten;
      const punkte = kreis(300, 300, 80);
      el.dispatchEvent(zeiger('pointerdown', 'pen', 1, punkte[0].x, punkte[0].y));
      for (const p of punkte.slice(1)) el.dispatchEvent(zeiger('pointermove', 'pen', 1, p.x, p.y));
      vi.advanceTimersByTime(600);
      el.dispatchEvent(zeiger('pointerup', 'pen', 1, punkte.at(-1)?.x ?? 0, punkte.at(-1)?.y ?? 0));
    }
    expect(flaeche.blatt.formen).toHaveLength(0);
    expect(flaeche.blatt.striche).toHaveLength(2);
  });

  it('Finger tippt eine Form an, zieht sie an einem Griff; jede Änderung ist ein Schritt', async () => {
    weg('pen', 1, strecke({ x: 100, y: 100 }, { x: 300, y: 200 }, 8));
    flaeche.formen.abwaehlen();
    // Gleich nach dem Stift zählt ein Tippen nicht (aufgelegte Hand).
    await new Promise((r) => setTimeout(r, VORGABEN.eingabe.tippenNachStiftMs + 20));
    flaeche.wahl = { ...flaeche.wahl, werkzeug: 'fueller' };
    weg('touch', 5, [{ x: 200, y: 100 }]);
    const alt = flaeche.formen.gewaehlt;
    expect(alt).not.toBeNull();
    weg('touch', 6, strecke({ x: 300, y: 200 }, { x: 360, y: 260 }, 6));
    const neu = flaeche.formen.gewaehlt;
    if (!neu || istOffen(neu) || !alt || istOffen(alt)) throw new Error('keine Form');
    expect(neu.id).toBe(alt.id);
    expect(neu.stand).toBeGreaterThan(0);
    expect(neu.kasten.breite).toBeCloseTo(260, 1);
    expect(flaeche.blatt.striche).toHaveLength(0);
    flaeche.formen.setzen({ farbe: 'farbe-rot', fuellung: true });
    expect(flaeche.formen.gewaehlt?.farbe).toBe('farbe-rot');
    flaeche.formen.duplizieren();
    expect(flaeche.blatt.formen).toHaveLength(2);
    flaeche.formen.loeschen();
    expect(flaeche.blatt.formen).toHaveLength(1);
    // Löschen, Duplizieren, Farbe und Füllung, Zug am Griff: vier Schritte zurück bis zur alten Form.
    for (let i = 0; i < 4; i++) flaeche.rueckgaengig();
    expect(flaeche.blatt.formen.map(ohneStand)).toEqual([alt]);
  });

  it('der Radierer nimmt eine Form ganz, "Nur Marker" lässt sie stehen', () => {
    weg('pen', 1, strecke({ x: 100, y: 100 }, { x: 300, y: 200 }, 8));
    flaeche.wahl = { ...flaeche.wahl, werkzeug: 'radierer', nurMarker: true };
    flaeche.werkzeugGesetzt();
    weg('pen', 2, strecke({ x: 200, y: 80 }, { x: 200, y: 120 }, 4));
    expect(flaeche.blatt.formen).toHaveLength(1);
    flaeche.wahl = { ...flaeche.wahl, nurMarker: false };
    weg('pen', 3, strecke({ x: 200, y: 80 }, { x: 200, y: 120 }, 4));
    expect(flaeche.blatt.formen).toHaveLength(0);
  });

  it('das Lasso erfasst Formen; verschoben behalten sie ihre Kennung', () => {
    weg('pen', 1, strecke({ x: 100, y: 100 }, { x: 300, y: 200 }, 8));
    const alt = flaeche.blatt.formen[0];
    flaeche.wahl = { ...flaeche.wahl, werkzeug: 'lasso' };
    flaeche.werkzeugGesetzt();
    weg('pen', 2, [...zug({ x: 60, y: 60 }, { x: 360, y: 60 }, { x: 360, y: 260 }, { x: 60, y: 260 }, { x: 60, y: 70 })]);
    expect(flaeche.gewaehlteFormen.map((f) => f.id)).toEqual([alt.id]);
    weg('pen', 3, strecke({ x: 200, y: 150 }, { x: 240, y: 190 }, 6));
    const neu = flaeche.blatt.formen[0];
    if (istOffen(neu) || istOffen(alt)) throw new Error('kein Rechteck');
    expect(neu.id).toBe(alt.id);
    expect(neu.kasten.cx).toBeCloseTo(alt.kasten.cx + 40, 6);
    flaeche.auswahlFaerben('farbe-gruen');
    expect(flaeche.blatt.formen[0].farbe).toBe('farbe-gruen');
    flaeche.auswahlLoeschen();
    expect(flaeche.blatt.formen).toHaveLength(0);
  });
});
