/**
 * Unterkanten von Links, Linkvorschlag und Unterseiten-Liste: rechnerisch mindestens Kontrast 3:1 zur Fläche des
 * Inhalts in jedem Farbschema. Gelesen wird das echte CSS; `var(--kt-...)` und `color-mix(in srgb, ...)` werden
 * mit den Farbwerten aus src/themen/schemata.ts ausgewertet.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SCHEMATA, type Farben, type FarbName } from '../src/themen/schemata';

// Stile als Text lesen (die Prüfumgebung lädt CSS-Module ohne Inhalt).
const inhaltCss = readFileSync('src/editor/inhalt.css', 'utf-8');
const linksCss = readFileSync('src/editor/erweiterungen/basis/links.css', 'utf-8');
const menuesCss = readFileSync('src/editor/menues/menues.css', 'utf-8');

type Rgb = [number, number, number];

/** Deklarationen der ersten Regel mit genau diesem Selektor (außerhalb von @media). */
function regel(css: string, selektor: string): Record<string, string> {
  const ohneKommentare = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const muster = /([^{}]+)\{([^{}]*)\}/g;
  for (let t = muster.exec(ohneKommentare); t; t = muster.exec(ohneKommentare)) {
    if (t[1].trim() !== selektor) continue;
    const werte: Record<string, string> = {};
    for (const zeile of t[2].split(';')) {
      const stelle = zeile.indexOf(':');
      if (stelle > 0) werte[zeile.slice(0, stelle).trim()] = zeile.slice(stelle + 1).trim();
    }
    return werte;
  }
  throw new Error(`Regel fehlt: ${selektor}`);
}

function hexAlsRgb(hex: string): Rgb {
  expect(hex).toMatch(/^#[0-9a-f]{6}$/i);
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
}

/** Farbwert aus `var(--kt-...)` oder `color-mix(in srgb, A p%, B)`; eigene Variablen aus `.kt-inhalt`. */
function farbe(wert: string, farben: Farben): Rgb {
  const w = wert.trim();
  const mix = /^color-mix\(in srgb,\s*(.+?)\s+(\d+(?:\.\d+)?)%,\s*(.+)\)$/.exec(w);
  if (mix) {
    const a = farbe(mix[1], farben);
    const b = farbe(mix[3], farben);
    const p = Number(mix[2]) / 100;
    return a.map((x, i) => x * p + b[i] * (1 - p)) as Rgb;
  }
  const variable = /^var\(--kt-([a-z0-9-]+)\)$/.exec(w);
  if (!variable) throw new Error(`Unbekannter Farbwert: ${w}`);
  const name = variable[1];
  if (name in farben) return hexAlsRgb(farben[name as FarbName]);
  const eigene = regel(inhaltCss, '.kt-inhalt')[`--kt-${name}`];
  if (!eigene) throw new Error(`Variable fehlt: --kt-${name}`);
  return farbe(eigene, farben);
}

/** Farbe aus `text-decoration` (Kurzform) heraussuchen. */
function farbeAusKurzform(wert: string): string {
  const treffer = /(color-mix\(.*\)|var\(--kt-[a-z0-9-]+\))/.exec(wert);
  if (!treffer) throw new Error(`Keine Farbe in: ${wert}`);
  return treffer[1];
}

function leuchtdichte([r, g, b]: Rgb): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function kontrast(a: Rgb, b: Rgb): number {
  const [hell, dunkel] = [leuchtdichte(a), leuchtdichte(b)].sort((x, y) => y - x);
  return (hell + 0.05) / (dunkel + 0.05);
}

const UNTERKANTEN: { name: string; wert: () => string; stil?: string }[] = [
  { name: 'interner Link', wert: () => regel(linksCss, '.kt-inhalt a')['text-decoration-color'] },
  { name: 'Link beim Überfahren', wert: () => regel(linksCss, '.kt-inhalt a:hover')['text-decoration-color'] },
  { name: 'fehlendes Ziel', wert: () => regel(linksCss, '.kt-inhalt a.kt-link:has(.kt-link-fehlt)')['text-decoration-color'] },
  { name: 'Unterseiten-Liste', wert: () => regel(inhaltCss, '.kt-verzeichnis-eintrag')['text-decoration-color'] },
  { name: 'Linkvorschlag', wert: () => farbeAusKurzform(regel(menuesCss, '.kt-linkvorschlag')['text-decoration']) },
];

describe('Unterkanten: Kontrast zur Fläche in jedem Schema', () => {
  for (const schema of SCHEMATA) {
    for (const u of UNTERKANTEN) {
      it(`${schema.name}: ${u.name} mindestens 3:1`, () => {
        const flaeche = hexAlsRgb(schema.farben['flaeche-inhalt']);
        expect(kontrast(farbe(u.wert(), schema.farben), flaeche)).toBeGreaterThanOrEqual(3);
      });
    }

    it(`${schema.name}: Unterkante ruhiger als der Text`, () => {
      const flaeche = hexAlsRgb(schema.farben['flaeche-inhalt']);
      const unterkante = farbe(regel(linksCss, '.kt-inhalt a')['text-decoration-color'], schema.farben);
      expect(kontrast(unterkante, flaeche)).toBeLessThan(kontrast(hexAlsRgb(schema.farben.text), flaeche));
    });
  }
});

describe('Unterkanten: Form', () => {
  it('intern durchgezogen, beim Überfahren in Textfarbe, fehlend gestrichelt in Gefahrfarbe', () => {
    expect(regel(linksCss, '.kt-inhalt a')['text-decoration-style']).toBe('solid');
    expect(regel(linksCss, '.kt-inhalt a:hover')['text-decoration-color']).toBe('var(--kt-text)');
    const fehlt = regel(linksCss, '.kt-inhalt a.kt-link:has(.kt-link-fehlt)');
    expect(fehlt['text-decoration-style']).toBe('dashed');
    expect(fehlt['text-decoration-color']).toBe('var(--kt-gefahr)');
  });

  it('Linkvorschlag gepunktet, Unterseiten-Liste mit derselben Unterkante wie Links', () => {
    expect(regel(menuesCss, '.kt-linkvorschlag')['text-decoration']).toMatch(/\bdotted\b/);
    expect(regel(inhaltCss, '.kt-verzeichnis-eintrag')['text-decoration-color']).toBe(regel(linksCss, '.kt-inhalt a')['text-decoration-color']);
  });
});
