/**
 * Farben der Arten: Die Farbe einer Art steht nur am Symbol, nie als Fläche. In jedem Farbschema erreicht das
 * Symbol den Kontrast nach WCAG AA für Grafik (3:1) auf der Seite, in der Seitenleiste und auf der neutralen Fläche
 * beim Überfahren; die Schrift einer Wahltaste erreicht auf dieser Fläche 4,5:1.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SCHEMATA, FARB_NAMEN, type Farben, type FarbName } from '../src/themen/schemata';
import { ARTEN, ART_SYMBOL, artKlasse, artVonDokument } from '../src/oberflaeche/logik/arten';

type Rgb = [number, number, number];

function lesen(wert: string): { rgb: Rgb; alpha: number } {
  const hex = /^#([0-9a-f]{6})$/i.exec(wert);
  if (hex) return { rgb: [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16)) as Rgb, alpha: 1 };
  const rgba = /^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/.exec(wert);
  if (rgba) return { rgb: [Number(rgba[1]), Number(rgba[2]), Number(rgba[3])], alpha: Number(rgba[4]) };
  throw new Error(`Unbekannter Farbwert: ${wert}`);
}

function leuchtdichte([r, g, b]: Rgb): number {
  const k = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * k(r) + 0.7152 * k(g) + 0.0722 * k(b);
}

function kontrast(a: Rgb, b: Rgb): number {
  const [h, d] = [leuchtdichte(a), leuchtdichte(b)].sort((x, y) => y - x);
  return (h + 0.05) / (d + 0.05);
}

const css = readFileSync('src/themen/basis.css', 'utf-8');
const regel = (wahl: string) => new RegExp(`${wahl.replace(/[.:]/g, '\\$&')}[^{]*\\{([^}]*)\\}`).exec(css)?.[1] ?? '';

describe('Farben der Arten', () => {
  it('jede Art hat Token, Klasse und Symbol, aber keine eigene Fläche', () => {
    for (const art of ARTEN) {
      expect(FARB_NAMEN).toContain(`art-${art}` as FarbName);
      expect(FARB_NAMEN).not.toContain(`art-${art}-flaeche` as FarbName);
      expect(css).toContain(`.${artKlasse(art)} {`);
      expect(ART_SYMBOL[art]).toMatch(/^fa-/);
    }
    expect(artVonDokument('handschrift')).toBe('handschrift');
    for (const schema of SCHEMATA) expect(Object.keys(schema.farben).filter((n) => /^art-.*-flaeche$/.test(n))).toEqual([]);
    expect(css).not.toContain('--kt-art-flaeche');
  });

  it('Wahltaste: ruhig ohne Fläche, Überfahren und Fokus mit der neutralen Fläche der App', () => {
    expect(regel('.kt-wahltaste ')).toMatch(/background:\s*transparent/);
    expect(regel('.kt-wahltaste:hover')).toMatch(/background:\s*var\(--kt-flaeche-hover\)/);
    expect(regel('.kt-wahltaste:hover')).not.toMatch(/--kt-art/);
    expect(css).not.toMatch(/\.kt-wahltaste[^{]*\{[^}]*(outline|box-shadow|border:\s*[1-9])/);
  });

  for (const schema of SCHEMATA) {
    it(`Kontrast im Schema ${schema.name}`, () => {
      const f: Farben = schema.farben;
      const text = lesen(f.text).rgb;
      const ueberfahren = lesen(f['flaeche-hover']).rgb;
      expect(kontrast(text, ueberfahren), `${schema.id}: Schrift überfahren`).toBeGreaterThanOrEqual(4.5);
      for (const grundName of ['flaeche-inhalt', 'flaeche-leiste'] as const) {
        const grund = lesen(f[grundName]).rgb;
        for (const art of ARTEN) {
          const farbe = lesen(f[`art-${art}`]).rgb;
          expect(kontrast(farbe, grund), `${schema.id} ${grundName} ${art}: Symbol`).toBeGreaterThanOrEqual(3);
          expect(kontrast(farbe, ueberfahren), `${schema.id} ${art}: Symbol überfahren`).toBeGreaterThanOrEqual(3);
        }
      }
    });
  }
});
