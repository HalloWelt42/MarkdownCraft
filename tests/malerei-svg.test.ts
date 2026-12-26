/** SVG lesen und schreiben, Kurven und Texte der Konstruktion. */
import { describe, expect, it } from 'vitest';
import { alsKurve, rahmenVon } from '../src/malerei/konstruktion/geometrie';
import { flach, glattDurch, istGlatt, knotenDazu, knotenGlatt, knotenWeg, pfadLesen, pfadSchreiben } from '../src/malerei/konstruktion/kurve';
import { formgriffe, griffSetzen } from '../src/malerei/konstruktion/masse';
import { gestaltet, objekteLesen, objekteSchreiben, type Kurve, type Objekt, type Rechteck, type Schrifttext } from '../src/malerei/konstruktion/modell';
import { textBild, textSetzen } from '../src/malerei/konstruktion/schrift';
import { farbeLesen } from '../src/malerei/svg/farben';
import { svgLesen } from '../src/malerei/svg/lesen';
import { svgSchreiben } from '../src/malerei/svg/schreiben';

const huelle = (innen: string, kopf = 'viewBox="0 0 100 80"'): string => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" ${kopf}>${innen}</svg>`;
const lesen = (innen: string, kopf?: string) => {
  const s = svgLesen(huelle(innen, kopf));
  if (!s) throw new Error('unlesbar');
  return s;
};
const einzeln = (l: readonly Objekt[]): Objekt[] => l.flatMap((o) => ('kinder' in o ? einzeln(o.kinder) : [o]));
const erstes = (innen: string): Objekt => einzeln(lesen(innen).objekte)[0];
const rahmen = (o: Objekt): number[] => {
  const r = rahmenVon([o]);
  return r ? [r.x, r.y, r.b, r.h].map((n) => Math.round(n * 10) / 10) : [];
};
const zutaten = { text: (px: number) => String(px), bild: () => undefined };

describe('Pfade', () => {
  it('versteht alle Befehle, auch knapp geschrieben', () => {
    const [a] = pfadLesen('M10 10h20v20H10z');
    expect(a.zu).toBe(true);
    expect(a.knoten.map((k) => [k.x, k.y])).toEqual([[10, 10], [30, 10], [30, 30], [10, 30]]);
    expect(pfadLesen('m1-2.5.5')[0]).toBeUndefined();
    expect(pfadLesen('M0 0L1-2.5.5-3')[0].knoten.map((k) => [k.x, k.y])).toEqual([[0, 0], [1, -2.5], [0.5, -3]]);
    expect(pfadLesen('M0 0 10 0 10 10')[0].knoten).toHaveLength(3);
    expect(pfadLesen('M0 0C0 10 10 10 10 0S20-10 20 0')[0].knoten[1]).toMatchObject({ ein: { x: 10, y: 10 }, aus: { x: 10, y: -10 } });
  });
  it('macht aus Bögen Kurven, die auf dem Kreis liegen', () => {
    const [b] = pfadLesen('M0 0A10 10 0 0 1 20 0');
    for (const p of flach(b)) expect(Math.hypot(p.x - 10, p.y)).toBeCloseTo(10, 1);
    expect(pfadLesen('M0 0a10 10 0 0120 0')[0].knoten.at(-1)).toMatchObject({ x: 20 });
  });
  it('kommt beim Schreiben und Lesen gleich zurück', () => {
    const d = 'M0 0C0 10 10 10 10 0S20-10 20 0zM40 40L50 50';
    const t = pfadLesen(d);
    expect(pfadLesen(pfadSchreiben(t))).toEqual(t);
  });
});

describe('Knoten', () => {
  const form = (t: ReturnType<typeof flach>): number[] => {
    const [x, y] = [t.map((p) => p.x), t.map((p) => p.y)];
    return [Math.min(...x), Math.max(...x), Math.min(...y), Math.max(...y)];
  };
  it('kommen dazu, ohne dass sich die Form ändert', () => {
    const t = pfadLesen('M0 0C0 40 60 40 60 0');
    const mehr = knotenDazu(t, 0);
    expect(mehr[0].knoten).toHaveLength(3);
    form(flach(mehr[0])).forEach((n, i) => expect(n).toBeCloseTo(form(flach(t[0]))[i], 1));
  });
  it('verschwinden samt Teilpfad, wenn nichts übrig bleibt', () => {
    expect(knotenWeg(pfadLesen('M0 0L10 0'), 1)).toEqual([]);
    expect(knotenWeg(pfadLesen('M0 0L10 0L10 10'), 1)[0].knoten).toHaveLength(2);
  });
  it('werden glatt und wieder zur Ecke', () => {
    const rund = knotenGlatt(pfadLesen('M0 0L10 10L20 0'), 1, true);
    expect(istGlatt(rund[0].knoten[1])).toBe(true);
    expect(knotenGlatt(rund, 1, false)[0].knoten[1].ein).toBeUndefined();
  });
  it('nehmen beim Ziehen eines Griffs den gegenüberliegenden mit', () => {
    const o = { id: 'k', art: 'kurve', farbe: '#000000', staerke: 2, strich: 'voll', fuellung: null, teile: [glattDurch([{ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 20, y: 0 }], false)], voll: false } as Kurve;
    expect(formgriffe(o, 10, 1).filter((g) => g.art === 'ein' || g.art === 'aus')).toHaveLength(2);
    const gezogen = griffSetzen(o, { nr: 1, art: 'aus' }, { x: 10, y: 20 }) as Kurve;
    expect(gezogen.teile[0].knoten[1].ein?.x).toBeCloseTo(10);
    expect(gezogen.teile[0].knoten[1].ein?.y).toBeLessThan(10);
    expect((griffSetzen(o, { nr: 1, art: 'aus' }, { x: 10, y: 20 }, false, true) as Kurve).teile[0].knoten[1].ein).toEqual(o.teile[0].knoten[1].ein);
  });
  it('entstehen aus einer Form, ohne dass sie sich bewegt', () => {
    const r: Rechteck = { id: 'r', art: 'rechteck', x: 50, y: 40, b: 60, h: 20, w: 30, rundung: 5, farbe: '#112233', staerke: 2, strich: 'voll', fuellung: '#445566' };
    const k = alsKurve(r) as Kurve;
    expect(k).toMatchObject({ id: 'r', art: 'kurve', fuellung: '#445566' });
    rahmen(k).forEach((n, i) => expect(Math.abs(n - rahmen(r)[i])).toBeLessThan(0.3));
  });
});

describe('SVG lesen', () => {
  it('kennt Farben in allen Schreibweisen', () => {
    expect(farbeLesen('RebeccaPurple')?.farbe).toBe('#663399');
    expect(farbeLesen('#f80')?.farbe).toBe('#ff8800');
    expect(farbeLesen('rgb(255 0 0 / 50%)')).toMatchObject({ farbe: '#ff0000', deckung: 0.5 });
    expect(farbeLesen('hsl(120, 100%, 50%)')?.farbe).toBe('#00ff00');
    expect(farbeLesen('quatsch')).toBeNull();
  });
  it('nimmt Maße aus Breite, Höhe und Sichtfeld', () => {
    expect(lesen('<path d="M0 0h1"/>')).toMatchObject({ breite: 100, hoehe: 80 });
    const s = lesen('<rect x="10" y="10" width="10" height="10"/>', 'width="200" height="160" viewBox="0 0 100 80"');
    expect(s).toMatchObject({ breite: 200, hoehe: 160 });
    expect(rahmen(einzeln(s.objekte)[0])).toEqual([20, 20, 20, 20]);
  });
  it('vererbt Stile und achtet den Vorrang von Regel und style', () => {
    const l = einzeln(lesen('<style>.a{fill:#00ff00} #x{fill:blue}</style><g fill="red" stroke="black"><path d="M0 0h9v9z"/><path class="a" fill="red" d="M0 0h9v9z"/><path id="x" class="a" style="fill:#123456" d="M0 0h9v9z"/></g>').objekte);
    expect(l.map((o) => o.fuellung)).toEqual(['#ff0000', '#00ff00', '#123456']);
    expect(l.every((o) => o.farbe === '#000000')).toBe(true);
  });
  it('rechnet verschachtelte Verwandlungen zusammen', () => {
    expect(rahmen(erstes('<g transform="translate(10 20) scale(2)"><rect width="10" height="5" transform="translate(1,1)"/></g>'))).toEqual([12, 22, 20, 10]);
    const [x, y, b, h] = rahmen(erstes('<rect width="10" height="20" transform="rotate(90)"/>'));
    expect([x, y, b, h].map((n) => Math.round(n) + 0)).toEqual([-20, 0, 20, 10]);
  });
  it('übernimmt Verläufe mit geerbten Stufen', () => {
    const o = erstes('<defs><linearGradient id="a"><stop offset="0" stop-color="red"/><stop offset="100%" stop-color="blue" stop-opacity=".5"/></linearGradient><linearGradient id="b" xlink:href="#a" x1="0" x2="1"/></defs><rect x="10" width="40" height="20" fill="url(#b)"/>');
    expect(o.verlauf?.stufen).toEqual([{ t: 0, farbe: '#ff0000', deckung: 1 }, { t: 1, farbe: '#0000ff', deckung: 0.5 }]);
    const m = o.verlauf?.m ?? [];
    expect([m[4], (m[0] ?? 0) + (m[4] ?? 0)]).toEqual([10, 50]);
  });
  it('setzt Verweise ein und beschneidet', () => {
    const s = lesen('<defs><circle id="k" r="5"/><clipPath id="c"><rect width="50" height="50"/></clipPath></defs><use href="#k" x="20" y="20"/><g clip-path="url(#c)"><path d="M0 0h90v90z"/></g>');
    expect(rahmen(einzeln(s.objekte)[0])).toEqual([15, 15, 10, 10]);
    expect(JSON.stringify(s.objekte)).toContain('"ausschnitt"');
    expect(rahmen(s.objekte[1])[2]).toBeLessThanOrEqual(90);
  });
  it('liest Text und nennt fehlende Schriften', () => {
    const s = svgLesen(huelle('<text x="10" y="30" font-family="Merriweather" font-size="12" font-weight="700">Hallo</text><text y="50" font-family="Gibtsnicht">x</text>'), { schrift: (n) => (n === 'Merriweather' ? 'merriweather' : null) });
    const [a] = einzeln(s?.objekte ?? []);
    expect(a).toMatchObject({ art: 'text', inhalt: 'Hallo', schrift: 'merriweather', groesse: 12, fett: true });
    expect([...(s?.schriften ?? [])]).toEqual(['Gibtsnicht']);
    expect(s?.hinweise.has('schrift')).toBe(true);
  });
  it('lädt nichts aus dem Netz, führt nichts aus und sagt, was fehlt', () => {
    const s = lesen('<script>throw 1</script><image href="https://example.org/a.png" width="10" height="10"/><rect width="5" height="5" filter="url(#f)" onclick="x()"/><foreignObject width="9" height="9"/>');
    expect(einzeln(s.objekte).some((o) => o.art === 'bild')).toBe(false);
    expect([...s.hinweise].sort()).toEqual(['einbettung', 'filter', 'fremdbild']);
  });
  it('lässt Unsichtbares weg und stolpert nicht über Schleifen', () => {
    expect(einzeln(lesen('<rect width="5" height="5" display="none"/><rect width="5" height="5"/>').objekte)).toHaveLength(1);
    expect(() => lesen('<g id="a"><use href="#a"/><rect width="5" height="5"/></g>')).not.toThrow();
    expect(svgLesen('kein svg')).toBeNull();
    expect(svgLesen('<html></html>')).toBeNull();
  });
});

describe('Hin und zurück', () => {
  const quelle = '<defs><radialGradient id="r"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#112233"/></radialGradient><clipPath id="c"><circle cx="30" cy="30" r="20"/></clipPath></defs><path d="M10 10C20 0 40 0 50 10S80 40 90 10z" fill="url(#r)" stroke="#aa0000" stroke-width="3" stroke-dasharray="4 2" stroke-linejoin="round"/><g clip-path="url(#c)" opacity=".5"><rect width="60" height="60" fill="#00aa00"/></g><text x="10" y="60" font-size="10">A &lt; B</text>';
  it('behält ein SVG seine Formen, Farben und Verläufe', () => {
    const a = lesen(quelle);
    const b = svgLesen(svgSchreiben([{ name: 'E', deckkraft: 1, objekte: a.objekte }], 100, 80, zutaten));
    const [x, y] = [einzeln(a.objekte), einzeln(b?.objekte ?? [])];
    expect(y.map((o) => o.fuellung)).toEqual(x.map((o) => o.fuellung));
    y.forEach((o, i) => rahmen(o).forEach((n, j) => expect(Math.abs(n - rahmen(x[i])[j])).toBeLessThan(1.5)));
    expect(y[0]).toMatchObject({ farbe: '#aa0000', staerke: 3, ecke: 'rund' });
    expect(y[0].verlauf?.art).toBe('radial');
    expect(y.at(-1)).toMatchObject({ art: 'text', inhalt: 'A < B' });
  });
  it('steht alles auch in der Datei des Bilds', () => {
    const { objekte } = lesen(quelle);
    const roh = JSON.parse(JSON.stringify(objekteSchreiben(objekte)));
    const wieder = objekteLesen(roh);
    expect(einzeln(wieder).map((o) => o.art)).toEqual(einzeln(objekte).map((o) => o.art));
    expect(JSON.parse(JSON.stringify(objekteSchreiben(wieder)))).toEqual(roh);
  });
  it('kommt Gemaltes als Bild mit, der Name gefahrlos', () => {
    expect(svgSchreiben([], 2048, 1536, { ...zutaten, dpi: 254 })).toContain('viewBox="0 0 2048 1536" width="204.8mm" height="153.6mm"');
    const s = svgSchreiben([{ name: '"><script>', deckkraft: 1, bild: 'data:image/png;base64,AAAA', mischung: 'multiply' }], 10, 10, { ...zutaten, hintergrund: '#ffffff' });
    const d = new DOMParser().parseFromString(s, 'image/svg+xml');
    expect(d.querySelector('parsererror, script')).toBeNull();
    expect(d.querySelectorAll('image')).toHaveLength(1);
  });
});

describe('Aussehen und Text', () => {
  it('löst mit einer neuen Farbe den Verlauf ab', () => {
    const o = erstes('<defs><linearGradient id="a"><stop stop-color="red"/><stop offset="1" stop-color="blue"/></linearGradient></defs><rect width="9" height="9" fill="url(#a)"/>');
    expect(gestaltet(o, { fuellung: '#010203' })).not.toHaveProperty('verlauf');
    expect(gestaltet(o, { deckung: 0.5 })).toHaveProperty('verlauf');
    expect(gestaltet({ ...o, deckung: 0.5 }, { deckung: undefined })).not.toHaveProperty('deckung');
  });
  it('hält beim Ändern des Texts die Kante, an der er steht', () => {
    const t = erstes('<text x="20" y="40" font-size="10">abc</text>') as Schrifttext;
    const lang = textSetzen(t, { inhalt: 'abcdefghij' });
    expect(lang.b).toBeGreaterThan(t.b);
    expect(lang.x - lang.b / 2).toBeCloseTo(t.x - t.b / 2, 3);
  });
  it('bleibt beim Vergrößern auf der Grundlinie stehen, weitere Zeilen kommen darunter', () => {
    const t = erstes('<text x="20" y="40" font-size="10">abc</text>') as Schrifttext;
    const grundlinie = (x: Schrifttext): number => x.y + textBild(x).grund;
    expect(grundlinie(textSetzen(t, { groesse: 40 }))).toBeCloseTo(grundlinie(t), 3);
    expect(grundlinie(textSetzen(t, { inhalt: 'abc\ndef' }))).toBeCloseTo(grundlinie(t), 3);
  });
});
