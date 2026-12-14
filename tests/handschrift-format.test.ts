/**
 * Format `.handschrift.svg` mit Rundlauf (Lesen und Schreiben ergibt dieselben Striche), Rohdaten aller
 * Kanäle ungedünnt, fremde Elemente bleiben; InkML-Export und -Import mit denselben Kanälen wie die Schriftproben.
 */
import { describe, expect, it } from 'vitest';
import { blattLesen, blattSchreiben, KT_NAMENSRAUM, punkteDekodieren, punkteKodieren } from '../src/handschrift/format/svg';
import { blattAlsInkml, inkmlLesen, traceWerte } from '../src/handschrift/format/inkml';
import { neuesBlatt, strichGestuft, type Blatt, type Punkt, type Strich } from '../src/handschrift/modell';
import { dokumentArt, endung, istHandschrift, istSeitenDatei, ohneEndung } from '../src/kern/pfade';
import { papierAusDatei } from '../src/handschrift/papier/papier';

function punkte(n: number, x0 = 100, y0 = 200): Punkt[] {
  return Array.from({ length: n }, (_, i) => ({
    x: x0 + i * 1.237,
    y: y0 + Math.sin(i / 3) * 7.5,
    t: i * 4.1667,
    druck: 0.2 + (i % 7) / 10,
    azimut: 0.7854 + i / 1000,
    hoehe: 1.1 - i / 2000,
  }));
}

function strich(id: string, n: number, extra: Partial<Strich> = {}): Strich {
  return strichGestuft({ id, werkzeug: 'fueller', farbe: 'farbe-blau', staerke: 3.5, beginn: 1_764_700_000_123, ohneDruck: false, punkte: punkte(n), ...extra });
}

function blattMit(...striche: Strich[]): Blatt {
  const b = neuesBlatt(papierAusDatei({ art: 'kariert', zeilenhoehe: 88 }));
  b.striche = striche;
  return b;
}

function lesen(text: string): Blatt {
  const r = blattLesen(text);
  if (!r.ok) throw new Error(r.grund);
  return r.blatt;
}

describe('Endung .handschrift.svg', () => {
  it('ist eine zweiteilige Endung einer Seite eigener Art', () => {
    expect(istHandschrift('Ordner/Skizze.handschrift.svg')).toBe(true);
    expect(istHandschrift('.handschrift.svg')).toBe(false);
    expect(istHandschrift('bild.svg')).toBe(false);
    expect(endung('a/Skizze.Handschrift.SVG')).toBe('.handschrift.svg');
    expect(ohneEndung('a/Skizze.handschrift.svg')).toBe('Skizze');
    expect(ohneEndung('bild.svg')).toBe('bild');
    expect(istSeitenDatei('Skizze.handschrift.svg')).toBe(true);
    expect(istSeitenDatei('bild.svg')).toBe(false);
    expect(dokumentArt('Skizze.handschrift.svg')).toBe('handschrift');
  });
});

describe('Format .handschrift.svg', () => {
  const b = blattMit(strich('s-1', 120), strich('s-2', 1, { farbe: 'text', staerke: 6, ohneDruck: true }));
  const text = blattSchreiben(b);

  it('ist eine SVG, die überall als Bild erscheint (Umriss gefüllt in der Farbe des Schemas Hell)', () => {
    const dok = new DOMParser().parseFromString(text, 'image/svg+xml');
    expect(dok.getElementsByTagName('parsererror')).toHaveLength(0);
    const svg = dok.documentElement;
    expect(svg.getAttribute('viewBox')).toBe(`0 0 ${b.breite} ${b.hoehe}`);
    const pfade = [...dok.getElementById('tinte')!.children];
    expect(pfade).toHaveLength(2);
    expect(pfade[0].getAttribute('fill')).toBe('#2563eb');
    expect(pfade[0].getAttribute('d')).toMatch(/^M[\d.]+ [\d.]+Q/);
    expect(pfade[0].getAttributeNS(KT_NAMENSRAUM, 'f')).toBe('farbe-blau');
  });

  it('schreibt eine Zeile je Strich und den Kopf mit Papier und Kanälen', () => {
    const zeilen = text.split('\n');
    expect(zeilen.filter((z) => z.startsWith('<path id="s-'))).toHaveLength(2);
    // Ältere Fassungen lesen Art und Zeilenhöhe, die neue liest Vorlage und Werte.
    expect(text).toContain('"papier":{"art":"kariert","zeilenhoehe":88,"vorlage":"kariert","werte":{"abstand":8.14}}');
    expect(text).toContain('"reihe":"X Y T F OA OE"');
  });

  it('Rundlauf: Lesen ergibt dieselben Striche, erneutes Schreiben denselben Text', () => {
    const gelesen = lesen(text);
    expect(gelesen.striche).toEqual(b.striche);
    expect(gelesen.papier).toEqual(b.papier);
    expect([gelesen.breite, gelesen.hoehe]).toEqual([b.breite, b.hoehe]);
    expect(blattSchreiben(gelesen)).toBe(text);
  });

  it('behält alle Rohpunkte ungedünnt mit Zeit, Druck und Neigung', () => {
    const s = lesen(text).striche[0];
    expect(s.punkte).toHaveLength(120);
    expect(s.beginn).toBe(1_764_700_000_123);
    expect(s.punkte[10]).toEqual({ x: 112.37, y: 200 + Number((Math.sin(10 / 3) * 7.5).toFixed(2)), t: 41.7, druck: 0.5, azimut: 0.795, hoehe: 1.095 });
    expect(lesen(text).striche[1].ohneDruck).toBe(true);
  });

  it('kodiert Punkte kompakt als Differenzen und wieder zurück', () => {
    const p = strich('s-x', 3).punkte;
    const kodiert = punkteKodieren(p);
    expect(kodiert.split(';')).toHaveLength(3);
    expect(kodiert.split(';')[1].split(',').map(Number)[0]).toBe(124);
    expect(punkteDekodieren(kodiert)).toEqual(p);
  });

  it('erhält fremde Elemente der Tintengruppe wörtlich', () => {
    const mitFremd = text.replace('<g id="tinte" fill-rule="nonzero">\n', '<g id="tinte" fill-rule="nonzero">\n<circle cx="5" cy="5" r="2" fill="red"/>\n');
    const gelesen = lesen(mitFremd);
    expect(gelesen.fremd).toEqual(['<circle cx="5" cy="5" r="2" fill="red"/>']);
    expect(gelesen.striche).toHaveLength(2);
    expect(blattSchreiben(gelesen)).toBe(mitFremd);
  });

  it('leerer Text ist ein neues Blatt, Unlesbares meldet einen Fehler', () => {
    expect(lesen('').striche).toEqual([]);
    expect(blattLesen('<html><body>x</body></html>').ok).toBe(false);
    expect(blattLesen('<svg').ok).toBe(false);
  });

  it('ein leeres Blatt ergibt eine gültige Datei mit Papier', () => {
    const leer = blattSchreiben(neuesBlatt());
    expect(leer).toContain('kt:papier=""');
    expect(lesen(leer).papier).toEqual(neuesBlatt().papier);
  });
});

describe('InkML', () => {
  const b = blattMit(strich('s-1', 40), strich('s-2', 25, { beginn: 1_764_700_001_000, farbe: 'farbe-rot', staerke: 2.5 }));
  const xml = blattAlsInkml(b, 'Skizze');

  it('Export mit den Kanälen der Schriftproben, Pinsel und Zeitpunkt', () => {
    const dok = new DOMParser().parseFromString(xml, 'application/xml');
    expect(dok.getElementsByTagName('parsererror')).toHaveLength(0);
    expect([...dok.getElementsByTagName('channel')].map((c) => c.getAttribute('name'))).toEqual(['X', 'Y', 'T', 'F', 'OA', 'OE']);
    expect(dok.getElementsByTagName('timestamp')[0].getAttribute('time')).toBe('1764700000123');
    const traces = [...dok.getElementsByTagName('trace')];
    expect(traces.map((t) => t.getAttribute('timeOffset'))).toEqual(['0', '877']);
    expect(dok.getElementsByTagName('brush')).toHaveLength(2);
    expect((traces[0].textContent ?? '').split(',')).toHaveLength(40);
  });

  it('Rundlauf Export und Import ergibt dieselben Striche (neue Kennungen)', () => {
    const r = inkmlLesen(xml, { breite: b.breite, obenAb: 0, jetzt: 0 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const ohneId = (s: Strich) => ({ ...s, id: '' });
    expect(r.striche.map(ohneId)).toEqual(b.striche.map(ohneId));
    expect(new Set(r.striche.map((s) => s.id)).size).toBe(2);
  });

  it('liest fremde InkML: Kanäle in anderer Reihenfolge, Differenzen, Druck mit max, Grad, ohne Einheit eingepasst', () => {
    const fremd = `<?xml version="1.0"?>
<ink xmlns="http://www.w3.org/2003/InkML">
  <definitions><context xml:id="c"><inkSource><traceFormat>
    <channel name="Y" type="decimal"/><channel name="X" type="decimal"/><channel name="F" type="integer" max="1023"/><channel name="OE" type="decimal" units="deg"/>
  </traceFormat></inkSource></context></definitions>
  <trace contextRef="#c">10 0 512 90, '2 '5 '0 '0, 3 4 0 0</trace>
  <trace contextRef="#c">0 100 1023 45, 0 110 1023 45</trace>
</ink>`;
    const r = inkmlLesen(fremd, { breite: 800, obenAb: 50, jetzt: 1000 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.striche).toHaveLength(2);
    const [a, z] = r.striche;
    expect(a.punkte).toHaveLength(3);
    expect(a.punkte[0].druck).toBeCloseTo(0.5, 2);
    expect(a.punkte[0].hoehe).toBeCloseTo(Math.PI / 2, 3);
    // X von 0 bis 110 auf 800 - 2 * 48 Blattpixel gebracht, oben bei 50.
    expect(Math.min(...r.striche.flatMap((s) => s.punkte.map((p) => p.x)))).toBeCloseTo(48, 1);
    expect(Math.max(...z.punkte.map((p) => p.x))).toBeCloseTo(752, 1);
    expect(Math.min(...r.striche.flatMap((s) => s.punkte.map((p) => p.y)))).toBeCloseTo(50, 1);
    expect(a.beginn).toBe(1000);
  });

  it('zerlegt Werte mit Vorsätzen nach InkML', () => {
    expect(traceWerte(`1 1, '1 '2, "0 "0, !5 *`, 2)).toEqual([[1, 1], [2, 3], [3, 5], [5, 7]]);
  });

  it('meldet Dateien ohne InkML und ohne Striche', () => {
    expect(inkmlLesen('<svg/>', { breite: 800, obenAb: 0, jetzt: 0 })).toEqual({ ok: false, grund: 'kein_inkml' });
    expect(inkmlLesen('<ink xmlns="http://www.w3.org/2003/InkML"/>', { breite: 800, obenAb: 0, jetzt: 0 })).toEqual({ ok: false, grund: 'keine_striche' });
  });
});

describe('Gegenprüfung: nichts geht verloren, nichts wird eingeschleust', () => {
  it('Rundlauf über zehntausende Punkte ohne Rundungsdrift (Differenzen ganzzahlig)', () => {
    let zufall = 7;
    const naechste = () => ((zufall = (zufall * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    const roh: Punkt[] = [];
    let x = 400, y = 300, t = 0;
    for (let i = 0; i < 30000; i++) {
      x += (naechste() - 0.5) * 3.33333;
      y += (naechste() - 0.5) * 3.33333;
      t += 4.16667 + naechste();
      roh.push({ x, y, t, druck: naechste(), azimut: naechste() * 6.283, hoehe: naechste() * 1.5708 });
    }
    const s = strichGestuft({ id: 's-lang', werkzeug: 'fueller', farbe: 'text', staerke: 3.5, beginn: 1_764_700_000_000, ohneDruck: false, punkte: roh });
    const b = blattMit(s);
    const text = blattSchreiben(b);
    const gelesen = lesen(text);
    expect(gelesen.striche[0].punkte).toEqual(s.punkte);
    // Der letzte Punkt liegt höchstens eine halbe Stufe neben dem Rohwert: keine Drift über die Kette der Differenzen.
    const letzter = gelesen.striche[0].punkte.at(-1)!;
    expect(Math.abs(letzter.x - roh.at(-1)!.x)).toBeLessThanOrEqual(0.005 + 1e-9);
    expect(Math.abs(letzter.t - roh.at(-1)!.t)).toBeLessThanOrEqual(0.05 + 1e-9);
    expect(blattSchreiben(gelesen)).toBe(text);
  });

  it('erhält Elemente außerhalb der Tintengruppe (Ebene eines anderen Programms, Text, Bild) an ihrer Seite der Tinte', () => {
    const b = blattMit(strich('s-1', 5));
    const text = blattSchreiben(b)
      .replace('<g id="tinte"', '<g xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" inkscape:label="Ebene 1" id="ebene"><text x="10" y="20">Hallo</text></g>\n<g id="tinte"')
      .replace('</g>\n</svg>', '</g>\n<rect x="1" y="2" width="3" height="4" fill="#f00"/>\n</svg>');
    const gelesen = lesen(text);
    expect(gelesen.aussen.vor).toHaveLength(1);
    expect(gelesen.aussen.vor[0]).toContain('inkscape:label="Ebene 1"');
    expect(gelesen.aussen.vor[0]).toContain('Hallo');
    expect(gelesen.aussen.nach).toEqual(['<rect x="1" y="2" width="3" height="4" fill="#f00"/>']);
    gelesen.striche.push(strich('s-2', 4));
    const neu = blattSchreiben(gelesen);
    expect(neu).toContain('Hallo');
    expect(neu.indexOf('id="ebene"')).toBeLessThan(neu.indexOf('<g id="tinte"'));
    expect(neu.indexOf('<rect x="1" y="2"')).toBeGreaterThan(neu.indexOf('id="s-2"'));
    expect(new DOMParser().parseFromString(neu, 'image/svg+xml').getElementsByTagName('parsererror')).toHaveLength(0);
    // Eigene Teile (Titel, Kopf, Papier) stehen nur einmal in der Datei.
    expect(neu.match(/<title>/g)).toHaveLength(1);
    expect(neu.match(/<kt:kopf>/g)).toHaveLength(1);
    expect(neu.match(/kt:papier=""/g)).toHaveLength(2);
    expect(blattSchreiben(lesen(neu))).toBe(neu);
  });

  it('eine fremde SVG ohne Tintengruppe behält ihren Inhalt, wenn darauf geschrieben wird', () => {
    const fremd = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480"><circle cx="50" cy="50" r="40" fill="green"/><path d="M0 0L10 10"/></svg>';
    const b = lesen(fremd);
    expect(b.breite).toBe(640);
    b.striche.push(strich('s-1', 3));
    const neu = blattSchreiben(b);
    expect(neu).toContain('<circle cx="50" cy="50" r="40" fill="green"/>');
    expect(neu).toContain('<path d="M0 0L10 10"/>');
  });

  it('Farbnamen aus der Datei gelangen nie als CSS in die Ansicht, Namen wie constructor nie als Wert in die Datei', () => {
    const b = blattMit(strich('s-1', 3));
    const text = blattSchreiben(b).replace('kt:f="farbe-blau"', 'kt:f="text);cursor:url(https://example.invalid/x.png);x:("');
    expect(lesen(text).striche[0].farbe).toBe('text');
    const unbekannt = blattSchreiben(b).replace('kt:f="farbe-blau"', 'kt:f="farbe-gold"');
    expect(lesen(unbekannt).striche[0].farbe).toBe('farbe-gold');
    for (const name of ['constructor', '__proto__', 'toString']) {
      expect(blattSchreiben(blattMit(strich('s-1', 3, { farbe: name })))).toContain('fill="#1d1f23"');
    }
  });

  it('Angaben des Kopfs werden begrenzt: kein riesiges Blatt, kein winziges Muster', () => {
    const b = blattMit();
    const text = blattSchreiben(b).replace(/<kt:kopf>[^<]*<\/kt:kopf>/, '<kt:kopf>{"fassung":1,"breite":1e9,"hoehe":1e12,"papier":{"art":"kariert","zeilenhoehe":0.0001}}</kt:kopf>');
    const gelesen = lesen(text);
    expect(gelesen.breite).toBe(4000);
    expect(gelesen.hoehe).toBe(1_000_000);
    expect(gelesen.papier.werte.abstand).toBe(3);
  });

  it('das Blatt reicht nach dem Lesen bis unter den untersten Strich (Höhe eines anderen Geräts)', () => {
    const tief = strichGestuft({ id: 's-tief', werkzeug: 'fueller', farbe: 'text', staerke: 3.5, beginn: 1, ohneDruck: false,
      punkte: [{ x: 100, y: 1900, t: 0, druck: 0.5, azimut: 0, hoehe: 1.5 }, { x: 120, y: 1950, t: 10, druck: 0.5, azimut: 0, hoehe: 1.5 }] });
    const b = blattMit(tief);
    b.hoehe = 1200;
    const gelesen = lesen(blattSchreiben(b));
    expect(gelesen.hoehe).toBeGreaterThan(1950);
    // Eine stimmige Datei behält ihre Höhe.
    const stimmig = blattMit(strich('s-1', 5));
    expect(lesen(blattSchreiben(stimmig)).hoehe).toBe(stimmig.hoehe);
  });

  // Lesen und Schreiben je ein Test: Zusammen brauchten sie im vollen Lauf bis 3,5 s bei einer Frist von 5 s.
  it('InkML mit sehr vielen Punkten lässt sich lesen (kein Überlauf beim Rahmen)', () => {
    const viele = Array.from({ length: 300_000 }, (_, i) => `${(i % 500) + 0.5} ${Math.floor(i / 500)}`).join(', ');
    const xml = `<ink xmlns="http://www.w3.org/2003/InkML"><trace>${viele}</trace></ink>`;
    const r = inkmlLesen(xml, { breite: 800, obenAb: 96, jetzt: 0 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.striche[0].punkte).toHaveLength(300_000);
  });

  it('InkML mit sehr vielen Punkten lässt sich schreiben', () => {
    // Dieselben Punkte, wie sie das Lesen oben ergibt: ohne Druck, Zeit und Neigung.
    const viele = Array.from({ length: 300_000 }, (_, i): Punkt => ({ x: (i % 500) + 0.5, y: Math.floor(i / 500), t: 0, druck: 0.5, azimut: 0, hoehe: Math.PI / 2 }));
    expect(blattAlsInkml(blattMit({ ...strich('s-viele', 0), punkte: viele }), 'gross').length).toBeGreaterThan(300_000);
  });

  it('InkML mit externer Entität lädt nichts nach und liefert ihren Inhalt nie', () => {
    const xml = `<?xml version="1.0"?><!DOCTYPE ink [<!ENTITY x SYSTEM "file:///etc/passwd">]><ink xmlns="http://www.w3.org/2003/InkML"><trace>&x; 1 1, 2 2</trace></ink>`;
    const r = inkmlLesen(xml, { breite: 800, obenAb: 0, jetzt: 0 });
    if (r.ok) expect(JSON.stringify(r.striche)).not.toContain('root');
  });
});
