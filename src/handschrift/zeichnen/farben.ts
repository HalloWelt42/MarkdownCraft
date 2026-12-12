/**
 * Farben zum Zeichnen der Handschrift (Stufe 5) aus den Werten eines Schemas: Tinte deckend, Marker
 * durchscheinend. Reine Rechnung ohne DOM, genutzt vom Worker, vom Hauptfaden und für die Datei.
 *
 * Die Markerfarben der hellen Schemata sind deckende Pastelltöne, gedacht für "multiply" über weißem Papier. Ein
 * Mischmodus über einer ganzen Ebene ist auf dem iPad teuer und mischt beim Rollen; darum rechnet `durchscheinend` den
 * Ton mit der kleinsten Deckkraft aus, der über dem Papier genau den Pastellton ergibt. Linien und Tinte darunter
 * scheinen so durch, zwei Marker übereinander werden dunkler, wie auf Papier. Dunkle Schemata geben schon
 * durchscheinende Werte (rgba), die bleiben.
 */
import type { Farben } from '../../themen/schemata';
import { farbName, type StrichArt } from '../modell';
import { MARKER_FARBEN, TINTEN, VORGABEN } from '../vorgaben';

export type Rgba = readonly [r: number, g: number, b: number, a: number];

/** `#rgb`, `#rrggbb`, `rgb(...)` und `rgba(...)`; anderes ergibt null. */
export function farbeLesen(text: string): Rgba | null {
  const t = text.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(t);
  if (hex) {
    const h = hex[1].length === 3 ? [...hex[1]].map((c) => c + c).join('') : hex[1];
    return [0, 2, 4].map((i) => Number.parseInt(h.slice(i, i + 2), 16)).concat(1) as unknown as Rgba;
  }
  const rgb = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(t);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3]), rgb[4] === undefined ? 1 : Number(rgb[4])];
  return null;
}

export function farbeText([r, g, b, a]: Rgba): string {
  const k = (w: number) => Math.round(Math.min(255, Math.max(0, w)));
  return a >= 1 ? `rgb(${k(r)}, ${k(g)}, ${k(b)})` : `rgba(${k(r)}, ${k(g)}, ${k(b)}, ${Math.round(a * 1000) / 1000})`;
}

/**
 * Durchscheinender Ton, der über `papier` genau `farbe` ergibt, mit der kleinsten Deckkraft, die das erlaubt. Je Kanal
 * gilt farbe = a * ton + (1 - a) * papier mit 0 <= ton <= 255. Schon durchscheinende Farben bleiben.
 */
export function durchscheinend(farbe: Rgba, papier: Rgba): Rgba {
  if (farbe[3] < 1) return farbe;
  let a = 0;
  for (let i = 0; i < 3; i++) {
    const f = farbe[i];
    const p = papier[i];
    if (f < p) a = Math.max(a, (p - f) / p);
    else if (f > p) a = Math.max(a, (f - p) / (255 - p));
  }
  if (a <= 0) return [farbe[0], farbe[1], farbe[2], 0];
  const ton = [0, 1, 2].map((i) => (farbe[i] - (1 - a) * papier[i]) / a);
  return [ton[0], ton[1], ton[2], Math.min(1, a)];
}

/** Farben eines Schemas zum Zeichnen: Name der Palette zu CSS-Farbe; Marker durchscheinend über dem Papier. */
export interface Malfarben {
  /** Tinte und Marker je Name. */
  farben: Record<string, string>;
  /** Für Namen, die das Schema nicht kennt (neuere Fassung). */
  ersatz: string;
}

export function malfarben(werte: Farben): Malfarben {
  const papier = farbeLesen(werte['flaeche-inhalt']) ?? [255, 255, 255, 1];
  const farben: Record<string, string> = {};
  const alle = werte as Record<string, string>;
  for (const t of TINTEN) farben[t.id] = alle[t.id] ?? werte.text;
  for (const name of Object.keys(alle)) {
    if (name.startsWith('farbe-') && !farben[name]) farben[name] = alle[name];
  }
  for (const name of Object.keys(alle)) {
    if (!name.startsWith('mark-')) continue;
    const f = farbeLesen(alle[name]);
    farben[name] = f ? farbeText(durchscheinend(f, papier)) : alle[name];
  }
  for (const m of MARKER_FARBEN) farben[m.id] ??= werte.text;
  return { farben, ersatz: werte.text };
}

/**
 * Name der Farbe, die für einen unbekannten Namen (neuere Fassung) gilt: beim Marker die erste Markerfarbe (sonst läge
 * ein deckendes breites Band über der Schrift), sonst die Textfarbe.
 */
export function ersatzFarbe(art: StrichArt): string {
  return art === 'marker' ? VORGABEN.marker.farbe : 'text';
}

/** Farbe eines Strichs; unbekannte und ungültige Namen zeichnen in der Ersatzfarbe seiner Art. */
export function farbeFuer(m: Malfarben, name: string, art: StrichArt = 'fueller'): string {
  return m.farben[farbName(name)] ?? m.farben[ersatzFarbe(art)] ?? m.ersatz;
}
