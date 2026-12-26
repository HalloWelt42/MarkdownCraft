/**
 * Export als PNG: Pixelmaße aus Punkt und dpi, Namen der Bilder, die Auflösung im PNG (Abschnitt `pHYs`,
 * gegengeprüft mit `sips` des Systems) und der Ablauf über eine Seitenquelle: eine Seite ein PNG, mehrere ein ZIP.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir, platform } from 'node:os';
import { join } from 'node:path';
import { unzipSync, zlibSync } from 'fflate';
import { afterEach, describe, expect, it } from 'vitest';
import { jpegMitAufloesung } from '../src/export/jpeg';
import { druckDpi } from '../src/malerei/konstruktion/masse';
import { aufloesungPruefen, blattPixel, mitAufloesung, pixelMasse, PNG_AUFLOESUNG_VORGABE, seitenbildNamen } from '../src/export/png';
import { blattMasse, SEITENBILD_VORGABE } from '../src/kern/seitenbild';
import { seitenbilderErstellen, type SeitenQuelle } from '../src/export/seitenbilder';

const ordner: string[] = [];
afterEach(() => {
  for (const o of ordner.splice(0)) rmSync(o, { recursive: true, force: true });
});

function crc32(daten: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of daten) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
}

function abschnitt(art: string, inhalt: Uint8Array): Uint8Array {
  const teil = new Uint8Array(12 + inhalt.length);
  const sicht = new DataView(teil.buffer);
  sicht.setUint32(0, inhalt.length);
  teil.set(new TextEncoder().encode(art), 4);
  teil.set(inhalt, 8);
  sicht.setUint32(8 + inhalt.length, crc32(teil.subarray(4, 8 + inhalt.length)));
  return teil;
}

/** Ein gültiges graues PNG mit `breite` mal `hoehe` Pixeln, auf Wunsch schon mit einem `pHYs`. */
function png(breite: number, hoehe: number, physPpm?: number): Uint8Array {
  const kopf = new Uint8Array(13);
  new DataView(kopf.buffer).setUint32(0, breite);
  new DataView(kopf.buffer).setUint32(4, hoehe);
  kopf[8] = 8; // Bits je Wert
  kopf[9] = 0; // Graustufen
  const roh = new Uint8Array((breite + 1) * hoehe).map((_, i) => (i % (breite + 1) === 0 ? 0 : 200));
  const teile = [Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), abschnitt('IHDR', kopf)];
  if (physPpm) {
    const p = new Uint8Array(9);
    new DataView(p.buffer).setUint32(0, physPpm);
    new DataView(p.buffer).setUint32(4, physPpm);
    p[8] = 1;
    teile.push(abschnitt('pHYs', p));
  }
  teile.push(abschnitt('IDAT', zlibSync(roh)), abschnitt('IEND', new Uint8Array()));
  const alles = new Uint8Array(teile.reduce((s, t) => s + t.length, 0));
  let stelle = 0;
  for (const t of teile) {
    alles.set(t, stelle);
    stelle += t.length;
  }
  return alles;
}

/** Abschnitte eines PNG mit Art, Inhalt und ob die Prüfsumme stimmt. */
function abschnitte(datei: Uint8Array): { art: string; inhalt: Uint8Array; crcOk: boolean }[] {
  const sicht = new DataView(datei.buffer, datei.byteOffset, datei.byteLength);
  const liste = [];
  for (let ab = 8; ab + 12 <= datei.length; ) {
    const laenge = sicht.getUint32(ab);
    liste.push({
      art: String.fromCharCode(...datei.subarray(ab + 4, ab + 8)),
      inhalt: datei.subarray(ab + 8, ab + 8 + laenge),
      crcOk: crc32(datei.subarray(ab + 4, ab + 8 + laenge)) === sicht.getUint32(ab + 8 + laenge),
    });
    ab += 12 + laenge;
  }
  return liste;
}

function pixel(datei: Uint8Array): { breite: number; hoehe: number } {
  const sicht = new DataView(datei.buffer, datei.byteOffset, datei.byteLength);
  return { breite: sicht.getUint32(16), hoehe: sicht.getUint32(20) };
}

/** dpi, die `sips` des Systems in einem PNG liest. */
function sipsDpi(datei: Uint8Array): string {
  const o = mkdtempSync(join(tmpdir(), 'markdowncraft-png-'));
  ordner.push(o);
  const pfad = join(o, 'probe.png');
  writeFileSync(pfad, datei);
  const r = spawnSync('sips', ['-g', 'dpiWidth', '-g', 'dpiHeight', '-g', 'pixelWidth', pfad], { encoding: 'utf-8' });
  return `${r.status} ${r.stdout}${r.stderr}`;
}

describe('Maße und Namen', () => {
  it('A4 und Letter bei den angebotenen Auflösungen', () => {
    expect(pixelMasse(595.276, 841.89, 150)).toEqual({ breite: 1240, hoehe: 1754 });
    expect(pixelMasse(595.276, 841.89, 96)).toEqual({ breite: 794, hoehe: 1123 });
    expect(pixelMasse(595.276, 841.89, 300)).toEqual({ breite: 2480, hoehe: 3508 });
    expect(pixelMasse(612, 792, 200)).toEqual({ breite: 1700, hoehe: 2200 });
    expect(pixelMasse(0.1, 0.1, 36)).toEqual({ breite: 1, hoehe: 1 });
  });

  it('der Hinweis im Dialog rechnet aus dem Blatt in Millimetern dasselbe wie die Bilder aus dem PDF', () => {
    expect(blattPixel(blattMasse(SEITENBILD_VORGABE), 150)).toEqual(pixelMasse(595.276, 841.89, 150));
    expect(blattPixel(blattMasse({ ...SEITENBILD_VORGABE, format: 'a5', ausrichtung: 'quer' }), 300)).toEqual({ breite: 2480, hoehe: 1748 });
  });

  it('gespeicherte Auflösung nur in den Grenzen, sonst die Vorgabe', () => {
    expect([96, 150, 200, 300, 36].map(aufloesungPruefen)).toEqual([96, 150, 200, 300, 36]);
    expect([0, 35, 301, 1200, 150.5, 'x', null, undefined].map(aufloesungPruefen)).toEqual(Array(8).fill(PNG_AUFLOESUNG_VORGABE));
    expect(aufloesungPruefen('200')).toBe(200);
  });

  it('eine Seite heißt wie das Dokument, mehrere mit Nummer gleicher Länge', () => {
    expect(seitenbildNamen('Bericht', 1)).toEqual(['Bericht.png']);
    expect(seitenbildNamen('Bericht', 3)).toEqual(['Bericht-1.png', 'Bericht-2.png', 'Bericht-3.png']);
    const zwoelf = seitenbildNamen('Straße 2026', 12);
    expect([zwoelf[0], zwoelf[8], zwoelf[11]]).toEqual(['Straße 2026-01.png', 'Straße 2026-09.png', 'Straße 2026-12.png']);
  });
});

describe('Auflösung im PNG', () => {
  it('setzt pHYs gleich nach dem Kopf mit gültiger Prüfsumme; sips liest die dpi', () => {
    const vorher = png(4, 3);
    const nachher = mitAufloesung(vorher, 150);
    const a = abschnitte(nachher);
    expect(a.map((x) => x.art)).toEqual(['IHDR', 'pHYs', 'IDAT', 'IEND']);
    expect(a.every((x) => x.crcOk)).toBe(true);
    const phys = new DataView(a[1].inhalt.buffer, a[1].inhalt.byteOffset, 9);
    expect([phys.getUint32(0), phys.getUint32(4), phys.getUint8(8)]).toEqual([5906, 5906, 1]);
    expect(nachher.length).toBe(vorher.length + 21);
  });

  // Gegenprobe mit einem fremden Leser: `sips` gibt es nur unter macOS; der Aufbau oben gilt überall.
  it.runIf(platform() === 'darwin')('sips des Systems liest die dpi', () => {
    const sips = sipsDpi(mitAufloesung(png(4, 3), 150));
    expect(sips).toMatch(/dpiWidth: 150\.0/);
    expect(sips).toMatch(/dpiHeight: 150\.0/);
    expect(sips).toMatch(/pixelWidth: 4\b/);
  });

  it('ersetzt ein vorhandenes pHYs, statt ein zweites anzuhängen; ohne PNG bleibt alles, wie es ist', () => {
    const a = abschnitte(mitAufloesung(png(2, 2, 2835), 300));
    expect(a.map((x) => x.art)).toEqual(['IHDR', 'pHYs', 'IDAT', 'IEND']);
    expect(new DataView(a[1].inhalt.buffer, a[1].inhalt.byteOffset, 9).getUint32(0)).toBe(11811);
    const keinPng = new TextEncoder().encode('kein Bild, nur Text mit mehr als dreiunddreißig Zeichen');
    expect(mitAufloesung(keinPng, 150)).toBe(keinPng);
  });
});

/** Seitenquelle wie die PDF-Anzeige: A4 hoch, eine Seite quer; zeichnet ein PNG in der verlangten Größe. */
function quelle(seiten: number): SeitenQuelle & { gezeichnet: [number, number, number][] } {
  const gezeichnet: [number, number, number][] = [];
  return {
    seiten,
    gezeichnet,
    masse: async (n) => (n === 2 ? { breite: 841.89, hoehe: 595.276 } : { breite: 595.276, hoehe: 841.89 }),
    alsPng: async (n, breite, hoehe) => {
      gezeichnet.push([n, breite, hoehe]);
      return png(breite, hoehe);
    },
  };
}

const lauf = (signal = new AbortController().signal) => {
  const schritte: [number, number][] = [];
  return { signal, schritte, fortschritt: (fertig: number, gesamt: number) => schritte.push([fertig, gesamt]) };
};

describe('Seiten als Bilder', () => {
  it('eine Seite: ein PNG mit dem Namen des Dokuments, der Größe nach dpi und den dpi im Bild', async () => {
    const q = quelle(1);
    const l = lauf();
    const r = await seitenbilderErstellen(q, 'Bericht', 150, l);
    expect(r.datei.name).toBe('Bericht.png');
    expect(r.datei.type).toBe('image/png');
    expect([r.seiten, r.breite, r.hoehe]).toEqual([1, 1240, 1754]);
    const bytes = new Uint8Array(await r.datei.arrayBuffer());
    expect(pixel(bytes)).toEqual({ breite: 1240, hoehe: 1754 });
    expect(abschnitte(bytes).map((x) => x.art)).toContain('pHYs');
    expect(l.schritte).toEqual([[0, 1], [1, 1]]);
  });

  it('mehrere Seiten: ein ZIP mit nummerierten PNGs, jede in ihrer eigenen Größe', async () => {
    const q = quelle(3);
    const l = lauf();
    const r = await seitenbilderErstellen(q, 'Bericht', 96, l);
    expect(r.datei.name).toBe('Bericht.zip');
    expect(r.datei.type).toBe('application/zip');
    const inhalt = unzipSync(new Uint8Array(await r.datei.arrayBuffer()));
    expect(Object.keys(inhalt)).toEqual(['Bericht-1.png', 'Bericht-2.png', 'Bericht-3.png']);
    expect(pixel(inhalt['Bericht-1.png'])).toEqual({ breite: 794, hoehe: 1123 });
    expect(pixel(inhalt['Bericht-2.png'])).toEqual({ breite: 1123, hoehe: 794 });
    const phys = abschnitte(inhalt['Bericht-3.png']).find((x) => x.art === 'pHYs');
    expect(phys && new DataView(phys.inhalt.buffer, phys.inhalt.byteOffset, 9).getUint32(0)).toBe(3780); // 96 dpi
    expect(l.schritte).toEqual([[0, 3], [1, 3], [2, 3], [3, 3]]);
  });

  it('bricht zwischen den Seiten ab; ein PDF ohne Seiten ist ein Fehler', async () => {
    const steuerung = new AbortController();
    const q = quelle(5);
    const l = { signal: steuerung.signal, fortschritt: (fertig: number) => fertig === 2 && steuerung.abort() };
    await expect(seitenbilderErstellen(q, 'Bericht', 150, l)).rejects.toMatchObject({ name: 'AbortError' });
    expect(q.gezeichnet.length).toBe(2);
    await expect(seitenbilderErstellen(quelle(0), 'Leer', 150, lauf())).rejects.toThrow();
  });
});

describe('Wirkliche Größe eines gemalten Bilds', () => {
  it('aus dem Maßstab, aber nur, wenn er zu Papier passt', () => {
    expect(druckDpi({ einheit: 'mm', px: 10 })).toBeCloseTo(254);
    expect(druckDpi({ einheit: 'cm', px: 100 })).toBeCloseTo(254);
    expect(druckDpi({ einheit: 'mm', px: 20 })).toBeCloseTo(508);
    expect(druckDpi({ einheit: 'm', px: 100 })).toBeNull();
    expect(druckDpi({ einheit: 'px', px: 1 })).toBeNull();
  });

  it('steht im JFIF-Kopf eines JPEG, alles andere bleibt', () => {
    const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xdb, 7]);
    const neu = jpegMitAufloesung(jpeg, 254);
    expect([...neu.subarray(13, 18)]).toEqual([1, 0, 254, 0, 254]);
    expect([...neu.subarray(18)]).toEqual([...jpeg.subarray(18)]);
    expect(jpeg[13]).toBe(0);
    const fremd = Uint8Array.from([1, 2, 3]);
    expect(jpegMitAufloesung(fremd, 254)).toBe(fremd);
  });
});
