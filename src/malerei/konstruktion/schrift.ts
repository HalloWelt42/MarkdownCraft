/** Text als Objekt: welche Schrift gilt, wie Zeilen stehen und wie groß der Text wird. */
import type { Schrifttext } from './modell';

/** Schriften, die die App mitbringt; sie sehen auf jedem Gerät gleich aus. */
export const APP_SCHRIFTEN = { barlow: 'Barlow', merriweather: 'Merriweather', mono: 'JetBrains Mono' } as const;
export type AppSchrift = keyof typeof APP_SCHRIFTEN;
export const APP_SCHRIFT_KENNUNGEN = Object.keys(APP_SCHRIFTEN) as AppSchrift[];
export const istAppSchrift = (id: string): id is AppSchrift => id in APP_SCHRIFTEN;
/** Name der Familie im Browser; eigene Schriften meldet `mittel.ts` darunter an. */
export const familie = (id: string): string => (istAppSchrift(id) ? APP_SCHRIFTEN[id] : `kt-${id}`);

type Satz = Pick<Schrifttext, 'inhalt' | 'schrift' | 'groesse' | 'fett' | 'kursiv' | 'buendig' | 'zeile'>;
export const schriftAngabe = (t: Omit<Satz, 'inhalt' | 'buendig' | 'zeile'>): string => `${t.kursiv ? 'italic ' : ''}${t.fett ? 700 : 400} ${t.groesse}px "${familie(t.schrift)}", sans-serif`;

let messer: CanvasRenderingContext2D | null | undefined;
interface Mass { breite: number; auf: number; ab: number }
function messen(zeile: string, t: Satz): Mass {
  // Ohne Zeichenfläche (Tests) reicht eine Schätzung.
  if (messer === undefined) messer = typeof document === 'undefined' || /jsdom/i.test(navigator.userAgent) ? null : document.createElement('canvas').getContext('2d');
  if (!messer) return { breite: zeile.length * t.groesse * 0.55, auf: t.groesse * 0.95, ab: t.groesse * 0.25 };
  messer.font = schriftAngabe(t);
  const m = messer.measureText(zeile);
  return { breite: m.width, auf: m.fontBoundingBoxAscent ?? t.groesse * 0.95, ab: m.fontBoundingBoxDescent ?? t.groesse * 0.25 };
}

export interface TextBild {
  zeilen: string[];
  b: number;
  h: number;
  /** Ansatz der Zeilen und Grundlinie der ersten, von der Mitte des Textes aus. */
  x: number;
  grund: number;
  hoehe: number;
}
/** Rechnet den Satz eines Textes. `b` und `h` im Objekt sind sein letztes Ergebnis, damit Geometrie ohne Schrift auskommt. */
export function textBild(t: Satz): TextBild {
  const zeilen = t.inhalt.split('\n');
  const masse = zeilen.map((z) => messen(z, t));
  const b = Math.max(t.groesse * 0.2, ...masse.map((m) => m.breite));
  const hoehe = t.groesse * t.zeile;
  const h = hoehe * zeilen.length;
  const { auf, ab } = masse[0];
  return { zeilen, b, h, hoehe, x: t.buendig === 'links' ? -b / 2 : t.buendig === 'rechts' ? b / 2 : 0, grund: -h / 2 + (hoehe - auf - ab) / 2 + auf };
}
/** Der Text mit neuem Satz; die bündige Kante und die erste Grundlinie bleiben stehen, weitere Zeilen wachsen nach unten. */
export function textSetzen(t: Schrifttext, teil: Partial<Satz>): Schrifttext {
  const neu = { ...t, ...teil };
  const { b, h, grund } = textBild(neu);
  const [dx, dy] = [neu.buendig === 'links' ? (b - t.b) / 2 : neu.buendig === 'rechts' ? (t.b - b) / 2 : 0, textBild(t).grund - grund];
  const [c, s] = [Math.cos((t.w * Math.PI) / 180), Math.sin((t.w * Math.PI) / 180)];
  return { ...neu, b, h, x: t.x + c * dx - s * dy, y: t.y + s * dx + c * dy };
}
