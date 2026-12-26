/** Gruppen, Verzerren, Auswahl versetzen, Leinwand umbauen und eigene Pinselspitzen. */
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { maskenUmfang, versetzt } from '../src/malerei/auswahl';
import { oraSchreiben } from '../src/malerei/format/ora';
import { pinselAusDatei, pinselSchreiben } from '../src/malerei/format/pinseldatei';
import { aufEbene, ausGruppe, blockTauschen, deckendUeber, gruppeNeu, gruppenSammeln, inGruppe, istSichtbar, konstruktionUeber } from '../src/malerei/gruppen';
import { angabenWenden, bildLesen, bildNeu, bildSchreiben, bildZusammenfuehren, ebeneNeu, type Bild } from '../src/malerei/modell';
import { pinselAus, pinselLesen } from '../src/malerei/pinsel/modell';
import { deckungAus, EIGENE_SPITZE, spitzeAus, spitzeBytes } from '../src/malerei/pinsel/spitze';
import { brauchbar, eckenMatrix, eckenVon, eckenZiehen, lageMatrix, lageVon, type Ecken } from '../src/malerei/verwandeln';

/** Schreibweise "x a:g b:g y": Kennung und Gruppe, von unten nach oben. */
const stapel = (t: string) => t.split(' ').map((w) => ({ id: w.split(':')[0], gruppe: w.split(':')[1] ?? null }));
const text = (e: readonly { id: string; gruppe: string | null }[]) => e.map((x) => (x.gruppe ? `${x.id}:${x.gruppe}` : x.id)).join(' ');

function mitGruppe(): Bild {
  const b = bildNeu('unten');
  const g = gruppeNeu('Figur');
  b.gruppen = [g];
  b.ebenen.push({ ...ebeneNeu('Linie'), gruppe: g.id }, { ...ebeneNeu('Farbe'), gruppe: g.id }, ebeneNeu('oben'));
  return b;
}

describe('Ebenengruppen', () => {
  it('hält die Ebenen einer Gruppe beieinander', () => {
    const da = stapel('x a:g b:g y');
    expect(gruppenSammeln(da)).toBe(da);
    expect(text(gruppenSammeln(stapel('a:g x b:g y')))).toBe('x a:g b:g y');
  });

  it('ordnet hinein, hinaus und als Block um', () => {
    const da = stapel('x a:g b:g y');
    expect(text(aufEbene(da, 'x', 'a'))).toBe('a:g x:g b:g y');
    expect(text(aufEbene(da, 'b', 'y'))).toBe('x a:g y b');
    expect(text(inGruppe(da, 'x', 'g'))).toBe('a:g b:g x:g y');
    expect(text(ausGruppe(da, 'a'))).toBe('x b:g a y');
    expect(text(blockTauschen(da, (e) => e.gruppe === 'g', (e) => e.id === 'y'))).toBe('x y a:g b:g');
    expect(text(blockTauschen(da, (e) => e.id === 'y', (e) => e.gruppe === 'g'))).toBe('x y a:g b:g');
  });

  it('blendet mit der Gruppe alle ihre Ebenen aus', () => {
    const b = mitGruppe();
    b.gruppen[0].sichtbar = false;
    expect(b.ebenen.map((e) => istSichtbar(b, e))).toEqual([true, false, false, true]);
  });

  it('steht im Dateiformat; leere Gruppen und fremde Kennungen fallen weg', () => {
    const b = mitGruppe();
    expect(bildLesen(bildSchreiben(b))).toEqual(b);
    expect(bildSchreiben(bildNeu('a'))).not.toContain('grupp');
    const roh = JSON.parse(bildSchreiben(b));
    roh.gruppen = [{ id: 'andere', name: 'leer' }];
    expect(bildLesen(JSON.stringify(roh))).toMatchObject({ gruppen: [], ebenen: [{}, { gruppe: null }, { gruppe: null }, {}] });
  });

  it('nimmt Gruppieren und Auflösen zurück und führt zwei Geräte zusammen', () => {
    const b = mitGruppe();
    const ohne = { ...b, ebenen: b.ebenen.map((e) => ({ ...e, gruppe: null })) };
    expect(angabenWenden(ohne, ohne, b).ebenen.map((e) => e.gruppe)).toEqual(b.ebenen.map((e) => e.gruppe));
    expect(angabenWenden(b, b, ohne).ebenen.every((e) => e.gruppe === null)).toBe(true);
    const [eigen, fremd] = [structuredClone(b), structuredClone(b)];
    eigen.gruppen[0].name = 'Kopf';
    fremd.gruppen[0].sichtbar = false;
    fremd.ebenen[3].gruppe = b.gruppen[0].id;
    const z = bildLesen(bildZusammenfuehren(bildSchreiben(b), bildSchreiben(eigen), bildSchreiben(fremd)) ?? '');
    expect(z?.gruppen).toEqual([{ ...b.gruppen[0], name: 'Kopf', sichtbar: false }]);
    expect(z?.ebenen.filter((e) => e.gruppe)).toHaveLength(3);
  });

  it('schreibt sie als Stapel ins Austauschformat', () => {
    const xml = strFromU8(unzipSync(oraSchreiben(mitGruppe(), new Map(), new Uint8Array([1]), new Uint8Array([1]), 'Grund'))['stack.xml']);
    const teile = [...xml.matchAll(/<stack name="(\w+)"|<layer name="(\w+)"|(<\/stack>)/g)].map((m) => m[1] ?? m[2] ?? '/');
    expect(teile).toEqual(['oben', 'Figur', 'Farbe', 'Linie', '/', 'unten', 'Grund', '/']);
  });
});

describe('Konstruktion und gefüllte Ebenen', () => {
  const bild = (aktiv: string): Bild => {
    const b = bildNeu('unten');
    b.ebenen = [
      { ...ebeneNeu('Skizze'), id: 'skizze' }, { ...ebeneNeu('Konstruktion'), id: 'figuren', zeichnung: [] },
      { ...ebeneNeu('Hintergrund'), id: 'flaeche' }, { ...ebeneNeu('Lasur'), id: 'lasur', deckkraft: 0.4 },
    ];
    return { ...b, aktiv };
  };
  it('nimmt für neue Figuren keine Konstruktion, die unter der gewählten Ebene liegt', () => {
    expect(konstruktionUeber(bild('skizze'))?.id).toBe('figuren');
    expect(konstruktionUeber(bild('flaeche'))).toBeUndefined();
  });
  it('kennt die Ebenen, die eine Konstruktion verstecken können', () => {
    expect(deckendUeber(bild('figuren')).map((e) => e.id)).toEqual(['flaeche']);
    expect(deckendUeber(bild('lasur'))).toEqual([]);
  });
});

describe('Verzerren', () => {
  const u = { x: 10, y: 20, b: 100, h: 50 };
  const ab = (m: number[], x: number, y: number) => {
    const w = m[2] * x + m[5] * y + m[8];
    return { x: (m[0] * x + m[3] * y + m[6]) / w, y: (m[1] * x + m[4] * y + m[7]) / w };
  };

  it('bringt jede Ecke genau an ihren Ort', () => {
    const e: Ecken = [{ x: 30, y: 25 }, { x: 90, y: 20 }, { x: 140, y: 90 }, { x: 0, y: 70 }];
    const m = eckenMatrix(u, e);
    [[10, 20], [110, 20], [110, 70], [10, 70]].forEach(([x, y], i) => {
      expect(ab(m, x, y).x).toBeCloseTo(e[i].x, 6);
      expect(ab(m, x, y).y).toBeCloseTo(e[i].y, 6);
    });
  });

  it('ist ohne gezogene Ecke dasselbe wie Verschieben und Drehen', () => {
    const l = { ...lageVon(u), x: 200, sx: 2, drehung: 0.4 };
    const [a, b] = [ab(eckenMatrix(u, eckenVon(u, l)), 33, 41), ab(lageMatrix(u, l), 33, 41)];
    expect(a.x).toBeCloseTo(b.x, 6);
    expect(a.y).toBeCloseTo(b.y, 6);
  });

  it('lehnt ein überschlagenes Viereck ab', () => {
    const e = eckenVon(u, lageVon(u));
    expect(brauchbar(e)).toBe(true);
    expect(eckenZiehen(e, 'nw', { x: 10, y: 20 }, { x: 300, y: 200 })).toBeNull();
    expect(eckenZiehen(e, 'n', { x: 60, y: 20 }, { x: 80, y: 20 })?.map((p) => p.x)).toEqual([30, 130, 110, 10]);
  });
});

describe('Auswahl', () => {
  it('erweitert und verkleinert um ganze Pixel', () => {
    const n = 40;
    const m = new Uint8Array(n * n);
    for (let y = 15; y < 25; y++) m.fill(255, y * n + 15, y * n + 25);
    expect(maskenUmfang(m, n, n)).toEqual({ x: 15, y: 15, b: 10, h: 10 });
    expect(maskenUmfang(versetzt(m, n, n, 4), n, n)).toEqual({ x: 11, y: 11, b: 18, h: 18 });
    expect(maskenUmfang(versetzt(m, n, n, -3), n, n)).toEqual({ x: 18, y: 18, b: 4, h: 4 });
    expect(maskenUmfang(versetzt(m, n, n, -8), n, n)).toBeNull();
  });
});

describe('Eigene Pinselspitze', () => {
  const { seite, rand } = EIGENE_SPITZE;

  it('setzt den Ausschnitt mittig ins Quadrat und lässt den Rand frei', () => {
    const d = new Uint8Array(200 * 100).fill(255);
    const s = spitzeBytes(spitzeAus(d, 200, { x: 0, y: 0, b: 200, h: 100 }));
    const an = (x: number, y: number) => s[y * seite + x];
    expect(s).toHaveLength(seite * seite);
    expect(an(seite / 2, seite / 2)).toBe(255);
    expect(an(seite / 2, seite / 8)).toBe(0);
    for (let i = 0; i < seite; i++) expect([an(i, 0), an(0, i), an(seite - 1, i), an(rand - 1, i)]).toEqual([0, 0, 0, 0]);
  });

  it('nimmt Durchsichtiges als frei, sonst Helles', () => {
    expect([...deckungAus(new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255]))]).toEqual([255, 0]);
    expect([...deckungAus(new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 0]))]).toEqual([255, 0]);
  });

  it('reist in der Pinseldatei mit, Unbrauchbares wird rund', () => {
    const bild = spitzeAus(new Uint8Array(100).fill(200), 10, { x: 0, y: 0, b: 10, h: 10 });
    const p = pinselAus('a', 'malen', { spitze: 'bild', bild, groesse: 77 });
    const z = pinselAusDatei(pinselSchreiben(p, 'Stempel'));
    expect(z).toMatchObject({ name: 'Stempel', familie: 'eigene', spitze: 'bild', bild, groesse: 77 });
    expect(z?.id).not.toBe('a');
    expect(pinselLesen({ ...p, bild: 'kaputt' })).toMatchObject({ spitze: 'rund' });
    for (const t of ['kein json', '{}', '{"art":"pinsel"}', 'null']) expect(pinselAusDatei(t)).toBeNull();
  });
});
