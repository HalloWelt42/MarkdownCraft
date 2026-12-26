/**
 * Gestaltung in SVG: Attribute, Regeln aus `<style>` und das `style` am Element, in der Reihenfolge, die der
 * Browser nimmt. Die Datei selbst kommt nie in die Seite, deshalb rechnet das hier und nicht der Browser.
 */
export type Stil = Readonly<Record<string, string>>;

const VERERBT = ['fill', 'fill-opacity', 'fill-rule', 'clip-rule', 'stroke', 'stroke-opacity', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'color', 'visibility',
  'font-family', 'font-size', 'font-weight', 'font-style', 'text-anchor', 'letter-spacing', 'line-height', 'white-space', 'marker-start', 'marker-mid', 'marker-end', 'dominant-baseline'] as const;
const EIGEN = ['opacity', 'display', 'clip-path', 'mask', 'filter', 'mix-blend-mode', 'transform', 'transform-origin', 'stop-color', 'stop-opacity', 'baseline-shift', 'text-decoration', 'overflow'] as const;
const ALLE = new Set<string>([...VERERBT, ...EIGEN]);
export const ANFANG: Stil = { fill: '#000000', stroke: 'none', 'stroke-width': '1', 'font-size': '16px', 'font-family': 'sans-serif', color: '#000000' };

interface Angabe { name: string; wert: string; wichtig: boolean }
function angabenLesen(text: string): Angabe[] {
  // Strichpunkte in Klammern und Anführungszeichen, etwa in Datenadressen, trennen nicht.
  return (text.match(/(?:[^;"'(]|"[^"]*"|'[^']*'|\([^)]*\))+/g) ?? []).flatMap((a) => {
    const i = a.indexOf(':');
    const name = a.slice(0, i).trim().toLowerCase();
    if (i < 1 || !ALLE.has(name)) return [];
    const roh = a.slice(i + 1).trim();
    const wert = roh.replace(/\s*!important$/i, '');
    return [{ name, wert, wichtig: wert !== roh }];
  });
}
/** Gewicht eines Selektors: Kennungen vor Klassen vor Namen. */
function gewicht(sel: string): number {
  const zahl = (r: RegExp): number => (sel.match(r) ?? []).length;
  return zahl(/#[\w-]+/g) * 10_000 + zahl(/\.[\w-]+|\[[^\]]*\]|:(?!:)[\w-]+/g) * 100 + zahl(/(^|[\s>+~])[a-z][\w-]*/gi);
}
interface Regel { rang: number; angaben: Angabe[] }

export class Stile {
  private readonly regeln = new Map<Element, Regel[]>();

  constructor(wurzel: Element) {
    let nr = 0;
    for (const s of wurzel.getElementsByTagName('style')) {
      const text = (s.textContent ?? '').replace(/\/\*[\s\S]*?\*\/|<!--|-->/g, '').replace(/@[\w-]+[^{};]*;/g, '');
      for (const [, auswahl, inhalt] of ohneBloecke(text).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        const angaben = angabenLesen(inhalt);
        if (!angaben.length) continue;
        for (const sel of auswahl.split(',').map((x) => x.trim())) {
          nr++;
          let treffer: Iterable<Element>;
          try {
            treffer = wurzel.querySelectorAll(sel);
          } catch {
            continue;
          }
          const regel = { rang: gewicht(sel) + nr / 1e6, angaben };
          for (const e of treffer) this.regeln.set(e, [...(this.regeln.get(e) ?? []), regel]);
        }
      }
    }
  }

  /** Geltender Stil eines Elements unter `oben`. */
  von(e: Element, oben: Stil): Stil {
    const aus: Record<string, string> = {};
    for (const n of VERERBT) if (oben[n] !== undefined) aus[n] = oben[n];
    const eigen: Record<string, string> = {};
    for (const a of e.attributes) if (ALLE.has(a.name)) eigen[a.name] = a.value.trim();
    const angaben = [...(this.regeln.get(e) ?? [])].sort((a, b) => a.rang - b.rang).flatMap((r) => r.angaben);
    angaben.push(...angabenLesen(e.getAttribute('style') ?? ''));
    for (const wichtig of [false, true]) for (const a of angaben) if (a.wichtig === wichtig) eigen[a.name] = a.wert;
    for (const [n, w] of Object.entries(eigen)) {
      if (w === 'inherit') {
        if (oben[n] !== undefined) aus[n] = oben[n];
      } else if (w === 'initial' || w === 'unset') delete aus[n];
      else aus[n] = w;
    }
    // Größen im Verhältnis zur geerbten rechnet nur diese Stelle, darunter steht die fertige Zahl.
    if (eigen['font-size']) aus['font-size'] = `${laenge(eigen['font-size'], laenge(oben['font-size'] ?? '16', 16, 16), laenge(oben['font-size'] ?? '16', 16, 16))}`;
    return aus;
  }
}
/** Entfernt Blöcke mit eigenen Regeln darin (@media, @font-face); deren Bedingungen gelten auf dem Blatt nicht. */
function ohneBloecke(text: string): string {
  let aus = '';
  let i = 0;
  while (i < text.length) {
    const at = text.indexOf('@', i);
    if (at < 0) return aus + text.slice(i);
    aus += text.slice(i, at);
    let tiefe = 0;
    for (i = at; i < text.length; i++) {
      if (text[i] === '{') tiefe++;
      else if (text[i] === '}' && --tiefe <= 0) {
        i++;
        break;
      }
    }
  }
  return aus;
}

const EINHEITEN: Record<string, number> = { px: 1, pt: 4 / 3, pc: 16, mm: 96 / 25.4, cm: 96 / 2.54, in: 96, q: 96 / 101.6 };
const SCHRIFTGROESSEN: Record<string, number> = { 'xx-small': 9, 'x-small': 10, small: 13, medium: 16, large: 18, 'x-large': 24, 'xx-large': 32 };
/** Länge in Pixeln; `ganz` ist das Ganze für Prozente, `em` die Schriftgröße. */
export function laenge(text: string | null | undefined, ganz: number, em = 16, sonst = 0): number {
  const m = /^\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*([a-z%]*)/i.exec(text ?? '');
  if (!m) return SCHRIFTGROESSEN[(text ?? '').trim()] ?? sonst;
  const w = Number(m[1]);
  const e = m[2].toLowerCase();
  if (e === '%') return (w / 100) * ganz;
  if (e === 'em') return w * em;
  if (e === 'rem') return w * 16;
  if (e === 'ex' || e === 'ch') return (w * em) / 2;
  return w * (EINHEITEN[e] ?? 1);
}
export const deckungVon = (text: string | undefined): number => {
  if (text === undefined) return 1;
  const w = parseFloat(text) / (text.trim().endsWith('%') ? 100 : 1);
  return Number.isFinite(w) ? Math.min(1, Math.max(0, w)) : 1;
};
